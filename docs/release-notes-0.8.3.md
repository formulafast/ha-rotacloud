# v0.8.3 — device location for terminal clocking

Clocking and break actions now obtain a fresh location from the device displaying the HA Terminal card and submit that position through RotaCloud's documented terminal-launch endpoint before attendance is written. This addresses missing device-location data behind location-related HTTP 422 responses. RotaCloud continues to decide whether a clocking is allowed at the workplace; the geofence is unchanged.

## What changes

- Location is requested only after selecting Clock In, Clock Out, Start Break or End Break, never on PIN entry, dashboard render or a polling interval.
- Request high accuracy and a fresh position, with a 10-second browser timeout and a separate 12-second overall deadline. Cancel, disconnect, account changes and card reconfiguration discard late results.
- Reject missing, invalid or stale positions and stop before attendance if terminal location cannot be confirmed. No venue coordinates, HA server coordinates, borrowed terminal position or fabricated accuracy are used as fallback.
- Keep the configured terminal ID, inactive-terminal activation opt-in and RotaCloud photo requirements. An active terminal with an outdated position is re-launched with the actual reported device position; an already matching active terminal needs no extra write.
- Preserve one-use, connection-bound PIN sessions, duplicate prevention, uncertain-write handling, existing card design and Sections layouts. Server session expiry accommodates the bounded location lookup; the card still clears after 20 seconds idle.

There is no new background tracking, polling or automatic mutation retry. Each action still reads the terminal configuration and current attendance. Updating terminal location adds at most one terminal-launch request for that action.

Device coordinates are held only during the action in the card and integration, excluded from HA entities, sessions and recorder data, and transported in a field covered by HA's WebSocket debug-log redaction. They are sent to RotaCloud, which may retain terminal location and clocking metadata as part of its normal operation. No global logging settings change.

## Install and use

1. Merge this PR and publish **v0.8.3** from **main**. Suggested title: **v0.8.3 — Device location for terminal clocking**. Mark as a pre-release for the initial on-device verification.
2. Install v0.8.3 through Marketplace/HACS, enabling pre-releases if needed.
3. Restart HA and reload the terminal browser. UI-managed resources update automatically. YAML-managed resource URLs should both use `?v=0.8.3`; do not add duplicate resources.
4. Open HA through a valid **HTTPS** address and allow location permission for that page in both browser and operating-system settings. A normal remote HTTP/LAN address cannot use browser geolocation. Localhost follows the browser's secure-context rules.
5. At the venue, use the next genuine staff action to verify the flow. Do not create dummy attendance to test. If RotaCloud rejects it, retain the exact message and use the established RotaCloud terminal. Check the attendance record before assuming success or repeating an uncertain action.

Windows desktop location can be less precise than a phone's GPS. Permission does not guarantee a usable fix within the workplace radius. The integration forwards the real reported accuracy and cannot override a RotaCloud location rejection.

Frontend and backend must be updated together. Older cached cards fail safely with a fresh-location/update instruction. The updated card also detects an older backend before attempting attendance.

## Verification and limits

Automated tests use fictional employees and positions. They cover all four actions, permissions, insecure contexts, stale/invalid positions, unanswered prompts, cancellation, late callbacks, one-use sessions, terminal-location confirmation, retained geofence rejection, no mutation after setup failure, HA WebSocket redaction and regression coverage for the dashboard/cards.

No live terminal activation, location-policy change, staff attendance mutation or HA installation/restart is performed during development. RotaCloud accepting a location update on the configured terminal and the Windows device obtaining sufficiently accurate positioning require verification after installation. A validation rejection is surfaced rather than bypassed.

Rollback: reinstall v0.8.2, restart HA and reload the browser. This removes device-location support and can restore the previous location-related rejection. Existing attendance records and RotaCloud location restrictions are unaffected.

References: [RotaCloud API](https://rotacloud-api-docs.netlify.app/), [browser geolocation requirements](https://developer.mozilla.org/en-US/docs/Web/API/Geolocation/getCurrentPosition), [Home Assistant documentation](https://www.home-assistant.io/docs/).
