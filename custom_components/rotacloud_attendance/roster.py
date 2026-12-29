"""Read-only roster adapter. Only retain names, IDs and scheduling data."""
from dataclasses import dataclass
import time
from .api import ApiError, Client, Employee
from .model import Attendance
from .planning import age_band, leave_windows, availability_windows

@dataclass(frozen=True, slots=True)
class Shift:
    id: int
    user: int
    start: int
    end: int

class RosterClient:
    def __init__(self, client: Client):
        self.client = client
        self.sickness_type_id = None
        self.leave_type_names = {}
        self._types_until = 0.0

    async def sickness_type(self):
        if time.monotonic() >= self._types_until:
            rows = await self._list("/leave_types")
            # Keep the same daily lookup for all leave labels and Sickness writes.
            self.leave_type_names = {row["id"]: row["name"].strip() for row in rows
                                     if type(row.get("id")) is int and row["id"] > 0
                                     and isinstance(row.get("name"), str) and row["name"].strip()
                                     and not row.get("deleted")}
            matches = [uid for uid, name in self.leave_type_names.items() if name.casefold() == "sickness"]
            self.sickness_type_id = matches[0] if len(matches) == 1 else None
            self._types_until = time.monotonic() + 86400
        return self.sickness_type_id

    async def leave_for_day(self, day):
        return await self._list("/leave", {"start": day, "end": day,
                                          "include_deleted": "false", "include_denied": "false"})

    async def _list(self, path, params=None):
        rows = []
        offset = 0
        while True:
            page, headers = await self.client._request("GET", path, params={**(params or {}), "limit": 100, "offset": offset})
            if not isinstance(page, list) or any(not isinstance(r, dict) for r in page):
                raise ApiError(None)
            rows.extend(page)
            offset += len(page)
            total = next((v for k,v in headers.items() if k.lower() == "x-total-count"), None)
            if total is None or offset >= int(total):
                return rows
            if not page:
                raise ApiError(None)

    async def employees(self, today):
        rows = await self._list("/users", {"include_deleted": "false"})
        return {r["id"]: Employee(r["id"], str(r.get("first_name") or ""), str(r.get("last_name") or ""), age_band(r.get("dob"), today))
                for r in rows if not r.get("deleted") and type(r.get("id")) is int}

    async def planning(self, day):
        # Read the date once per cached planning batch, never per staff member.
        leave = await self.leave_for_day(day)
        available = await self._list("/availability", {"start":day,"end":day})
        if leave:
            try:
                await self.sickness_type()
            except ApiError:
                # Generic leave remains usable without access to the type list.
                pass
        return leave_windows(leave, day, self.sickness_type_id, self.leave_type_names) + availability_windows(available, day)

    async def shifts(self, start, end):
        rows = await self._list("/shifts", {"start":start,"end":end,"published":"true","include_deleted":"false"})
        return tuple(Shift(r["id"],r["user"],r["start_time"],r["end_time"]) for r in rows
                     if not r.get("deleted") and not r.get("open") and r.get("published") is not False
                     and all(type(r.get(k)) is int for k in ("id","user","start_time","end_time")) and r["user"]>0)

    async def completed(self, start, end):
        rows = await self._list("/attendance", {"start":start,"end":end,"include_deleted":"false"})
        return tuple(Attendance.from_record(r) for r in rows if not r.get("deleted") and r.get("out_time") is not None)
