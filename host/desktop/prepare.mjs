// Builds payload/: the package.json and the site, and the native `usb` and `koffi` modules (electrobun.config.ts puts them
// beside the app's bundle, which holds the CLI). Run from anywhere; needs host/web/build (tg web --build --bundle=<zip>).
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "../..");
const site = join(root, "host/web/build");
const out = join(here, "payload");
if (!existsSync(join(site, "index.html"))) throw new Error(`${site} is no built site (tg web --build --bundle=<zip>)`);

// the device code is compiled once, in CI's build job, and reaches the app inside the site's bundles
if (!existsSync(join(site, "bundle/tinkerglass.zip"))) throw new Error(`${site} has no device bundle (built without --bundle?)`);

rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });

const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
writeFileSync(join(out, "package.json"), JSON.stringify({ name: pkg.name, version: pkg.version, type: "module" }) + "\n");
cpSync(site, join(out, "site"), { recursive: true });

// usb and koffi (WinUSB on Windows) with what they load at run time, resolved from the checkout's node_modules (pnpm links them elsewhere)
const req = createRequire(join(root, "package.json"));
const usbDir = dirname(req.resolve("usb/package.json"));
const nm = join(out, "node_modules");
cpSync(usbDir, join(nm, "usb"), { recursive: true, dereference: true });
const sub = createRequire(join(usbDir, "package.json"));
cpSync(dirname(req.resolve("koffi")), join(nm, "koffi"), { recursive: true, dereference: true });
for (const dep of ["node-gyp-build", "node-addon-api", "@types/w3c-web-usb"]) {
  try { cpSync(dirname(sub.resolve(`${dep}/package.json`)), join(nm, dep), { recursive: true, dereference: true }); } catch {}
}
console.log(`${out}: tinkerglass ${pkg.version}`);
