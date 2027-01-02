"""Offline-testable terminal logic. The transport must authenticate callers."""
import asyncio
import logging
from collections import deque
from dataclasses import dataclass, replace
import secrets
import time
from .api import ApiError, Employee
from .model import Attendance
from .location import DeviceLocation

class TerminalError(Exception):
    pass

_LOGGER = logging.getLogger(__name__)

def clocking_error(exc, phase='clocking'):
    operation = exc.operation or phase
    # Deliberately omit staff identifiers, PINs and the remote error text.
    _LOGGER.warning('RotaCloud rejected %s (HTTP %s)', operation, exc.status or 'unavailable')
    reasons = {
        "device_location_required": "Device location is required. Allow location access and reload the terminal card. No attendance action was sent.",
        "device_location_unconfirmed": "RotaCloud did not confirm this device's location. No attendance action was sent. Use the RotaCloud terminal.",
        "terminal_inactive": "The configured RotaCloud terminal is inactive. Enable 'Activate configured terminal for HA' in the integration options, or open that terminal in RotaCloud.",
        "terminal_invalid": "The configured terminal ID does not identify an available RotaCloud terminal. Correct it in the integration options.",
        "photo_required": "This RotaCloud terminal requires a photo for this action. Use the RotaCloud terminal; the HA card does not capture photos.",
    }
    if exc.reason in reasons:
        return reasons[exc.reason]
    if exc.status in (400, 404, 409, 422):
        message = 'RotaCloud rejected %s (HTTP %s).' % (operation, exc.status)
        if exc.detail:
            message += ' ' + exc.detail
        if phase == 'terminal setup':
            message += ' No attendance action was sent.'
        elif not exc.detail:
            message += ' RotaCloud did not provide a usable validation reason.'
        return message
    if exc.status in (401, 403):
        return "RotaCloud denied clocking permission (HTTP %s). Check the API key and terminal permissions." % exc.status
    if exc.status == 429:
        return "RotaCloud rate limit reached. Requests are paused; use the existing terminal if needed."
    return "Clocking failed (HTTP %s). Use the RotaCloud terminal." % (exc.status or "unavailable")

@dataclass(frozen=True, slots=True)
class Session:
    device: str
    employee: Employee
    active: Attendance | None
    shift_ids: tuple[int, ...]
    expires: float

def describe(active, now):
    if active is None:
        return {"state":"out","actions":["clock_in"]}
    return {"state":active.state,"actions":list(active.allowed_actions),
            "clock_in":active.clock_in,"clock_out":active.clock_out,
            "scheduled_end":active.scheduled_end,
            "active_break_start":active.active_break.start if active.active_break else None,
            "shift_seconds":active.shift_seconds(now),"break_seconds":active.break_seconds(now)}

