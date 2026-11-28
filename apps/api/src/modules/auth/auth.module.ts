import { CartModule } from '../retail/cart.module.js';
import { TwoFactorController } from './two-factor.controller.js';
import { TwoFactorService } from './two-factor.service.js';
import { EmailVerificationService } from './email-verification.service.js';
import { ProfileController } from './profile.controller.js';
import { ProfileService } from './profile.service.js';
import { PrivacyService } from './privacy.service.js';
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
import { PasswordResetService } from './password-reset.service.js';

@Module({
  imports: [CartModule, TypeOrmModule.forFeature([Account, Session])],
  providers: [
    AuthService,
    AccountEvents,
    PasswordResetService,
    EmailVerificationService,
    ProfileService,
    PrivacyService,
    TwoFactorService,
  ],
  controllers: [
    AuthController,
    PasswordResetController,
    AccountsAdminController,
    ProfileController,
    TwoFactorController,
  ],
  exports: [TwoFactorService, AuthService, AccountEvents, PrivacyService, TypeOrmModule],
})
export class AuthModule {}
