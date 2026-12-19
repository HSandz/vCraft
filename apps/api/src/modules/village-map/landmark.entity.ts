import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { numeric } from '../../common/columns.js';

export const LANDMARK_KINDS = ['market', 'temple', 'parking', 'other'] as const;
export type LandmarkKind = (typeof LANDMARK_KINDS)[number];
export type LandmarkStatus = 'visible' | 'hidden';

export const LANDMARK_KIND_LABELS: Record<LandmarkKind, string> = {
  market: 'Chợ hoa',
  temple: 'Đình / chùa',
  parking: 'Bãi đỗ xe',
  other: 'Điểm khác',
};

/**
 * Điểm chung của làng do BQL quản lý, như chợ hoa đêm hay đình làng (QT-BD-10). Không phải nhà vườn nên
 * không có tài khoản, không liên quan khách hay đơn. Tọa độ theo cùng quy tắc QT-BD-02. Ảnh (tùy chọn)
 * đi qua dịch vụ ảnh với loại chủ sở hữu `village-landmark`.
 */
@Entity('village_landmarks')
@Index('IDX_village_landmarks_status', ['status'])
export class VillageLandmark {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'varchar', length: 120 })
  name!: string;

  @Column({ type: 'varchar', length: 10 })
  kind!: LandmarkKind;

  @Column({ type: 'varchar', length: 500 })
  description!: string;

  @Column({ type: 'decimal', precision: 9, scale: 6, transformer: numeric })
  lat!: number;

  @Column({ type: 'decimal', precision: 9, scale: 6, transformer: numeric })
  lng!: number;

  /** Vị trí nằm ngoài khu vực làng hoa và BQL đã xác nhận (QT-BD-02). */
  @Column({ type: 'boolean', default: false })
  outsideArea!: boolean;

  @Column({ type: 'varchar', length: 200, nullable: true })
  hours!: string | null;

  @Column({ type: 'varchar', length: 8, default: 'visible' })
  status!: LandmarkStatus;

  /** Dữ liệu minh họa của bộ demo, cần kiểm chứng với thực tế (QĐ-15). */
  @Column({ type: 'boolean', default: false })
  isDemo!: boolean;

  /** Tăng mỗi lần sửa, ẩn/hiện; dùng cho kiểm tra phiên bản (QT-DT-03). */
  @Column({ type: 'int', default: 1 })
  version!: number;

  @CreateDateColumn({ type: 'timestamp' })
  createdAt!: Date;

  @UpdateDateColumn({ type: 'timestamp' })
  updatedAt!: Date;
}
