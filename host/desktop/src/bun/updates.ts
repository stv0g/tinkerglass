import { Updater } from "electrobun/main";
import type { UpdateState } from "../../../core/src/desktop.ts";

let state: UpdateState = { version: "", channel: "", phase: "idle" };
let push: (s: UpdateState) => void = () => {};

function set(patch: Partial<UpdateState>): UpdateState {
  state = { ...state, ...patch };
  push(state);
  return state;
}

const reason = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** The updater of Electrobun (release.baseUrl in electrobun.config.ts): checks, downloads and replaces the app, which restarts. `onChange` gets every state. */
export async function startUpdates(onChange: (s: UpdateState) => void): Promise<void> {
  push = onChange;
  try {
    state = { ...state, version: await Updater.localInfo.version(), channel: await Updater.localInfo.channel() };
  } catch (e) {
    state = { ...state, phase: "error", message: reason(e) };
  }
  Updater.onStatusChange((entry) => {
    const d = entry.details;
    if (entry.status === "download-progress" || entry.status === "downloading") {
      const progress = d?.totalBytes && d.bytesDownloaded !== undefined ? (100 * d.bytesDownloaded) / d.totalBytes : d?.progress;
      if (state.phase === "downloading" && progress !== undefined) set({ progress: Math.round(progress) });
    } else if (entry.status === "error") {
      set({ phase: "error", message: d?.errorMessage ?? entry.message });
    }
  });
}

export const updateState = (): UpdateState => state;

/** Look for an update. `quiet` (the periodic check): the page does not see a "checking" phase, and a failure (offline) leaves the state as it was. */
export async function checkUpdate(quiet = false): Promise<UpdateState> {
  if (state.phase === "checking" || state.phase === "downloading" || state.phase === "applying") return state;
  if (!quiet) set({ phase: "checking", message: undefined, progress: undefined });
  try {
    const info = await Updater.checkForUpdate();
    if (info.error) return quiet ? state : set({ phase: "error", message: info.error });
    return info.updateAvailable ? set({ phase: "available", latest: info.version }) : set({ phase: "current", latest: undefined });
  } catch (e) {
    return quiet ? state : set({ phase: "error", message: reason(e) });
  }
}

/** Download the update found by the last check and restart into it. */
export async function installUpdate(): Promise<void> {
  if (state.phase !== "available") return;
  set({ phase: "downloading", progress: 0, message: undefined });
  try {
    await Updater.downloadUpdate();
    set({ phase: "applying", progress: undefined });
    await Updater.applyUpdate();
  } catch (e) {
    set({ phase: "error", message: reason(e) });
  }
}
