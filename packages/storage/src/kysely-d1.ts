import {
  CompiledQuery,
  Kysely,
  SqliteAdapter,
  SqliteIntrospector,
  SqliteQueryCompiler,
  type DatabaseConnection,
  type Dialect,
  type Driver,
  type QueryResult,
} from "kysely";
import type { D1Queryable } from "./session";

function normalizeBindParam(value: unknown): unknown {
  if (value === undefined) return null;
  if (value instanceof Date) return value.toISOString();
  if (typeof value === "boolean") return value ? 1 : 0;
  return value;
}

class D1Connection implements DatabaseConnection {
  constructor(private readonly db: D1Queryable) {}

  async executeQuery<R>(
    compiledQuery: CompiledQuery,
  ): Promise<QueryResult<R>> {
    const params = compiledQuery.parameters.map(normalizeBindParam);
    const stmt = this.db.prepare(compiledQuery.sql).bind(...params);
    const result = await stmt.all<R>();
    const meta = result.meta as
      | { changes?: number; last_row_id?: number }
      | undefined;

    return {
      rows: result.results ?? [],
      numAffectedRows:
        typeof meta?.changes === "number" ? BigInt(meta.changes) : undefined,
      insertId:
        typeof meta?.last_row_id === "number" && meta.last_row_id > 0
          ? BigInt(meta.last_row_id)
          : undefined,
    };
  }

  async *streamQuery<R>(): AsyncIterableIterator<QueryResult<R>> {
    throw new Error("Streaming queries are not supported by Cloudflare D1.");
  }
}

class D1Driver implements Driver {
  constructor(private readonly db: D1Queryable) {}

  async init(): Promise<void> {}

  async acquireConnection(): Promise<DatabaseConnection> {
    return new D1Connection(this.db);
  }

  async beginTransaction(): Promise<void> {
    // Cloudflare D1 does not support interactive BEGIN/COMMIT transactions.
  }

  async commitTransaction(): Promise<void> {}

  async rollbackTransaction(): Promise<void> {}

  async releaseConnection(): Promise<void> {}

  async destroy(): Promise<void> {}
}

export class D1KyselyDialect implements Dialect {
  constructor(private readonly db: D1Queryable) {}

  createAdapter() {
    return new SqliteAdapter();
  }

  createDriver(): Driver {
    return new D1Driver(this.db);
  }

  createIntrospector(db: Kysely<unknown>) {
    return new SqliteIntrospector(db);
  }

  createQueryCompiler() {
    return new SqliteQueryCompiler();
  }
}

export function createD1Kysely(db: D1Queryable): Kysely<unknown> {
  return new Kysely<unknown>({
    dialect: new D1KyselyDialect(db),
  });
}
