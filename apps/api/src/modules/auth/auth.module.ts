import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Account } from './account.entity.js';
import { Session } from './session.entity.js';
import { AccountEvents } from './account-events.js';
import { AuthService } from './auth.service.js';
import {
  AccountsAdminController,
  AuthController,
  PasswordResetController,
} from './auth.controller.js';
import { Mailer } from './mailer.js';
import { PasswordResetService } from './password-reset.service.js';

@Module({
  imports: [TypeOrmModule.forFeature([Account, Session])],
  providers: [AuthService, AccountEvents, Mailer, PasswordResetService],
  controllers: [AuthController, PasswordResetController, AccountsAdminController],
  exports: [AuthService, AccountEvents, TypeOrmModule],
})
export class AuthModule {}
