import type {
  DocumentMetadata,
  FolderRecord,
} from "../../../../../packages/contracts/src/index";

export interface FolderTreeIndex {
  byId: Map<string, FolderRecord>;
  childrenByParent: Map<string | null, FolderRecord[]>;
  spaces: FolderRecord[];
  getPath: (folderId: string | null) => FolderRecord[];
  getPathLabel: (folderId: string | null) => string;
  getRootSpaceId: (folderId: string | null) => string | null;
  getDepth: (folderId: string | null) => number;
  getSubtreeIds: (folderId: string) => Set<string>;
  isDescendant: (candidateId: string, ancestorId: string) => boolean;
  flattenTree: (
    rootParentId?: string | null,
  ) => Array<{ folder: FolderRecord; depth: number; pathLabel: string }>;
}

export function buildFolderTreeIndex(folders: FolderRecord[]): FolderTreeIndex {
  const byId = new Map<string, FolderRecord>();
  const childrenByParent = new Map<string | null, FolderRecord[]>();

  for (const folder of folders) {
    byId.set(folder.id, folder);
    const siblings = childrenByParent.get(folder.parentId) ?? [];
    siblings.push(folder);
    childrenByParent.set(folder.parentId, siblings);
  }

  for (const siblings of childrenByParent.values()) {
    siblings.sort((a, b) => a.name.localeCompare(b.name));
  }

  const spaces = childrenByParent.get(null) ?? [];

  const getPath = (folderId: string | null): FolderRecord[] => {
    if (!folderId) return [];
    const chain: FolderRecord[] = [];
    const visited = new Set<string>();
    let cursor: string | null = folderId;
    while (cursor && !visited.has(cursor)) {
      visited.add(cursor);
      const node = byId.get(cursor);
      if (!node) break;
      chain.unshift(node);
      cursor = node.parentId;
    }
    return chain;
  };

  const getPathLabel = (folderId: string | null): string =>
    getPath(folderId)
      .map((f) => f.name)
      .join(" / ");

  const getRootSpaceId = (folderId: string | null): string | null => {
    const chain = getPath(folderId);
    return chain[0]?.id ?? null;
  };

  const getDepth = (folderId: string | null): number =>
    Math.max(0, getPath(folderId).length - 1);

  const getSubtreeIds = (folderId: string): Set<string> => {
    const ids = new Set<string>();
    const stack = [folderId];
    while (stack.length > 0) {
      const current = stack.pop()!;
      if (ids.has(current)) continue;
      ids.add(current);
      for (const child of childrenByParent.get(current) ?? []) {
        stack.push(child.id);
      }
    }
    return ids;
  };

  const isDescendant = (candidateId: string, ancestorId: string): boolean => {
    if (candidateId === ancestorId) return true;
    return getPath(candidateId).some((f) => f.id === ancestorId);
  };

  const flattenTree = (
    rootParentId: string | null = null,
  ): Array<{ folder: FolderRecord; depth: number; pathLabel: string }> => {
    const out: Array<{
      folder: FolderRecord;
      depth: number;
      pathLabel: string;
    }> = [];
    const visit = (parentId: string | null, depth: number, prefix: string) => {
      for (const child of childrenByParent.get(parentId) ?? []) {
        const pathLabel = prefix ? `${prefix} / ${child.name}` : child.name;
        out.push({ folder: child, depth, pathLabel });
        visit(child.id, depth + 1, pathLabel);
      }
    };
    visit(rootParentId, 0, "");
    return out;
  };

  return {
    byId,
    childrenByParent,
    spaces,
    getPath,
    getPathLabel,
    getRootSpaceId,
    getDepth,
    getSubtreeIds,
    isDescendant,
    flattenTree,
  };
}

export type FileCategory =
  | "html"
  | "quiz"
  | "deck"
  | "pdf"
  | "image"
  | "markdown"
  | "office"
  | "csv"
  | "code"
  | "text"
  | "binary";

export function getFileExtension(filename: string): string {
  const dot = filename.lastIndexOf(".");
  if (dot <= 0 || dot === filename.length - 1) return "";
  return filename.slice(dot).toLowerCase();
}

