import { CreateDateColumn, Entity, Index, PrimaryColumn } from 'typeorm';

/** Ảnh đã tải lên nhưng chưa gắn vào đối tượng sở hữu; tác vụ nền dọn khi quá hạn. */
@Entity('pending_uploads')
@Index('pending_uploads_age', ['createdAt'])
export class PendingUpload {
  @PrimaryColumn({ type: 'uuid' })
  id!: string;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt!: Date;
}
