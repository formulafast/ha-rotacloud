# v0.8.0 — staff terminal access and Sickness leave

**HA restart required**, then reload the browser. This update changes Python and JavaScript. Existing modular cards and Sections layouts remain valid. UI-managed resources update automatically; no new resource entries are needed.

## Terminal access

Every signed-in Home Assistant user, including non-administrators and read-only HA accounts, can use the PIN terminal. Staff PIN validation, connection-bound sessions, automatic clearing, duplicate-action protection and the integration's Enable HA terminal clocking option remain in force. No anonymous terminal endpoint is introduced. Manual API Refresh remains administrator-only.

## Mark Sickness from Today

In the live/Today Table card, click **Sickness** beside the employee's name and confirm the employee and date. Every signed-in HA user may do this, independently of the terminal clocking option. The Staff column must be visible to show this action.

This creates approved, full-day **Sickness** leave in RotaCloud for the integration's current local date. It discovers the account's named Sickness leave type rather than hard-coding its ID. It does not override RotaCloud's hours/payment defaults or collect medical notes. The API key must allow reading leave types/leave/attendance and creating leave.

- No clocking that day: remove the employee from Today and show them in On Leave with an amber medical-cross Sickness pill and All Day.
- Any current or completed clocking that day: retain their actual attendance status in Today, add a secondary Sickness pill, and also list the leave in On Leave.
- Open clockings from yesterday remain in their existing separate table; no Sickness action is shown there.
- Existing full-day Sickness is recognised without another write. Other approved leave is not overwritten: adjust it in RotaCloud first.
- Rejected writes do not move the employee. If the outcome is uncertain, check RotaCloud before trying again. The backend prevents another submission for that employee/date until a read confirms the original write; the card disables its repeat action too. There is no automatic POST retry.

Sickness status is operational staff information visible in HA entities to signed-in users with entity access. No medical notes are exposed. Existing Recorder exclusions still apply; configure explicit staff-entity exclusions if their state history should not be retained.

## Performance

No new polling loop, helper or scheduled per-employee lookup. Existing attendance polling, six-hour planning cache and shared local minute timer remain. A single bulk leave-types read is cached for 24 hours and occurs only when leave is present or a Sickness action is requested. A confirmed click performs fresh bulk checks of today's leave/current clockings/completed attendance before its one POST; these requests share the existing IO lock with terminal/poll work. Local rendering and keypad digits perform no API reads.

Confirmed leave is published immediately from the response, including if a later planning read fails. The next existing planning refresh reconciles it with RotaCloud. Subsequent successful reads become authoritative, so edits/removal in RotaCloud can be reflected normally.

## Install

1. Merge the PR and publish **v0.8.0** from main (pre-release if retaining the pilot).
2. In Marketplace/HACS, select and install **v0.8.0**. Enable pre-releases only if that release is marked pre-release.
3. Restart HA, then reload the browser. Do not add duplicate JavaScript resources. For YAML-managed resources, use the existing Repair guidance with both URLs set to `?v=0.8.0`.
4. Open an existing terminal as a signed-in non-admin user. In the Today table, verify the Sickness confirmation dialog. Only confirm for a genuine absence: this writes to RotaCloud.

Validation: 60 offline tests, 46 isolated HA 2026.12.4 tests and 30 Chromium tests pass locally, including non-admin clocking, sickness confirmation, completed attendance retention, duplicate/uncertain writes and mobile/Sections layouts. GitHub CI checks both HA 2026.11.3 and 2026.12.4 with a compatible test-only Bluetooth dependency pinned to avoid fixture setup failures. Automated verification uses fictional employees and leave in isolated HA/Chromium tests. No live clocking, live leave changes, HA installation or restart are performed as part of development.

To roll back, install v0.7.0, restart HA and reload the browser. Terminal access returns to administrators only and the Sickness action disappears. Leave already saved in RotaCloud remains there; amend it in RotaCloud if needed.

References: [Home Assistant documentation](https://www.home-assistant.io/docs/), [RotaCloud API reference](https://rotacloud-api-docs.netlify.app/).