export function getFileCategory(doc: DocumentMetadata): FileCategory {
  if (doc.kind === "quiz") return "quiz";
  if (doc.kind === "deck") return "deck";
  if (doc.kind === "html") return "html";
  const mime = (doc.mimeType ?? "").toLowerCase();
  const ext = getFileExtension(doc.filename);

  if (mime === "application/pdf" || ext === ".pdf") return "pdf";
  if (
    mime.startsWith("image/") ||
    [".png", ".jpg", ".jpeg", ".webp", ".gif", ".heic", ".heif", ".svg"].includes(ext)
  ) {
    return "image";
  }
  if (mime === "text/markdown" || ext === ".md" || ext === ".markdown") {
    return "markdown";
  }
  if (
    mime === "text/csv" ||
    mime === "text/tab-separated-values" ||
    ext === ".csv" ||
    ext === ".tsv"
  ) {
    return "csv";
  }
  if (
    [".docx", ".pptx", ".xlsx", ".doc", ".ppt", ".xls", ".rtf"].includes(ext) ||
    mime.includes("officedocument") ||
    mime.includes("msword") ||
    mime.includes("ms-powerpoint") ||
    mime.includes("ms-excel")
  ) {
    return "office";
  }
  if (
    [
      ".py",
      ".js",
      ".mjs",
      ".ts",
      ".tsx",
      ".jsx",
      ".java",
      ".c",
      ".cpp",
      ".h",
      ".cs",
      ".go",
      ".rs",
      ".sql",
      ".css",
      ".sh",
      ".json",
      ".xml",
      ".yaml",
      ".yml",
      ".tex",
      ".ipynb",
    ].includes(ext)
  ) {
    return "code";
  }
  if (mime.startsWith("text/") || ext === ".txt") {
    return "text";
  }
  return "binary";
}

export interface FileBadgeStyle {
  label: string;
  shortLabel: string;
  className: string;
}

export function getFileBadge(doc: DocumentMetadata): FileBadgeStyle {
  const category = getFileCategory(doc);
  const ext = getFileExtension(doc.filename).replace(/^\./, "").toUpperCase();

  switch (category) {
    case "quiz":
      return {
        label: "Quiz",
        shortLabel: "Q",
        className:
          "border-primary-border bg-primary-soft text-primary-text",
      };
    case "deck":
      return {
        label: "Deck",
        shortLabel: "FC",
        className:
          "border-violet-500/30 bg-violet-500/12 text-violet-600 dark:text-violet-400",
      };
    case "html":
      return {
        label: "HTML",
        shortLabel: "</>",
        className: "border-border bg-surface-elevated text-secondary",
      };
    case "pdf":
      return {
        label: "PDF",
        shortLabel: "PDF",
        className:
          "border-rose-500/30 bg-rose-500/12 text-rose-500 dark:text-rose-400",
      };
    case "image":
      return {
        label: ext || "IMG",
        shortLabel: "IMG",
        className:
          "border-violet-500/30 bg-violet-500/12 text-violet-600 dark:text-violet-400",
      };
    case "markdown":
      return {
        label: "MD",
        shortLabel: "MD",
        className:
          "border-sky-500/30 bg-sky-500/12 text-sky-600 dark:text-sky-400",
      };
    case "office":
      return {
        label: ext || "DOC",
        shortLabel: ext.slice(0, 3) || "DOC",
        className:
          "border-blue-500/30 bg-blue-500/12 text-blue-600 dark:text-blue-400",
      };
    case "csv":
      return {
        label: ext || "CSV",
        shortLabel: "CSV",
        className:
          "border-emerald-500/30 bg-emerald-500/12 text-emerald-600 dark:text-emerald-400",
      };
    case "code":
      return {
        label: ext || "CODE",
        shortLabel: (ext || "SRC").slice(0, 3),
        className:
          "border-amber-500/30 bg-amber-500/12 text-amber-600 dark:text-amber-400",
      };
    case "text":
      return {
        label: ext || "TXT",
        shortLabel: "TXT",
        className: "border-border bg-surface-elevated text-secondary",
      };
    default:
      return {
        label: ext || "FILE",
        shortLabel: (ext || "DOC").slice(0, 3),
        className: "border-border bg-surface-elevated text-muted-foreground",
      };
  }
}

