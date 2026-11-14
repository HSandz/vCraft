import { Global, Module } from '@nestjs/common';
import type { DynamicModule } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import type { AppConfig } from '../config.js';
import { Clock, SystemClock } from './clock.js';
import { HistoryService, StatusHistory } from './history.js';
import { APP_CONFIG } from './tokens.js';

@Global()
@Module({})
export class CommonModule {
  static register(config: AppConfig, clock?: Clock): DynamicModule {
    return {
      module: CommonModule,
      imports: [TypeOrmModule.forFeature([StatusHistory])],
      providers: [
        { provide: APP_CONFIG, useValue: config },
        { provide: Clock, useValue: clock ?? new SystemClock() },
        HistoryService,
      ],
      exports: [APP_CONFIG, Clock, HistoryService],
    };
  }
}
