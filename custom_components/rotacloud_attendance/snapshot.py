"""Pure attendance/status logic. No HA or network dependency."""
from dataclasses import dataclass
from datetime import datetime, time, timedelta
from zoneinfo import ZoneInfo
from .model import Attendance
from .roster import Shift
from .planning import break_seconds_today, break_warning

@dataclass(frozen=True, slots=True)
class Staff:
    user_id: int
    name: str
    status: str
    shifts: tuple[Shift, ...]
    attendance: Attendance | None
    scheduled: Shift | None
    completed_break_seconds: int
    active_break_start: int | None
    clock_in_delta_seconds: int | None
    clock_out_delta_seconds: int | None
    previous_day: bool = False
    total_break_seconds_today: int = 0
    break_warning: bool = False
    sickness: bool = False
    hide_from_today: bool = False

def day_bounds(now: datetime, tz: ZoneInfo):
    day = now.astimezone(tz).date()
    return tuple(int(datetime.combine(day + timedelta(days=i), time.min, tzinfo=tz).timestamp()) for i in (-1,0,1))

def snapshot(employees, shifts, active, completed, now, today, tomorrow, late=0, leaving=15, options=None, sickness_users=()):
    """All scheduled or actually present today; include overnight overlap."""
    by_shift = {s.id:s for s in shifts}
    today_shifts = [s for s in shifts if s.start < tomorrow and s.end > today]
    history = [a for a in completed if a.clock_out is not None and a.clock_out >= today and a.clock_in < tomorrow]
    live = {a.user_id:a for a in active}
    # Live clock-ins take precedence: a new clock-in can share a rounded minute with a prior shift.
    result = {}
    sickness_users = set(sickness_users)
    ids = set(live) | {s.user for s in today_shifts} | {a.user_id for a in history} | sickness_users
    for uid in sorted(ids):
        person = employees.get(uid)
        name = (" ".join((person.first_name, person.last_name)).strip() if person else "") or f"Employee {uid}"
        roster = tuple(sorted((s for s in today_shifts if s.user == uid), key=lambda s:(s.start,s.id)))
        past = sorted((a for a in history if a.user_id == uid), key=lambda a:(a.clock_in,a.clock_out))
        current = live.get(uid)
        latest = current or (past[-1] if past else None)
        linked = {a.shift_id for a in past if a.shift_id is not None}
        pending = [s for s in roster if s.id not in linked and s.end > now]
        scheduled = by_shift.get(latest.shift_id) if latest and latest.shift_id is not None else None
        if scheduled and scheduled.user != uid:
            scheduled = None
        sickness = uid in sickness_users
        hide_from_today = sickness and not current and not past
        if hide_from_today:
            status = "sickness"
        elif current:
            status = "break" if current.active_break else "leaving" if scheduled and now >= scheduled.end - leaving*60 else "here"
        elif pending:
            status = "late" if now > pending[0].start + late*60 else "due"
        elif past:
            status = "gone"
        elif roster:
            # No attendance and shift already ended: still late/missed, never pretend they were present.
            status = "late"
        else:
            continue
        if not current and pending:
            scheduled = pending[0]
        associated = latest and scheduled and latest.shift_id == scheduled.id
        completed_seconds = sum(max(0, min(b.end,tomorrow)-max(b.start,today))
                                for a in past + ([current] if current else [])
                                for b in a.breaks if b.end is not None)
        active_start = current.active_break.start if current and current.active_break else None
        day_breaks = break_seconds_today(past + ([current] if current else []), today, tomorrow, now)
        result[uid] = Staff(uid,name,status,roster,latest,scheduled,completed_seconds,active_start,
                            latest.clock_in - scheduled.start if associated else None,
                            latest.clock_out - scheduled.end if associated and latest.clock_out is not None else None,
                            bool(current and current.clock_in < today), day_breaks,
                            break_warning(latest, person.age_band if person else None, options or {}, now),
                            sickness, hide_from_today)
    return result
