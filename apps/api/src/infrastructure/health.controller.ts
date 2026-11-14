import { Controller, Get, ServiceUnavailableException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import type { Repository } from 'typeorm';
import { Public } from '../modules/auth/auth.decorators.js';
import { ApplicationMetadata } from '../database/metadata.entity.js';

@Public()
@Controller('health')
export class HealthController {
  constructor(
    @InjectRepository(ApplicationMetadata)
    private readonly metadata: Repository<ApplicationMetadata>,
  ) {}

  /** Cho giao diện biết đang chạy dữ liệu demo để hiển thị ghi chú rõ ràng (QT-CH-08). */
  @Get('meta')
  async meta(): Promise<{ demo: boolean }> {
    return { demo: (await this.metadata.findOneBy({ key: 'demo' }))?.value === '1' };
  }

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
