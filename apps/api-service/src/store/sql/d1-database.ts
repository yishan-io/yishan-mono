import type { SqlDatabase, SqlStatement } from "@/store/sql/types";

/** SqlDatabase over a Cloudflare D1 binding. `batch` is a D1 transaction. */
export class D1SqlDatabase implements SqlDatabase {
  constructor(private readonly db: D1Database) {}

  private prepare(sql: string, params: unknown[] = []): D1PreparedStatement {
    return this.db.prepare(sql).bind(...params);
  }

  first<T>(sql: string, params?: unknown[]): Promise<T | null> {
    return this.prepare(sql, params).first<T>();
  }

  async all<T>(sql: string, params?: unknown[]): Promise<T[]> {
    return (await this.prepare(sql, params).all<T>()).results;
  }

  async run(sql: string, params?: unknown[]): Promise<{ changes: number }> {
    return { changes: (await this.prepare(sql, params).run()).meta.changes };
  }

  async batch(statements: SqlStatement[]): Promise<{ changes: number }[]> {
    const results = await this.db.batch(statements.map((s) => this.prepare(s.sql, s.params)));
    return results.map((r) => ({ changes: r.meta.changes }));
  }
}
