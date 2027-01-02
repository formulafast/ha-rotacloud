# RotaCloud Attendance for Home Assistant

Unofficial community integration. Version 0.8.4 makes device location optional for clocking and break actions when GPS is disabled in RotaCloud. It retains fresh positioning when enabled and adds a consistent regular-release publishing path for Marketplace version labels. It opens PIN terminal clocking to every signed-in HA user and adds confirmed, full-day Sickness leave by clicking a Status pill in the Today table. On Leave pills show the leave category returned by RotaCloud. It provides visually configurable **Status**, **Table** and **Terminal** cards with Sections layout support. Here includes staff on break and leaving; filters toggle off to show everything. Resources are registered automatically, and tables can exclude staff already scheduled or present. Cached planning, age-band break warnings and opt-in clocking remain available. Attendance viewing remains read-only by default. RotaCloud remains the system of record.

## Features
- Staff attendance status and aggregate counts.
- Scheduled and actual shift times, break information, and gross shift duration.
- Conservative configurable polling, cached roster data, and API rate-limit backoff.
- Optional refresh via a trusted internal HA event. Webhook configuration is separate.
- Optional PIN-based clocking through authenticated WebSocket commands available to every signed-in HA user. No clocking services or HTTP terminal endpoints are registered.
- Packaged `ff-staff-terminal` card for live clocking; the separate `ff-staff-preview` remains a fictional demonstration.

## Installation
Requires Home Assistant 2026.11 or newer. Tested using HA 2026.11.3 with simulated API responses.
1. Back up HA and plan for a restart outside operational hours if needed.
2. Settings > Marketplace > Add from link: https://github.com/formulafast/ha-rotacloud . Connect GitHub if prompted, select Integration if requested, and install the versioned release.
3. Before configuring real credentials, review HA user access and Recorder exclusions. Individual staff entities are not restricted to administrators simply by hiding the dashboard.
4. Add RotaCloud Attendance from Settings > Devices & services. Enter credentials directly in HA, not in GitHub or chat. Choose conservative polling (up to 86400 seconds).
5. Compare actual attendance with RotaCloud before relying on the dashboard.

See [pilot installation](docs/installation-pilot.md) and [0.4.0 terminal setup, limitations and rollback](docs/release-notes-0.4.0.md). Both card resources are packaged and registered/versioned automatically in UI-managed resource mode. YAML-managed resources require the manual URLs shown in Repairs.

For current resource URLs, Dashboard/Terminal changes, break-warning configuration and API usage, see [v0.8.4 upgrade instructions](docs/release-notes-0.8.4.md). Both cards and the integration branding are packaged in the integration.

If Marketplace shows a commit hash instead of a version, see [release version display and the next-update publishing fix](docs/marketplace-release-versions.md).

## Privacy and security
Employee names and attendance are sensitive operational data. Only use the individual sensors in a trusted HA instance with authorised users. The integration excludes selected attributes from Recorder but not the state history itself; configure explicit Recorder exclusions before connecting real data. The live terminal requires a signed-in HA session and a valid employee PIN. Every signed-in HA user can also record full-day Sickness from the Today table after confirmation. Dashboard visibility is not an access control boundary. Keep API keys and PINs private. Clocking stays disabled until explicitly enabled. No production security certification is claimed.

## Tests
Offline: `python -m pip install -r requirements-dev.txt` then `python -m unittest discover -s tests -v`.
Isolated HA: Python 3.14, `python -m pip install pytest-homeassistant==2026.11.3` then `python -c 'import homeassistant; import pytest; raise SystemExit(pytest.main(["-v", "ha_tests"]))'`.
Browser: `npm ci`, `npx playwright install chromium`, then `npm test` (optional `CHROMIUM_PATH` for an existing browser). All responses are fictional. See GitHub Actions for results. Live API compatibility, upstream terminal permissions and operational acceptance remain to be verified.

References: https://www.home-assistant.io/docs/ ; https://www.home-assistant.io/integrations/marketplace/ ; https://rotacloud-api-docs.netlify.app/
