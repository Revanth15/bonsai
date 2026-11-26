import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";
import { MAX_HTML_BYTES } from "../../../../../packages/contracts/src/index";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatBytes(bytes: number): string {
  return bytes < 1024 ? `${bytes} B` : `${(bytes / 1024).toFixed(1)} KB`;
}

export function formatDate(value: string): string {
  return new Date(value).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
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
