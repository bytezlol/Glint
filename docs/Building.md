# Building Glint

## Requirements

- Windows 10/11 x64
- [Node.js](https://nodejs.org) 22 or newer
- [Rust](https://rustup.rs) (stable)
- [Microsoft C++ Build Tools](https://visualstudio.microsoft.com/visual-cpp-build-tools/) with **Desktop development with C++**, including a **Windows 10/11 SDK**

> No Windows SDK? `scripts/build.ps1` falls back to Rust's GNU toolchain if [MinGW-w64](https://www.mingw-w64.org) is installed.

## Run from source

```bash
npm install
npm run dev
```

`npm run dev` starts the UI dev server (Vite, port 5199) and the app with hot reload: UI changes apply instantly, Rust changes rebuild and restart the app.

`npm run dev:web` runs only the UI in a browser. Streaming and everything else that needs the Rust core is unavailable there, which is handy for working on layout.

## Artist catalog

Run `npm run catalog` with Node.js 24 and set `GLINT_ARTIST_DATA` to a persistent directory for the SQLite database and media. The service listens on loopback port 5336 by default. Override the port with `GLINT_ARTIST_PORT`.

Glint expects the host to forward `/artist-catalog/*` to the catalog service and preserve the request path, authorization, and range headers. The service checks bearer tokens against `/me` at `GLINT_ACCOUNT_API` (defaults to `https://useglint.lol`). That response must include an immutable `id` and an `admin` boolean. For artist sections on public account profiles, `/users/:handle` must resolve to the same account `id`. Set `GLINT_ARTIST_ORIGINS` to comma-separated client origins when serving clients from additional origins.

For local development, set `VITE_GLINT_ACCOUNT_API` and `VITE_GLINT_ARTIST_API` before starting Vite. This uses a separate account store for the preview. Set `GLINT_ACCOUNT_API` on the catalog service to the same test account origin.

## Party server

Run one Glint Server process with the party routes registered. The app uses authenticated POST requests under `/parties/` and the existing `/me/live` event stream. Forward the authorization header and disable proxy buffering for that stream. Parties live in memory and end on server restart. No additional database tables or API keys are needed.

For a local check, point `VITE_GLINT_ACCOUNT_API` at the test server and use two different accounts. Start a song, join partway through, seek, then transfer ownership and change songs from the new host. The server tests run with `node --test test/parties.test.js` in Glint-Server.

## Build the installer

```bash
npm run build
```

The NSIS installer lands in `src-tauri/target/release/bundle/nsis/`.

Or with the helper script, which picks a working toolchain for you:

```powershell
./scripts/build.ps1
```

## Checks

```bash
npm run typecheck                 # TypeScript
cd src-tauri
cargo fmt --check                 # formatting
cargo clippy                      # lints
cargo test                        # unit tests (parsing, matching, ranking)
```

## Scripts

| Script | |
| --- | --- |
| `npm run dev` | the app with hot reload |
| `npm run dev:web` | the UI alone in a browser |
| `npm run build` | the installer |
| `npm run build:ui` | the UI and the YouTube worker bundle only |
| `npm run typecheck` | TypeScript checks |
