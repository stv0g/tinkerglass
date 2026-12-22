import type { ElectrobunConfig } from "electrobun";
import pkg from "../../package.json" with { type: "json" };

// payload/ is made by prepare.mjs: the package.json, the site and the native modules, which land beside bun/ (the CLI's
// root as an installed package: host/cli/src/registry.ts). The CLI and the app are src/bun/index.ts's one bundle.
export default {
  app: {
    name: "tinkerglass",
    identifier: "org.tinkerglass.desktop",
    version: pkg.version,
  },
  build: {
    mainProcess: "bun",
    bun: {
      entrypoint: "src/bun/index.ts",
      external: ["usb", "koffi", "vite", "@sveltejs/vite-plugin-svelte"],
      define: { TG_PACKAGED: "true" },
    },
    // the window's preload (src/view/preload.ts): app.ts reads its bundle from views/preload/index.js
    views: { preload: { entrypoint: "src/view/preload.ts", format: "iife" } },
    copy: {
      "payload/package.json": "package.json",
      "payload/site": "site",
      "payload/node_modules": "node_modules",
      "seed-usb.js": "seed-usb.js",
      "tg.sh": "tg",
      "assets/tray.png": "views/tray/tray.png",
    },
    // WebUSB is Chromium's: the system WebView has none
    mac: { bundleCEF: true, defaultRenderer: "cef", icons: "icon.iconset" },
    linux: { bundleCEF: true, defaultRenderer: "cef", icon: "icon.png" },
    win: { bundleCEF: true, defaultRenderer: "cef", icon: "icon-win.png" },
  },
  // the payload (site, native modules) is made before every build, so `electrobun build` and `dev` need nothing before them
  scripts: { preBuild: "prepare.mjs" },
  // the updater (Settings tab in the app) reads <baseUrl>/<channel>-<os>-<arch>-update.json: desktop.yml attaches those
  // files to a release, so the latest release is the update. No patches: the first release has no predecessor.
  release: { baseUrl: "https://github.com/tinkerglass-org/tinkerglass/releases/latest/download", generatePatch: false },
  // a tray app: closing the web app's window leaves it running
  runtime: { exitOnLastWindowClosed: false },
} satisfies ElectrobunConfig;
