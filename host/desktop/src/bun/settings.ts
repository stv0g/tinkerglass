import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import type { DesktopSettings } from "../../../core/src/desktop.ts";

const DEFAULTS: DesktopSettings = { openOnStart: false };

/** The app's settings in one JSON file (the channel's own, so a canary and a stable app do not share them). */
export function loadSettings(file: string): DesktopSettings {
  try {
    const stored = JSON.parse(readFileSync(file, "utf8")) as Partial<DesktopSettings>;
    return { openOnStart: stored.openOnStart === true };
  } catch {
    return { ...DEFAULTS };
  }
}

export function saveSettings(file: string, settings: DesktopSettings): void {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, JSON.stringify(settings, null, 2) + "\n");
}
