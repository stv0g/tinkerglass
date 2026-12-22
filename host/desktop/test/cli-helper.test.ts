import assert from "node:assert/strict";
import { lstat, mkdir, mkdtemp, readlink, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { cliState, installCli, removeCli, type CliEnv } from "../src/bun/cli-helper.ts";

async function setup(path: string): Promise<{ env: CliEnv; home: string; run: string[] }> {
  const home = await mkdtemp(join(tmpdir(), "tg-cli-"));
  const run: string[] = [];
  const env: CliEnv = {
    platform: "linux", home, appDir: join(home, "x/app/Resources/app"), bun: "/bun", shell: "/bin/zsh",
    run: async (_file, args) => { run.push(args.join(" ")); return `junk<<TGPATH${path.replace("~", home)}>>junk`; },
  };
  return { env, home, run };
}

test("the tg link is made, found on the PATH, repaired when the app moved and removed", async () => {
  const { env, home } = await setup("/usr/bin:~/.local/bin");
  const link = join(home, ".local/bin/tg");
  assert.deepEqual({ ...(await cliState(env)), pathHint: "" }, { platform: "linux", path: link, installed: false, stale: false, conflict: false, onPath: true, pathHint: "" });

  const done = await installCli(env);
  assert.ok(done.installed && !done.stale);
  assert.equal(await readlink(link), join(env.appDir, "tg"));

  const moved = { ...env, appDir: join(home, "y/app/Resources/app") };
  const stale = await cliState(moved);
  assert.ok(stale.installed && stale.stale);
  assert.equal((await installCli(moved)).stale, false);
  assert.equal(await readlink(link), join(moved.appDir, "tg"));

  assert.equal((await removeCli(moved)).installed, false);
  await assert.rejects(lstat(link), { code: "ENOENT" });
  await rm(home, { recursive: true });
});

test("something else at the path is never replaced or removed", async () => {
  const { env, home } = await setup("/usr/bin");
  await mkdir(join(home, ".local/bin"), { recursive: true });
  const link = join(home, ".local/bin/tg");
  await symlink("/usr/local/lib/node_modules/tinkerglass/dist/tg.js", link);
  assert.equal((await cliState(env)).conflict, true);
  await assert.rejects(installCli(env), /not from this app/);
  await assert.rejects(removeCli(env), /not from this app/);
  assert.equal(await readlink(link), "/usr/local/lib/node_modules/tinkerglass/dist/tg.js");

  await rm(link);
  await writeFile(link, "#!/bin/sh\n");
  assert.equal((await cliState(env)).conflict, true);
  await rm(home, { recursive: true });
});

test("a directory that is not on the shell's PATH is reported, one the shell cannot read is unknown", async () => {
  const { env, home } = await setup("/usr/bin");
  assert.equal((await cliState(env)).onPath, false);
  assert.match((await cliState(env)).pathHint, /\.zshrc/);
  assert.equal((await cliState({ ...env, run: async () => { throw new Error("no shell"); } })).onPath, null);
  await rm(home, { recursive: true });
});
