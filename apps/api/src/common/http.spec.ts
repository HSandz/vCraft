import 'reflect-metadata';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Body, Controller, Get, Module, Post } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { INestApplication } from '@nestjs/common';
import { IsEmail } from 'class-validator';
import { ApiExceptionFilter, validationPipe } from './http.js';

class Input {
  @IsEmail({}, { message: 'Email không hợp lệ.' })
  email!: string;
}

@Controller('probe')
class ProbeController {
  @Post()
  validate(@Body() body: Input) {
    return body;
  }

  @Get('error')
  fail() {
    throw new Error('private database detail');
  }
}

@Module({ controllers: [ProbeController] })
class TestModule {}

describe('Hợp đồng lỗi HTTP và kiểm tra DTO', () => {
  let app: INestApplication;
  let url: string;
  beforeAll(async () => {
    app = await NestFactory.create(TestModule, { logger: false });
    app.useGlobalFilters(new ApiExceptionFilter());
    app.useGlobalPipes(validationPipe());
    await app.listen(0, '127.0.0.1');
    url = await app.getUrl();
  });
  afterAll(async () => {
    await app?.close();
  });

  it('trả 422 với lỗi từng trường và từ chối trường lạ', async () => {
    const result = await fetch(`${url}/probe`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'invalid', role: 'admin' }),
    });
    expect(result.status).toBe(422);
    expect(await result.json()).toMatchObject({
      code: 'VALIDATION_ERROR',
      fields: { email: ['Email không hợp lệ.'], role: expect.any(Array) },
    });
  });

  it('trả 404 thống nhất và không lộ lỗi nội bộ', async () => {
    const missing = await fetch(`${url}/unknown`);
    expect(missing.status).toBe(404);
    expect(await missing.json()).toMatchObject({ code: 'NOT_FOUND' });
    const failure = await fetch(`${url}/probe/error`);
    expect(failure.status).toBe(500);
    expect(await failure.json()).toEqual({
      code: 'INTERNAL_ERROR',
      message: 'Đã xảy ra lỗi hệ thống.',
    });
  });
});
