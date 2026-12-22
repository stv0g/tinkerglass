import Electrobun, { ApplicationMenu, BrowserView, BrowserWindow, Tray, Utils, type ApplicationMenuItemConfig } from "electrobun/main";
import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { main } from "../../../cli/src/cli.ts";
import { siteFile } from "../../../cli/src/web.ts";
import type { NavigateRequest } from "../../../core/src/desktop.ts";
import { DISCORD_URL, REPO_URL, SITE_URL } from "../../../web/src/lib/site.ts";
import type { TgRPC } from "../rpc.ts";
import { cliState, installCli, removeCli, type CliEnv } from "./cli-helper.ts";
import { loadSettings, saveSettings } from "./settings.ts";
import { checkUpdate, installUpdate, startUpdates, updateState } from "./updates.ts";

// the app folder the launcher runs in: the site, package.json, node_modules and seed-usb.js beside bun/ (electrobun.config.ts)
const app = resolve("../Resources/app");
// the window's preload, bundled from src/view/preload.ts (build.views in electrobun.config.ts)
const preload = await Bun.file(join(app, "views/preload/index.js")).text();

// CEF's WebUSB needs a grant in its profile, which can only be written while CEF is not running (seed-usb.js): one
// that is missing sends the app through a restart, once; TG_SEEDED stops a loop.
// With TG_DEV_URL (tg dev desktop --dev) the window shows the web app's Vite dev server instead: its own origin, so its own grants.
const ORIGIN = process.env["TG_DEV_URL"] ? new URL(process.env["TG_DEV_URL"]).origin : "http://127.0.0.1:5199";
if (!process.env.TG_SEEDED) {
  const seed = await import(join(app, "seed-usb.js"));
  const resources = resolve("../Resources");
  if (!seed.granted(seed.prefsFile(resources), ORIGIN, await seed.wanted(app))) {
    const launcher = join(dirname(process.execPath), process.platform === "win32" ? "launcher.exe" : "launcher");
    spawn(process.execPath, [join(app, "seed-usb.js"), String(process.pid), launcher, resources, ORIGIN, app], { detached: true, stdio: "ignore" }).unref();
    Utils.quit();
    await new Promise(() => {});
  }
}

// The site is served on the fixed origin the app's settings live in. A service worker would answer the page's navigations
// from its cache, and the preload below is injected only into pages that come from the network: no worker.
if (!process.env["TG_DEV_URL"]) Bun.serve({
  hostname: "127.0.0.1",
  port: Number(new URL(ORIGIN).port),
  fetch(req) {
    const { pathname } = new URL(req.url);
    if (pathname.endsWith("/service-worker.js")) return new Response("no service worker", { status: 404 });
    const found = siteFile(join(app, "site"), pathname);
    if ("status" in found) return new Response(found.status === 404 ? "not found" : undefined, { status: found.status });
    return new Response(Bun.file(found.file), { headers: { "content-type": found.type, "cache-control": "no-store" } });
  },
});

type Page = "app" | "mods" | "about";

// The window's side of the app: what the Settings tab of the web app asks for (core/src/desktop.ts DesktopBridge)
// and what the app tells it (the menu's navigation, the update's progress). One RPC per window.
const cliEnv = (): CliEnv => ({
  platform: process.platform as CliEnv["platform"],
  home: Utils.paths.home,
  localAppData: process.env["LOCALAPPDATA"],
  appDir: app,
  bun: process.execPath,
  shell: process.env["SHELL"] || (process.platform === "darwin" ? "/bin/zsh" : undefined),
});
type Rpc = ReturnType<typeof makeRpc>;
let rpc: Rpc | undefined;
await startUpdates((state) => { try { rpc?.proxy.send.update(state); } catch { /* the window is gone */ } });
// the build channel the launcher read (stable, canary, dev): the settings of one channel are not another's
const channel: string = (() => { try { return JSON.parse(readFileSync(resolve("../Resources/version.json"), "utf8")).channel || "dev"; } catch { return "dev"; } })();
const settingsFile = join(Utils.paths.config, "org.tinkerglass.desktop", `settings-${channel}.json`);
let settings = loadSettings(settingsFile);
function makeRpc() {
  return BrowserView.defineRPC<TgRPC>({
    maxRequestTime: 120_000,   // an update check or install waits for the network
    handlers: {
      requests: {
        getSettings: () => settings,
        setSettings: (patch) => {
          settings = { openOnStart: patch.openOnStart ?? settings.openOnStart };
          saveSettings(settingsFile, settings);
          return settings;
        },
        cliState: () => cliState(cliEnv()),
        installCli: () => installCli(cliEnv()),
        removeCli: () => removeCli(cliEnv()),
        updateState: () => updateState(),
        checkUpdate: () => checkUpdate(),
        installUpdate: () => installUpdate(),
      },
      messages: {},
    },
  });
}
// a window that is gone has no transport any more
function tellPage(message: NavigateRequest) {
  try { rpc?.proxy.send.navigate(message); } catch { /* closed */ }
}

