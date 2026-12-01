import { htmlObjectKey } from "../../contracts/src/index";
import { checksum } from "../../contracts/src/http";
import * as store from "../../storage/src/index";

export interface BackfillOptions {
  db: store.D1Queryable;
  bucket: R2Bucket;
  batchSize?: number;
  dryRun?: boolean;
  verify?: boolean;
  onProgress?: (event: {
    documentId: string;
    r2Key: string;
    status: "migrated" | "dry_run" | "skipped" | "failed";
    error?: string;
  }) => void;
}

export interface BackfillReport {
  scanned: number;
  migrated: number;
  dryRun: number;
  skipped: number;
  failed: number;
  bytesMigrated: number;
  errors: Array<{ documentId: string; message: string }>;
}

/**
 * Migrates legacy inline D1 `documents.html` rows into immutable R2 blobs,
 * records corresponding `document_versions` entries, verifies checksums,
 * and nulls out `documents.html` once durably stored in R2.
 */
export async function backfillLegacyDocuments(
  options: BackfillOptions,
): Promise<BackfillReport> {
  const batchSize = Math.max(1, Math.min(options.batchSize ?? 50, 500));
  const dryRun = Boolean(options.dryRun);
  const verify = options.verify ?? true;

  const report: BackfillReport = {
    scanned: 0,
    migrated: 0,
    dryRun: 0,
    skipped: 0,
    failed: 0,
    bytesMigrated: 0,
    errors: [],
  };

  const processedIds = new Set<string>();

  for (;;) {
    const batch = await store.listLegacyInlineDocuments(options.db, batchSize);
    const pending = batch.filter((row) => !processedIds.has(row.id));
    if (pending.length === 0) break;

    for (const row of pending) {
      processedIds.add(row.id);
      report.scanned++;

      const bytes = new TextEncoder().encode(row.html);
      const sha256 = await checksum(bytes);
      const r2Key = htmlObjectKey(row.workspace_id, row.id, row.version);

      if (dryRun) {
        report.dryRun++;
        report.bytesMigrated += bytes.length;
        options.onProgress?.({
          documentId: row.id,
          r2Key,
          status: "dry_run",
        });
        continue;
      }

      try {
        await store.putImmutableBlob(options.bucket, r2Key, bytes, {
          contentType: "text/html; charset=utf-8",
          sha256,
          allowOverwrite: true, // Idempotent re-runs of backfill are safe.
          customMetadata: {
            documentId: row.id,
            workspaceId: row.workspace_id,
            version: String(row.version),
            kind: row.kind,
            sha256,
            backfilled: "true",
          },
        });

        if (verify) {
          const storedBytes = await store.getBlobBytes(options.bucket, r2Key);
          if (!storedBytes) {
            throw new Error(`Verification failed: ${r2Key} missing from R2.`);
          }
          const verifiedSha = await checksum(storedBytes);
          if (verifiedSha !== sha256) {
            throw new Error(
              `Verification failed: checksum mismatch for ${r2Key}.`,
            );
          }
        }

        const updated = await store.markDocumentBackfilledToR2(options.db, {
          documentId: row.id,
          workspaceId: row.workspace_id,
          version: row.version,
          kind: row.kind,
          r2Key,
          sizeBytes: bytes.length,
          contentSha256: sha256,
          versionId: crypto.randomUUID(),
          createdBy: row.owner_id,
          createdAt: row.created_at,
        });

        if (updated) {
          report.migrated++;
          report.bytesMigrated += bytes.length;
          options.onProgress?.({
            documentId: row.id,
            r2Key,
            status: "migrated",
          });
        } else {
          report.skipped++;
          options.onProgress?.({
            documentId: row.id,
            r2Key,
            status: "skipped",
          });
        }
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        report.failed++;
        report.errors.push({ documentId: row.id, message });
        options.onProgress?.({
          documentId: row.id,
          r2Key,
          status: "failed",
          error: message,
        });
      }
    }

    if (dryRun || batch.length < batchSize) break;
  }

  return report;
}
