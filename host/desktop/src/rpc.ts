import type { RPCSchema } from "electrobun/rpc";
import type { CliState, DesktopSettings, NavigateRequest, UpdateState } from "../../core/src/desktop.ts";

/** The RPC between the app (bun) and the web app in its window (webview); DesktopBridge in core/src/desktop.ts is the web app's view of `bun`. */
export type TgRPC = {
  bun: RPCSchema<{
    requests: {
      getSettings: { params: void; response: DesktopSettings };
      setSettings: { params: Partial<DesktopSettings>; response: DesktopSettings };
      cliState: { params: void; response: CliState };
      installCli: { params: void; response: CliState };
      removeCli: { params: void; response: CliState };
      updateState: { params: void; response: UpdateState };
      checkUpdate: { params: void; response: UpdateState };
      installUpdate: { params: void; response: void };
    };
    messages: {};
  }>;
  webview: RPCSchema<{
    requests: {};
    messages: { navigate: NavigateRequest; update: UpdateState };
  }>;
};