class Terminal:
    def __init__(self, client, eligible, shifts_for, on_change, *, monotonic=time.monotonic, wall=time.time,
                 scheduled_end_for=lambda active: active.scheduled_end,
                 daily_breaks_for=lambda uid, active, now: active.break_seconds(now) if active else 0,
                 require_location=True):
        self.client = client
        self.eligible, self.shifts_for, self.on_change = eligible, shifts_for, on_change
        self.monotonic, self.wall = monotonic, wall
        self.scheduled_end_for = scheduled_end_for
        self.daily_breaks_for = daily_breaks_for
        self.require_location = require_location
        self.sessions = {}
        self.attempts = deque()
        self.lock = asyncio.Lock()

    async def _active(self, uid):
        try:
            rows = await self.client.clocked_in()
        except (ApiError, ValueError, TypeError, AttributeError):
            raise TerminalError("Clocking unavailable. Use the RotaCloud terminal.") from None
        matches = [a for a in rows if a.user_id == uid]
        if len(matches) > 1 or any(a.clock_out is not None for a in matches):
            raise TerminalError("Attendance needs reconciliation. Use the RotaCloud terminal.")
        return replace(matches[0], scheduled_end=self.scheduled_end_for(matches[0])) if matches else None

    async def identify(self, device, pin):
        async with self.lock:
            now = self.monotonic()
            self.sessions = {k:v for k,v in self.sessions.items() if v.expires>now and v.device!=device}
            while self.attempts and self.attempts[0] <= now-60:
                self.attempts.popleft()
            if len(self.attempts)>=8:
                raise TerminalError("Too many attempts. Use the RotaCloud terminal if needed.")
            self.attempts.append(now)
            try:
                person = await self.client.identify(pin)
            except (ApiError,ValueError) as exc:
                if isinstance(exc,ApiError) and exc.status not in (400,403,404):
                    raise TerminalError("Clocking unavailable. Use the RotaCloud terminal.") from None
                raise TerminalError("PIN not recognised or not authorised.") from None
            finally:
                pin = None
            if not self.eligible(device,person.id):
                raise TerminalError("PIN not recognised or not authorised.")
            active = await self._active(person.id)
            shifts = tuple(self.shifts_for(device,person.id,int(self.wall()))) if active is None else ()
            token = secrets.token_urlsafe(32)
            self.sessions[token] = Session(device,person,active,tuple(s.id for s in shifts),self.monotonic()+45)
            return {"session":token,"name":person.first_name,"device_location_required":self.require_location,**describe(active,int(self.wall())),
                    "break_seconds_today":self.daily_breaks_for(person.id,active,int(self.wall())),
                    "shifts":[{"id":s.id,"start":s.start,"end":s.end} for s in shifts]}

    async def act(self,device,token,action,shift_id=None,*,location=None):
        async with self.lock:
            session = self.sessions.get(token)
            if not session or session.device!=device or session.expires<=self.monotonic():
                raise TerminalError("Session expired. Enter your PIN again.")
            self.sessions.pop(token)
            uid = session.employee.id
            if not self.eligible(device,uid):
                raise TerminalError("Not authorised.")
            if action not in (("clock_in",) if session.active is None else session.active.allowed_actions):
                raise TerminalError("Action not available.")
            position = None
            if self.require_location:
                try:
                    position = DeviceLocation.from_payload(location, self.wall())
                except ValueError:
                    raise TerminalError("A fresh device location is required. Allow location access, reload the terminal card and enter your PIN again. No attendance action was sent.") from None
            # The server option decides whether GPS is required, never the caller.
            # Ignore supplied coordinates entirely when location is disabled.
            try:
                await self.client.prepare_terminal(action, position, require_location=self.require_location)
            except ApiError as exc:
                if exc.uncertain:
                    raise TerminalError("Terminal activation could not be confirmed. No attendance action was sent. Check the terminal in RotaCloud before trying again.") from None
                raise TerminalError(clocking_error(exc, 'terminal setup')) from None
            # One read before writing protects against an action taken in RotaCloud since PIN entry.
            current = await self._active(uid)
            if not self.eligible(device,uid):
                raise TerminalError("Not authorised.")
            if current != session.active:
                raise TerminalError("Attendance changed. Enter your PIN again.")
            allowed = ("clock_in",) if current is None else current.allowed_actions
            if action not in allowed:
                raise TerminalError("Action not available.")
            if action=="clock_in":
                fresh = tuple(self.shifts_for(device,uid,int(self.wall())))
                ids = tuple(s.id for s in fresh)
                if ids != session.shift_ids or (ids and shift_id not in ids) or (not ids and shift_id is not None):
                    raise TerminalError("Shift selection changed or is required. Enter your PIN again.")
            elif shift_id is not None:
                raise TerminalError("Unexpected shift selection.")
            if position is not None:
                try:
                    position.check_fresh(self.wall())
                except ValueError:
                    raise TerminalError("Device location expired before clocking. Enter your PIN again. No attendance action was sent.") from None
            try:
                if action=="clock_in":
                    result = await self.client.clock_in(uid,shift_id)
                    if result.user_id != uid or result.clock_out is not None:
                        raise ApiError(None, uncertain=True)
                    if shift_id is not None:
                        selected = next(s for s in fresh if s.id == shift_id)
                        result = replace(result, scheduled_end=selected.end)
                elif action=="clock_out":
                    result = await self.client.clock_out(uid)
                    if result.user_id != uid or result.clock_out is None or result.clock_out < result.clock_in:
                        raise ApiError(None, uncertain=True)
                    # Initial API response can omit breaks. Preserve known breaks for provisional display.
                    if current.breaks and not result.breaks:
                        result = replace(result,breaks=tuple(replace(b,end=result.clock_out) if b.end is None else b for b in current.breaks))
                else:
                    b = await self.client.set_break(uid,action)
                    if action == "start_break" and (b.end is not None or b.start < current.clock_in):
                        raise ApiError(None, uncertain=True)
                    if action == "end_break" and (current.active_break is None or b.start != current.active_break.start or b.end is None or b.end < b.start):
                        raise ApiError(None, uncertain=True)
                    breaks = current.breaks + (b,) if action=="start_break" else tuple(b if x.end is None and x.start==b.start else x for x in current.breaks)
                    result = replace(current,breaks=breaks)
            except ApiError as exc:
                if exc.uncertain:
                    try:
                        await self.on_change(uid,None)
                    except Exception:
                        pass
                    raise TerminalError("Outcome unknown. Check RotaCloud before trying again.") from None
                raise TerminalError(clocking_error(exc, action.replace('_', ' '))) from None
            # Update local state from confirmed response, not an additional full read.
            # The callback must reconcile provisional clock-out data asynchronously and never
            # convert an already confirmed mutation into a retryable UI error.
            try:
                await self.on_change(uid,result)
            except Exception:
                # Attendance has already been written: never invite a duplicate write.
                pass
            response = {"action":action,**describe(result,int(self.wall()))}
            response["break_seconds_today"] = self.daily_breaks_for(uid,result,int(self.wall()))
            if action in ("start_break","end_break"):
                response["last_break_seconds"] = b.seconds(int(self.wall()))
                response["last_break_start"] = b.start
            if action=="clock_out":
                response["provisional_break_total"] = True
            return response
