import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

@Entity('certificates')
export class Certificate {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Index()
  @Column({ type: 'uuid' })
  artisanId!: string;

  @Column({ type: 'varchar', length: 160 })
  name!: string;

  @Column({ type: 'varchar', length: 160 })
  issuer!: string;

  @Column({ type: 'date' })
  issuedOn!: string;

  @Column({ type: 'date', nullable: true })
  expiresOn!: string | null;

  /** "BQL đã xác minh" (QT-HS-06); mặc định là "Hộ tự khai". */
  @Column({ type: 'boolean', default: false })
  verified!: boolean;

  @CreateDateColumn({ type: 'timestamp' })
  createdAt!: Date;
}
