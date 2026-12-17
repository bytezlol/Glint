# Releasing

Glint updates itself from this repository's GitHub releases. There are two ways to ship.

## A new version

For bigger changes, or whenever the version number should go up.

1. Set the new version in `package.json`, `src-tauri/Cargo.toml` and `src-tauri/tauri.conf.json`.
2. Add a section for it to `CHANGELOG.md`.
3. Commit, then tag and push:
   ```bash
   git tag v1.2.0
   git push origin main --tags
   ```

The **Release** workflow builds the installer and publishes it with that changelog section as the notes. Everyone gets an update for the new version.

## An update to the current version

For fixes and small changes, without changing the version number.

1. Push your changes to `main`.
2. On GitHub, open **Actions → Release → Run workflow**.
3. Write what changed, one item per line. Select **Publish this build without a Glint Discord announcement** for a quiet update, then click **Run workflow**.

For quiet updates the release keeps the last announced build in a separate `discord-glint-build` marker. The Glint bot reads the first `glint-build:` value in the notes. The desktop updater reads only the standalone `glint-build` comment. The next normal update removes the Discord marker.

The workflow chooses a build number higher than the published one, then stages all three desktop packages before replacing the current release assets and notes. Glint checks the new build number even when the version stays the same. Use **Settings → About → Check for updates** to check immediately. Automatic checks run at startup and every six hours, then wait until playback and buffering stop before installing a same-version update.
