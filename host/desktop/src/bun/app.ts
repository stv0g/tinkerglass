import Electrobun, { BrowserWindow, Tray, Utils } from "electrobun/main";
import { spawn } from "node:child_process";
import { dirname, join, resolve } from "node:path";
import { main } from "../../../cli/src/cli.ts";
import { siteFile } from "../../../cli/src/web.ts";
import shim from "./usb-shim.js" with { type: "text" };

// the app folder the launcher runs in: the site, package.json, node_modules and seed-usb.js beside bun/ (electrobun.config.ts)
const app = resolve("../Resources/app");

// CEF's WebUSB needs a grant in its profile, which can only be written while CEF is not running (seed-usb.js): one
// that is missing sends the app through a restart, once; TG_SEEDED stops a loop.
const ORIGIN = "http://127.0.0.1:5199";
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
const port = Number(new URL(ORIGIN).port);
Bun.serve({
  hostname: "127.0.0.1",
  port,
  fetch(req) {
    const { pathname } = new URL(req.url);
    if (pathname.endsWith("/service-worker.js")) return new Response("no service worker", { status: 404 });
    const found = siteFile(join(app, "site"), pathname);
    if ("status" in found) return new Response(found.status === 404 ? "not found" : undefined, { status: found.status });
    return new Response(Bun.file(found.file), { headers: { "content-type": found.type, "cache-control": "no-store" } });
  },
});

const url = `http://127.0.0.1:${port}/app/`;

let win: BrowserWindow | undefined;
function openWebApp() {
  if (win) { win.activate(); return; }
  if (process.platform === "darwin") Utils.setDockIconVisible(true);
  const w = win = new BrowserWindow({
    title: "tinkerglass",
    url,
    renderer: "cef",
    preload: shim,
    frame: { width: 1280, height: 800, x: 100, y: 100 },
  });
  w.on("close", () => {
    win = undefined;
    if (process.platform === "darwin") Utils.setDockIconVisible(false);
    void refresh();
  });
}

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
async function refresh() {
  if (busy) return;
  busy = true;
  let reply: unknown;
  const run = main(["status", "--json"], (_, data) => { reply = data; }).finally(() => { busy = false; });
  const done = await Promise.race([run.then(() => true, () => true), Bun.sleep(30_000).then(() => false)]);
  status = [...(done ? describe(reply) : ["Goggles: no answer"]), `Updated ${new Date().toLocaleTimeString()}`];
  setMenu();
  console.log(`status: ${status.join(" | ")}`);
}
setMenu();
tray.on("tray-clicked", (event: unknown) => {
  const { action } = (event as { data: { action: string } }).data;
  if (action === "open") openWebApp();
  else if (action === "refresh") void refresh();
  else if (action === "quit") Utils.quit();
});
if (process.platform === "darwin") Utils.setDockIconVisible(false);
if (process.env.TG_OPEN) openWebApp();   // for development
void refresh();
setInterval(() => { if (!win) void refresh(); }, 30_000);
