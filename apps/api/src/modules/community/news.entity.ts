import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

export type NewsStatus = 'draft' | 'published' | 'removed';
export type NewsScope = 'internal' | 'public';
export const NEWS_CATEGORIES = [
  'gia-vat-tu',
  'lich-cup-dien-nuoc',
  'chinh-sach-ho-tro',
  'thoi-tiet-sau-benh',
  'thong-bao-chung',
] as const;
export type NewsCategory = (typeof NEWS_CATEGORIES)[number];

@Entity('news_posts')
export class NewsPost {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Index({ unique: true })
  @Column({ type: 'varchar', length: 170 })
  slug!: string;

  @Column({ type: 'varchar', length: 150 })
  title!: string;

  @Column({ type: 'varchar', length: 32 })
  category!: NewsCategory;

  /** Văn bản thuần; giao diện hiển thị đã thoát ký tự nên mã kịch bản không chạy (QT-TT-04). */
  @Column({ type: 'text' })
  body!: string;

  @Column({ type: 'varchar', length: 10 })
  scope!: NewsScope;

  @Column({ type: 'varchar', length: 10, default: 'draft' })
  status!: NewsStatus;

  @Column({ type: 'boolean', default: false })
  pinned!: boolean;

  @Column({ type: 'timestamp', nullable: true })
  effectiveFrom!: Date | null;

  @Column({ type: 'timestamp', nullable: true })
  effectiveTo!: Date | null;

  @Column({ type: 'timestamp', nullable: true })
  publishedAt!: Date | null;

  @Column({ type: 'uuid' })
  authorId!: string;

  @CreateDateColumn({ type: 'timestamp' })
  createdAt!: Date;

  @UpdateDateColumn({ type: 'timestamp' })
  updatedAt!: Date;
}
