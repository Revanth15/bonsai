import { MAX_HTML_BYTES } from "../../../packages/contracts/src/index";
import { readJsonObject } from "../../../packages/contracts/src/http";

export {
  readText,
  readTextWithBytes,
  requireType,
  expectedVersion,
  checkFields,
  checkSameOriginMutation,
} from "../../../packages/contracts/src/http";

export function readJson(
  request: Request,
  large = false,
  maxHtmlBytes = MAX_HTML_BYTES,
): Promise<Record<string, unknown>> {
  return readJsonObject(
    request,
    large ? maxHtmlBytes * 6 + 8192 : 16384,
    "DOCUMENT_TOO_LARGE",
  );
}

export function encodeAttachmentFilename(filename: string): string {
  return encodeURIComponent(filename).replace(
    /['()*]/g,
    (c) => "%" + c.charCodeAt(0).toString(16),
  );
}
