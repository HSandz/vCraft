// Khai báo tối thiểu cho phần `pg` mà ứng dụng dùng trực tiếp (múi giờ UTC, xem database/options.ts).
declare module 'pg' {
  const pg: {
    defaults: { parseInputDatesAsUTC: boolean };
    types: { setTypeParser(oid: number, parser: (value: string) => unknown): void };
  };
  export default pg;
}