let win: BrowserWindow | undefined;
let opening = false;
async function openWebApp(page: Page = "app", hash = "") {
  if (win) { win.activate(); return; }
  if (opening) return;
  opening = true;
  await statusRun;   // the web app connects at once: the status run holds the goggles' link until it ends
  opening = false;
  if (process.platform === "darwin") Utils.setDockIconVisible(true);
  const r = rpc = makeRpc();
  const w = win = new BrowserWindow({
    title: "tinkerglass",
    url: `${ORIGIN}/${page}/${hash}`,
    renderer: "cef",
    preload,
    rpc: r,
    frame: { width: 1280, height: 800, x: 100, y: 100 },
  });
  w.on("close", () => {
    win = undefined;
    rpc = undefined;
    if (process.platform === "darwin") Utils.setDockIconVisible(false);
    void refresh();
  });
}

function goTo(page: Page) {
  if (win) { win.activate(); tellPage({ go: page }); } else void openWebApp(page);
}

const web = (label: string, url: string): ApplicationMenuItemConfig => ({ label, action: `open:${url}` });
ApplicationMenu.setApplicationMenu([
  { label: "tinkerglass", submenu: [
    { label: "About tinkerglass", action: "go:about" },
    { label: "Check for Updates…", action: "update" },
    { type: "separator" },
    ...(process.platform === "darwin" ? [{ role: "hide" }, { role: "hideOthers" }, { role: "showAll" }, { type: "separator" } as const] : []),
    { label: "Quit", action: "quit", accelerator: "CommandOrControl+Q" },
  ] },
  { label: "Edit", submenu: [
    { role: "undo" }, { role: "redo" }, { type: "separator" },
    { role: "cut" }, { role: "copy" }, { role: "paste" }, { role: "selectAll" },
  ] },
  { label: "Go", submenu: [
    { label: "App", action: "go:app", accelerator: "CommandOrControl+1" },
    { label: "Mods", action: "go:mods", accelerator: "CommandOrControl+2" },
    { label: "About", action: "go:about", accelerator: "CommandOrControl+3" },
    { type: "separator" },
    { label: "Reload", action: "reload", accelerator: "CommandOrControl+R" },
  ] },
  { label: "View", submenu: [
    { label: "Theme", submenu: [
      { label: "System", action: "theme:system" },
      { label: "Light", action: "theme:light" },
      { label: "Dark", action: "theme:dark" },
    ] },
    { role: "toggleFullScreen" },
    { type: "separator" },
    { label: "Developer Tools", action: "devtools", accelerator: "CommandOrControl+Alt+I" },
  ] },
  { label: "Window", submenu: [{ role: "minimize" }, { role: "zoom" }, { role: "close" }] },
  { label: "Help", submenu: [
    { label: "Release Notes", action: "release" },
    web("GitHub", REPO_URL),
    web("Project Website", SITE_URL),
    web("Documentation", `${REPO_URL}/tree/main/docs`),
    web("Report a problem", `${REPO_URL}/issues`),
    web("Discord", DISCORD_URL),
  ] },
]);
Electrobun.events.on("application-menu-clicked", (event: unknown) => {
  const { action } = (event as { data: { action: string } }).data;
  const [kind, ...rest] = action.split(":");
  const arg = rest.join(":");
  if (kind === "go") goTo(arg as Page);
  else if (kind === "theme") tellPage({ theme: arg as "system" | "light" | "dark" });
  else if (kind === "open") Utils.openExternal(arg);
  else if (kind === "reload") win?.webview.executeJavascript("location.reload()");
  else if (kind === "devtools") win?.webview.openDevTools();
  else if (kind === "update") void lookForUpdate(true);
  else if (kind === "release") Utils.openExternal(`${REPO_URL}/releases/tag/v${updateState().version}`);
  else if (kind === "quit") Utils.quit();
});

