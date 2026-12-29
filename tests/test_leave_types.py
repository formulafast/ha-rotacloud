"""Leave category labels use the existing daily bulk lookup."""
import unittest
from types import SimpleNamespace
from unittest.mock import AsyncMock, patch

from custom_components.rotacloud_attendance.api import ApiError
from custom_components.rotacloud_attendance.planning import leave_windows
from custom_components.rotacloud_attendance.roster import RosterClient

DAY = '2026-12-29'


def record(type_id, user=1):
    return {'user':user,'type':type_id,'status':'approved','dates':[{'date':DAY,'days':1}],
            'admin_message':'private notes never published'}


class LeaveTypeTests(unittest.TestCase):
    def test_distinct_types_survive_for_same_employee_and_times(self):
        windows = leave_windows([record(1),record(2),record(99),record(1)], DAY, 3,
                                {1:'Holiday',2:'Compassionate',3:'Sickness'})
        self.assertEqual([w.leave_name for w in windows], ['Holiday','Compassionate',None])
        self.assertTrue(all(w.label == 'All Day' for w in windows))
        self.assertNotIn('private',str(windows))

    def test_missing_invalid_type_and_unavailable_names_fall_back(self):
        windows = leave_windows([record(None),record(True),record(3)],DAY,3,{1:'Holiday'})
        self.assertTrue(all(w.leave_name is None for w in windows))
        self.assertTrue(any(w.leave_type == 'sickness' for w in windows))
        self.assertFalse(any(w.leave_name == 'Holiday' for w in windows))


class LeaveTypeCacheTests(unittest.IsolatedAsyncioTestCase):
    async def test_names_and_sickness_share_one_lookup_with_expiry(self):
        names=[{'id':1,'name':'Holiday'}, {'id':2,'name':' Compassionate '},
               {'id':3,'name':'Sickness'}, {'id':4,'name':'Other'},
               {'id':5,'name':'Custom Venue Leave'}, {'id':6,'name':''},
               {'id':True,'name':'Invalid'}, {'id':7,'name':'Removed','deleted':True}]
        async def request(method,path,**kwargs):
            return {'/leave':[record(1),record(2),record(3),record(4),record(5)],
                    '/availability':[], '/leave_types':names}[path], {}
        client=SimpleNamespace(_request=AsyncMock(side_effect=request))
        roster=RosterClient(client)
        with patch('custom_components.rotacloud_attendance.roster.time.monotonic',return_value=100):
            first=await roster.planning(DAY)
            self.assertEqual(await roster.sickness_type(),3)
            await roster.planning(DAY)
        self.assertEqual([w.leave_name for w in first],['Holiday','Compassionate','Sickness','Other','Custom Venue Leave'])
        self.assertEqual(sum(c.args[1]=='/leave_types' for c in client._request.await_args_list),1)
        names[0]['name']='Annual Holiday'
        with patch('custom_components.rotacloud_attendance.roster.time.monotonic',return_value=86501):
            changed=await roster.planning(DAY)
        self.assertEqual(changed[0].leave_name,'Annual Holiday')
        self.assertEqual(sum(c.args[1]=='/leave_types' for c in client._request.await_args_list),2)

    async def test_denied_type_lookup_does_not_hide_approved_leave(self):
        async def request(method,path,**kwargs):
            if path=='/leave_types':
                raise ApiError(403)
            return ([record(1)] if path=='/leave' else []),{}
        roster=RosterClient(SimpleNamespace(_request=AsyncMock(side_effect=request)))
        windows=await roster.planning(DAY)
        self.assertEqual(len(windows),1)
        self.assertIsNone(windows[0].leave_name)
        self.assertEqual(windows[0].label,'All Day')
