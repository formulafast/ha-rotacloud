# v0.8.1 — Status pill actions and leave type labels

In the Today/live Table card, click any attendance Status pill — Due, Late, Here, On break, Leaving or Gone — to open the Sickness confirmation popup. The separate Sickness buttons beside staff names have been removed. The pills retain their existing colours, icons, dimensions and centred alignment, and support Tab plus Enter/Space.

The Status column must be visible to use this action; the Staff column can now be hidden or moved without losing access. Names in the popup still identify the employee. For someone already marked sick who also clocked that day, either their attendance pill or secondary Sickness pill opens an informational popup without a further submission. The Yesterday table keeps its existing behaviour.

Every signed-in HA user can use this feature. Confirming still creates full-day Sickness for the current local date in RotaCloud; staff without clocking move to On Leave, while staff who clocked remain in Today. The existing confirmation, duplicate/uncertain-write guards and backend permissions are unchanged. Opening/cancelling the popup performs no API request. No new polling, timer or API endpoint is added.

## On Leave category pills

The On Leave table now shows the leave type name supplied by RotaCloud, such as Holiday, Compassionate, Other, or any custom name exposed by the API. Sickness keeps its amber medical-cross pill; other leave types use the existing leave pill style. If the type is missing, unknown or unavailable, the pill reads On Leave. No leave notes, messages or payment information are published.

An employee with multiple types that day has a separate pill for each distinct type, while their row/count remains one employee. Exact times and All Day labels are retained. Status sorting uses the displayed leave names. Availability remains unchanged.

This reuses the existing bulk `/leave_types` lookup, cached for 24 hours and requested only when leave exists or Sickness is submitted. No new endpoint, per-person lookup or polling interval is added. Names update through the usual cached planning refresh. A failed type lookup does not hide approved leave.

## Install

1. Merge this PR, then publish **v0.8.1** from main.
2. Install v0.8.1 from Marketplace/HACS. Enable pre-releases only if the release is marked pre-release.
3. Restart HA once to load the new packaged version and resource cache keys, then reload the browser. UI-managed resources update automatically; do not add new JavaScript resource entries. YAML-managed resource URLs should both use `?v=0.8.1`.
4. Click a Today Status pill and check the employee/date in the popup. Cancel if checking the UI only; confirming writes actual leave to RotaCloud.

This release changes the frontend and backend planning projection. The Python version constant/manifest and resource cache keys identify the release consistently. Existing card configurations and Sections layouts remain supported.

## Verification and rollback

64 offline tests, 48 isolated HA 2026.12.4 tests and 32 browser tests pass locally. Browser checks cover all six attendance statuses, keyboard activation, cancel/confirm, single submissions, uncertain outcomes, existing sickness, hidden/reordered columns and the absence of name buttons. Additional tests cover named/unknown/multiple leave types, daily cache expiry, permission failure, safely rendered labels, unchanged availability and preservation of other staff leave names after a Sickness write. The full backend suite runs in CI for both supported HA test versions. Development uses fictional records and makes no live HA or RotaCloud changes.

To roll back, reinstall v0.8.0, restart HA and reload the browser. The separate name buttons return; saved RotaCloud leave is unchanged.

Reference: [Home Assistant documentation](https://www.home-assistant.io/docs/).