// `tg status` in this process: one run opens the goggles' link, so it is not polled while the web app is open (it holds the goggles)
let status = ["Goggles: checking…"];
function describe(reply: any): string[] {
  const s = reply?.status;
  if (!reply?.ok || !s) return [`Goggles: ${reply?.error ?? "not connected"}`];
  return [
    `Goggles: connected${s.usb?.active ? " (USB)" : ""}`,
    `tinkerglass ${s.version ?? "?"}${s.installed ? (s.session?.running ? " · running" : " · stopped") : " · not installed"}`,
    `${s.mods?.length ?? 0} mods`,
    ...(s.battery ? [`Battery ${s.battery.soc} %${s.battery.charging ? " · charging" : ""}`] : []),
  ];
}

const tray = new Tray({ image: "views://tray/tray.png", template: true, width: 22, height: 22 });
function setMenu() {
  tray.setMenu([
    ...status.map((label) => ({ type: "normal" as const, label, enabled: false })),
    { type: "separator" },
    { type: "normal", label: "Open web app", action: "open" },
    { type: "normal", label: "Refresh status", action: "refresh" },
    { type: "separator" },
    { type: "normal", label: "Quit", action: "quit" },
  ]);
}
// main() keeps its output function in a global: one run at a time, also when one hangs (the next waits for it)
let busy = false;
let statusRun: Promise<unknown> = Promise.resolve();
async function refresh() {
  if (busy) return;
  busy = true;
  let reply: unknown;
  const run = statusRun = main(["status", "--json"], (_, data) => { reply = data; }).finally(() => { busy = false; });
  const done = await Promise.race([run.then(() => true, () => true), Bun.sleep(30_000).then(() => false)]);
  status = [...(done ? describe(reply) : ["Goggles: no answer"]), `Updated ${new Date().toLocaleTimeString()}`];
  setMenu();
  console.log(`status: ${status.join(" | ")}`);
}
setMenu();
tray.on("tray-clicked", (event: unknown) => {
  const { action } = (event as { data: { action: string } }).data;
  if (action === "open") void openWebApp();
  else if (action === "refresh") void refresh();
  else if (action === "quit") Utils.quit();
});
if (process.platform === "darwin") Utils.setDockIconVisible(false);
// Look for an update every UPDATE_MS, and tell about one found (once per version; a check asked for says what it found, too).
const UPDATE_MS = 5 * 60_000;
let told = "";
async function lookForUpdate(asked: boolean) {
  const found = await checkUpdate(!asked);
  if (found.phase === "available" && found.latest && (asked || found.latest !== told)) {
    told = found.latest;
    Utils.showNotification({
      title: "tinkerglass update available",
      body: `Version ${found.latest} is available (this is ${found.version}). Install it in the App tab.`,
      id: "update",
    });
  } else if (asked && found.phase === "current") {
    Utils.showNotification({ title: "tinkerglass is up to date", body: `Version ${found.version}.`, id: "update" });
  } else if (asked && found.phase === "error") {
    Utils.showNotification({ title: "Checking for updates failed", body: found.message ?? "", id: "update" });
  }
}
Utils.onNotificationClick((n) => { if (n.id === "update") void openWebApp("app", "#app"); });
setInterval(() => void lookForUpdate(false), UPDATE_MS);
void lookForUpdate(false);

void refresh();
if (settings.openOnStart || process.env.TG_OPEN) void openWebApp();
setInterval(() => { if (!win) void refresh(); }, 30_000);
