// Khai báo tối thiểu cho phần `pg` mà ứng dụng dùng trực tiếp (múi giờ UTC, xem database/options.ts).
declare module 'pg' {
  export class Client {
    constructor(options: { connectionString: string; connectionTimeoutMillis: number });
    connect(): Promise<void>;
    query(sql: string): Promise<unknown>;
    end(): Promise<void>;
    on(event: 'error', handler: (error: Error) => void): this;
    on(
      event: 'notification',
      handler: (event: { channel: string; payload?: string }) => void,
    ): this;
  }

  const pg: {
    Client: typeof Client;
    defaults: { parseInputDatesAsUTC: boolean };
    types: { setTypeParser(oid: number, parser: (value: string) => unknown): void };
  };
  export default pg;
}
