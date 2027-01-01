declare module 'node:sqlite' {
  export type SQLInputValue = null | number | bigint | string | NodeJS.ArrayBufferView;

  export interface StatementResultingChanges {
    changes: number | bigint;
    lastInsertRowid: number | bigint;
  }

  export interface StatementSync {
    run(...namedParameters: SQLInputValue[]): StatementResultingChanges;
    get(...namedParameters: SQLInputValue[]): Record<string, unknown> | undefined;
    all(...namedParameters: SQLInputValue[]): Array<Record<string, unknown>>;
  }

  export class DatabaseSync {
    constructor(location: string, options?: {open?: boolean; readOnly?: boolean});
    exec(sql: string): void;
    prepare(sql: string): StatementSync;
    close(): void;
  }
}
