import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";

import type { SqlDatabase, SqlStatement } from "@/store/sql/types";

const MIGRATIONS_DIR = join(__dirname, "../../../migrations");

/** In-memory SqlDatabase for tests, with the same migrations D1 runs. */
export class NodeSqliteDatabase implements SqlDatabase {
  private readonly db = new DatabaseSync(":memory:");

  constructor() {
    this.db.exec("PRAGMA foreign_keys = ON");
    for (const file of readdirSync(MIGRATIONS_DIR)
      .filter((f) => f.endsWith(".sql"))
      .sort()) {
      this.db.exec(readFileSync(join(MIGRATIONS_DIR, file), "utf8"));
    }
  }

  private params(params: unknown[] = []): SQLInputValue[] {
    return params.map((p) => (p === undefined ? null : p)) as SQLInputValue[];
  }

  async first<T>(sql: string, params?: unknown[]): Promise<T | null> {
    return (this.db.prepare(sql).get(...this.params(params)) as T | undefined) ?? null;
  }

  async all<T>(sql: string, params?: unknown[]): Promise<T[]> {
    return this.db.prepare(sql).all(...this.params(params)) as T[];
  }

  async run(sql: string, params?: unknown[]): Promise<{ changes: number }> {
    return { changes: Number(this.db.prepare(sql).run(...this.params(params)).changes) };
  }

  async batch(statements: SqlStatement[]): Promise<{ changes: number }[]> {
    this.db.exec("BEGIN");
    try {
      const results = statements.map((s) => ({
        changes: Number(this.db.prepare(s.sql).run(...this.params(s.params)).changes),
      }));
      this.db.exec("COMMIT");
      return results;
    } catch (error) {
      this.db.exec("ROLLBACK");
      throw error;
    }
  }
}
