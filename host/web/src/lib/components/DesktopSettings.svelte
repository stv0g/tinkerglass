<script lang="ts">
  // The desktop app's own settings (host/desktop): only in its window, which gives the page `window.tgDesktop`
  // (core/src/desktop.ts DesktopBridge). The app keeps the settings and links `tg` into the shell.
  import { onMount } from "svelte";
  import type { CliState, DesktopSettings } from "#core/desktop.ts";
  import { desktopBridge } from "#web/site.ts";
  import Icon from "./Icon.svelte";

  const bridge = desktopBridge()!;
  let settings = $state<DesktopSettings | null>(null);
  let cli = $state<CliState | null>(null);
  let error = $state("");
  let working = $state(false);
  let copied = $state(false);

  const fail = (e: unknown) => { error = e instanceof Error ? e.message : String(e); };
  const run = async (what: () => Promise<void>) => {
    error = "";
    working = true;
    try { await what(); } catch (e) { fail(e); } finally { working = false; }
  };

  onMount(() => {
    void bridge.getSettings().then((s) => (settings = s), fail);
    void bridge.cliState().then((s) => (cli = s), fail);
  });

  const openOnStart = (on: boolean) => run(async () => { settings = await bridge.setSettings({ openOnStart: on }); });
  const installCli = () => run(async () => { cli = await bridge.installCli(); });
  const removeCli = () => run(async () => { cli = await bridge.removeCli(); });
  const copy = async (text: string) => {
    try { await navigator.clipboard.writeText(text); copied = true; setTimeout(() => (copied = false), 2000); } catch { /* no clipboard */ }
  };

  const exportLine = $derived(cli && cli.platform !== "win32" ? cli.pathHint.slice(cli.pathHint.indexOf(": ") + 2) : "");
  const shell = $derived(cli?.platform === "win32" ? "a terminal" : "your shell");
</script>

<div class="stack">
  {#if error}
    <div class="note bad" role="alert"><Icon name="alert" /><strong>{error}</strong></div>
  {/if}

  <div class="card">
    <div class="row between">
      <div class="stack tight">
        <h3>Open the app window at start</h3>
        <p class="muted small">The window opens when the app starts, as it does from the tray's “Open web app”. Without it the app starts in the tray (menu bar) only.</p>
      </div>
      <label class="switch">
        <span class="sr">Open the app window at start</span>
        <input type="checkbox" role="switch" checked={settings?.openOnStart ?? false} disabled={!settings || working} onchange={(e) => openOnStart(e.currentTarget.checked)} />
      </label>
    </div>
  </div>

  <div class="card stack">
    <div class="row between">
      <div class="stack tight">
        <h3>The <code>tg</code> command</h3>
        <p class="muted small">
          The app carries the tinkerglass command line tool. This puts <code>tg</code> into {shell} as well, so that
          <code>tg status</code> or <code>tg logs</code> work there, with this copy of the app.
          {#if cli?.platform === "win32"}It adds <code>tg.cmd</code> to a folder in your user PATH.{:else}It makes a link to the app's tool in <code>~/.local/bin</code>.{/if}
        </p>
      </div>
      {#if cli}
        <span class="chip" class:ok={cli.installed && !cli.stale} class:warn={cli.stale || cli.conflict}>
          {cli.conflict ? "Name taken" : cli.stale ? "Points elsewhere" : cli.installed ? "Installed" : "Not installed"}
        </span>
      {/if}
    </div>
    {#if cli}
      <p class="small muted">{cli.path}</p>
      {#if cli.conflict}
        <p class="small" role="alert">Something else is at that path, so it is left alone. Remove it first if you want the app's command there.</p>
      {/if}
      <div class="row">
        {#if !cli.installed || cli.stale}
          <button class="primary" onclick={installCli} disabled={working || cli.conflict}><Icon name="terminal" size={18} /> {cli.stale ? "Repair" : "Install"} the tg command</button>
        {/if}
        {#if cli.installed}
          <button onclick={removeCli} disabled={working}><Icon name="trash" size={18} /> Remove</button>
        {/if}
      </div>
      {#if cli.installed && cli.onPath === false}
        <div class="note warn">
          <Icon name="alert" />
          <strong>{cli.platform === "win32" ? "New terminals only" : "Not on your PATH yet"}</strong>
          <span>{cli.pathHint}</span>
          {#if exportLine}
            <div class="row"><code>{exportLine}</code><button class="ghost" onclick={() => copy(exportLine)}>{copied ? "Copied" : "Copy"}</button></div>
          {/if}
        </div>
      {/if}
      <p class="small muted">The tool in the app has no tools for external mods (<code>tg dev</code>, <code>tg mod</code> builds): use <code>npm i -g tinkerglass</code> for those.</p>
    {/if}
  </div>
</div>

<style>
  .tight { gap: 4px; }
  .sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
  .chip { display: inline-flex; align-items: center; gap: 6px; padding: 5px 11px; border-radius: 999px; font-size: 13px; font-weight: 600; background: var(--surface-2); color: var(--muted); flex: none; }
  .chip.ok { background: var(--ok-soft); color: var(--ok); }
  .chip.warn { background: var(--warn-soft); color: var(--warn); }
</style>
