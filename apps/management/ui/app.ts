import type {
  DocumentMetadata,
  DocumentList,
} from "../../../packages/contracts/src/index";
const el = <T extends HTMLElement = HTMLElement>(id: string) =>
  document.getElementById(id) as T;
let documents: DocumentMetadata[] = [],
  selected: DocumentMetadata | undefined,
  cursor: string | null = null,
  loadingMore = false,
  listGeneration = 0,
  selectionGeneration = 0;
function message(text: string, error = false) {
  const node = el("message");
  node.textContent = text;
  node.className = error ? "error" : "";
  node.hidden = !text;
}
el("message").onclick = () => message("");
async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, init);
  if (!response.ok) {
    const data = await response.json().catch(() => null);
    throw new Error(
      data?.error?.message ?? `Request failed (${response.status}).`,
    );
  }
  return response.status === 204 ? (undefined as T) : response.json();
}
async function act(action: () => Promise<void>) {
  try {
    await action();
  } catch (e) {
    message(e instanceof Error ? e.message : "Something went wrong.", true);
  }
}
const size = (bytes: number) =>
  bytes < 1024 ? `${bytes} B` : `${(bytes / 1024).toFixed(1)} KB`;
const date = (value: string) =>
  new Date(value).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
const moreButton = el<HTMLButtonElement>("more");
const sentinel = el("sentinel");
const lazyObserver = new IntersectionObserver(
  (entries) => {
    if (entries.some((entry) => entry.isIntersecting) && cursor && !loadingMore)
      void act(() => load(true));
  },
  { root: el("library-scroll"), rootMargin: "160px" },
);
function refreshObserver() {
  lazyObserver.unobserve(sentinel);
  if (cursor) lazyObserver.observe(sentinel);
}
function renderList() {
  const list = el("documents");
  list.replaceChildren();
  el("count").textContent = documents.length
    ? String(documents.length) + (cursor ? "+" : "")
    : "";
  if (!documents.length) {
    const empty = document.createElement("p");
    empty.className = "empty";
    empty.textContent = el<HTMLInputElement>("search").value
      ? "No matching documents."
      : "Your library is ready. Upload an HTML file to get started.";
    list.append(empty);
  }
  for (const item of documents) {
    const button = document.createElement("button");
    button.className = "document" + (item.id === selected?.id ? " active" : "");
    button.setAttribute("aria-pressed", String(item.id === selected?.id));
    const title = document.createElement("span");
    title.className = "document-title";
    const icon = document.createElement("span");
    icon.className = "file-icon";
    icon.textContent = "</>";
    const text = document.createElement("span");
    text.textContent = item.title;
    title.append(icon, text);
    const meta = document.createElement("div");
    meta.className = "document-meta";
    meta.textContent = `${size(item.sizeBytes)} · ${date(item.updatedAt)}`;
    button.append(title, meta);
    button.onclick = () => void act(() => select(item.id));
    list.append(button);
  }
  moreButton.hidden = !cursor;
  moreButton.disabled = loadingMore;
  moreButton.textContent = loadingMore ? "Loading…" : "Load more";
  refreshObserver();
}
let previewFrame = el<HTMLIFrameElement>("preview");
const previewStage = el("preview-stage");
const previewLoader = el("preview-loader");
const previewLoaderTitle = el("preview-loader-title");
const actionsMenuWrap = el("actions-menu-wrap");
const actionsMenuButton = el<HTMLButtonElement>("more-actions");
const actionsMenu = el("actions-menu");
function setActionsMenuOpen(open: boolean) {
  actionsMenu.hidden = !open;
  actionsMenuButton.setAttribute("aria-expanded", String(open));
}
actionsMenuButton.onclick = (event) => {
  event.stopPropagation();
  setActionsMenuOpen(Boolean(actionsMenu.hidden));
};
document.addEventListener("pointerdown", (event) => {
  if (!actionsMenu.hidden && !actionsMenuWrap.contains(event.target as Node)) {
    setActionsMenuOpen(false);
  }
});
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && !actionsMenu.hidden) {
    setActionsMenuOpen(false);
    actionsMenuButton.focus();
  }
});
el("download").onclick = () => setActionsMenuOpen(false);
const MIN_PREVIEW_LOADER_MS = 140;
const PREVIEW_LOAD_TIMEOUT_MS = 12000;
let previewLoadToken = 0;
let previewLoadedKey: string | null = null;
let previewRevealTimer: ReturnType<typeof setTimeout> | undefined;
let previewFallbackTimer: ReturnType<typeof setTimeout> | undefined;
let previewStartedAt = 0;
function clearPreviewTimers() {
  if (previewRevealTimer !== undefined) {
    clearTimeout(previewRevealTimer);
    previewRevealTimer = undefined;
  }
  if (previewFallbackTimer !== undefined) {
    clearTimeout(previewFallbackTimer);
    previewFallbackTimer = undefined;
  }
}
function setPreviewState(state: "idle" | "loading" | "ready", title?: string) {
  previewStage.dataset.state = state;
  previewLoader.setAttribute("aria-hidden", String(state !== "loading"));
  if (title !== undefined) {
    previewLoaderTitle.textContent = `Loading ${title}…`;
  }
}
function revealPreview(token: number) {
  if (token !== previewLoadToken) return;
  clearPreviewTimers();
  const reducedMotion = window.matchMedia?.(
    "(prefers-reduced-motion: reduce)",
  ).matches;
  const elapsed = performance.now() - previewStartedAt;
  const remaining = reducedMotion
    ? 0
    : Math.max(0, MIN_PREVIEW_LOADER_MS - elapsed);
  const finish = () => {
    if (token !== previewLoadToken) return;
    requestAnimationFrame(() => {
      if (token !== previewLoadToken) return;
      requestAnimationFrame(() => {
        if (token !== previewLoadToken) return;
        setPreviewState("ready");
      });
    });
  };
  if (remaining > 0) {
    previewRevealTimer = setTimeout(finish, remaining);
  } else {
    finish();
  }
}
function attachPreviewListener(frame: HTMLIFrameElement, token: number) {
  frame.addEventListener("load", () => {
    if (frame !== previewFrame || token !== previewLoadToken) return;
    if (previewStage.dataset.state !== "loading") return;
    if (!selected || frame.getAttribute("src") !== selected.viewUrl) return;
    revealPreview(token);
  });
}
function loadPreview(item: DocumentMetadata, forceReload = false) {
  const key = `${item.id}:${item.contentSha256}`;
  if (!forceReload && previewLoadedKey === key) return;
  previewLoadedKey = key;
  const token = ++previewLoadToken;
  clearPreviewTimers();
  previewStartedAt = performance.now();
  setPreviewState("loading", item.title);
  // Replace the iframe node to avoid stale frames, white flash, or browser history entries.
  const nextFrame = previewFrame.cloneNode(false) as HTMLIFrameElement;
  nextFrame.removeAttribute("src");
  attachPreviewListener(nextFrame, token);
  previewFrame.replaceWith(nextFrame);
  previewFrame = nextFrame;
  // Flush the loading mask before starting iframe navigation.
  void previewStage.offsetHeight;
  previewFrame.src = item.viewUrl;
  previewFallbackTimer = setTimeout(() => {
    if (token === previewLoadToken && previewStage.dataset.state === "loading")
      setPreviewState("ready");
  }, PREVIEW_LOAD_TIMEOUT_MS);
}
function resetPreview() {
  ++previewLoadToken;
  previewLoadedKey = null;
  clearPreviewTimers();
  setPreviewState("idle");
  const nextFrame = previewFrame.cloneNode(false) as HTMLIFrameElement;
  nextFrame.removeAttribute("src");
  previewFrame.replaceWith(nextFrame);
  previewFrame = nextFrame;
}
function renderSelected(forceReload = false) {
  setActionsMenuOpen(false);
  el("welcome").hidden = !!selected;
  el("selected").hidden = !selected;
  if (!selected) {
    resetPreview();
    renderList();
    return;
  }
  el("title").textContent = selected.title;
  el("meta").textContent =
    `${selected.filename} · ${size(selected.sizeBytes)} · v${selected.version} · Updated ${date(selected.updatedAt)}`;
  el<HTMLAnchorElement>("open").href = selected.viewUrl;
  el<HTMLAnchorElement>("download").href = selected.downloadUrl;
  loadPreview(selected, forceReload);
  renderList();
}
async function select(id: string, forceReload = false) {
  const generation = ++selectionGeneration;
  const cached = documents.find((doc) => doc.id === id);
  if (cached) {
    selected = cached;
    renderSelected(forceReload);
  }
  const item = await api<DocumentMetadata>(`/v1/documents/${id}`);
  if (generation !== selectionGeneration) return;
  selected = item;
  renderSelected(!cached && forceReload);
}
async function load(append = false) {
  if (append) {
    if (!cursor || loadingMore) return;
    loadingMore = true;
    moreButton.disabled = true;
    moreButton.textContent = "Loading…";
  } else {
    ++listGeneration;
    loadingMore = false;
  }
  const generation = listGeneration;
  try {
    const params = new URLSearchParams({
      limit: "25",
      search: el<HTMLInputElement>("search").value,
    });
    if (append && cursor) params.set("cursor", cursor);
    const data = await api<DocumentList>(`/v1/documents?${params}`);
    if (generation !== listGeneration) return;
    documents = append ? [...documents, ...data.documents] : data.documents;
    cursor = data.nextCursor;
  } finally {
    if (generation === listGeneration) {
      loadingMore = false;
      renderList();
    }
  }
}
async function fileHtml(file: File) {
  if (file.size > 1048576) throw new Error("HTML exceeds the 1 MiB limit.");
  if (!file.name.toLowerCase().endsWith(".html"))
    throw new Error("Choose a .html file.");
  try {
    return new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(
      await file.arrayBuffer(),
    );
  } catch {
    throw new Error("Choose a valid UTF-8 HTML file.");
  }
}
function wireFile(button: string, input: string, replace = false) {
  el(button).onclick = () => {
    if (replace) setActionsMenuOpen(false);
    el<HTMLInputElement>(input).click();
  };
  el<HTMLInputElement>(input).onchange = async () => {
    const control = el<HTMLInputElement>(input),
      file = control.files?.[0];
    control.value = "";
    if (!file) return;
    const target = selected;
    el<HTMLButtonElement>(button).disabled = true;
    await act(async () => {
      const html = await fileHtml(file);
      let item: DocumentMetadata;
      if (replace) {
        if (!target) return;
        item = await api(`/v1/documents/${target.id}/content`, {
          method: "PUT",
          headers: {
            "Content-Type": "text/html; charset=utf-8",
            "If-Match": `"${target.version}"`,
          },
          body: html,
        });
      } else {
        item = await api("/v1/documents", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            title: file.name.replace(/\.html$/i, ""),
            filename: file.name,
            html,
          }),
        });
      }
      ++selectionGeneration;
      selected = item;
      renderSelected(replace);
      await load();
      message(replace ? "Document replaced." : "Document saved.");
    });
    el<HTMLButtonElement>(button).disabled = false;
  };
}
wireFile("upload", "upload-file");
wireFile("replace", "replace-file", true);
el("refresh").onclick = () =>
  void act(async () => {
    await load();
    if (selected) await select(selected.id, true);
  });
