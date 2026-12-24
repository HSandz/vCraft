import type { DataSource, EntitySubscriberInterface } from 'typeorm';
import type { Clock } from '../../common/clock.js';

/**
 * Dựng giao dịch demo ở một thời điểm quá khứ. Cột `createdAt` do CSDL tự điền (sổ ký quỹ, đơn sỉ, giao
 * dịch thanh toán...) không theo đồng hồ của ứng dụng; subscriber chỉ tồn tại trong lúc `work` chạy điền giờ
 * đồng hồ seed ngay khi chèn dòng mới, không sửa dòng đã có. Không dùng ngoài lệnh seed.
 */
export async function withSeedClock<T>(db: DataSource, clock: Clock, work: () => Promise<T>) {
  const backdate: EntitySubscriberInterface = {
    beforeInsert({ metadata, entity }) {
      const column = metadata.createDateColumn;
      if (column && entity && column.getEntityValue(entity) === undefined) {
        column.setEntityValue(entity, clock.now());
      }
    },
  };
  db.subscribers.push(backdate);
  try {
    return await work();
  } finally {
    db.subscribers.splice(db.subscribers.indexOf(backdate), 1);
  }
}
