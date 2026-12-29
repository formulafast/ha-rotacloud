"""Fictional leave only: authenticated UI requests through the real HA socket."""
import asyncio
from datetime import datetime, timezone
from unittest.mock import AsyncMock, patch
from zoneinfo import ZoneInfo

import pytest
from custom_components.rotacloud_attendance.api import ApiError
from custom_components.rotacloud_attendance.const import DOMAIN
from test_websocket import api, setup


def today(hass):
    return datetime.now(ZoneInfo(hass.config.time_zone)).date().isoformat()


def leave(day, leave_type=3):
    return {"id": 101, "user": 1, "type": leave_type, "status": "approved",
            "start_date": day, "end_date": day, "start_am_pm": "am", "end_am_pm": "pm",
            "dates": [{"date": day, "days": 1}]}


async def send(client, entry, day, staff_key="1"):
    await client.send_json_auto_id({"type": DOMAIN+"/sickness", "entry_id": entry.entry_id,
                                    "staff_key": staff_key, "date": day})
    return await client.receive_json()


def writes(api):
    return [call for call in api["calls"] if call[:2] == ("POST", "/leave")]


async def test_any_signed_in_user_can_record_sickness_without_enabling_terminal(hass, hass_ws_client, hass_read_only_access_token, api):
    entry = await setup(hass, enabled=False)
    client = await hass_ws_client(hass, access_token=hass_read_only_access_token)
    day = today(hass)
    result = await send(client, entry, day)
    assert result["success"], result
    assert result["result"]["status"] == "recorded"
    assert writes(api)[0][2] == {"users": [1], "type": 3, "start_date": day,
                                "start_am_pm": "am", "end_date": day, "end_am_pm": "pm"}
    staff = entry.runtime_data.data[1]
    assert staff.sickness and staff.hide_from_today and staff.status == "sickness"
    assert entry.runtime_data.planning_rows("on_leave") == [
        {"staff_key": "1", "name": "Alex Example", "times": ["All Day"], "status": "sickness", "leave_types": ["Sickness"]}]
    await hass.async_block_till_done()
    entity = next(s for s in hass.states.async_all("sensor") if s.attributes.get("rotacloud_kind") == "staff")
    assert entity.attributes["sickness"] and entity.attributes["hide_from_today"]
    # Concurrent/repeated requests cannot submit a second POST.
    results = await asyncio.gather(entry.runtime_data.async_mark_sickness("1", day),
                                   entry.runtime_data.async_mark_sickness("1", day))
    assert all(r["status"] == "already_recorded" for r in results)
    assert len(writes(api)) == 1
    assert sum(c[1] == "/leave_types" for c in api["calls"]) == 1


@pytest.mark.parametrize("clocked_out", [False, True])
async def test_sickness_preserves_any_clocking_today(hass, hass_ws_client, api, clocked_out):
    entry = await setup(hass)
    # Fresh preflight finds clocking that the previously displayed snapshot missed.
    record = {"user": 1, "in_time": api["now"]-60, "shift": 7}
    if clocked_out:
        record["out_time"] = api["now"]-10
        api["completed"] = [record]
    else:
        api["active"] = [record]
    client = await hass_ws_client(hass)
    assert (await send(client, entry, today(hass)))["success"]
    staff = entry.runtime_data.data[1]
    assert staff.sickness and not staff.hide_from_today
    assert staff.status == ("gone" if clocked_out else "here")


async def test_existing_sickness_and_other_leave_do_not_create_duplicates(hass, hass_ws_client, api):
    day = today(hass)
    api["leave"] = [leave(day)]
    entry = await setup(hass)
    client = await hass_ws_client(hass)
    result = await send(client, entry, day)
    assert result["result"]["status"] == "already_recorded"
    assert not writes(api)
    entry.runtime_data._sickness_receipts.clear()
    api["leave"] = [leave(day, 2)]
    result = await send(client, entry, day)
    assert "already recorded" in result["error"]["message"]
    assert not writes(api)


@pytest.mark.parametrize("error", [ApiError(403), ApiError(None, uncertain=True), ApiError(500, uncertain=True)])
async def test_rejection_or_uncertain_write_never_moves_staff_or_retries(hass, hass_ws_client, api, error):
    entry = await setup(hass)
    client = await hass_ws_client(hass)
    api["leave_error"] = error
    result = await send(client, entry, today(hass))
    assert not result["success"]
    assert not entry.runtime_data.data[1].sickness
    assert not entry.runtime_data.planning_rows("on_leave")
    assert len(writes(api)) == 1
    if error.uncertain:
        assert "Outcome unknown" in result["error"]["message"]
        result = await send(client, entry, today(hass))
        assert "Outcome unknown" in result["error"]["message"]
        assert len(writes(api)) == 1
        # A later authoritative GET can confirm the original write without POST.
        api["leave"] = [leave(today(hass))]
        assert (await send(client, entry, today(hass)))["success"]
        assert len(writes(api)) == 1
    else:
        assert "HTTP 403" in result["error"]["message"]


