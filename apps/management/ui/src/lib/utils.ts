import { MAX_HTML_BYTES } from "../../../../../packages/contracts/src/index";

export type ClassValue = string | false | null | undefined;

export function cn(...inputs: ClassValue[]): string {
  return inputs.filter(Boolean).join(" ");
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  const mb = kb / 1024;
  if (mb < 1024) return `${Number.isInteger(mb) ? mb : mb.toFixed(1)} MB`;
  const gb = mb / 1024;
  return `${Number.isInteger(gb) ? gb : gb.toFixed(1)} GB`;
}

const dateFormatter = new Intl.DateTimeFormat(undefined, {
  month: "short",
  day: "numeric",
  year: "numeric",
});

const sameYearDateFormatter = new Intl.DateTimeFormat(undefined, {
  month: "short",
  day: "numeric",
});

const dateTimeFormatter = new Intl.DateTimeFormat(undefined, {
  month: "short",
  day: "numeric",
  year: "numeric",
  hour: "numeric",
  minute: "2-digit",
});

export function formatDate(value: string): string {
  return dateFormatter.format(new Date(value));
}

export function formatCompactDate(value: string): string {
  const date = new Date(value);
  if (date.getFullYear() === new Date().getFullYear()) {
    return sameYearDateFormatter.format(date);
  }
  return dateFormatter.format(date);
}

export function formatDateTime(value: string): string {
  return dateTimeFormatter.format(new Date(value));
}

export async function readHtmlFile(file: File): Promise<string> {
  if (file.size > MAX_HTML_BYTES) {
    throw new Error("HTML exceeds the 1 MiB limit.");
  }
  if (!file.name.toLowerCase().endsWith(".html")) {
    throw new Error("Choose a .html file.");
  }
  try {
    return new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(
      await file.arrayBuffer(),
    );
  } catch {
    throw new Error("Choose a valid UTF-8 HTML file.");
  }
}
