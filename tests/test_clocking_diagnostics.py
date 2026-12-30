"""Fictional HTTP rejections; never issue real clocking requests."""
import asyncio
import json
import unittest
from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock

from custom_components.rotacloud_attendance.api import ApiError, Client, Employee
from custom_components.rotacloud_attendance.model import Attendance
from custom_components.rotacloud_attendance.terminal import Terminal, TerminalError


def transport(payload, status=422, raw=None, failure=None):
    data = raw if raw is not None else json.dumps(payload).encode()
    async def readexactly(limit):
        if failure:
            raise failure
        if len(data) < limit:
            raise asyncio.IncompleteReadError(data, limit)
        return data[:limit]
    response = SimpleNamespace(status=status, headers={},
                               content=SimpleNamespace(readexactly=AsyncMock(side_effect=readexactly)))
    session = MagicMock()
    session.request.return_value.__aenter__ = AsyncMock(return_value=response)
    session.request.return_value.__aexit__ = AsyncMock(return_value=False)
    return Client(session, 'fictional-api-secret', 7), session, response


class DiagnosticTransportTests(unittest.IsolatedAsyncioTestCase):
    async def test_validation_detail_and_failed_operation_are_preserved(self):
        for method, path, body, operation in [
            ('GET','/terminals/7',None,'terminal check'),
            ('POST','/terminals_active',{'terminal':7,'device':'fictional'},'terminal activation'),
            ('DELETE','/users_clocked_in/1',{'method':'terminal','terminal':7},'clock out'),
            ('POST','/users_clocked_in/1',{'action':'start_break'},'start break'),
            ('POST','/users_clocked_in/1',{'action':'end_break'},'end break'),
            ('POST','/users_clocked_in',{'user':1},'clock in'),
        ]:
            with self.subTest(operation=operation):
                client, session, _ = transport({'error':'A required clocking field is missing.'})
                with self.assertRaises(ApiError) as error:
                    await client._request(method,path,body=body)
                self.assertEqual(error.exception.operation,operation)
                self.assertEqual(error.exception.detail,'A required clocking field is missing.')
                self.assertFalse(error.exception.uncertain)
                self.assertNotIn('required',str(error.exception))
                session.request.assert_called_once()

    async def test_credentials_urls_controls_and_pin_are_redacted_from_ui_detail(self):
        client, _, _ = transport({'error':'Invalid request\nBearer private-bearer api_key=fictional-api-secret PIN: 1234 token="private-token" https://example.invalid/pins/5678'})
        with self.assertRaises(ApiError) as error:
            await client.clock_out(1)
        detail=error.exception.detail
        for secret in ['fictional-api-secret','private-bearer','1234','private-token','5678','https://','\n']:
            self.assertNotIn(secret,detail)
        self.assertIn('[redacted]',detail)

    async def test_pin_lookup_never_reads_or_retains_error_body(self):
        client, _, response = transport({'error':'PIN 1234 not found; fictional-api-secret'})
        with self.assertRaises(ApiError) as error:
            await client.identify('1234')
        response.content.readexactly.assert_not_awaited()
        self.assertIsNone(error.exception.detail)
        self.assertIsNone(error.exception.operation)
        self.assertNotIn('1234',str(error.exception))

    async def test_bad_large_slow_or_missing_json_keeps_definitive_rejection(self):
        cases = [dict(raw=b'<html>Error</html>'),dict(raw=b'x'*4097),dict(raw=b'['*1500+b']'*1500),
                 dict(failure=asyncio.TimeoutError()),dict(payload={'notes':'private notes'}),
                 dict(payload={'error':['private data']}),dict(payload={'error':{'message':'Not allowed.'}})]
        for case in cases:
            with self.subTest(case=case):
                payload=case.pop('payload',{})
                client, session, _ = transport(payload,**case)
                with self.assertRaises(ApiError) as error:
                    await client.clock_out(1)
                self.assertEqual(error.exception.status,422)
                self.assertFalse(error.exception.uncertain)
                self.assertEqual(error.exception.detail,'Not allowed.' if payload.get('error')=={'message':'Not allowed.'} else None)
                session.request.assert_called_once()

    async def test_server_error_remains_uncertain_and_is_not_parsed_or_retried(self):
        client, session, response = transport({'error':'private server details'},status=503)
        with self.assertRaises(ApiError) as error:
            await client.clock_out(1)
        self.assertTrue(error.exception.uncertain)
        self.assertEqual(error.exception.operation,'clock out')
        response.content.readexactly.assert_not_awaited()
        session.request.assert_called_once()

    async def test_diagnostic_text_is_bounded_and_other_response_fields_ignored(self):
        client, _, _ = transport({'error':'x'*500,'request':{'password':'private-password'},'notes':'private-notes'})
        with self.assertRaises(ApiError) as error:
            await client.clock_out(1)
        self.assertEqual(len(error.exception.detail),300)
        self.assertNotIn('private',error.exception.detail)


class DiagnosticTerminalTests(unittest.IsolatedAsyncioTestCase):
    async def test_activation_rejection_never_sends_clock_out_or_logs_remote_detail(self):
        client=AsyncMock()
        client.identify.return_value=Employee(1,'Alex','Example')
        client.clocked_in.return_value=[Attendance(1,100,None,())]
        client.prepare_terminal.side_effect=ApiError(422,operation='terminal activation',detail='Missing terminal location.')
        terminal=Terminal(client,lambda *_:True,lambda *_:(),AsyncMock(),wall=lambda:300)
        person=await terminal.identify('fictional-device','1234')
        with self.assertLogs('custom_components.rotacloud_attendance.terminal',level='WARNING') as logs:
            with self.assertRaisesRegex(TerminalError,'terminal activation.*422.*Missing terminal location.*No attendance action was sent'):
                await terminal.act('fictional-device',person['session'],'clock_out', location={"lat":51.0,"lng":-1.0,"accuracy":10,"timestamp":300})
        client.clock_out.assert_not_awaited()
        client.prepare_terminal.assert_awaited_once()
        self.assertIn('terminal activation',str(logs.output))
        for private in ['1234','Alex','fictional-device','Missing terminal location']:
            self.assertNotIn(private,str(logs.output))
        with self.assertRaises(TerminalError):
            await terminal.act('fictional-device',person['session'],'clock_out', location={"lat":51.0,"lng":-1.0,"accuracy":10,"timestamp":300})
        client.clock_out.assert_not_awaited()

    async def test_clock_out_rejection_is_distinct_from_terminal_setup(self):
        client=AsyncMock()
        client.identify.return_value=Employee(1,'Alex','Example')
        client.clocked_in.return_value=[Attendance(1,100,None,())]
        client.clock_out.side_effect=ApiError(422,detail='Attendance record is locked.')
        changed=AsyncMock()
        terminal=Terminal(client,lambda *_:True,lambda *_:(),changed,wall=lambda:300)
        person=await terminal.identify('device','1234')
        with self.assertLogs('custom_components.rotacloud_attendance.terminal',level='WARNING'):
            with self.assertRaises(TerminalError) as error:
                await terminal.act('device',person['session'],'clock_out', location={"lat":51.0,"lng":-1.0,"accuracy":10,"timestamp":300})
        self.assertIn('clock out (HTTP 422)',str(error.exception))
        self.assertIn('Attendance record is locked.',str(error.exception))
        self.assertNotIn('terminal ID',str(error.exception))
        self.assertNotIn('No attendance action was sent',str(error.exception))
        client.clock_out.assert_awaited_once()
        changed.assert_not_awaited()
