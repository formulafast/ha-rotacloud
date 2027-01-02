# v0.8.4 — Optional GPS and versioned HA updates

**After installing, restart HA, reload the terminal browser, and explicitly select the v0.8.4 release rather than main when updating through Marketplace.** To use the terminal on internal HTTP after disabling GPS in RotaCloud, open the integration's Configure modal and untick **Require device location for terminal actions**. Save, then enter the employee PIN again.

## Terminal location is configurable

- Add the location checkbox to initial setup and integration options, with a description explaining its relationship to RotaCloud's GPS policy.
- Default it to enabled for existing and new installations, preserving v0.8.3's behaviour until an administrator explicitly changes it.
- When disabled, all four terminal actions skip browser geolocation, secure-context/location permission checks, freshness validation and location confirmation. Neither terminal activation nor attendance requests include device coordinates. Internal HTTP can be used without a location prompt.
- When enabled, retain fresh device positioning, HTTPS requirements, bounded location lookup, cancellation and location confirmation.
- The backend decides whether GPS is needed. Browser requests cannot disable the configured requirement. A configuration reload invalidates old PIN sessions.

This option does not read or change RotaCloud's GPS policy automatically. Turn it off only after changing that policy in RotaCloud. RotaCloud can still reject an action under any remaining restrictions; the integration shows that rejection without automatically retrying or fabricating a position. Terminal ID, activation opt-in, photo policy, staff PIN checks, signed-in user access, one-use sessions and attendance safeguards remain in place.

No new polling, background tracking or periodic API calls. GPS-disabled terminal activation needs no coordinate update, and an already-active terminal is not re-launched just to obtain a position. Correct obsolete configuration labels that still said terminal clocking was administrator-only.

## Proper Marketplace versions

Publish this update as a **regular GitHub release**, not a pre-release, with exact tag **v0.8.4** and title **v0.8.4 — Optional GPS and versioned HA updates**. The manifest, runtime version and shared-card import keys are all 0.8.4. The included manual **Prepare versioned release draft** workflow derives the tag from main, pins its commit, checks consistency, includes these notes and defaults to a regular-release draft. It never publishes automatically or changes existing releases/tags.

HA's Installed version/Latest version fields display the selected release tag, not its descriptive title. Previous releases were all pre-releases and a branch installation/fallback showed a commit hash. Installing **v0.8.4 explicitly** moves the installed-version field onto the tag; refreshing metadata alone does not relabel a branch installation. Marketplace may take time to discover the release. See [the investigation and version-selection instructions](marketplace-release-versions.md).

## Installation

1. Merge the update PR into main after checks pass.
2. Publish v0.8.4 from main as a regular release using the title above and these notes, or review and publish the draft created by the new workflow. Do not reuse or rename an old tag.
3. In HA Marketplace, open RotaCloud Attendance's update/download dialog and select **v0.8.4**, not main or a commit. Pre-release updates are not required for this version.
4. Restart HA, then reload each terminal browser. UI-managed card resources are updated automatically. If resources are YAML-managed, change both existing module URLs to `?v=0.8.4`; do not add duplicate entries.
5. Settings → Devices & services → RotaCloud Attendance → Configure: untick **Require device location for terminal actions** only if GPS is disabled in RotaCloud, then save. This reloads the integration; enter the PIN again.
6. Use the next genuine employee action to verify the terminal. If a rejection remains, keep the complete message and check RotaCloud before repeating an uncertain action. No dummy attendance is needed.

Existing staff cards, leave displays, filters and Sections layouts are retained. No HA installation, restart, RotaCloud policy change or live attendance mutation is performed during development.

Rollback: reinstall v0.8.3, restart HA and reload the browser. That version always requires device location, so internal HTTP terminal actions return the previous HTTPS message. RotaCloud attendance is unaffected by reverting the integration.

References: [Home Assistant documentation](https://www.home-assistant.io/docs/), [Marketplace releases](https://contributors.home-assistant.io/marketplace/guides/releases/), [RotaCloud API](https://rotacloud-api-docs.netlify.app/).
