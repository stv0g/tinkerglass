// The `tg` command for the user's shell, from the desktop app: the app carries the CLI (Resources/app/tg runs it on the
// app's own Bun) but is not on any PATH. Linux and macOS get a link in ~/.local/bin, Windows a tg.cmd in
// %LOCALAPPDATA%\Programs\tinkerglass\bin and an entry in the user's PATH. Plain Node APIs only: host/desktop/test runs it.
import { execFile } from "node:child_process";
import { lstat, mkdir, readFile, readlink, rm, symlink, writeFile } from "node:fs/promises";
import { basename, dirname, join, resolve, win32 } from "node:path";
import type { CliState } from "../../../core/src/desktop.ts";

export interface CliEnv {
  platform: "darwin" | "linux" | "win32";
  home: string;
  /** Windows: %LOCALAPPDATA% */
  localAppData?: string;
  /** Resources/app of this copy of the app */
  appDir: string;
  /** the app's Bun (Windows: what tg.cmd runs) */
  bun: string;
  /** the login shell, e.g. /bin/zsh (Linux, macOS) */
  shell?: string;
  /** run a program, resolving with what it wrote to stdout; rejects on failure (replaced by tests) */
  run?: (file: string, args: string[], env?: Record<string, string>) => Promise<string>;
}

const runDefault = (file: string, args: string[], env?: Record<string, string>) =>
  new Promise<string>((ok, fail) => {
    execFile(file, args, { env: { ...process.env, ...env }, timeout: 10_000, windowsHide: true, encoding: "utf8" }, (e, out) => (e ? fail(e) : ok(out)));
  });

const MARK = "@rem tinkerglass";

function location(env: CliEnv): { dir: string; path: string } {
  if (env.platform === "win32") {
    const dir = win32.join(env.localAppData ?? win32.join(env.home, "AppData", "Local"), "Programs", "tinkerglass", "bin");
    return { dir, path: win32.join(dir, "tg.cmd") };
  }
  const dir = join(env.home, ".local", "bin");
  return { dir, path: join(dir, "tg") };
}

const cmdFile = (env: CliEnv) => `${MARK}\r\n@"${env.bun}" "${win32.join(env.appDir, "bun", "index.js")}" %*\r\n`;

async function inspect(env: CliEnv, path: string): Promise<{ installed: boolean; stale: boolean; conflict: boolean }> {
  const none = { installed: false, stale: false, conflict: false };
  try {
    if (env.platform === "win32") {
      const text = await readFile(path, "utf8");
      if (!text.startsWith(MARK)) return { ...none, conflict: true };
      return { installed: true, stale: text !== cmdFile(env), conflict: false };
    }
    const st = await lstat(path);
    if (!st.isSymbolicLink()) return { ...none, conflict: true };
    const to = resolve(dirname(path), await readlink(path));
    // ours: any copy of the app's `tg` script
    if (basename(to) !== "tg" || basename(dirname(to)) !== "app") return { ...none, conflict: true };
    return { installed: true, stale: to !== join(env.appDir, "tg"), conflict: false };
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return none;
    throw e;
  }
}

const PS_USER_PATH = `
$d = $env:TG_DIR
$k = [Microsoft.Win32.Registry]::CurrentUser.OpenSubKey('Environment', $true)
$p = [string]$k.GetValue('Path', '', [Microsoft.Win32.RegistryValueOptions]::DoNotExpandEnvironmentNames)
$l = @($p -split ';' | Where-Object { $_ })
$has = [bool]($l | Where-Object { $_.TrimEnd('\\') -ieq $d.TrimEnd('\\') })
switch ($env:TG_OP) {
  'query' { if ($has) { '1' } else { '0' } }
  'add' { if (-not $has) { $k.SetValue('Path', (($l + $d) -join ';'), [Microsoft.Win32.RegistryValueKind]::ExpandString) } }
  'remove' { if ($has) { $k.SetValue('Path', (($l | Where-Object { $_.TrimEnd('\\') -ine $d.TrimEnd('\\') }) -join ';'), [Microsoft.Win32.RegistryValueKind]::ExpandString) } }
}
$k.Close()
if ($env:TG_OP -ne 'query') { [Environment]::SetEnvironmentVariable('TINKERGLASS_PATH_CHANGED', '1', 'User'); [Environment]::SetEnvironmentVariable('TINKERGLASS_PATH_CHANGED', $null, 'User') }
`;

async function windowsPath(env: CliEnv, dir: string, op: "query" | "add" | "remove"): Promise<string> {
  const run = env.run ?? runDefault;
  return run("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", PS_USER_PATH], { TG_DIR: dir, TG_OP: op });
}

/** The PATH a new terminal gets: the login shell's, read with markers because shells print other things too. */
async function shellPath(env: CliEnv): Promise<string[] | null> {
  const shell = env.shell || "/bin/sh";
  const fish = basename(shell) === "fish";
  const print = fish ? `printf '<<TGPATH%s>>' (string join : $PATH)` : `printf '<<TGPATH%s>>' "$PATH"`;
  try {
    const out = await (env.run ?? runDefault)(shell, [basename(shell) === "sh" ? "-lc" : "-ilc", print]);
    const m = /<<TGPATH(.*?)>>/s.exec(out);
    return m ? m[1].split(":").filter(Boolean) : null;
  } catch {
    return null;
  }
}

const sameDir = (a: string, b: string) => resolve(a) === resolve(b);

function hint(env: CliEnv): string {
  if (env.platform === "win32") return "Open a new terminal: the folder was added to your user PATH.";
  const fish = basename(env.shell ?? "") === "fish";
  return fish ? "Add the folder to your PATH: fish_add_path ~/.local/bin"
    : `Add the folder to your PATH, in ~/${basename(env.shell ?? "") === "zsh" ? ".zshrc" : ".profile"}: export PATH="$HOME/.local/bin:$PATH"`;
}

export async function cliState(env: CliEnv): Promise<CliState> {
  const { dir, path } = location(env);
  const found = await inspect(env, path);
  let onPath: boolean | null = null;
  if (env.platform === "win32") {
    try { onPath = (await windowsPath(env, dir, "query")).trim() === "1"; } catch { /* unknown */ }
  } else {
    const entries = await shellPath(env);
    onPath = entries ? entries.some((e) => sameDir(e.replace(/^~(?=\/|$)/, env.home), dir)) : null;
  }
  return { platform: env.platform, path, ...found, onPath, pathHint: hint(env) };
}

export async function installCli(env: CliEnv): Promise<CliState> {
  const { dir, path } = location(env);
  const found = await inspect(env, path);
  if (found.conflict) throw new Error(`${path} exists and is not from this app: remove it first`);
  await mkdir(dir, { recursive: true });
  if (env.platform === "win32") {
    await writeFile(path, cmdFile(env));
    await windowsPath(env, dir, "add");
  } else {
    await rm(path, { force: true });
    await symlink(join(env.appDir, "tg"), path);
  }
  return cliState(env);
}

export async function removeCli(env: CliEnv): Promise<CliState> {
  const { dir, path } = location(env);
  const found = await inspect(env, path);
  if (found.conflict) throw new Error(`${path} is not from this app: not removed`);
  await rm(path, { force: true });
  if (env.platform === "win32") await windowsPath(env, dir, "remove");
  return cliState(env);
}
