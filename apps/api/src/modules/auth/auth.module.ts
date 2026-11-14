import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Account } from './account.entity.js';
import { Session } from './session.entity.js';
import { AccountEvents } from './account-events.js';
import { AuthService } from './auth.service.js';
import { AccountsAdminController, AuthController } from './auth.controller.js';

@Module({
  imports: [TypeOrmModule.forFeature([Account, Session])],
  providers: [AuthService, AccountEvents],
  controllers: [AuthController, AccountsAdminController],
  exports: [AuthService, AccountEvents, TypeOrmModule],
})
export class AuthModule {}
