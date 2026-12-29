# v0.8.1 — Sickness options from the Status pill

In the Today/live Table card, click any attendance Status pill — Due, Late, Here, On break, Leaving or Gone — to open the Sickness confirmation popup. The separate Sickness buttons beside staff names have been removed. The pills retain their existing colours, icons, dimensions and centred alignment, and support Tab plus Enter/Space.

The Status column must be visible to use this action; the Staff column can now be hidden or moved without losing access. Names in the popup still identify the employee. For someone already marked sick who also clocked that day, either their attendance pill or secondary Sickness pill opens an informational popup without a further submission. Leave/Availability and Yesterday tables keep their existing behaviour.

Every signed-in HA user can use this feature. Confirming still creates full-day Sickness for the current local date in RotaCloud; staff without clocking move to On Leave, while staff who clocked remain in Today. The existing confirmation, duplicate/uncertain-write guards and backend permissions are unchanged. Opening/cancelling the popup performs no API request. No new polling, timer or API endpoint is added.

## Install

1. Merge this PR, then publish **v0.8.1** from main.
2. Install v0.8.1 from Marketplace/HACS. Enable pre-releases only if the release is marked pre-release.
3. Restart HA once to load the new packaged version and resource cache keys, then reload the browser. UI-managed resources update automatically; do not add new JavaScript resource entries. YAML-managed resource URLs should both use `?v=0.8.1`.
4. Click a Today Status pill and check the employee/date in the popup. Cancel if checking the UI only; confirming writes actual leave to RotaCloud.

The functional change is in the frontend; the Python version constant/manifest are also bumped so HA and resource cache keys identify this release correctly. Existing card configurations and Sections layouts remain supported.

## Verification and rollback

60 offline tests and 31 browser tests pass locally. Browser checks cover all six attendance statuses, keyboard activation, cancel/confirm, single submissions, uncertain outcomes, existing sickness, hidden/reordered columns and the absence of name buttons. Existing backend and offline checks remain in CI for both supported HA test versions. Development uses fictional records and makes no live HA or RotaCloud changes.

To roll back, reinstall v0.8.0, restart HA and reload the browser. The separate name buttons return; saved RotaCloud leave is unchanged.

Reference: [Home Assistant documentation](https://www.home-assistant.io/docs/).
