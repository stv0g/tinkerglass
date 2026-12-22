// WebUSB grants for CEF (README.md): CEF has no device chooser, so a page can only use devices the profile already
// grants (profile.content_settings.exceptions.usb_chooser_data, per origin; a grant matches vendor, product and serial
// exactly). Chromium reads the profile once at start and rewrites it at exit, so grants are written while it is not
// running: the app checks at start (`granted`), and if one is missing it starts this file as a helper, quits, and the
// helper writes the grants once the app has exited and starts it again.
// Usage as a helper: bun seed-usb.js <pid> <launcher> <resources dir> <origin> <app dir>
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { homedir } from "node:os";
import { dirname, join } from "node:path";

const DJI = 0x2ca3;
// DJI's default identity, so goggles plugged in after the start are granted too
const DEFAULT = { name: "Goggles", vendor: DJI, product: 0x20, serial: "987654321ABCDEF" };

/** Electrobun's CEF profile: <base>/<identifier>/<channel>/CEF (native/{macos,linux,win}/nativeWrapper). */
export function profileFile(identifier, channel) {
  const base = process.platform === "darwin" ? join(homedir(), "Library/Application Support")
    : process.platform === "win32" ? process.env.LOCALAPPDATA || join(homedir(), "AppData/Local")
    : join(homedir(), ".cache");
  return join(base, identifier, channel, "CEF/Default/Preferences");
}

/** The profile of the app that lives in `resources` (its Resources folder). */
export function prefsFile(resources) {
  const { identifier, channel } = JSON.parse(readFileSync(join(resources, "version.json"), "utf8"));
  return profileFile(identifier, channel);
}

/** The grants the app wants: DJI's default identity and the DJI devices on the bus now. */
export async function wanted(app) {
  const grants = [DEFAULT];
  try {
    const { WebUSB } = createRequire(join(app, "package.json"))("usb");
    const found = await Promise.race([new WebUSB({ allowAllDevices: true }).getDevices(), new Promise((r) => setTimeout(() => r([]), 5000))]);
    for (const d of found)
      if (d.vendorId === DJI && !grants.some((g) => g.product === d.productId && g.serial === (d.serialNumber ?? "")))
        grants.push({ name: d.productName ?? "", vendor: d.vendorId, product: d.productId, serial: d.serialNumber ?? "" });
  } catch {}
  return grants;
}

const objects = (prefs, origin) => prefs.profile?.content_settings?.exceptions?.usb_chooser_data?.[`${origin},*`]?.setting?.["chosen-objects"] ?? [];
const read = (file) => existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : {};
const same = (o, g) => o["vendor-id"] === g.vendor && o["product-id"] === g.product && o["serial-number"] === g.serial;

/** Whether the profile on disk grants every one of `grants` to `origin`. */
export function granted(file, origin, grants) {
  try { const have = objects(read(file), origin); return grants.every((g) => have.some((o) => same(o, g))); } catch { return false; }
}

/** Adds `grants` to the profile's, keeping the others. */
export function grant(file, origin, grants) {
  const prefs = read(file);
  const chosen = objects(prefs, origin).filter((o) => !grants.some((g) => same(o, g)))
    .concat(grants.map((g) => ({ name: g.name, "vendor-id": g.vendor, "product-id": g.product, "serial-number": g.serial })));
  const exceptions = ((prefs.profile ??= {}).content_settings ??= {}).exceptions ??= {};
  exceptions.usb_chooser_data = {
    ...exceptions.usb_chooser_data,
    [`${origin},*`]: { last_modified: String((Date.now() + 11644473600000) * 1000), setting: { "chosen-objects": chosen } },   // WebKit time: microseconds since 1601
  };
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(`${file}.tg`, JSON.stringify(prefs));
  renameSync(`${file}.tg`, file);
}

if (import.meta.main) {
  const [pid, launcher, resources, origin, app] = process.argv.slice(2);
  const alive = (p) => { try { process.kill(p, 0); return true; } catch (e) { return e.code === "EPERM"; } };
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  for (let i = 0; i < 300 && alive(Number(pid)); i++) await sleep(100);
  await sleep(1000);   // the profile is flushed as the process ends
  grant(prefsFile(resources), origin, await wanted(app));
  spawn(launcher, [], { detached: true, stdio: "ignore", env: { ...process.env, TG_SEEDED: "1" } }).unref();
}
