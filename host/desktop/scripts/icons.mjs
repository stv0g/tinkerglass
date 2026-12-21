// Renders the app icons from docs/images/mark.svg (needs inkscape): icon.iconset (macOS), icon.png (Linux), icon-win.png (Windows)
// and assets/tray.png, a monochrome template image of the two lenses for the tray. The outputs are committed.
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "..");
const mark = readFileSync(resolve(root, "../../docs/images/mark.svg"), "utf8");
const tmp = mkdtempSync(join(tmpdir(), "tg-icons-"));

const render = (svg, out, size) => {
  const src = join(tmp, "in.svg");
  writeFileSync(src, svg);
  execFileSync("inkscape", [src, "--export-type=png", `--export-filename=${out}`, "-w", String(size), "-h", String(size)], { stdio: "ignore" });
};

// macOS draws no corners of its own
const rounded = mark.replace(/<rect width="512" height="512" fill="#0c1416"\/>/,
  '<rect width="512" height="512" rx="112" fill="#0c1416"/>');
if (rounded === mark) throw new Error("mark.svg changed: the background rect was not found");

const iconset = join(root, "icon.iconset");
rmSync(iconset, { recursive: true, force: true });
mkdirSync(iconset, { recursive: true });
for (const s of [16, 32, 128, 256, 512]) {
  render(rounded, join(iconset, `icon_${s}x${s}.png`), s);
  render(rounded, join(iconset, `icon_${s}x${s}@2x.png`), s * 2);
}
render(rounded, join(root, "icon.png"), 512);
render(rounded, join(root, "icon-win.png"), 256);   // Windows: the ICO made from it holds sizes up to 256

// template image: only the alpha counts, black on transparent; a square canvas centred on the lenses (x 66-446)
const lenses = mark.replace(/<defs>[\s\S]*?<\/defs>\s*<rect[^>]*\/>/, "")
  .replace(/stroke="url\(#g\)"/g, 'stroke="#000"').replace(/fill="#5fd4c4"/, 'fill="#000"');
mkdirSync(join(root, "assets"), { recursive: true });
render(lenses.replace('viewBox="0 0 512 512"', 'viewBox="56 56 400 400"'), join(root, "assets/tray.png"), 44);
rmSync(tmp, { recursive: true, force: true });