moreButton.onclick = () => void act(() => load(true));
let searchTimer: ReturnType<typeof setTimeout>;
el("search").oninput = () => {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(() => void act(() => load()), 200);
};
for (const [button, field] of [
  ["copy-url", "viewUrl"],
  ["copy-id", "id"],
] as const)
  el(button).onclick = () => {
    setActionsMenuOpen(false);
    void act(async () => {
      if (selected) {
        await navigator.clipboard.writeText(selected[field]);
        message(
          field === "id" ? "Document ID copied." : "Viewing link copied.",
        );
      }
    });
  };
el("rename").onclick = () => {
  if (!selected) return;
  el<HTMLInputElement>("rename-title").value = selected.title;
  el<HTMLInputElement>("rename-filename").value = selected.filename;
  el<HTMLDialogElement>("rename-dialog").showModal();
};
el("rename-cancel").onclick = () =>
  el<HTMLDialogElement>("rename-dialog").close();
el<HTMLFormElement>("rename-form").onsubmit = (event) => {
  event.preventDefault();
  void act(async () => {
    if (!selected) return;
    selected = await api(`/v1/documents/${selected.id}`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        "If-Match": `"${selected.version}"`,
      },
      body: JSON.stringify({
        title: el<HTMLInputElement>("rename-title").value,
        filename: el<HTMLInputElement>("rename-filename").value,
      }),
    });
    el<HTMLDialogElement>("rename-dialog").close();
    renderSelected();
    await load();
    message("Document details saved.");
  });
};
el("delete").onclick = () => {
  setActionsMenuOpen(false);
  if (!selected) return;
  el("delete-name").textContent = selected.title;
  el<HTMLDialogElement>("delete-dialog").showModal();
};
el("delete-cancel").onclick = () =>
  el<HTMLDialogElement>("delete-dialog").close();
