// tg dev desktop: the desktop app (host/desktop) in one command. Build: the site with its device bundles, then Electrobun's
// build (whose preBuild step, host/desktop/prepare.mjs, makes the payload): the installer ends up in host/desktop/artifacts.
// --dev: the web app's Vite dev server and the app in Electrobun's dev mode, whose window shows that server.
import { type ChildProcess, execFileSync, spawn } from "node:child_process";
import { pathToFileURL } from "node:url";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { Option } from "commander";
import { buildSite, devServerEnv, launchVite, provideBundles, setProxyEnv, type WebOpts } from "./web.ts";
import { act, csv, dev, type Out, ROOT } from "./registry.ts";

const DESKTOP = join(ROOT, "host/desktop");
const DEV_URL = "http://127.0.0.1:5173";

interface DesktopOpts extends Pick<WebOpts, "bundle" | "platform" | "experimental"> {
  env: "dev" | "canary" | "stable";
  dev?: boolean;
  watch?: boolean;
  site: boolean;
}

/** The Electrobun release the app is built with: hutch.config.ts pins it (npm's `electrobun` fetches the Hutch that goes with it). */
export function electrobunVersion(): string {
  const m = /electrobun:\s*\{\s*version:\s*"([^"]+)"/.exec(readFileSync(join(DESKTOP, "hutch.config.ts"), "utf8"));
  if (!m) throw new Error("no electrobun version in host/desktop/hutch.config.ts");
  return m[1];
}

const npx = process.platform === "win32" ? "npx.cmd" : "npx";
const electrobunArgs = (args: string[]) => ["--yes", `electrobun@${electrobunVersion()}`, ...args];

async function waitFor(url: string, child: ChildProcess, ms = 120_000): Promise<void> {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (child.exitCode !== null) throw new Error("the dev server stopped");
    if (await fetch(url).then((r) => r.ok, () => false)) return;
    await new Promise((r) => setTimeout(r, 300));
  }
  throw new Error(`${url} did not answer within ${ms / 1000} s`);
}

/** The dev server is an origin of its own, and CEF has no device chooser: grant the goggles to it in the dev app's profile now,
 *  so that the app does not restart itself to do it at its first start (which would end this run). Nothing runs from that profile now. */
async function grantDevOrigin(): Promise<void> {
  const seed = await import(pathToFileURL(join(DESKTOP, "seed-usb.js")).href);
  const file = seed.profileFile("org.tinkerglass.desktop", "dev"), grants = await seed.wanted(ROOT);
  if (!seed.granted(file, DEV_URL, grants)) seed.grant(file, DEV_URL, grants);
}

async function runDev(opts: DesktopOpts, out: Out, json: boolean): Promise<number> {
  const env = devServerEnv({ ...process.env });
  setProxyEnv({}, env);
  await provideBundles(opts, false, out, json);
  await grantDevOrigin();
  out(`starting the web app's dev server at ${DEV_URL}…`);
  const vite = launchVite(env, false);
  try {
    await waitFor(`${DEV_URL}/app/`, vite);
    out("starting the app (its window shows the dev server)…");
    const app = spawn(npx, electrobunArgs(["dev", "--env=dev", ...(opts.watch ? ["--watch"] : [])]), {
      cwd: DESKTOP, stdio: "inherit", shell: process.platform === "win32",
      env: { ...process.env, TG_DEV_URL: DEV_URL },
    });
    const stop = () => { app.kill("SIGINT"); };
    process.once("SIGINT", stop);
    process.once("SIGTERM", stop);
    return await new Promise<number>((res) => {
      app.once("error", (e) => { out(`could not start Electrobun: ${e.message}`); res(1); });
      app.once("exit", (code, signal) => res(code ?? (signal === "SIGINT" ? 0 : 1)));
    });
  } finally {
    vite.kill("SIGTERM");
  }
}

dev.command("desktop").description("the desktop app in one command: the site with its device bundles, then the app (installer in host/desktop/artifacts); --dev runs it against the web app's dev server instead")
  .addOption(new Option("--env <channel>", "build channel: its own app name, data folder and update files").choices(["dev", "canary", "stable"]).default("dev"))
  .option("--dev", "run the app in Electrobun's dev mode with the Vite dev server (hot reload of the web app) instead of building an installer")
  .option("--watch", "with --dev: rebuild and restart the app when its sources change")
  .addOption(new Option("--bundle <zips>", "use these built device bundles (comma-separated) instead of building").argParser(csv).conflicts("platform"))
  .addOption(new Option("--platform <ids>", "build for each of these goggles, e.g. zv902,zv300 (comma-separated)").argParser(csv).conflicts("bundle"))
  .option("--experimental", "include experimental mods")
  .option("--no-site", "build: reuse the site already in host/web/build")
  .action(act<DesktopOpts>(async ({ opts, out, json }) => {
    if (opts.dev) return runDev(opts, out, json);
    if (opts.site) await buildSite(opts, out, json);
    else if (!existsSync(join(ROOT, "host/web/build/index.html"))) throw new Error("no site in host/web/build: leave out --no-site");
    out(`building the app (${opts.env})…`);
    execFileSync(npx, electrobunArgs(["build", `--env=${opts.env}`]), { cwd: DESKTOP, stdio: json ? "ignore" : "inherit", shell: process.platform === "win32" });
    const dir = join(DESKTOP, "artifacts");
    const files = existsSync(dir) ? readdirSync(dir).map((f) => ({ file: join(dir, f), bytes: statSync(join(dir, f)).size })) : [];
    out(files.map((f) => `${f.file} (${(f.bytes / 1e6).toFixed(0)} MB)`).join("\n") || "no installer built (the dev channel makes the app only: host/desktop/build)", { ok: true, files });
    return 0;
  }));
