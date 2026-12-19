import {
  Catch,
  ForbiddenException,
  HttpException,
  Logger,
  NotFoundException,
  UnauthorizedException,
  ValidationPipe,
} from '@nestjs/common';
import type { ArgumentsHost, ExceptionFilter } from '@nestjs/common';
import type { Response } from 'express';
import type { ValidationError } from 'class-validator';

const errors: Record<number, [string, string]> = {
  400: ['BAD_REQUEST', 'Yêu cầu không hợp lệ.'],
  401: ['UNAUTHENTICATED', 'Vui lòng đăng nhập lại.'],
  403: ['FORBIDDEN', 'Bạn không có quyền thực hiện thao tác này.'],
  404: ['NOT_FOUND', 'Không tìm thấy nội dung.'],
  409: ['CONFLICT', 'Dữ liệu đã thay đổi. Vui lòng tải lại.'],
  413: ['PAYLOAD_TOO_LARGE', 'Dữ liệu hoặc tệp tải lên quá lớn. Mỗi ảnh tối đa 8 MB.'],
  422: ['VALIDATION_ERROR', 'Vui lòng kiểm tra dữ liệu đã nhập.'],
  503: ['SERVICE_UNAVAILABLE', 'Dịch vụ tạm thời chưa sẵn sàng.'],
};

export type FieldErrors = Record<string, string[]>;

interface ErrorPayload {
  code?: string;
  message?: string;
  fields?: FieldErrors;
  /** Dữ liệu hiện tại khi xung đột (KT-02), để giao diện làm mới. */
  current?: unknown;
}

function fieldErrors(items: ValidationError[], prefix = ''): FieldErrors {
  return Object.assign(
    {},
    ...items.map((item) => {
      const path = `${prefix}${item.property}`;
      return {
        ...(item.constraints ? { [path]: Object.values(item.constraints) } : {}),
        ...fieldErrors(item.children || [], `${path}.`),
      };
    }),
  );
}

export function validationPipe(): ValidationPipe {
  return new ValidationPipe({
    whitelist: true,
    forbidNonWhitelisted: true,
    transform: true,
    exceptionFactory: (items) => new HttpException({ fields: fieldErrors(items) }, 422),
  });
}

// Hàm dựng lỗi nghiệp vụ: giữ mã lỗi ổn định cho frontend (KT-02, QT-CH-02).
export const invalid = (fields: FieldErrors, message?: string, current?: unknown): HttpException =>
  new HttpException(
    {
      fields,
      ...(message ? { message } : {}),
      ...(current ? { current } : {}),
    } satisfies ErrorPayload,
    422,
  );

export const conflict = (message: string, code = 'CONFLICT', current?: unknown): HttpException =>
  new HttpException({ code, message, current } satisfies ErrorPayload, 409);

export const forbidden = (message?: string, code?: string): ForbiddenException =>
  new ForbiddenException({ code, message } satisfies ErrorPayload);

export const notFound = (message?: string, code?: string): NotFoundException =>
  new NotFoundException({ code, message } satisfies ErrorPayload);

export const unauthorized = (message?: string, code?: string): UnauthorizedException =>
  new UnauthorizedException({ code, message } satisfies ErrorPayload);

@Catch()
export class ApiExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(ApiExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const http = host.switchToHttp();
    const request = http.getRequest<{ method?: string; url?: string }>();
    const response = http.getResponse<Response>();
    const databaseCode = (exception as { code?: string } | null)?.code;
    const status =
      exception instanceof HttpException
        ? exception.getStatus()
        : databaseCode === '23503' || databaseCode === '23001'
          ? 409
          : 500;
    const [code, message] = errors[status] || ['INTERNAL_ERROR', 'Đã xảy ra lỗi hệ thống.'];
    const raw = exception instanceof HttpException ? exception.getResponse() : undefined;
    // Phản hồi dựng sẵn của Nest (có statusCode) chứa văn bản tiếng Anh nội bộ nên bị bỏ qua.
    const details: ErrorPayload =
      typeof raw === 'object' && raw && !('statusCode' in raw) ? (raw as ErrorPayload) : {};
    if (status >= 500) {
      this.logger.error(
        `${request?.method ?? '?'} ${request?.url ?? '?'}: ${exception instanceof Error ? exception.message : String(exception)}`,
        exception instanceof Error ? exception.stack : undefined,
      );
    }
    response.status(status).json({
      code: details.code || code,
      message: details.message || message,
      ...(details.fields ? { fields: details.fields } : {}),
      ...(details.current !== undefined ? { current: details.current } : {}),
    });
  }
}

export const unprocessable = (message: string, code: string): HttpException =>
  new HttpException({ code, message } satisfies ErrorPayload, 422);
