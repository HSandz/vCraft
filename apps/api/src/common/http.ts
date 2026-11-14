import { Catch, HttpException, Logger, ValidationPipe } from '@nestjs/common';
import type { ArgumentsHost, ExceptionFilter } from '@nestjs/common';
import type { Response } from 'express';
import type { ValidationError } from 'class-validator';

const errors: Record<number, [string, string]> = {
  400: ['BAD_REQUEST', 'Yêu cầu không hợp lệ.'],
  401: ['UNAUTHENTICATED', 'Vui lòng đăng nhập lại.'],
  403: ['FORBIDDEN', 'Bạn không có quyền thực hiện thao tác này.'],
  404: ['NOT_FOUND', 'Không tìm thấy nội dung.'],
  409: ['CONFLICT', 'Dữ liệu đã thay đổi. Vui lòng tải lại.'],
  422: ['VALIDATION_ERROR', 'Vui lòng kiểm tra dữ liệu đã nhập.'],
  503: ['SERVICE_UNAVAILABLE', 'Dịch vụ tạm thời chưa sẵn sàng.'],
};

function fieldErrors(items: ValidationError[], prefix = ''): Record<string, string[]> {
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

@Catch()
export class ApiExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(ApiExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const response = host.switchToHttp().getResponse<Response>();
    const status = exception instanceof HttpException ? exception.getStatus() : 500;
    const [code, message] = errors[status] || ['INTERNAL_ERROR', 'Đã xảy ra lỗi hệ thống.'];
    const details = exception instanceof HttpException ? exception.getResponse() : undefined;
    if (status >= 500)
      this.logger.error(exception instanceof Error ? exception.name : 'UnknownError');
    response.status(status).json({
      code,
      message,
      ...(typeof details === 'object' && details && 'fields' in details
        ? { fields: details.fields }
        : {}),
    });
  }
}
