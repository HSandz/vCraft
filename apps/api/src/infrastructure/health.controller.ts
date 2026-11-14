import { Controller, Get, ServiceUnavailableException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import type { Repository } from 'typeorm';
import { ApplicationMetadata } from '../database/metadata.entity.js';

@Controller('health')
export class HealthController {
  constructor(
    @InjectRepository(ApplicationMetadata)
    private readonly metadata: Repository<ApplicationMetadata>,
  ) {}

  @Get()
  async check(): Promise<{ status: string; database: string }> {
    try {
      const marker = await this.metadata.findOneBy({ key: 'schema' });
      if (marker?.value !== '1') throw new Error('Schema chưa sẵn sàng.');
      return { status: 'ok', database: 'ready' };
    } catch {
      throw new ServiceUnavailableException();
    }
  }
}
