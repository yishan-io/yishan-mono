export type SqlStatement = { sql: string; params?: unknown[] };

/** The little of a SQL database the stores need: D1 in the Worker, node:sqlite in tests. */
export interface SqlDatabase {
  first<T>(sql: string, params?: unknown[]): Promise<T | null>;
  all<T>(sql: string, params?: unknown[]): Promise<T[]>;
  run(sql: string, params?: unknown[]): Promise<{ changes: number }>;
  /** Runs the statements in one transaction; returns each statement's changed-row count. */
  batch(statements: SqlStatement[]): Promise<{ changes: number }[]>;
}

export const sql = (text: string, ...params: unknown[]): SqlStatement => ({ sql: text, params });
