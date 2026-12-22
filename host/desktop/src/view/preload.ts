// The script injected into every page of the app's window, bundled by Electrobun (build.views in electrobun.config.ts):
// the WebUSB chooser, the marks the web app looks for, and the webview side of the RPC to the app (src/bun/app.ts).
import { Electroview } from "electrobun/view";
import type { DesktopBridge, NavigateRequest, UpdateState } from "../../../core/src/desktop.ts";
import type { TgRPC } from "../rpc.ts";
import "./usb-shim.js";

declare global {
  interface Window { tgDesktop?: DesktopBridge }
}

// as early as the page allows, so that the prerendered header and footer are never painted (app.css)
const mark = () => document.documentElement.setAttribute("data-desktop", "");
if (document.documentElement) mark(); else document.addEventListener("readystatechange", mark, { once: true });

const tell = (name: string, detail: NavigateRequest | UpdateState) => window.dispatchEvent(new CustomEvent(name, { detail }));

const rpc = Electroview.defineRPC<TgRPC>({
  maxRequestTime: 120_000,   // an update check or install waits for the network
  handlers: {
    requests: {},
    messages: {
      navigate: (m) => tell("tg-desktop", m),
      update: (s) => tell("tg-desktop-update", s),
    },
  },
});
// what the web app asks (isDesktop in web/src/lib/site.ts), and its calls into the app
window.tgDesktop = rpc.requestProxy as unknown as DesktopBridge;
new Electroview({ rpc });
