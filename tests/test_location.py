"""Device position validation and fail-closed terminal preflight; fictional data."""
import unittest
from unittest.mock import AsyncMock, MagicMock
from custom_components.rotacloud_attendance.location import DeviceLocation
from custom_components.rotacloud_attendance.api import Client, Employee, ApiError
from custom_components.rotacloud_attendance.terminal import Terminal, TerminalError
from custom_components.rotacloud_attendance.model import Attendance

POINT = {'lat':51.0,'lng':-1.0,'accuracy':10,'timestamp':300}

class PositionTests(unittest.TestCase):
    def test_validation_and_age(self):
        for value in (None, {}, {**POINT,'extra':0}, {**POINT,'lat':True}, {**POINT,'lng':181},
                      {**POINT,'accuracy':-1}, {**POINT,'timestamp':239}, {**POINT,'timestamp':306},
                      {**POINT,'lat':float('nan')}, {**POINT,'accuracy':float('inf')}, {**POINT,'lat':10**1000}):
            with self.subTest(value=type(value)), self.assertRaises(ValueError):
                DeviceLocation.from_payload(value,300)
        point=DeviceLocation.from_payload(POINT,300)
        self.assertEqual(point.payload(),{k:v for k,v in POINT.items() if k!='timestamp'})
        self.assertNotIn('51.0',repr(point))
        self.assertTrue(point.matches(point.payload()))
        self.assertFalse(point.matches({'lat':51,'lng':-1,'accuracy':1}))

class LocationPreflightTests(unittest.IsolatedAsyncioTestCase):
    async def test_matching_active_terminal_needs_no_relaunch(self):
        client=Client(MagicMock(),'fictional',7,device_id='fictional-device')
        point=DeviceLocation.from_payload(POINT,300)
        client._request=AsyncMock(return_value=({'id':7,'active':True,'device':'fictional-device','location':point.payload()},{}))
        await client.prepare_terminal('clock_out',point)
        client._request.assert_awaited_once_with('GET','/terminals/7')

    async def test_active_terminal_location_updated_and_confirmed(self):
        client=Client(MagicMock(),'fictional',7,device_id='fictional-device')
        point=DeviceLocation.from_payload(POINT,300)
        client._request=AsyncMock(side_effect=[({'id':7,'active':True,'location':None},{}),({'id':7,'active':True,'location':point.payload()}, {})])
        await client.prepare_terminal('start_break',point)
        client._request.assert_awaited_with('POST','/terminals_active',body={'terminal':7,'device':'fictional-device','location':point.payload()})

    async def test_missing_or_mismatched_confirmation_rejected(self):
        for value in (None,{'lat':52,'lng':-1,'accuracy':10},{'lat':51,'lng':-1,'accuracy':0}):
            client=Client(MagicMock(),'fictional',7)
            client._request=AsyncMock(side_effect=[({'id':7,'active':True},{}),({'id':7,'active':True,'location':value},{})])
            with self.assertRaises(ApiError) as error:
                await client.prepare_terminal('clock_out',DeviceLocation.from_payload(POINT,300))
            self.assertEqual(error.exception.reason,'device_location_unconfirmed')
            self.assertEqual(client._request.await_count,2)

    async def make_terminal(self):
        client=AsyncMock()
        client.identify.return_value=Employee(1,'Alex','Example')
        client.clocked_in.return_value=[]
        client.clock_in.return_value=Attendance(1,300,None,())
        terminal=Terminal(client,lambda *_:True,lambda *_:(),AsyncMock(),wall=lambda:300)
        token=(await terminal.identify('device','1234'))['session']
        return terminal,client,token

    async def test_missing_stale_and_invalid_position_never_reaches_api(self):
        for point in (None,{**POINT,'timestamp':100},{**POINT,'accuracy':True}):
            terminal,client,token=await self.make_terminal()
            with self.assertRaisesRegex(TerminalError,'fresh device location'):
                await terminal.act('device',token,'clock_in',location=point)
            client.prepare_terminal.assert_not_awaited()
            client.clock_in.assert_not_awaited()

    async def test_rejected_or_uncertain_location_prevents_attendance(self):
        for failure in (ApiError(422,detail='Location rejected.'),ApiError(None,uncertain=True),ApiError(400,reason='device_location_unconfirmed')):
            terminal,client,token=await self.make_terminal()
            client.prepare_terminal.side_effect=failure
            with self.assertRaises(TerminalError):
                await terminal.act('device',token,'clock_in',location=POINT)
            client.prepare_terminal.assert_awaited_once()
            client.clock_in.assert_not_awaited()

    async def test_position_expires_during_preflight(self):
        terminal,client,token=await self.make_terminal()
        async def expire(*_, **kwargs): terminal.wall=lambda:361
        client.prepare_terminal.side_effect=expire
        with self.assertRaisesRegex(TerminalError,'location expired'):
            await terminal.act('device',token,'clock_in',location=POINT)
        client.clock_in.assert_not_awaited()

    async def test_geofence_rejection_is_preserved_without_retry(self):
        terminal,client,token=await self.make_terminal()
        client.clock_in.side_effect=ApiError(422,detail='You cannot clock in from your current location.')
        with self.assertRaisesRegex(TerminalError,'current location'):
            await terminal.act('device',token,'clock_in',location=POINT)
        client.clock_in.assert_awaited_once()

