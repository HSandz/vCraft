import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

export type MediaVisibility = 'public' | 'private';

@Entity('media_files')
@Index('IDX_04552ef548f3e6f3f77f2f4d14', ['ownerType', 'ownerId'])
export class MediaFile {
  /** Cũng là tên tệp trên đĩa: do hệ thống sinh, không dùng tên gốc (QT-ANH-08). */
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'varchar', length: 32 })
  ownerType!: string;

  @Column({ type: 'uuid' })
  ownerId!: string;

  @Column({ type: 'varchar', length: 8, default: 'public' })
  visibility!: MediaVisibility;

  @Column({ type: 'varchar', length: 200, default: '' })
  alt!: string;

  @Column({ type: 'int', default: 0 })
  position!: number;

  @Column({ type: 'int' })
  width!: number;

  @Column({ type: 'int' })
  height!: number;

  @Column({ type: 'uuid', nullable: true })
  uploaderId!: string | null;

  @CreateDateColumn({ type: 'timestamp' })
  createdAt!: Date;
}
