/**
 * Lớp cách ly các chi tiết riêng của một hệ quản trị CSDL (KT-12, NT-TEC-05-3).
 *
 * Nghiệp vụ chỉ nói "bắt lỗi trùng khóa", "khóa theo khóa logic trong giao dịch", "tìm không phân biệt dấu",
 * "nghe thay đổi"; cách làm cụ thể nằm ở một cài đặt duy nhất cho từng hệ quản trị (hiện chỉ có PostgreSQL ở
 * `postgres-dialect.ts` và `postgres-change-feed.ts`). Muốn chuyển sang MySQL chỉ cần thêm cài đặt mới và đổi
 * provider trong `dialect.module.ts`; mã gọi không đổi.
 *
 * Phạm vi: SQL thô chỉ còn ở migration, seed và các cài đặt trong thư mục này; mọi service dùng repository/QueryBuilder
 * và gọi lớp này khi cần khóa tư vấn, tìm không dấu, lọc mảng JSON, bắt lỗi trùng khóa hoặc kênh thay đổi
 * (`no-raw-sql.spec.ts` kiểm tra tự động). Xem docs/architecture.md mục 8.
 */
import type { EntityManager, QueryRunner } from 'typeorm';

/** Token tiêm phụ thuộc cho {@link DatabaseDialect}. */
export const DATABASE_DIALECT = Symbol('DATABASE_DIALECT');

/** Token tiêm phụ thuộc cho {@link ChangeFeed}. */
export const CHANGE_FEED = Symbol('CHANGE_FEED');

/** Nơi chạy được câu lệnh trong đúng giao dịch hiện tại: `EntityManager` hoặc `QueryRunner` của TypeORM. */
export type TransactionalExecutor = Pick<EntityManager, 'query'> | Pick<QueryRunner, 'query'>;

export interface DatabaseDialect {
  /** Tên hệ quản trị, dùng cho nhật ký và kiểm thử. */
  readonly name: 'postgres' | 'mysql';

  /**
   * Lỗi có phải vi phạm ràng buộc duy nhất (khóa chính hoặc chỉ mục duy nhất) không.
   * PostgreSQL: SQLSTATE `23505`. MySQL/MariaDB: `ER_DUP_ENTRY` (errno 1062).
   * Chấp nhận cả `QueryFailedError` của TypeORM (có `driverError`) lẫn lỗi gốc của driver.
   */
  isUniqueViolation(error: unknown): boolean;

  /**
   * Khóa tư vấn theo khóa logic, giữ đến hết giao dịch hiện tại; các giao dịch khác dùng cùng khóa sẽ chờ.
   * PostgreSQL: `pg_advisory_xact_lock(hashtextextended(key, 0))`.
   * MySQL: không có khóa theo giao dịch; dùng `GET_LOCK(SHA2(key, 256), timeout)` và `RELEASE_LOCK` ở bước dọn
   * sau commit/rollback, hoặc khóa một dòng trong bảng khóa chuyên dụng bằng `SELECT ... FOR UPDATE`.
   */
  acquireTransactionLock(executor: TransactionalExecutor, key: string): Promise<void>;

  /**
   * Như {@link acquireTransactionLock} nhưng không chờ: trả `false` nếu đang có tiến trình khác giữ khóa.
   * PostgreSQL: `pg_try_advisory_xact_lock(hashtextextended(key, 0))`.
   * MySQL: `GET_LOCK(SHA2(key, 256), 0)` (trả 1 khi lấy được) kèm cách giải phóng như trên.
   */
  tryAcquireTransactionLock(executor: TransactionalExecutor, key: string): Promise<boolean>;

  /**
   * Mảnh SQL so khớp mẫu `LIKE` không phân biệt dấu và hoa thường giữa một cột và một tham số có tên của query
   * builder (ví dụ `accentInsensitiveLike('p.name', 'q')` ghép với `{ q: '%hoa hong%' }`).
   * PostgreSQL: hàm `vbloom_search(text)` (migration commercial-integrity: NFC, `unaccent`, `đ`→`d`, chữ thường).
   * MySQL: collation `utf8mb4_0900_ai_ci` (không dấu, không hoa thường) nên có thể trả về `col LIKE :q`; riêng
   * chữ `đ` cần cột sinh đã chuẩn hóa hoặc `COLLATE utf8mb4_vi_0900_ai_ci`.
   * Mẫu `q` đã được `escapeLike` thoát bằng dấu `\` nên mảnh trả về luôn có `ESCAPE '\'`.
   */
  accentInsensitiveLike(column: string, parameter: string): string;

  /**
   * Mảnh SQL "cột JSON dạng mảng số nguyên có chứa giá trị của tham số có tên" (ví dụ lọc hoa theo tháng vào mùa:
   * `jsonArrayContains('p.seasonMonths', 'month')` ghép với `{ month: 5 }`).
   * PostgreSQL: `CAST(col AS jsonb) @> jsonb_build_array(CAST(:month AS integer))`.
   * MySQL/MariaDB: `JSON_CONTAINS(col, CAST(:month AS JSON))`.
   */
  jsonArrayContains(column: string, parameter: string): string;

  /**
   * Kiểm tra kết nối CSDL còn sống (dùng cho `/api/health/ready`).
   * PostgreSQL và MySQL cùng dùng `SELECT 1`.
   */
  ping(): Promise<void>;
}

/** Hàm hủy một lần đăng ký lắng nghe. */
export interface ChangeSubscription {
  /** Đóng kết nối lắng nghe; gọi nhiều lần vẫn an toàn. */
  close(): Promise<void>;
}

export interface ChangeSubscribeOptions {
  /** Nhận một sự kiện đã commit. `payload` là chuỗi do bên phát cung cấp (ví dụ id hội thoại, id tài khoản). */
  onEvent(payload: string): void;
  /** Kết nối lắng nghe bị đứt sau khi đã mở thành công; bên gọi tự quyết định kết nối lại. */
  onError(error: unknown): void;
}

/**
 * Kênh báo "dữ liệu vừa đổi" giữa các tiến trình API, dùng cho SSE của hộp thư và thông báo.
 * Sự kiện chỉ đến nơi nhận sau khi giao dịch phát đã commit, và là gợi ý: người nhận luôn đọc lại dữ liệu thật.
 */
export interface ChangeFeed {
  /**
   * Phát một sự kiện trong giao dịch của `executor` (chỉ được chuyển đi khi giao dịch commit).
   * PostgreSQL: `pg_notify(channel, payload)`.
   * MySQL: không có LISTEN/NOTIFY; dùng bảng sự kiện ghi cùng giao dịch kèm vòng thăm dò, hoặc Redis Pub/Sub
   * phát sau commit.
   */
  publish(executor: TransactionalExecutor, channel: string, payload: string): Promise<void>;

  /**
   * Mở một kết nối riêng nghe `channel`; trả về khi đã sẵn sàng nhận, ném lỗi nếu không mở được.
   * PostgreSQL: `LISTEN channel` trên một kết nối `pg.Client` riêng ngoài pool.
   */
  subscribe(channel: string, options: ChangeSubscribeOptions): Promise<ChangeSubscription>;
}
