import {
  Column,
  CreateDateColumn,
  Entity,
  ForeignKey,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';

@Entity('certificates')
@Index('IDX_681602b25498eb5dafde14856c', ['artisanId'])
@ForeignKey('artisan_profiles', ['artisanId'], ['id'], {
  name: 'fk_certificates_artisanId',
  onDelete: 'CASCADE',
})
export class Certificate {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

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
