// What the desktop app (host/desktop) and the web app inside its window say to each other over Electrobun's RPC: the
// data types, free of any Electrobun import so that the web app can use them. The app's preload puts the webview side
// at `window.tgDesktop` (see DesktopBridge); outside the app that property does not exist.

export interface DesktopSettings {
  /** open the web app's window when the app starts, not only from the tray */
  openOnStart: boolean;
}

/** The `tg` command in the user's shell: a link (Linux, macOS) or a tg.cmd (Windows) to the app's own CLI. */
export interface CliState {
  platform: "darwin" | "linux" | "win32";
  /** where the command is, or would be put */
  path: string;
  /** the command exists and is this app's */
  installed: boolean;
  /** it is this app's, but points to another copy of the app (the app was moved or reinstalled) */
  stale: boolean;
  /** something else is at `path`: it is never replaced */
  conflict: boolean;
  /** the directory is on the PATH of the user's shell; null when that could not be read */
  onPath: boolean | null;
  /** what to do when the directory is not on the PATH */
  pathHint: string;
}

export type UpdatePhase = "idle" | "checking" | "current" | "available" | "downloading" | "applying" | "error";

export interface UpdateState {
  version: string;
  channel: string;
  phase: UpdatePhase;
  /** the version that can be installed (phase `available` and later) */
  latest?: string;
  /** download progress, 0 to 100 */
  progress?: number;
  message?: string;
}

export interface NavigateRequest {
  go?: "app" | "mods" | "about";
  theme?: "system" | "light" | "dark";
}

/** The webview side of the bridge: the requests it can make of the app. */
export interface DesktopBridge {
  getSettings(): Promise<DesktopSettings>;
  setSettings(patch: Partial<DesktopSettings>): Promise<DesktopSettings>;
  cliState(): Promise<CliState>;
  installCli(): Promise<CliState>;
  removeCli(): Promise<CliState>;
  updateState(): Promise<UpdateState>;
  checkUpdate(): Promise<UpdateState>;
  installUpdate(): Promise<void>;
}
