// The device chooser CEF lacks (see README.md). requestDevice() of the native navigator.usb always rejects, so it is
// replaced by a modal that lists the devices the profile already grants (seed-usb.js) and resolves to the one picked.
// Everything else (open, transfers, events) is the native WebUSB.
(() => {
  window.tgDesktop = true;   // the web app asks (isDesktop in web/src/lib/site.ts): no header or footer, connects by itself
  // as early as the page allows, so that the prerendered header and footer are never painted (app.css)
  const mark = () => document.documentElement.setAttribute("data-desktop", "");
  if (document.documentElement) mark(); else document.addEventListener("readystatechange", mark, { once: true });
  const usb = navigator.usb;
  if (!usb) return;

  const classes = (d) => [d.deviceClass, ...d.configurations.flatMap((c) => c.interfaces.flatMap((i) => i.alternates.map((a) => a.interfaceClass)))];
  const matches = (d, f) =>
    (f.vendorId === undefined || f.vendorId === d.vendorId) && (f.productId === undefined || f.productId === d.productId) &&
    (f.serialNumber === undefined || f.serialNumber === d.serialNumber) && (f.classCode === undefined || classes(d).includes(f.classCode));

  const choose = (found) => new Promise((resolve) => {
    const host = document.createElement("div");
    const root = host.attachShadow({ mode: "closed" });
    const done = (v) => { host.remove(); removeEventListener("keydown", onKey, true); resolve(v); };
    const onKey = (e) => { if (e.key === "Escape") { e.stopPropagation(); done(null); } };
    root.innerHTML = `<style>
      .back { position: fixed; inset: 0; background: #0006; display: grid; place-items: center; z-index: 2147483647; font: 14px system-ui, sans-serif; }
      .box { background: Canvas; color: CanvasText; color-scheme: light dark; border-radius: 10px; padding: 18px; width: min(420px, 90vw); box-shadow: 0 8px 32px #0008; }
      h1 { font-size: 16px; margin: 0 0 4px; } p { margin: 0 0 12px; opacity: .7; }
      ul { list-style: none; margin: 0 0 14px; padding: 0; max-height: 40vh; overflow: auto; border: 1px solid #8884; border-radius: 6px; }
      li { padding: 8px 10px; cursor: pointer; } li:hover { background: #8883; } li[aria-selected=true] { background: Highlight; color: HighlightText; }
      li small { display: block; opacity: .7; } .none { padding: 10px; opacity: .7; }
      .row { display: flex; gap: 8px; justify-content: flex-end; } button { font: inherit; padding: 6px 14px; border-radius: 6px; border: 1px solid #8886; background: ButtonFace; color: ButtonText; }
      button.go { background: AccentColor; color: AccentColorText; border-color: transparent; } button:disabled { opacity: .5; }
    </style><div class="back"><div class="box" role="dialog" aria-modal="true"><h1>${location.origin} wants to connect to a USB device</h1><p>Select the goggles:</p><ul></ul><div class="row"><button class="no">Cancel</button><button class="go" disabled>Connect</button></div></div></div>`;
    const list = root.querySelector("ul"), go = root.querySelector(".go");
    let sel = null;
    if (!found.length) list.innerHTML = '<div class="none">No goggles found. Plug them in and restart the app.</div>';
    for (const d of found) {
      const li = document.createElement("li");
      li.textContent = d.productName || `USB device ${d.vendorId.toString(16)}:${d.productId.toString(16)}`;
      const small = document.createElement("small");
      small.textContent = `${d.vendorId.toString(16).padStart(4, "0")}:${d.productId.toString(16).padStart(4, "0")}${d.serialNumber ? ` · ${d.serialNumber}` : ""}`;
      li.append(small);
      li.onclick = () => { sel = d; go.disabled = false; for (const o of list.children) o.setAttribute("aria-selected", String(o === li)); };
      li.ondblclick = () => done(d);
      list.append(li);
    }
    if (found.length === 1) list.firstChild.click();
    go.onclick = () => sel && done(sel);
    root.querySelector(".no").onclick = () => done(null);
    root.querySelector(".back").onmousedown = (e) => { if (e.target === e.currentTarget) done(null); };
    addEventListener("keydown", onKey, true);
    (document.body ?? document.documentElement).append(host);
  });

  usb.requestDevice = async (options) => {
    const filters = options?.filters ?? [];
    const found = (await usb.getDevices()).filter((d) => !filters.length || filters.some((f) => matches(d, f)));
    const picked = await choose(found);
    if (!picked) throw new DOMException("No device selected.", "NotFoundError");
    return picked;
  };
})();
