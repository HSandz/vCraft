import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Query, Res } from '@nestjs/common';
import type { Response } from 'express';
import { IsOptional, IsUUID } from 'class-validator';
import { CurrentUser, Roles } from '../auth/auth.decorators.js';
import type { AuthUser } from '../auth/auth.types.js';
import { MINUTE, RateLimited } from '../auth/rate-limit.js';
import { Idempotent } from '../operations/idempotency.js';
import { InboxStreamService } from './inbox-stream.service.js';
import {
  ConversationDto,
  EditMessageDto,
  MessageVersionDto,
  ReadConversationDto,
  SendMessageDto,
} from './messaging.dto.js';
import { MessagingService } from './messaging.service.js';

class HistoryQuery {
  @IsOptional()
  @IsUUID()
  before?: string;
}

@Roles('buyer', 'artisan', 'artisan_staff', 'coordinator', 'moderator', 'admin', 'super_admin')
@Controller('inbox')
export class MessagingController {
  constructor(
    private readonly inbox: MessagingService,
    private readonly streams: InboxStreamService,
  ) {}

  @Get('stream')
  stream(@CurrentUser() user: AuthUser, @Res() response: Response) {
    this.streams.open(user, response);
  }

  @Get()
  list(@CurrentUser() user: AuthUser) {
    return this.inbox.list(user);
  }

  @Post()
  @Idempotent(true)
  @RateLimited({ scope: 'inbox.open', limit: 20, windowMs: MINUTE, by: 'account' })
  open(@CurrentUser() user: AuthUser, @Body() dto: ConversationDto) {
    return this.inbox.open(user, dto);
  }

  @Get(':id/cards')
  cards(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.inbox.cards(user, id);
  }

  @Get(':id')
  detail(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Query() query: HistoryQuery,
  ) {
    return this.inbox.detail(user, id, query.before);
  }

  @Post(':id/messages')
  @Idempotent(true)
  @RateLimited({ scope: 'inbox.send', limit: 60, windowMs: MINUTE, by: 'account' })
  send(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SendMessageDto,
  ) {
    return this.inbox.send(user, id, dto);
  }

  @Post(':id/messages/:messageId/edit')
  @Idempotent(true)
  edit(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('messageId', ParseUUIDPipe) messageId: string,
    @Body() dto: EditMessageDto,
  ) {
    return this.inbox.revise(user, id, messageId, dto.version, dto.body);
  }

  @Post(':id/messages/:messageId/recall')
  @Idempotent(true)
  recall(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('messageId', ParseUUIDPipe) messageId: string,
    @Body() dto: MessageVersionDto,
  ) {
    return this.inbox.revise(user, id, messageId, dto.version);
  }

  @Post(':id/read')
  @Idempotent(true)
  read(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ReadConversationDto,
  ) {
    return this.inbox.read(user, id, dto.messageId);
  }
}