el<HTMLFormElement>("delete-form").onsubmit = (event) => {
  event.preventDefault();
  void act(async () => {
    if (!selected) return;
    await api(`/v1/documents/${selected.id}`, {
      method: "DELETE",
      headers: { "If-Match": `"${selected.version}"` },
    });
    ++selectionGeneration;
    selected = undefined;
    el<HTMLDialogElement>("delete-dialog").close();
    renderSelected();
    await load();
    message("Document deleted.");
  });
};
const SIDEBAR_STORAGE_KEY = "html-daemon:sidebar-collapsed";
const workspace = el("workspace");
const library = el("library");
const toggleSidebarButton = el<HTMLButtonElement>("toggle-sidebar");
function setSidebarCollapsed(collapsed: boolean, persist = true) {
  workspace.classList.toggle("sidebar-collapsed", collapsed);
  library.hidden = collapsed;
  const label = collapsed ? "Expand sidebar" : "Collapse sidebar";
  toggleSidebarButton.setAttribute("aria-expanded", String(!collapsed));
  toggleSidebarButton.setAttribute("aria-label", label);
  toggleSidebarButton.title = label;
  if (persist) {
    try {
      localStorage.setItem(SIDEBAR_STORAGE_KEY, collapsed ? "1" : "0");
    } catch {
      // Ignore storage errors in restricted contexts.
    }
  }
}
toggleSidebarButton.onclick = () =>
  setSidebarCollapsed(!workspace.classList.contains("sidebar-collapsed"));