export function getAiAccessStatus(doc: DocumentMetadata): {
  ready: boolean;
  label: string;
} {
  if (doc.kind === "quiz") {
    return { ready: true, label: "Structured Quiz · MCP Ready" };
  }
  if (doc.kind === "deck") {
    return { ready: true, label: "Flashcard Deck · Spaced Repetition" };
  }
  if (doc.kind === "html") {
    return { ready: true, label: "HTML Study Guide · MCP Ready" };
  }
  const cat = getFileCategory(doc);
  if (cat === "image") {
    return { ready: true, label: "Vision Ready · MCP Accessible" };
  }
  if (
    doc.hasExtractedText ||
    cat === "markdown" ||
    cat === "text" ||
    cat === "csv" ||
    cat === "code"
  ) {
    return { ready: true, label: "Text Indexed · MCP Ready" };
  }
  return { ready: true, label: "Stored in R2 · MCP Accessible" };
}

export interface DroppedFileEntry {
  file: File;
  relativeFolderPath: string[];
}

interface WebKitFileEntry {
  isFile: true;
  isDirectory: false;
  name: string;
  file: (success: (file: File) => void, error?: (err: unknown) => void) => void;
}

interface WebKitDirectoryEntry {
  isFile: false;
  isDirectory: true;
  name: string;
  createReader: () => {
    readEntries: (
      success: (entries: WebKitEntry[]) => void,
      error?: (err: unknown) => void,
    ) => void;
  };
}

type WebKitEntry = WebKitFileEntry | WebKitDirectoryEntry;

async function readAllDirectoryEntries(
  dirEntry: WebKitDirectoryEntry,
): Promise<WebKitEntry[]> {
  const reader = dirEntry.createReader();
  const all: WebKitEntry[] = [];
  while (true) {
    const batch = await new Promise<WebKitEntry[]>((resolve) => {
      reader.readEntries(
        (entries) => resolve(entries),
        () => resolve([]),
      );
    });
    if (batch.length === 0) break;
    all.push(...batch);
  }
  return all;
}

async function traverseEntry(
  entry: WebKitEntry,
  folderPath: string[],
  out: DroppedFileEntry[],
): Promise<void> {
  if (entry.isFile) {
    if (entry.name.startsWith(".") || entry.name === "Thumbs.db") return;
    const file = await new Promise<File | null>((resolve) => {
      entry.file(
        (f) => resolve(f),
        () => resolve(null),
      );
    });
    if (file && file.size > 0) {
      out.push({ file, relativeFolderPath: folderPath });
    }
    return;
  }
  if (entry.isDirectory) {
    if (entry.name.startsWith(".") || entry.name === "__MACOSX") return;
    const children = await readAllDirectoryEntries(entry);
    const nextPath = [...folderPath, entry.name];
    for (const child of children) {
      await traverseEntry(child, nextPath, out);
    }
  }
}

/**
 * Extracts all dropped files AND recursively walks dropped OS folders
 * (preserving nested subfolder paths!) using `webkitGetAsEntry`.
 */
export async function extractDroppedFiles(
  dataTransfer: DataTransfer,
): Promise<DroppedFileEntry[]> {
  // Snapshot files synchronously before any async entry traversal, because browsers
  // clear `dataTransfer.files` once the synchronous `drop` event turn finishes.
  const fallbackFiles = Array.from(dataTransfer.files ?? [])
    .filter((file) => file.size > 0)
    .map((file) => ({ file, relativeFolderPath: [] as string[] }));

  const items = Array.from(dataTransfer.items ?? []);
  const entries: WebKitEntry[] = [];
  for (const item of items) {
    const getter = (
      item as DataTransferItem & { webkitGetAsEntry?: () => WebKitEntry | null }
    ).webkitGetAsEntry;
    if (typeof getter === "function") {
      const entry = getter.call(item);
      if (entry) entries.push(entry);
    }
  }

  if (entries.length > 0) {
    const out: DroppedFileEntry[] = [];
    for (const entry of entries) {
      await traverseEntry(entry, [], out);
    }
    if (out.length > 0) return out;
  }

  return fallbackFiles;
}

export const DRIVE_FILE_ACCEPT =
  ".apkg,.colpkg,.pdf,.docx,.pptx,.xlsx,.md,.markdown,.txt,.csv,.tsv,.json,.html,.htm,.png,.jpg,.jpeg,.webp,.gif,.heic,.heif,.svg,.py,.js,.ts,.tsx,.jsx,.java,.c,.cpp,.sql,.tex,.yaml,.yml,.xml,.ipynb";
