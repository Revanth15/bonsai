export interface PutImmutableBlobOptions {
  contentType: string;
  sha256: string;
  customMetadata?: Record<string, string>;
  allowOverwrite?: boolean;
}

export interface PutImmutableBlobResult {
  written: boolean;
  object: R2Object | null;
}

export async function putImmutableBlob(
  bucket: R2Bucket,
  key: string,
  bytes: Uint8Array,
  options: PutImmutableBlobOptions,
): Promise<PutImmutableBlobResult> {
  const putOptions: R2PutOptions = {
    httpMetadata: {
      contentType: options.contentType,
      cacheControl: "public, max-age=31536000, immutable",
    },
    customMetadata: options.customMetadata,
    sha256: options.sha256,
    ...(options.allowOverwrite ? {} : { onlyIf: { etagDoesNotMatch: "*" } }),
  };

  const object = await bucket.put(key, bytes, putOptions);
  return {
    written: object !== null,
    object,
  };
}

export async function getBlobBytes(
  bucket: R2Bucket,
  key: string,
): Promise<Uint8Array | null> {
  const object = await bucket.get(key);
  if (!object) return null;
  const buffer = await object.arrayBuffer();
  return new Uint8Array(buffer);
}

const utf8ExactDecoder = new TextDecoder("utf-8", {
  fatal: false,
  ignoreBOM: true,
});

export async function getBlobText(
  bucket: R2Bucket,
  key: string,
): Promise<string | null> {
  const bytes = await getBlobBytes(bucket, key);
  if (!bytes) return null;
  return utf8ExactDecoder.decode(bytes);
}

export async function headBlob(
  bucket: R2Bucket,
  key: string,
): Promise<R2Object | null> {
  return bucket.head(key);
}

export async function deleteBlobs(
  bucket: R2Bucket,
  keys: readonly string[],
): Promise<void> {
  const unique = Array.from(new Set(keys.filter(Boolean)));
  if (unique.length === 0) return;

  // R2 delete(keys[]) supports up to 1,000 keys per call.
  const chunkSize = 1000;
  for (let i = 0; i < unique.length; i += chunkSize) {
    const chunk = unique.slice(i, i + chunkSize);
    await bucket.delete(chunk.length === 1 ? chunk[0] : chunk);
  }
}

export async function listBlobKeysByPrefix(
  bucket: R2Bucket,
  prefix: string,
): Promise<string[]> {
  const keys: string[] = [];
  let cursor: string | undefined;
  do {
    const listing = await bucket.list({ prefix, cursor, limit: 1000 });
    for (const obj of listing.objects) {
      if (obj.key) keys.push(obj.key);
    }
    cursor = listing.truncated ? listing.cursor : undefined;
  } while (cursor);
  return keys;
}