document.addEventListener("keydown", (event) => {
  if (
    (event.metaKey || event.ctrlKey) &&
    !event.altKey &&
    !event.shiftKey &&
    event.key.toLowerCase() === "b"
  ) {
    event.preventDefault();
    setSidebarCollapsed(!workspace.classList.contains("sidebar-collapsed"));
  }
});
try {
  if (localStorage.getItem(SIDEBAR_STORAGE_KEY) === "1")
    setSidebarCollapsed(true, false);
} catch {
  // Ignore storage errors in restricted contexts.
}
const THEME_STORAGE_KEY = "html-daemon:theme";
type Theme = "dark" | "light";
const toggleThemeButton = el<HTMLButtonElement>("toggle-theme");
function getTheme(): Theme {
  return document.documentElement.dataset.theme === "light" ? "light" : "dark";
}
function setTheme(theme: Theme, persist = true) {
  document.documentElement.dataset.theme = theme;
  const label =
    theme === "light" ? "Switch to dark mode" : "Switch to light mode";
  toggleThemeButton.setAttribute("aria-label", label);
  toggleThemeButton.title = label;
  if (persist) {
    try {
      localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // Ignore storage errors in restricted contexts.
    }
  }
}
toggleThemeButton.onclick = () =>
  setTheme(getTheme() === "light" ? "dark" : "light");
try {
  const savedTheme = localStorage.getItem(THEME_STORAGE_KEY);
  setTheme(savedTheme === "light" ? "light" : "dark", false);
} catch {
  setTheme("dark", false);
}
void act(() => load());
