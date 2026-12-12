export type PhotoRotationDeg = 0 | 90 | 180 | 270;

const DEFAULT_MAX_DIMENSION = 2048;
const DEFAULT_JPEG_QUALITY = 0.86;
const REENCODE_MIN_BYTES = 900 * 1024;

export function defaultSnapTitle(now: Date = new Date()): string {
  const datePart = now.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
  });
  const timePart = now.toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
  });
  return `Handwritten Tutorial — ${datePart}, ${timePart}`;
}

export function slugifySnapFilename(input: string): string {
  const cleaned = input
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 72);
  return cleaned || "handwritten-tutorial";
}

export function buildSnapPageTitle(
  baseTitle: string,
  pageIndex: number,
  totalPages: number,
): string {
  const trimmed = baseTitle.trim() || "Handwritten Tutorial";
  if (totalPages <= 1) return trimmed;
  return `${trimmed} (Page ${pageIndex + 1})`;
}

export function buildSnapFilename(
  baseTitle: string,
  pageIndex: number,
  totalPages: number,
  extension = ".jpg",
): string {
  const slug = slugifySnapFilename(baseTitle);
  const ext = extension.startsWith(".")
    ? extension.toLowerCase()
    : `.${extension.toLowerCase()}`;
  const pageSuffix = totalPages > 1 ? `-p${pageIndex + 1}` : "";
  return `${slug}${pageSuffix}${ext}`;
}

function inferImageExtension(file: File): string {
  const mime = (file.type || "").toLowerCase();
  if (mime === "image/png") return ".png";
  if (mime === "image/webp") return ".webp";
  if (mime === "image/jpeg" || mime === "image/jpg") return ".jpg";
  if (mime === "image/gif") return ".gif";
  const match = /\.(png|jpe?g|webp|gif|heic|heif)$/i.exec(file.name);
  if (match) {
    const ext = match[1].toLowerCase();
    return ext === "jpeg" ? ".jpg" : `.${ext}`;
  }
  return ".jpg";
}

function loadImageElement(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = (err) => reject(err);
    img.src = url;
  });
}

function canvasToBlob(
  canvas: HTMLCanvasElement,
  mimeType: string,
  quality: number,
): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), mimeType, quality);
  });
}

/**
 * Optimizes a camera-captured image for fast mobile upload & crisp handwritten math OCR/vision:
 * applies optional 90-degree rotation and scales oversized photos down to <= 2048px JPEG.
 * Always falls back safely to the original image file if canvas encoding is unavailable.
 */
export async function prepareCameraPhoto(
  file: File,
  options: {
    rotationDeg: PhotoRotationDeg;
    baseTitle: string;
    pageIndex: number;
    totalPages: number;
    maxDimension?: number;
    quality?: number;
  },
): Promise<File> {
  const maxDim = options.maxDimension ?? DEFAULT_MAX_DIMENSION;
  const quality = options.quality ?? DEFAULT_JPEG_QUALITY;
  const origExt = inferImageExtension(file);
  const fallbackName = buildSnapFilename(
    options.baseTitle,
    options.pageIndex,
    options.totalPages,
    origExt,
  );

  // Skip canvas re-encoding for already compact, unrotated standard images
  const isStandardWebImage =
    origExt === ".jpg" || origExt === ".png" || origExt === ".webp";
  if (
    options.rotationDeg === 0 &&
    isStandardWebImage &&
    file.size > 0 &&
    file.size < REENCODE_MIN_BYTES
  ) {
    return new File([file], fallbackName, {
      type: file.type || (origExt === ".png" ? "image/png" : "image/jpeg"),
      lastModified: file.lastModified || Date.now(),
    });
  }

  if (
    typeof document === "undefined" ||
    typeof URL === "undefined" ||
    typeof URL.createObjectURL !== "function"
  ) {
    return new File([file], fallbackName, {
      type: file.type || "image/jpeg",
      lastModified: file.lastModified || Date.now(),
    });
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await loadImageElement(objectUrl);
    const srcW = img.naturalWidth || img.width;
    const srcH = img.naturalHeight || img.height;
    if (!srcW || !srcH) {
      return new File([file], fallbackName, {
        type: file.type || "image/jpeg",
        lastModified: file.lastModified || Date.now(),
      });
    }

    const longest = Math.max(srcW, srcH);
    const scale = longest > maxDim ? maxDim / longest : 1;
    const drawW = Math.max(1, Math.round(srcW * scale));
    const drawH = Math.max(1, Math.round(srcH * scale));
    const rotated = options.rotationDeg === 90 || options.rotationDeg === 270;

    const canvas = document.createElement("canvas");
    canvas.width = rotated ? drawH : drawW;
    canvas.height = rotated ? drawW : drawH;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      return new File([file], fallbackName, {
        type: file.type || "image/jpeg",
        lastModified: file.lastModified || Date.now(),
      });
    }

    // White background so transparent PNGs/screenshots look clean as JPEG
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    ctx.translate(canvas.width / 2, canvas.height / 2);
    ctx.rotate((options.rotationDeg * Math.PI) / 180);
    ctx.drawImage(img, -drawW / 2, -drawH / 2, drawW, drawH);

    const blob = await canvasToBlob(canvas, "image/jpeg", quality);
    if (!blob || blob.size === 0) {
      return new File([file], fallbackName, {
        type: file.type || "image/jpeg",
        lastModified: file.lastModified || Date.now(),
      });
    }

    const jpegName = buildSnapFilename(
      options.baseTitle,
      options.pageIndex,
      options.totalPages,
      ".jpg",
    );
    return new File([blob], jpegName, {
      type: "image/jpeg",
      lastModified: Date.now(),
    });
  } catch {
    return new File([file], fallbackName, {
      type: file.type || "image/jpeg",
      lastModified: file.lastModified || Date.now(),
    });
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
