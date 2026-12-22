# tinkerglass desktop (Electrobun)

A tray app: the CLI and the web app in one. It starts with only a tray icon (no window, no Dock icon); the tray menu
shows `tg status` (goggles connected, tinkerglass version and whether it runs, mods, battery; refreshed every 30 s while
the web app is closed, and by "Refresh status"), opens the web app, and quits. One Bun process holds all of it: the
CLI's code (host/cli, bundled from the sources by Electrobun, no copy of it) runs `tg status` in-process and the site is
served from `Resources/app/site` on the fixed `http://127.0.0.1:5199`, which the web app opens in a bundled Chromium (CEF)
window. `TG_OPEN=1` opens it at start. The CLI's `main` writes its output through one global: one command at a time.

In the window the web app has no header or footer and uses the whole width (the preload sets `window.tgDesktop` and
`data-desktop` on `<html>`; `isDesktop()` in `host/web/src/lib/site.ts`, rules in `app.css`) and connects to the goggles at
once. The application menu (`app.ts`) has their places: Go (App, Mods, About), View (Theme, Developer Tools) and Help (website,
GitHub, issues, Discord), beside Edit, Window and Quit. A choice reaches the page as a `tg-desktop` event, so the page changes
without a reload, which would drop the connection.

The window's **App** tab (after Mods; only in this window) has the app's own settings: whether the window
opens at start, the `tg` command for the user's shell, and the updater. They go over Electrobun's RPC: `src/view/preload.ts`
(bundled as the window's preload, `build.views`) puts the webview side at `window.tgDesktop` (`DesktopBridge` in
`host/core/src/desktop.ts`), `app.ts` answers, and tells the page back (menu navigation, update progress). The page is the
site on `http://127.0.0.1:5199`, so any page in the window could call the bridge: the window only ever shows that site.
- Settings are `settings-<channel>.json` in the user's config folder (`Utils.paths.config/org.tinkerglass.desktop`).
- `tg` (`src/bun/cli-helper.ts`, tested in `test/`): Linux and macOS link `~/.local/bin/tg` to `Resources/app/tg` and show the
  `PATH` line when a login shell lacks that folder; Windows writes `%LOCALAPPDATA%\Programs\tinkerglass\bin\tg.cmd` and adds
  the folder to the user's PATH. A `tg` that is not this app's is never replaced; a link to a moved app offers a repair.
- Updates: Electrobun's updater reads `<release.baseUrl>/<channel>-<os>-<arch>-update.json` (the latest GitHub release;
  `desktop.yml` attaches those files and the archives they name) and restarts into the new version. The app looks every
  5 minutes and shows a notification with both versions when it finds one (once per version; a click opens the App tab). The
  tinkerglass menu has Check for Updates…, the Help menu the release page of the running version.

Checked on macOS arm64 (dev build): the RPC both ways, the settings, opening at start, the `tg` link made and removed, the menu
navigation, the update check (dev build: no update). Not run: Windows and Linux (`tg.cmd` and the PATH change, the login shell
lookup), a download and install of a real update (no release carries the update files yet).

Icons are rendered from `docs/images/mark.svg` by `node scripts/icons.mjs` (needs inkscape; the outputs, `icon.iconset`,
`icon.png`, `icon-win.png` and `assets/tray.png`, are committed): the app icon is the mark on rounded corners, the tray icon a template image.

## WebUSB in CEF

CEF has the WebUSB API but no device chooser: `requestDevice()` rejects after about 1 ms with "No device selected".
Cause (Chromium source): `ChromeUsbDelegate::RunChooser` ends in `chrome::ShowDeviceChooserDialog`, a bubble anchored
to a `Browser` window; `FindBrowserWithTab` finds none for Electrobun's Alloy-style, native-parent browsers, so the
chooser is dropped. CEF's permission handler has no USB type, and the DevTools `DeviceAccess` domain sees no prompt.

Everything else of the native WebUSB works, once the profile holds a grant: `getDevices()` returns the goggles, and
open, configuration, claims and transfers are Chromium's. So the app grants up front and only fakes the chooser:

