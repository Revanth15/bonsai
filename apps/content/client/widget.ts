import type { StorageRuntime } from "./sync";
import type {
  MountSwitcherOptions,
  StorageBackendMode,
  StorageStatus,
} from "./types";

let unmountActiveSwitcher: (() => void) | null = null;

export function mountStorageSwitcher(
  runtime: StorageRuntime,
  options: MountSwitcherOptions = {},
): () => void {
  if (unmountActiveSwitcher) unmountActiveSwitcher();
  const position = options.position ?? "bottom-right";
  const host = document.createElement("div");
  host.setAttribute("data-hd-storage-switcher", "");
  const shadow = host.attachShadow({ mode: "open" });

  const posCss =
    options.container !== undefined
      ? ""
      : {
          "bottom-right": "position:fixed;right:12px;bottom:12px;",
          "bottom-left": "position:fixed;left:12px;bottom:12px;",
          "top-right": "position:fixed;right:12px;top:12px;",
          "top-left": "position:fixed;left:12px;top:12px;",
        }[position];

  shadow.innerHTML = `<style>
      *, *::before, *::after { box-sizing: border-box; }
      :host { all: initial; font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; z-index: 2147483000; ${posCss} }
      .shell { display: inline-flex; flex-direction: column; align-items: flex-end; gap: 8px; }
      .bar { display: inline-flex; align-items: center; padding: 4px; border-radius: 999px; background: rgba(21, 21, 21, 0.92); color: #ededed; border: 1px solid rgba(255,255,255,0.14); box-shadow: 0 4px 16px rgba(0,0,0,0.28); font-size: 12px; line-height: 1; backdrop-filter: blur(8px); transition: box-shadow 200ms cubic-bezier(0.22, 1, 0.36, 1); }
      @media (prefers-color-scheme: light) {
        .bar { background: rgba(255, 255, 255, 0.96); color: #18181b; border-color: rgba(24,24,27,0.14); box-shadow: 0 4px 16px rgba(0,0,0,0.12); }
        button.action { background: rgba(24,24,27,0.06); color: #18181b; border-color: rgba(24,24,27,0.14); }
        button.action:hover { background: rgba(24,24,27,0.12); }
        .panel { background: #ffffff; color: #18181b; border-color: rgba(24,24,27,0.14); box-shadow: 0 8px 24px rgba(0,0,0,0.12); }
        .link-input { background: #f4f4f5; color: #18181b; border-color: rgba(24,24,27,0.16); }
        .status-badge { border-color: #ffffff; }
      }
      .logo-btn { position: relative; appearance: none; border: none; padding: 0; margin: 0; background: transparent; cursor: pointer; display: inline-flex; align-items: center; justify-content: center; border-radius: 999px; flex: none; }
      .mark { display: inline-flex; align-items: center; justify-content: center; width: 24px; height: 24px; padding: 0; background: #2ea06a; color: #ffffff; border-radius: 999px; transition: background-color 140ms ease; }
      .mark svg { width: 14px; height: 14px; display: block; }
      .logo-btn:hover .mark { background: #268a5a; }
      .status-badge { position: absolute; right: -1px; top: -1px; width: 10px; height: 10px; border-radius: 50%; border: 1.5px solid #151515; background: #a1a1aa; opacity: 1; transform: scale(1); transition: opacity 160ms ease, transform 160ms cubic-bezier(0.22, 1, 0.36, 1); }
      .bar:not(.collapsed) .status-badge { opacity: 0; transform: scale(0.4); pointer-events: none; }
      .dot { width: 7px; height: 7px; border-radius: 50%; flex: none; background: #a1a1aa; }
      .dot.cloud, .status-badge.cloud { background: #22c55e; }
      .dot.saving, .dot.pending, .status-badge.saving, .status-badge.pending { background: #eab308; }
      .dot.error, .dot.conflict, .status-badge.error, .status-badge.conflict { background: #ef4444; }
      .controls-wrap { display: grid; grid-template-columns: 1fr; margin-left: 8px; opacity: 1; visibility: visible; transition: grid-template-columns 220ms cubic-bezier(0.22, 1, 0.36, 1), margin-left 220ms cubic-bezier(0.22, 1, 0.36, 1), opacity 160ms ease 40ms, visibility 0ms linear 0ms; }
      .bar.collapsed .controls-wrap { grid-template-columns: 0fr; margin-left: 0; opacity: 0; visibility: hidden; pointer-events: none; transition: grid-template-columns 180ms cubic-bezier(0.4, 0, 0.2, 1), margin-left 180ms cubic-bezier(0.4, 0, 0.2, 1), opacity 110ms ease, visibility 0ms linear 180ms; }
      .controls { display: inline-flex; align-items: center; gap: 6px; min-width: 0; overflow: hidden; white-space: nowrap; }
      .label { font-weight: 600; white-space: nowrap; margin-right: 2px; }
      button.action { appearance: none; display: inline-flex; align-items: center; justify-content: center; height: 24px; padding: 0 10px; border: 1px solid rgba(255,255,255,0.16); background: rgba(255,255,255,0.09); color: inherit; font: inherit; font-weight: 500; line-height: 1; border-radius: 999px; cursor: pointer; white-space: nowrap; transition: background-color 140ms ease; }
      button.action:hover { background: rgba(255,255,255,0.17); }
      button.action:disabled { opacity: 0.55; cursor: default; }
      button.action.primary { background: #2ea06a; border-color: #2ea06a; color: #ffffff; }
      button.action.primary:hover { background: #268a5a; }
      @keyframes panel-in { from { opacity: 0; transform: translateY(6px) scale(0.98); } to { opacity: 1; transform: translateY(0) scale(1); } }
      .panel { display: none; width: min(340px, calc(100vw - 24px)); padding: 10px; border-radius: 16px; background: #151515; color: #ededed; border: 1px solid rgba(255,255,255,0.14); box-shadow: 0 8px 24px rgba(0,0,0,0.32); font-size: 12px; line-height: 1.4; transform-origin: bottom right; }
      .panel.open { display: block; animation: panel-in 180ms cubic-bezier(0.22, 1, 0.36, 1); }
      .panel p { margin: 0 0 8px; padding: 0 2px; }
      .link-row { display: flex; gap: 6px; align-items: center; }
      .link-input { flex: 1; min-width: 0; height: 28px; font: 11px ui-monospace, SFMono-Regular, Menlo, monospace; padding: 0 8px; border-radius: 6px; border: 1px solid rgba(255,255,255,0.18); background: #222222; color: #ededed; }
      .panel button.action { height: 28px; padding: 0 10px; border-radius: 6px; }
      .err { color: #ef4444; margin-top: 6px; padding: 0 2px; }
      [hidden] { display: none !important; }
      @media (prefers-reduced-motion: reduce) {
        .bar, .mark, .status-badge, .controls-wrap, button.action { transition: none; }
        .panel.open { animation: none; }
      }
    </style>
    <div class="shell" id="shell" role="region" aria-label="Bonsai storage sync">
      <div class="panel" id="panel">
        <p id="panel-note">Bookmark or share this private link to open your saved data on another device.</p>
        <div class="link-row">
          <input id="link-input" class="link-input" readonly aria-label="Cloud sync link" />
          <button type="button" class="action" id="copy-panel">Copy</button>
        </div>
        <div class="err" id="panel-error" hidden></div>
      </div>
      <div class="bar collapsed" id="bar">
        <button type="button" class="logo-btn" id="logo-btn" aria-label="Bonsai storage" aria-expanded="false" title="Bonsai storage">
          <span class="mark"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 17V9.5"/><path d="M12 13.5c1.8 0 3.2-.8 4-2"/><path d="M12 11.5c-1.6 0-2.8-.7-3.5-1.8"/><path d="M6.5 10.5a3.2 3.2 0 0 1 .4-6.3A4.5 4.5 0 0 1 15.8 5a3.5 3.5 0 0 1 .7 6.9"/><path d="M7 17h10l-1.2 3.2a1 1 0 0 1-.9.8H9.1a1 1 0 0 1-.9-.8L7 17Z"/></svg></span>
          <span class="status-badge" id="status-badge"></span>
        </button>
        <div class="controls-wrap" id="controls-wrap" aria-hidden="true">
          <div class="controls" id="controls">
            <span class="dot" id="dot"></span>
            <span class="label" id="label">Local storage</span>
            <button type="button" class="action primary" id="sync-btn">Sync to cloud</button>
            <button type="button" class="action primary" id="flush-btn" hidden>Sync now</button>
            <button type="button" class="action" id="link-btn" hidden>Sync link</button>
            <button type="button" class="action" id="reload-btn" hidden>Reload</button>
            <button type="button" class="action" id="local-btn" hidden>Use local</button>
          </div>
        </div>
      </div>
    </div>`;

  const shell = shadow.getElementById("shell")!;
  const bar = shadow.getElementById("bar")!;
  const logoBtn = shadow.getElementById("logo-btn") as HTMLButtonElement;
  const statusBadge = shadow.getElementById("status-badge")!;
  const controlsWrap = shadow.getElementById("controls-wrap")!;
  const dot = shadow.getElementById("dot")!;
  const label = shadow.getElementById("label")!;
  const syncBtn = shadow.getElementById("sync-btn") as HTMLButtonElement;
  const flushBtn = shadow.getElementById("flush-btn") as HTMLButtonElement;
  const linkBtn = shadow.getElementById("link-btn") as HTMLButtonElement;
  const reloadBtn = shadow.getElementById("reload-btn") as HTMLButtonElement;
  const localBtn = shadow.getElementById("local-btn") as HTMLButtonElement;
  const panel = shadow.getElementById("panel")!;
  const linkInput = shadow.getElementById("link-input") as HTMLInputElement;
  const copyPanelBtn = shadow.getElementById("copy-panel") as HTMLButtonElement;
  const panelError = shadow.getElementById("panel-error")!;

  let hovered = false;
  let pinned = false;
  let panelOpen = false;
  let hoverTimer: ReturnType<typeof setTimeout> | null = null;
  let copyTimer: ReturnType<typeof setTimeout> | null = null;
  let busy = false;
  let lastMode: StorageBackendMode = runtime.getMode();

  function isExpanded(status: StorageStatus) {
    return (
      hovered ||
      pinned ||
      panelOpen ||
      busy ||
      status.syncState === "conflict" ||
      status.syncState === "error"
    );
  }

  function render(status: StorageStatus) {
    if (status.mode !== lastMode) {
      lastMode = status.mode;
      options.onModeChange?.(status.mode, status);
    }
    const stateClass =
      status.syncState === "error"
        ? "error"
        : status.syncState === "conflict"
          ? "conflict"
          : status.syncState === "saving" ||
              status.syncState === "loading" ||
              status.syncState === "pending"
            ? status.syncState
            : status.mode === "cloud"
              ? "cloud"
              : "";
    dot.className = stateClass ? `dot ${stateClass}` : "dot";
    statusBadge.className = stateClass
      ? `status-badge ${stateClass}`
      : "status-badge";

    const expanded = isExpanded(status);
    bar.classList.toggle("collapsed", !expanded);
    controlsWrap.setAttribute("aria-hidden", String(!expanded));
    (controlsWrap as HTMLElement & { inert?: boolean }).inert = !expanded;
    logoBtn.setAttribute("aria-expanded", String(expanded));

    if (status.mode === "local") {
      label.textContent = "Local storage";
      logoBtn.title = "Bonsai · Local storage";
      syncBtn.hidden = false;
      syncBtn.disabled = busy;
      syncBtn.textContent = busy ? "Creating link…" : "Sync to cloud";
      flushBtn.hidden = true;
      linkBtn.hidden = true;
      reloadBtn.hidden = true;
      localBtn.hidden = true;
      panelOpen = false;
    } else {
      const isAccount = status.authMode === "account";
      const text =
        status.syncState === "saving"
          ? isAccount
            ? "Saving to account…"
            : "Saving to cloud…"
          : status.syncState === "loading"
            ? "Loading cloud…"
            : status.syncState === "pending"
              ? "Unsynced changes"
              : status.syncState === "conflict"
                ? "Cloud conflict"
                : status.syncState === "error"
                  ? "Cloud error"
                  : isAccount
                    ? "Account synced"
                    : "Cloud synced";
      label.textContent = text;
      logoBtn.title = `Bonsai · ${text}`;
      syncBtn.hidden = true;
      flushBtn.hidden = !(
        status.hasUnsyncedChanges &&
        status.syncState !== "saving" &&
        status.syncState !== "conflict"
      );
      flushBtn.disabled = busy;
      linkBtn.hidden = isAccount || !status.shareUrl;
      reloadBtn.hidden =
        status.syncState !== "conflict" && status.syncState !== "error";
      localBtn.hidden = false;
      localBtn.disabled = busy;
      linkInput.value = status.shareUrl ?? "";
    }
    panel.classList.toggle(
      "open",
      expanded && panelOpen && status.mode === "cloud" && !!status.shareUrl,
    );
    panelError.hidden = !status.error;
    panelError.textContent = status.error ?? "";
  }

  async function copyLink() {
    const shareUrl = runtime.getShareUrl();
    if (!shareUrl) return;
    linkInput.value = shareUrl;
    let copied = false;
    try {
      await navigator.clipboard.writeText(shareUrl);
      copied = true;
    } catch {
      linkInput.focus();
      linkInput.select();
    }
    if (copyTimer) clearTimeout(copyTimer);
    copyPanelBtn.textContent = copied ? "Copied" : "Select & Copy";
    copyTimer = setTimeout(() => {
      copyPanelBtn.textContent = "Copy";
    }, 1800);
  }

  shell.addEventListener("pointerenter", (event) => {
    if (event.pointerType !== "mouse") return;
    if (hoverTimer) {
      clearTimeout(hoverTimer);
      hoverTimer = null;
    }
    hovered = true;
    render(runtime.getStatus());
  });

  shell.addEventListener("pointerleave", (event) => {
    if (event.pointerType !== "mouse") return;
    if (hoverTimer) clearTimeout(hoverTimer);
    hoverTimer = setTimeout(() => {
      hoverTimer = null;
      hovered = false;
      render(runtime.getStatus());
    }, 180);
  });

  logoBtn.onclick = () => {
    pinned = !pinned;
    if (!pinned) {
      hovered = false;
      panelOpen = false;
    }
    render(runtime.getStatus());
  };

  const onOutsidePointer = (event: Event) => {
    if (!pinned && !panelOpen) return;
    if (!event.composedPath().includes(host)) {
      pinned = false;
      hovered = false;
      panelOpen = false;
      render(runtime.getStatus());
    }
  };
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === "Escape" && (pinned || panelOpen || hovered)) {
      pinned = false;
      hovered = false;
      panelOpen = false;
      render(runtime.getStatus());
    }
  };
  document.addEventListener("pointerdown", onOutsidePointer);
  document.addEventListener("keydown", onKeyDown);

  syncBtn.onclick = async () => {
    if (busy) return;
    busy = true;
    pinned = true;
    render(runtime.getStatus());
    try {
      const res = await runtime.enableCloudSync();
      if (res.shareUrl) {
        panelOpen = true;
        render(runtime.getStatus());
        await copyLink();
      }
    } catch {
      panelOpen = true;
    } finally {
      busy = false;
      render(runtime.getStatus());
    }
  };

  flushBtn.onclick = async () => {
    if (busy) return;
    busy = true;
    render(runtime.getStatus());
    try {
      await runtime.flush();
    } finally {
      busy = false;
      render(runtime.getStatus());
    }
  };

  linkBtn.onclick = () => {
    panelOpen = !panelOpen;
    if (panelOpen) pinned = true;
    render(runtime.getStatus());
    if (panelOpen) void copyLink();
  };

  copyPanelBtn.onclick = () => {
    void copyLink();
  };

  reloadBtn.onclick = async () => {
    if (busy) return;
    busy = true;
    render(runtime.getStatus());
    if (options.onReload) {
      try {
        const fresh = await runtime.reload();
        options.onReload(fresh);
      } finally {
        busy = false;
        render(runtime.getStatus());
      }
    } else {
      runtime.resetCloudForReload();
      location.reload();
    }
  };

  localBtn.onclick = async () => {
    if (busy) return;
    busy = true;
    render(runtime.getStatus());
    try {
      await runtime.useLocalStorage({ copyToLocal: true, deleteRemote: false });
      panelOpen = false;
    } finally {
      busy = false;
      render(runtime.getStatus());
    }
  };

  const unsubscribe = runtime.subscribe(render);
  render(runtime.getStatus());
  (options.container ?? document.body).append(host);

  const unmount = () => {
    unsubscribe();
    document.removeEventListener("pointerdown", onOutsidePointer);
    document.removeEventListener("keydown", onKeyDown);
    if (hoverTimer) clearTimeout(hoverTimer);
    if (copyTimer) clearTimeout(copyTimer);
    host.remove();
    if (unmountActiveSwitcher === unmount) unmountActiveSwitcher = null;
  };
  unmountActiveSwitcher = unmount;
  return unmount;
}