class OptionalLocationTests(unittest.IsolatedAsyncioTestCase):
    async def test_no_gps_active_terminal_needs_no_launch_or_location(self):
        client=Client(MagicMock(),'fictional',7)
        client._request=AsyncMock(return_value=({'id':7,'active':True,'location':None},{}))
        await client.prepare_terminal('clock_out', require_location=False)
        client._request.assert_awaited_once_with('GET','/terminals/7')

    async def test_no_gps_activation_omits_coordinates_even_if_supplied(self):
        client=Client(MagicMock(),'fictional',7,activate_terminal=True)
        client._request=AsyncMock(side_effect=[({'id':7,'active':False},{}),({'id':7,'active':True},{})])
        await client.prepare_terminal('start_break',DeviceLocation.from_payload(POINT,300),require_location=False)
        client._request.assert_awaited_with('POST','/terminals_active',body={'terminal':7,'device':'home-assistant'})

    async def test_no_gps_still_preserves_terminal_activation_and_photo_policy(self):
        for terminal, reason in (({'id':7,'active':False},'terminal_inactive'),
                                  ({'id':7,'active':True,'require_photo':True},'photo_required')):
            client=Client(MagicMock(),'fictional',7)
            client._request=AsyncMock(return_value=(terminal,{}))
            with self.assertRaises(ApiError) as error:
                await client.prepare_terminal('clock_out',require_location=False)
            self.assertEqual(error.exception.reason,reason)
            self.assertEqual(client._request.await_count,1)

    async def test_disabled_policy_discards_location_and_returns_capability(self):
        client=AsyncMock()
        client.identify.return_value=Employee(1,'Alex','Example')
        client.clocked_in.return_value=[]
        client.clock_in.return_value=Attendance(1,300,None,())
        terminal=Terminal(client,lambda *_:True,lambda *_:(),AsyncMock(),wall=lambda:300,require_location=False)
        person=await terminal.identify('device','1234')
        self.assertFalse(person['device_location_required'])
        await terminal.act('device',person['session'],'clock_in',location={'invalid':'discarded'})
        client.prepare_terminal.assert_awaited_once_with('clock_in',None,require_location=False)
        client.clock_in.assert_awaited_once()

    async def test_required_policy_is_not_silently_disabled_on_remote_rejection(self):
        client=Client(MagicMock(),'fictional',7)
        client._request=AsyncMock(side_effect=ApiError(422,detail='GPS required.'))
        with self.assertRaises(ApiError):
            await client.prepare_terminal('clock_in',DeviceLocation.from_payload(POINT,300))
        self.assertEqual(client._request.await_count,1)
