# v0.8.2 — clearer terminal rejection diagnostics

This is a diagnostic update for intermittent RotaCloud clocking rejections. It does not claim to fix an unconfirmed validation cause or change existing attendance records.

## What changes

- Errors distinguish the failed operation: terminal check, terminal activation, clock in/out, or start/end break.
- For a documented JSON error response on HTTP 400/404/409/422, show RotaCloud's redacted validation message on the terminal. An unusable/missing response gets a clear fallback.
- A terminal-setup rejection explicitly states that no attendance action was sent.
- Remove the blanket suggestion that every validation error means the terminal ID is wrong.
- Integration warning logs record only the operation and HTTP status, without staff identifiers, PINs, session tokens or remote validation text.

Only the error message is read, not arbitrary response fields. Error-body reads are limited to 4 KiB and one second; display text is limited to 300 characters, with credentials, credential-labelled values, URLs and control characters removed/redacted. PIN lookup error bodies are never read or retained. Remote text is rendered as text, not HTML. If optional diagnostic parsing fails, the original HTTP outcome is preserved.

The integration itself does not log the remote message. If HA WebSocket DEBUG logging is enabled separately, it can record outgoing on-screen responses, as it already can for other terminal responses. No global logging settings are changed.

No new polling, API endpoint, per-person lookup or automatic retry. The successful clocking path is unchanged. Photo policy, configured terminal choice, one-use PIN sessions and uncertain-write protections remain in place. No approval, payroll, leave, terminal activation configuration or staff attendance is changed automatically.

## Install and use

1. Merge this PR and publish tag **v0.8.2** from main.
2. Install v0.8.2 in Marketplace/HACS. Enable pre-releases only if the release is marked pre-release.
3. Restart HA, then reload the browser. UI-managed resources update automatically; no extra JavaScript resource entries are needed. YAML-managed URLs should both use `?v=0.8.2`.
4. If a genuine staff clocking action fails, retain the complete new message (including the failed operation and RotaCloud reason). Do not create dummy clockings to reproduce it. Use the established RotaCloud terminal when needed, and check the attendance record before assuming a clock-out succeeded.

The new detail should identify the actual rejected step on the next occurrence; an exact cause cannot be established retrospectively from older versions' generic 422 messages alone.

## Verification and rollback

Fictional tests cover terminal-check versus activation/action rejections, bounded/malformed/slow error bodies, credential redaction, PIN-body exclusion, unchanged uncertain-write semantics, no extra mutation after activation failure, privacy of integration warning logs, authenticated HA responses, and safe text rendering in the browser. No live clocking tests, attendance changes or HA installation/restart are performed during development.

To roll back, install v0.8.1, restart HA and reload the browser. The previous generic error message returns. Existing RotaCloud attendance records are unaffected.

References: [RotaCloud API](https://rotacloud-api-docs.netlify.app/), [Home Assistant documentation](https://www.home-assistant.io/docs/).