@pytest.mark.parametrize("response", [None, [], [{}], [{"id": 1, "user": 99}]])
async def test_malformed_write_response_requires_reconciliation(hass, hass_ws_client, api, response):
    entry = await setup(hass)
    client = await hass_ws_client(hass)
    api["leave_response"] = response
    for _ in range(2):
        result = await send(client, entry, today(hass))
        assert "Outcome unknown" in result["error"]["message"]
    assert len(writes(api)) == 1


async def test_bad_employee_stale_date_and_yesterday_are_rejected(hass, hass_ws_client, api):
    entry = await setup(hass)
    client = await hass_ws_client(hass)
    api["calls"].clear()
    for day, uid in [(today(hass), "99"), ("2000-01-01", "1"), (today(hass), "-1")]:
        assert not (await send(client, entry, day, uid))["success"]
    assert not api["calls"]
    api["active"] = [{"user": 1, "in_time": entry.runtime_data.day-60}]
    await entry.runtime_data.async_refresh()
    api["calls"].clear()
    assert not (await send(client, entry, today(hass)))["success"]
    assert not api["calls"]


async def test_midnight_during_preflight_blocks_write(hass, hass_ws_client, api, freezer):
    entry = await setup(hass)
    client = await hass_ws_client(hass)
    day = today(hass)
    original = entry.runtime_data.roster.completed
    async def crossed(*args):
        result = await original(*args)
        freezer.tick(86400)
        return result
    with patch.object(entry.runtime_data.roster, "completed", side_effect=crossed):
        result = await send(client, entry, day)
    assert "day has changed" in result["error"]["message"]
    assert not writes(api)


async def test_confirmed_leave_survives_planning_failure_and_listener_failure(hass, hass_ws_client, api):
    entry = await setup(hass)
    client = await hass_ws_client(hass)
    coordinator = entry.runtime_data
    with patch.object(coordinator, "async_set_updated_data", side_effect=RuntimeError("listener")):
        assert (await send(client, entry, today(hass)))["success"]
    with patch.object(coordinator.roster, "planning", new=AsyncMock(side_effect=ApiError(403))):
        await coordinator.async_refresh()
    assert coordinator.data[1].sickness and coordinator.data[1].hide_from_today
    assert coordinator.planning_rows("on_leave")[0]["status"] == "sickness"
    assert len(writes(api)) == 1


async def test_leave_names_reach_rows_and_keep_one_employee_count(hass, api):
    day = today(hass)
    api['leave'] = [leave(day, 1), leave(day, 2), leave(day, 4), leave(day, 3), leave(day, 99)]
    original = api['mock'].side_effect
    async def request(method, path, **kwargs):
        if path == '/leave_types':
            api['calls'].append((method,path,None))
            return [{'id':1,'name':'Holiday'}, {'id':2,'name':'Compassionate'},
                    {'id':3,'name':'Sickness'}, {'id':4,'name':'Other'}], {}
        return await original(method,path,**kwargs)
    api['mock'].side_effect = request
    entry = await setup(hass)
    coordinator = entry.runtime_data
    rows = coordinator.planning_rows('on_leave')
    assert len(rows) == 1
    assert rows[0]['leave_types'] == ['Compassionate','Holiday','On Leave','Other','Sickness']
    assert rows[0]['times'] == ['All Day']
    assert rows[0]['status'] == 'sickness'
    sensor = next(s for s in hass.states.async_all('sensor') if s.attributes.get('rotacloud_status') == 'on_leave')
    assert sensor.state == '1'
    assert sensor.attributes['rows'][0]['leave_types'] == rows[0]['leave_types']
    api['calls'].clear()
    await coordinator.async_refresh()
    assert [c[1] for c in api['calls']] == ['/users_clocked_in']


async def test_sickness_publication_preserves_other_leave_names(hass, api):
    day = today(hass)
    api['users'] = [{'id':1,'first_name':'Alex'}, {'id':2,'first_name':'Morgan'}]
    api['leave'] = [{**leave(day,1), 'user':2}]
    original = api['mock'].side_effect
    async def request(method,path,**kwargs):
        if path == '/leave_types':
            return [{'id':1,'name':'Holiday'}, {'id':3,'name':'Sickness'}], {}
        return await original(method,path,**kwargs)
    api['mock'].side_effect = request
    entry = await setup(hass)
    assert (await entry.runtime_data.async_mark_sickness('1',day))['status'] == 'recorded'
    rows = {r['staff_key']:r for r in entry.runtime_data.planning_rows('on_leave')}
    assert rows['1']['leave_types'] == ['Sickness']
    assert rows['2']['leave_types'] == ['Holiday']