- `seed-usb.js` writes `profile.content_settings.exceptions.usb_chooser_data["http://127.0.0.1:5199,*"]` into CEF's
  `Preferences`, for DJI's default identity (`2ca3:0020`, serial `987654321ABCDEF`) and the DJI devices on the bus (a grant
  matches vendor, product and serial exactly). **A grant needs a CEF restart to take effect**: Chromium reads the profile
  once at start and rewrites it at exit, so a file written while it runs is ignored and then overwritten. So at start the
  main process checks the profile on disk; if a grant is missing it starts `seed-usb.js` as a detached helper and quits,
  the helper waits for it to exit, writes the grants and starts the app again (`TG_SEEDED=1` stops a loop). That happens on
  the first start and when goggles with a new serial are plugged in at start; every other start has the grants already.
  Plain JavaScript and Electrobun's own path (`<base>/<identifier>/<channel>/CEF`), so the same on every platform.
- `src/view/usb-shim.js` (part of the window's preload) replaces `requestDevice()` with a modal listing the granted devices that
  match the filters; nothing else of `navigator.usb` is touched.
- Goggles with a serial the seed doesn't know (not plugged in at start, not DJI's default) need an app restart.
- No service worker runs (the proxy answers 404 for it): it would serve the page from its cache, and the preload is
  injected only into pages from the network.

Platforms. Checked: macOS arm64 (Chromium 156, dev build): fresh profile, restart cycle, Connect in the app through the
modal. Written from Electrobun's source, not run: the profile paths (`~/.cache/…` on Linux, `%LOCALAPPDATA%\…` on Windows),
`launcher.exe` as the restart target, a detached helper surviving the app's exit on Windows (a job object could take it
down), `koffi` (the Windows WinUSB link of `tg`) under the bundle's bun. Elsewhere: on Windows a grant can only match a
serial Chromium reads, and `usb` (libusb) reads serials only from devices with a WinUSB/libusbK driver, so there the
default identity does the work; Chromium and `tg` need the same driver (Zadig) or udev rule as in a browser. The
installed (self-extracting) app is unchecked, too.

## Building and running

One command from the repository root (`pnpm install` first); it needs no `hutch` or other tools, `npx` fetches the Electrobun
release that `hutch.config.ts` pins:

```sh
pnpm tg dev desktop                 # the site with its device bundles, then the app: build/dev-<os>-<arch>/ (the app only)
pnpm tg dev desktop --env=stable    # the installer and update files in artifacts/ (dmg, tar.gz or zip; .tar.zst, *-update.json)
pnpm tg dev desktop --dev           # the app in Electrobun's dev mode, its window showing the web app's Vite dev server
pnpm tg dev desktop --dev --watch   # ... and the app rebuilt and restarted when its own sources change
```

The device bundles come from the NDK (`--platform`), `--bundle=<zips>` or, without an NDK, the CI bundle of this commit, as
for `tg web`; `--no-site` reuses `host/web/build` (CI does: the site is an artifact of the run). Electrobun's `preBuild` step
runs `prepare.mjs` before every build, so `electrobun build` and `dev` work on their own once the site exists: it makes
`payload/` (package.json, the site, `usb` and `koffi`). The dev mode (`TG_DEV_URL`) takes the window's page from Vite on
`http://127.0.0.1:5173`: hot reload of the web app, an origin of its own whose goggles grant `tg` writes before it starts, and
only the device bundles in the payload (the CLI in the app reads them there). Ctrl-C stops the app and the server.

The launcher always starts the tray app: it passes its arguments on, but the app code runs in a Worker that doesn't see
them, and the native core (CEF, which handles `--version` itself) starts on the main thread regardless. So the CLI is
`Resources/app/tg`, not the launcher: a shell script that runs `Resources/app/bun/index.js` on the bundle's own Bun in the
caller's working directory (`sh <path>` if the copy lost its executable bit). `src/bun/index.ts` picks by thread: the
main thread (Bun run directly) is `host/cli/src/main.ts`, the launcher's Worker is the tray app (`app.ts`). No display, no
CEF libraries and no `LD_PRELOAD` (the launcher's) are needed. `TG_PACKAGED` is defined for the bundle, so `host/cli` is the
installed package there: its root, `Resources/app`, holds `package.json`, `site` and `node_modules` (`usb`, `koffi`).
Bun has no `module.registerHooks`, so the tools of external mods don't run there.
