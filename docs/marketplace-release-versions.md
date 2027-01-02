# Marketplace release versions: investigation and next-update fix

The screenshot's installed/latest value `0a21324` is the short SHA of the main-branch merge of PR #9. GitHub has a published `v0.8.3` release with the correct descriptive title, but every published release in this repository is marked **pre-release**. No regular release is available.

HA 2026.12.4 Marketplace source confirms that the installed-version field comes from the installed tag, falling back to the installed commit. The latest-version field selects a pre-release only when pre-releases are enabled; otherwise it uses the latest regular release or falls back to the branch commit. The integration's own manifest version does not control these Marketplace fields. The screenshot alone does not confirm whether pre-releases are disabled, release metadata is cached, or the installed version was selected as `main`.

HA displays a release **tag**, such as `v0.8.4`, in the version fields. The descriptive GitHub release title is not a substitute for this tag. Do not patch HA, add a duplicate update entity, rewrite Marketplace storage or relabel a branch installation as a release.

## Prepared fix

`.github/workflows/prepare-release.yml` adds a manual **Prepare versioned release draft** action:

1. Check out main and run the existing runtime/manifest/card-version consistency check.
2. Derive the exact lowercase `vX.Y.Z` tag from manifest.json, pin the target to the checked-out commit and require matching release notes.
3. Generate the title as `vX.Y.Z — Description`.
4. Create a **draft**, with regular release as the default and pre-release as an explicit testing choice. Nothing is published automatically. Existing releases are never edited.

This fix is bundled with **v0.8.4**. The manifest, runtime constant, card import keys/mirror and release notes are updated together. Merge the update after tests and any required genuine-use acceptance of terminal location support. Run the action with a suitable description, review its target/notes and then publish as a **regular release**. Keep testing builds as pre-releases; users testing those must opt in or select the tag explicitly.

Preparing the update does not publish v0.8.4, promote v0.8.3, rename old tags, or change HA. Publish and explicitly install the tagged release to complete the version-display fix.

## One-time switch in HA after the next release

- Allow Marketplace to fetch the new release metadata. Custom repositories can refresh on HA startup and periodically; cached metadata may delay visibility.
- Open the installed repository's update/version picker and explicitly install the new **version tag**, not `main` or a commit. A branch installation will continue to show its installed commit until a tagged release is installed.
- Restart HA for the integration update and reload the terminal browser as documented. No new JavaScript resource entries are required in UI-managed mode.
- Verify Installed version and Latest version show the expected tag, and the release-announcement link opens that release. If still following a branch, select the version tag explicitly again; do not change `.storage` directly.

References: [HA documentation](https://www.home-assistant.io/docs/), [Marketplace release rules](https://contributors.home-assistant.io/marketplace/guides/releases/), [Marketplace update source, HA 2026.12.4](https://github.com/home-assistant/core/blob/2026.12.4/homeassistant/components/marketplace/update.py), [Marketplace repository version selection](https://github.com/home-assistant/core/blob/2026.12.4/homeassistant/components/marketplace/repositories/base.py).
