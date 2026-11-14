import { Column, Entity, PrimaryColumn } from 'typeorm';

// Operational schema marker, not demo or business data.
@Entity('application_metadata')
export class ApplicationMetadata {
  @PrimaryColumn({ type: 'varchar', length: 64 })
  key!: string;

  @Column({ type: 'varchar', length: 128 })
  value!: string;
}
