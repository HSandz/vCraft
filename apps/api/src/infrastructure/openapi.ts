import { Controller, Get, Inject, Req } from '@nestjs/common';
import type { Request } from 'express';
import { forbidden } from '../common/http.js';
import { APP_CONFIG } from '../common/tokens.js';
import type { AppConfig } from '../config.js';
import { BQL_ROLES, hasRole } from '../modules/auth/admin-roles.js';
import { Public } from '../modules/auth/auth.decorators.js';
import type { AuthUser } from '../modules/auth/auth.types.js';

export function buildOpenApiDocument() {
  const idParam = (name: string, description: string) => ({
    name,
    in: 'path',
    required: true,
    description,
    schema: { type: 'string' },
  });
  const idempotentHeader = {
    name: 'Idempotency-Key',
    in: 'header',
    required: true,
    description: 'Khóa chống lặp giao dịch (UUID hoặc chuỗi duy nhất theo thao tác).',
    schema: { type: 'string', minLength: 8, maxLength: 160 },
  };
  const errRef = { $ref: '#/components/schemas/ErrorResponse' };
  /** Thao tác ghi có khóa chống lặp: thân JSON gồm các trường `body`, bắt buộc các trường trong `required`. */
  const command = (
    tag: string,
    summary: string,
    path: [name: string, description: string],
    { body, required }: { body?: Record<string, object>; required?: string[] },
    responses: Record<number, string>,
  ) => ({
    post: {
      tags: [tag],
      summary,
      security: [{ cookieAuth: [] }],
      parameters: [idParam(...path), idempotentHeader],
      ...(body && {
        requestBody: {
          required: true,
          content: {
            'application/json': { schema: { type: 'object', required, properties: body } },
          },
        },
      }),
      responses: Object.fromEntries(
        Object.entries(responses).map(([status, description]) => [status, { description }]),
      ),
    },
  });
  const reason = { type: 'string', minLength: 5, maxLength: 300 };
  const version = { type: 'integer' };

  return {
    openapi: '3.1.0',
    info: {
      title: 'vBloom Commercial Platform API',
      version: '4.0.0',
      summary:
        'Nền tảng thương mại B2B/B2C, ký quỹ, truy xuất QR và du lịch sinh thái làng hoa Tây Tựu.',
    },
    servers: [{ url: '/api', description: 'API gốc' }],
    tags: [
      {
        name: 'Auth & Privacy',
        description: 'Đăng nhập, đăng ký, 2FA và quyền riêng tư NĐ 13/2023.',
      },
      { name: 'Catalog & Map', description: 'Danh mục hoa, biến thể, bản đồ làng hoa Tây Tựu.' },
      {
        name: 'Wholesale',
        description: 'Yêu cầu báo giá (RFQ), báo giá, đơn sỉ, ký quỹ và giải ngân.',
      },
      { name: 'Retail', description: 'Giỏ hàng, đặt lẻ/hộp mẫu, vận đơn PoD và khiếu nại bán lẻ.' },
      { name: 'Tourism', description: 'Trải nghiệm vườn, suất tham quan, đặt vé QR và check-in.' },
      {
        name: 'Community & Notifications',
        description: 'Tin tức, bảng giá sỉ tham khảo, tùy chọn thông báo & SSE.',
      },
      { name: 'Analytics', description: 'Báo cáo doanh thu 3 kênh, đối soát ví 1:1 và xuất CSV.' },
      {
        name: 'Operations',
        description: 'Kiểm tra sức khỏe, sẵn sàng, Prometheus metrics và OpenAPI.',
      },
    ],
    components: {
      securitySchemes: {
        cookieAuth: {
          type: 'apiKey',
          in: 'cookie',
          name: 'vbloom_session',
        },
        bearerMetrics: {
          type: 'http',
          scheme: 'bearer',
        },
      },
      schemas: {
        ErrorResponse: {
          type: 'object',
          required: ['code', 'message'],
          properties: {
            code: { type: 'string' },
            message: { type: 'string' },
            fields: {
              type: 'object',
              additionalProperties: { type: 'array', items: { type: 'string' } },
            },
          },
        },
        VndAmount: {
          type: 'string',
          pattern: '^[0-9]+$',
          description: 'Số tiền VND nguyên (BIGINT chuỗi hóa).',
        },
        TourBookingSummary: {
          type: 'object',
          required: ['id', 'code', 'status', 'guests', 'totalVnd'],
          properties: {
            id: { type: 'string', format: 'uuid' },
            code: { type: 'string', examples: ['TTV-2611-1042'] },
            status: {
              type: 'string',
              enum: [
                'pending_payment',
                'confirmed',
                'checked_in',
                'completed',
                'cancelled',
                'no_show',
              ],
            },
            guests: { type: 'integer', minimum: 1 },
            totalVnd: { $ref: '#/components/schemas/VndAmount' },
          },
        },
        PriceBoardEntry: {
          type: 'object',
          required: [
            'id',
            'flowerLabel',
            'grade',
            'unit',
            'minPriceVnd',
            'maxPriceVnd',
            'trend',
            'effectiveWeek',
          ],
          properties: {
            id: { type: 'string', format: 'uuid' },
            categoryId: { type: 'string', format: 'uuid' },
            flowerLabel: { type: 'string' },
            grade: { type: 'string' },
            unit: { type: 'string' },
            minPriceVnd: { $ref: '#/components/schemas/VndAmount' },
            maxPriceVnd: { $ref: '#/components/schemas/VndAmount' },
            trend: { type: 'string', enum: ['up', 'down', 'flat'] },
            effectiveWeek: { type: 'string' },
            note: { type: ['string', 'null'] },
          },
        },
        MediaView: {
          type: 'object',
          required: ['id', 'thumb', 'medium', 'large', 'width', 'height'],
          properties: {
            id: { type: 'string', format: 'uuid' },
            thumb: { type: 'string' },
            medium: { type: 'string' },
            large: { type: 'string' },
            width: { type: 'integer' },
            height: { type: 'integer' },
            alt: { type: ['string', 'null'] },
          },
        },
        HomeFieldStatus: {
          type: 'object',
          required: ['growing', 'harvestSoon', 'harvested', 'openFarms'],
          properties: {
            growing: { type: 'integer', minimum: 0 },
            harvestSoon: { type: 'integer', minimum: 0 },
            harvested: { type: 'integer', minimum: 0 },
            openFarms: { type: 'integer', minimum: 0 },
          },
        },
        HomeExperienceSummary: {
          type: 'object',
          required: [
            'id',
            'slug',
            'title',
            'type',
            'durationMinutes',
            'pricePerGuestVnd',
            'farmName',
            'farmSlug',
          ],
          properties: {
            id: { type: 'string', format: 'uuid' },
            slug: { type: 'string' },
            title: { type: 'string' },
            type: { type: 'string', enum: ['photo_pass', 'self_cut', 'workshop', 'group_tour'] },
            durationMinutes: { type: 'integer' },
            pricePerGuestVnd: { $ref: '#/components/schemas/VndAmount' },
            farmName: { type: 'string' },
            farmSlug: { type: 'string' },
            cover: { oneOf: [{ $ref: '#/components/schemas/MediaView' }, { type: 'null' }] },
            nextSlot: {
              type: ['object', 'null'],
              properties: {
                visitDate: { type: 'string', format: 'date' },
                startTime: { type: 'string' },
                endTime: { type: 'string' },
                spotsLeft: { type: 'integer' },
              },
            },
          },
        },
        HomeMomentSummary: {
          type: 'object',
          required: ['id', 'caption', 'stage', 'batchCode', 'artisanName', 'artisanSlug', 'media'],
          properties: {
            id: { type: 'string', format: 'uuid' },
            caption: { type: 'string' },
            stage: { type: 'string' },
            batchCode: { type: 'string' },
            artisanName: { type: 'string' },
            artisanSlug: { type: 'string' },
            media: { $ref: '#/components/schemas/MediaView' },
          },
        },
        HomeReviewSummary: {
          type: 'object',
          required: ['id', 'overallRating', 'comment', 'buyerName', 'artisan', 'createdAt'],
          properties: {
            id: { type: 'string', format: 'uuid' },
            overallRating: { type: 'integer', minimum: 1, maximum: 5 },
            comment: { type: 'string' },
            buyerName: { type: 'string' },
            artisan: {
              type: 'object',
              required: ['slug', 'name'],
              properties: {
                slug: { type: 'string' },
                name: { type: 'string' },
              },
            },
            createdAt: { type: 'string', format: 'date-time' },
          },
        },
      },
    },
    paths: {
      '/health': {
        get: {
          tags: ['Operations'],
          summary: 'Kiểm tra trạng thái cơ bản',
          responses: { 200: { description: 'OK' }, 503: { description: 'CSDL chưa sẵn sàng' } },
        },
      },
      '/health/ready': {
        get: {
          tags: ['Operations'],
          summary: 'Kiểm tra sẵn sàng PostgreSQL & kho lưu trữ ảnh',
          responses: { 200: { description: 'Sẵn sàng' }, 503: { description: 'Không sẵn sàng' } },
        },
      },
      '/metrics': {
        get: {
          tags: ['Operations'],
          summary: 'Chỉ số Prometheus (yêu cầu admin session hoặc METRICS_TOKEN)',
          security: [{ cookieAuth: [] }, { bearerMetrics: [] }],
          responses: {
            200: { description: 'Prometheus text/plain' },
            401: { description: 'Unauthorized' },
            403: { description: 'Forbidden' },
          },
        },
      },
      '/openapi.json': {
        get: {
          tags: ['Operations'],
          summary: 'Tài liệu OpenAPI 3.1.0',
          responses: { 200: { description: 'JSON schema' } },
        },
      },
      '/auth/register': {
        post: {
          tags: ['Auth & Privacy'],
          summary: 'Đăng ký tài khoản khách mua (kèm đồng ý NĐ 13/2023)',
          responses: {
            201: { description: 'Tạo thành công' },
            422: {
              description: 'Lỗi dữ liệu',
              content: { 'application/json': { schema: errRef } },
            },
          },
        },
      },
      '/auth/me/privacy-export': {
        get: {
          tags: ['Auth & Privacy'],
          summary: 'Xuất toàn bộ dữ liệu cá nhân của tài khoản (NĐ 13/2023)',
          security: [{ cookieAuth: [] }],
          responses: {
            200: { description: 'JSON dữ liệu cá nhân' },
            401: { description: 'Chưa đăng nhập' },
          },
        },
      },
      '/auth/me/anonymize': {
        post: {
          tags: ['Auth & Privacy'],
          summary: 'Ẩn danh hóa tài khoản khi không còn nghĩa vụ mở',
          security: [{ cookieAuth: [] }],
          parameters: [idempotentHeader],
          responses: {
            200: { description: 'Đã ẩn danh hóa' },
            409: {
              description: 'Còn đơn/ví/khiếu nại chưa tất toán',
              content: { 'application/json': { schema: errRef } },
            },
          },
        },
      },
      '/requests': {
        post: {
          tags: ['Wholesale'],
          summary: 'Tạo/gửi yêu cầu báo giá sỉ (RFQ)',
          security: [{ cookieAuth: [] }],
          responses: { 201: { description: 'Đã tạo RFQ' } },
        },
      },
      '/payments/{provider}/webhook': {
        post: {
          tags: ['Wholesale'],
          summary: 'Webhook thanh toán đã ký xác thực từ cổng VietQR / VNPay / MoMo',
          parameters: [idParam('provider', 'Mã cổng thanh toán (vietqr, vnpay, momo)')],
          responses: {
            200: { description: 'Đã ghi nhận giao dịch' },
            409: { description: 'Xung đột' },
          },
        },
      },
      '/payments/ipn/sepay': {
        post: {
          tags: ['Wholesale'],
          summary:
            'Webhook SePay (header Authorization: Apikey <khóa>): ghi nhận tiền vào qua chuyển khoản',
          description:
            'Trả HTTP 200 {success:true} cho cả giao dịch bị bỏ qua (tiền ra, mã lạ) để SePay không gửi lại; sai khóa trả 401.',
          responses: {
            200: { description: 'Đã nhận (kể cả khi bỏ qua giao dịch không thuộc vBloom)' },
            401: { description: 'Khóa API không hợp lệ' },
            422: { description: 'Payload không hợp lệ' },
          },
        },
      },
      '/payments/methods': {
        get: {
          tags: ['Wholesale'],
          summary: 'Phương thức thanh toán trực tuyến đang bật (SePay chỉ có khi đã cấu hình)',
          security: [{ cookieAuth: [] }],
          responses: { 200: { description: 'Cờ sepay và sandbox' } },
        },
      },
      '/payments/{id}/status': {
        get: {
          tags: ['Wholesale'],
          summary: 'Trạng thái yêu cầu thanh toán của người mua: pending, paid hoặc expired',
          security: [{ cookieAuth: [] }],
          parameters: [idParam('id', 'Mã yêu cầu thanh toán')],
          responses: { 200: { description: 'Trạng thái hiện tại' } },
        },
      },
      '/cart/checkout': {
        post: {
          tags: ['Retail'],
          summary: 'Thanh toán giỏ hàng bán lẻ & hộp mẫu (tách đơn theo nhà vườn)',
          security: [{ cookieAuth: [] }],
          parameters: [idempotentHeader],
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: [
                    'addressId',
                    'addressSnapshot',
                    'revision',
                    'timeSlot',
                    'paymentMethod',
                  ],
                  properties: {
                    addressId: { type: 'string', format: 'uuid' },
                    addressSnapshot: {
                      type: 'string',
                      description:
                        'JSON của [recipientName,recipientPhone,address,ward,district] (hoặc kèm province,lat,lng khi có) đã xem',
                    },
                    revision: { type: 'string', description: 'revision của GET /cart' },
                    timeSlot: { type: 'string' },
                    paymentMethod: { type: 'string' },
                  },
                },
              },
            },
          },
          responses: {
            201: { description: 'Đã tạo nhóm đơn bán lẻ' },
            409: { description: 'Hết tồn hoặc biến động giá' },
          },
        },
      },
      '/retail-orders/{id}/reissue': {
        post: {
          tags: ['Retail'],
          summary: 'Khách mua cấp lại mã bàn giao đã khóa',
          security: [{ cookieAuth: [] }],
          parameters: [idParam('id', 'UUID đơn bán lẻ'), idempotentHeader],
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['version'],
                  properties: { version: { type: 'integer' } },
                },
              },
            },
          },
          responses: {
            200: { description: 'Đọc lại đơn để lấy mã mới' },
            409: { description: 'Mã chưa khóa hoặc đơn thay đổi' },
          },
        },
      },
      '/retail-orders/{id}/deliver': {
        post: {
          tags: ['Retail'],
          summary: 'Xác nhận giao đơn bán lẻ bằng OTP + tối thiểu 1 ảnh PoD',
          security: [{ cookieAuth: [] }],
          parameters: [idParam('id', 'UUID đơn bán lẻ'), idempotentHeader],
          responses: {
            200: { description: 'Đã giao' },
            422: { description: 'Thiếu OTP hoặc ảnh PoD (POD_PHOTO_REQUIRED)' },
          },
        },
      },
      '/retail-orders/{id}/cancel': command(
        'Retail',
        'Khách mua hoặc nhà vườn hủy đơn lẻ chưa giao; trả tồn và ghi khoản hoàn nếu đã trả tiền',
        ['id', 'UUID đơn bán lẻ'],
        { body: { version, reason }, required: ['version', 'reason'] },
        { 200: 'Đơn đã hủy', 403: 'Không thuộc đơn', 409: 'Đơn đã đổi hoặc không còn hủy được' },
      ),
      '/retail-orders/{id}/delivery-failed': command(
        'Retail',
        'Nhà vườn ghi giao không thành công; đơn về đang chuẩn bị, mã và ảnh của lần giao bị bỏ',
        ['id', 'UUID đơn bán lẻ'],
        { body: { version, reason }, required: ['version', 'reason'] },
        { 200: 'Đơn về đang chuẩn bị', 409: 'Đơn không ở trạng thái đang giao' },
      ),
      '/admin/retail-orders/{id}/cancel': command(
        'Retail',
        'Ban quản lý hủy đơn lẻ, kể cả khi đang giao (Admin/Điều phối)',
        ['id', 'UUID đơn bán lẻ'],
        { body: { version, reason }, required: ['version', 'reason'] },
        { 200: 'Đơn đã hủy', 403: 'Không đủ quyền', 409: 'Đơn không còn hủy được' },
      ),
      '/shipments/{id}/fail': command(
        'Wholesale',
        'Người giao, nhà vườn của phần hàng hoặc điều phối ghi giao hỏng; chuyến về chờ giao',
        ['id', 'UUID chuyến giao'],
        { body: { reason }, required: ['reason'] },
        { 200: 'Chuyến về trạng thái planned', 409: 'Chuyến không ở trạng thái đang giao' },
      ),
      '/shipments/{id}/cancel': command(
        'Wholesale',
        'Hủy chuyến chưa khởi hành để lập lại (điều phối, hoặc nhà vườn khi tự giao)',
        ['id', 'UUID chuyến giao'],
        { body: { reason }, required: ['reason'] },
        { 200: 'Đã hủy chuyến', 409: 'Chuyến giao bù không hủy được (REPLACEMENT_SHIPMENT)' },
      ),
      '/admin/allocations/{id}/close-short': command(
        'Wholesale',
        'Điều phối chốt phần hàng giao thiếu; phần thiếu được hoàn khi quyết toán (shortRefundVnd)',
        ['id', 'UUID phần việc'],
        { body: { reason }, required: ['reason'] },
        { 200: 'Phần hàng chờ kiểm nhận', 409: 'Còn chuyến chưa xong (SHIPMENT_STILL_OPEN)' },
      ),
      '/admin/payments/{id}/verify': command(
        'Wholesale',
        'Tài chính xác nhận đã nhận tiền theo biên lai, kể cả sau hạn; đơn không còn nhận tiền thì thành khoản chờ hoàn',
        ['id', 'UUID yêu cầu chuyển khoản'],
        {},
        {
          200: '{id, duplicate, refundPending?}',
          403: 'Cần quyền tài chính và 2FA',
          422: 'Chưa có biên lai (BANK_PROOF_REQUIRED)',
        },
      ),
      '/admin/payments/{id}/reject': command(
        'Wholesale',
        'Tài chính từ chối biên lai; khách nộp lại được, đơn chờ cọc có thêm 24 giờ',
        ['id', 'UUID yêu cầu chuyển khoản'],
        { body: { reason }, required: ['reason'] },
        {
          200: 'Đã từ chối',
          403: 'Cần quyền tài chính và 2FA',
          409: 'Đã được trả lời (RECEIPT_ALREADY_ANSWERED)',
        },
      ),
      '/my/refund-account': {
        get: {
          tags: ['Wholesale'],
          summary: 'Tài khoản nhận tiền hoàn của khách',
          security: [{ cookieAuth: [] }],
          responses: { 200: { description: '{account} hoặc {account: null}' } },
        },
        put: {
          tags: ['Wholesale'],
          summary: 'Lưu tài khoản nhận tiền hoàn',
          security: [{ cookieAuth: [] }],
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['bankCode', 'accountNumber', 'accountHolder'],
                  properties: {
                    bankCode: { type: 'string' },
                    accountNumber: { type: 'string', pattern: '^[A-Za-z0-9]{4,40}$' },
                    accountHolder: { type: 'string' },
                  },
                },
              },
            },
          },
          responses: { 200: { description: 'Đã lưu' }, 422: { description: 'Sai định dạng' } },
        },
      },
      '/my/refunds': {
        get: {
          tags: ['Wholesale'],
          summary: 'Khoản hoàn của khách ở cả ba kênh, chờ chuyển xếp trước',
          security: [{ cookieAuth: [] }],
          parameters: [{ name: 'page', in: 'query', schema: { type: 'integer', minimum: 1 } }],
          responses: { 200: { description: '{items, total, pendingTotal, hasAccount}' } },
        },
      },
      '/admin/refunds': {
        get: {
          tags: ['Wholesale'],
          summary: 'Hàng chờ hoàn tiền của tài chính',
          security: [{ cookieAuth: [] }],
          parameters: [
            {
              name: 'status',
              in: 'query',
              schema: { type: 'string', enum: ['pending', 'paid'], default: 'pending' },
            },
            { name: 'page', in: 'query', schema: { type: 'integer', minimum: 1 } },
          ],
          responses: {
            200: { description: 'Trang {items, total}' },
            403: { description: 'Không đủ quyền' },
          },
        },
      },
      '/admin/refunds/{id}/complete': command(
        'Wholesale',
        'Ghi nhận đã chuyển tiền hoàn, một lần cho mỗi khoản',
        ['id', 'UUID giao dịch hoàn'],
        {
          body: {
            method: { type: 'string', enum: ['bank_transfer', 'gateway'] },
            bankReference: { type: 'string' },
            note: { type: 'string' },
            accountNumber: { type: 'string', description: 'Số tài khoản người chi đã thấy' },
          },
          required: ['method', 'bankReference'],
        },
        {
          200: 'Bản ghi đã chi',
          403: 'Cần quyền tài chính và 2FA',
          409: 'REFUND_ALREADY_PAID, REFUND_ACCOUNT_MISSING hoặc REFUND_ACCOUNT_CHANGED',
        },
      ),
      '/home': {
        get: {
          tags: ['Catalog & Map'],
          summary:
            'Dữ liệu trang chủ công khai (chỉ đọc): nhịp ruộng/openFarms, mùa hoa, vườn tiêu biểu, lô, trải nghiệm, khoảnh khắc và đánh giá',
          responses: {
            200: {
              description: 'Dữ liệu trang chủ công khai',
              content: {
                'application/json': {
                  schema: {
                    type: 'object',
                    properties: {
                      fieldStatus: { $ref: '#/components/schemas/HomeFieldStatus' },
                      experiences: {
                        type: 'array',
                        items: { $ref: '#/components/schemas/HomeExperienceSummary' },
                      },
                      moments: {
                        type: 'array',
                        items: { $ref: '#/components/schemas/HomeMomentSummary' },
                      },
                      reviews: {
                        type: 'array',
                        items: { $ref: '#/components/schemas/HomeReviewSummary' },
                      },
                    },
                  },
                },
              },
            },
          },
        },
      },
      '/products': {
        get: {
          tags: ['Catalog & Map'],
          summary:
            'Danh sách sản phẩm công khai (kèm hoverCover, hasBatch, seasonMonths, retailOffer)',
          responses: {
            200: {
              description:
                'Danh sách sản phẩm phân trang. retailOffer là quy cách bán lẻ đầu tiên còn hàng (id, label, unit, price) hoặc null. Kênh retail và sample chỉ trả sản phẩm có quy cách mua được. Kênh wholesale dùng giá sỉ tham khảo.',
            },
          },
        },
      },
      '/artisans/me': {
        get: {
          tags: ['Catalog & Map'],
          summary: 'Hồ sơ nhà vườn của chủ hộ, ở mọi trạng thái hồ sơ',
          responses: {
            200: {
              description:
                'Hồ sơ của chính chủ hộ. submittedAt là lúc nộp hồ sơ lần đầu (nộp lại không đổi); review.reviewedAt là lần xét gần nhất hoặc null.',
              content: {
                'application/json': {
                  schema: {
                    type: 'object',
                    properties: {
                      status: {
                        type: 'string',
                        enum: ['pending', 'rejected', 'active', 'suspended'],
                      },
                      submittedAt: { type: 'string', format: 'date-time' },
                      review: {
                        type: 'object',
                        properties: {
                          reason: { type: ['string', 'null'] },
                          reviewedAt: { type: ['string', 'null'], format: 'date-time' },
                        },
                      },
                    },
                  },
                },
              },
            },
          },
        },
      },
      '/map/artisans': {
        get: {
          tags: ['Catalog & Map'],
          summary:
            'Danh sách ghim nhà vườn công khai (kèm ảnh vườn cover, điện thoại công khai, trạng thái mở cửa và trải nghiệm)',
          responses: { 200: { description: 'Tọa độ trung tâm và danh sách ghim vườn' } },
        },
      },
      '/tour-experiences': {
        get: {
          tags: ['Tourism'],
          summary:
            'Danh sách trải nghiệm tham quan vườn Tây Tựu đang mở (kèm nextSlot và danh sách slots 14 ngày)',
          responses: { 200: { description: 'Danh sách trải nghiệm' } },
        },
      },
      '/tours/experiences': {
        get: {
          tags: ['Tourism'],
          summary:
            'Danh sách trải nghiệm tham quan vườn Tây Tựu đang mở (tên gọi cũ giữ tương thích)',
          responses: { 200: { description: 'Danh sách trải nghiệm' } },
        },
      },
      '/tour-slots/{slotId}/bookings': {
        post: {
          tags: ['Tourism'],
          summary: 'Đặt suất tham quan vườn với khóa bi quan & tạo giao dịch thanh toán',
          security: [{ cookieAuth: [] }],
          parameters: [idParam('slotId', 'UUID suất tham quan'), idempotentHeader],
          responses: {
            201: { description: 'Đã giữ chỗ và tạo vé pending_payment' },
            409: { description: 'Suất đã hết chỗ (SLOT_FULL)' },
          },
        },
      },
      '/tour-bookings/{code}/check-in': {
        post: {
          tags: ['Tourism'],
          summary: 'Soát vé QR cổng vườn (chuyển confirmed → checked_in)',
          security: [{ cookieAuth: [] }],
          parameters: [idParam('code', 'Mã vé QR TTV-YYMM-XXXX'), idempotentHeader],
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['proof'],
                  properties: {
                    proof: { type: 'string', pattern: '^[0-9A-F]{16}$' },
                    version: { type: 'integer' },
                  },
                },
              },
            },
          },
          responses: {
            200: { description: 'Check-in thành công' },
            403: { description: 'Sai mã vào vườn' },
            409: { description: 'Vé đã check-in hoặc ngoài giờ tham quan' },
          },
        },
      },
      '/tour-bookings/{code}/cancel': {
        post: {
          tags: ['Tourism'],
          summary: 'Hủy vé miễn phí trước hạn freeCancelHours và hoàn tiền',
          security: [{ cookieAuth: [] }],
          parameters: [idParam('code', 'Mã vé QR TTV-YYMM-XXXX'), idempotentHeader],
          responses: {
            200: { description: 'Đã hủy & ghi nhận hoàn tiền' },
            409: { description: 'Quá hạn hủy miễn phí' },
          },
        },
      },
      '/tour-slots/{slotId}/cancel': command(
        'Tourism',
        'Nhà vườn hủy suất tham quan; mọi vé còn hiệu lực được hoàn đủ',
        ['slotId', 'UUID suất tham quan'],
        { body: { version, reason }, required: ['version', 'reason'] },
        { 200: 'Đã hủy suất', 409: 'Suất đã bắt đầu hoặc có khách đã vào vườn' },
      ),
      '/tour-bookings/{code}/report': command(
        'Tourism',
        'Khách báo nhà vườn không đón; tiền vé được giữ cho đến khi có phán quyết',
        ['code', 'Mã vé QR TTV-YYMM-XXXX'],
        {
          body: { version, reason: { ...reason, maxLength: 400 } },
          required: ['version', 'reason'],
        },
        { 200: 'Đã ghi phản ánh', 409: 'Ngoài thời gian báo hoặc đã báo' },
      ),
      '/admin/tour-bookings/{id}/resolve': command(
        'Tourism',
        'Điều phối phán quyết vé bị báo: hoàn đủ cho khách hoặc trả tiền cho nhà vườn',
        ['id', 'UUID vé'],
        {
          body: {
            decision: { type: 'string', enum: ['refund', 'release'] },
            note: { ...reason, maxLength: 400 },
          },
          required: ['decision', 'note'],
        },
        { 200: 'Đã phán quyết', 409: 'Phản ánh đã được giải quyết' },
      ),
      '/price-board': {
        get: {
          tags: ['Community & Notifications'],
          summary: 'Bảng giá sỉ tham khảo tuần của làng hoa Tây Tựu',
          responses: { 200: { description: 'Danh sách giá tham khảo' } },
        },
      },
      '/admin/price-board': {
        post: {
          tags: ['Community & Notifications'],
          summary: 'Thêm mục giá sỉ tham khảo (Moderator/Admin)',
          security: [{ cookieAuth: [] }],
          responses: { 201: { description: 'Đã tạo mục giá' } },
        },
      },
      '/notifications/preferences': {
        get: {
          tags: ['Community & Notifications'],
          summary: 'Đọc tùy chọn kênh nhận thông báo (Email & Zalo/SMS)',
          security: [{ cookieAuth: [] }],
          responses: { 200: { description: 'Tùy chọn hiện tại' } },
        },
        put: {
          tags: ['Community & Notifications'],
          summary: 'Cập nhật tùy chọn kênh thông báo',
          security: [{ cookieAuth: [] }],
          responses: { 200: { description: 'Đã cập nhật' } },
        },
      },
      '/notifications/stream': {
        get: {
          tags: ['Community & Notifications'],
          summary: 'Luồng SSE thông báo thời gian thực theo tài khoản',
          security: [{ cookieAuth: [] }],
          responses: { 200: { description: 'text/event-stream' } },
        },
      },
      '/my/analytics': {
        get: {
          tags: ['Analytics'],
          summary: 'Thống kê nhà vườn theo 3 kênh khớp sổ cái escrow 1:1',
          security: [{ cookieAuth: [] }],
          responses: { 200: { description: 'Báo cáo nhà vườn' } },
        },
      },
      '/my/analytics/export.csv': {
        get: {
          tags: ['Analytics'],
          summary: 'Xuất CSV thống kê nhà vườn UTF-8 BOM chống CSV injection',
          security: [{ cookieAuth: [] }],
          responses: { 200: { description: 'text/csv' } },
        },
      },
      '/orders': {
        get: {
          tags: ['Wholesale'],
          summary: 'Danh sách đơn sỉ trong phạm vi người gọi được xem',
          security: [{ cookieAuth: [] }],
          parameters: [
            {
              name: 'q',
              in: 'query',
              schema: { type: 'string', maxLength: 80 },
              description: 'Mã yêu cầu, tiêu đề hoặc tên khách mua',
            },
            { name: 'status', in: 'query', schema: { type: 'string' } },
            { name: 'late', in: 'query', schema: { type: 'string', enum: ['1'] } },
            { name: 'as', in: 'query', schema: { type: 'string', enum: ['buyer', 'farm'] } },
            { name: 'page', in: 'query', schema: { type: 'integer', minimum: 1 } },
            {
              name: 'pageSize',
              in: 'query',
              schema: { type: 'integer', minimum: 1, maximum: 100 },
            },
          ],
          responses: {
            200: {
              description:
                'Trang đơn hàng {items, total}; chỉ khi người gọi là BQL mỗi đơn có thêm buyerName',
            },
            403: { description: 'Không đủ quyền' },
          },
        },
      },
      '/admin/artisans': {
        get: {
          tags: ['Operations'],
          summary: 'Danh sách hồ sơ nhà vườn để xét duyệt (Kiểm duyệt/Quản trị)',
          security: [{ cookieAuth: [] }],
          parameters: [
            {
              name: 'q',
              in: 'query',
              schema: { type: 'string', maxLength: 80 },
              description: 'Tên nhà vườn hoặc chủ hộ',
            },
            {
              name: 'status',
              in: 'query',
              schema: { type: 'string', enum: ['pending', 'active', 'rejected', 'suspended'] },
            },
            { name: 'page', in: 'query', schema: { type: 'integer', minimum: 1 } },
            {
              name: 'pageSize',
              in: 'query',
              schema: { type: 'integer', minimum: 1, maximum: 100 },
            },
          ],
          responses: {
            200: {
              description:
                'Trang {items, total, statusCounts: {pending, active, rejected, suspended}}; statusCounts đếm theo q, không theo status',
            },
            403: { description: 'Không đủ quyền' },
          },
        },
      },
      '/admin/retail-orders': {
        get: {
          tags: ['Retail'],
          summary: 'Đơn lẻ toàn sàn, chỉ đọc (Admin/Điều phối/Tài chính)',
          security: [{ cookieAuth: [] }],
          parameters: [
            {
              name: 'q',
              in: 'query',
              schema: { type: 'string', maxLength: 80 },
              description: 'Mã đơn, nhà vườn hoặc khách',
            },
            { name: 'status', in: 'query', schema: { type: 'string' } },
            { name: 'page', in: 'query', schema: { type: 'integer', minimum: 1 } },
            {
              name: 'pageSize',
              in: 'query',
              schema: { type: 'integer', minimum: 1, maximum: 100 },
            },
          ],
          responses: {
            200: {
              description:
                'Trang {items: {id, code, farmName, buyerName, totalVnd, status, createdAt}, total}',
            },
            403: { description: 'Không đủ quyền' },
          },
        },
      },
      '/admin/work': {
        get: {
          tags: ['Operations'],
          summary: 'Việc đang chờ BQL, chỉ gồm các nhóm vai trò được xử lý',
          security: [{ cookieAuth: [] }],
          responses: {
            200: { description: 'Mỗi nhóm {total, items: [{id, title, subtitle, at, dueOn}]}' },
            403: { description: 'Không đủ quyền' },
          },
        },
      },
      '/admin/quotation-requests': {
        get: {
          tags: ['Wholesale'],
          summary: 'Yêu cầu báo giá cho BQL',
          security: [{ cookieAuth: [] }],
          parameters: [
            {
              name: 'coordination',
              in: 'query',
              schema: { type: 'string', enum: ['1', 'waiting'] },
              description: '1: BQL phải làm; waiting: phương án đang chờ khách',
            },
            { name: 'status', in: 'query', schema: { type: 'string' } },
            { name: 'q', in: 'query', schema: { type: 'string', maxLength: 80 } },
            { name: 'page', in: 'query', schema: { type: 'integer', minimum: 1 } },
            {
              name: 'pageSize',
              in: 'query',
              schema: { type: 'integer', minimum: 1, maximum: 100 },
            },
          ],
          responses: {
            200: { description: 'Trang yêu cầu {items, total}' },
            403: { description: 'Không đủ quyền' },
          },
        },
      },
      '/admin/finance/transactions': {
        get: {
          tags: ['Wholesale'],
          summary: 'Sổ giao dịch phân trang (Admin/Tài chính); ý định đã đối soát không lặp lại',
          security: [{ cookieAuth: [] }],
          parameters: [
            {
              name: 'status',
              in: 'query',
              schema: {
                type: 'string',
                enum: ['initiated', 'settled', 'refund_pending', 'refunded'],
              },
            },
            { name: 'provider', in: 'query', schema: { type: 'string' } },
            {
              name: 'q',
              in: 'query',
              schema: { type: 'string', maxLength: 80 },
              description: 'Mã thanh toán',
            },
            { name: 'page', in: 'query', schema: { type: 'integer', minimum: 1 } },
            {
              name: 'pageSize',
              in: 'query',
              schema: { type: 'integer', minimum: 1, maximum: 100 },
            },
          ],
          responses: {
            200: { description: 'Trang giao dịch {items, total}' },
            403: { description: 'Không đủ quyền' },
          },
        },
      },
      '/admin/analytics': {
        get: {
          tags: ['Analytics'],
          summary: 'Thống kê vận hành toàn sàn (số liệu tài chính giới hạn theo vai trò)',
          security: [{ cookieAuth: [] }],
          parameters: [
            {
              name: 'period',
              in: 'query',
              schema: { type: 'string', enum: ['7d', '30d', '90d', '12m'], default: '30d' },
            },
          ],
          responses: {
            200: {
              description:
                'Báo cáo toàn sàn. `previous` là kỳ cùng độ dài ngay trước `from`; `previous.gmvVnd` và `finance` là null khi vai trò không được xem tài chính. `finance.dailyByChannel` có đủ mọi ngày (giờ Việt Nam) của kỳ, tăng dần.',
              content: {
                'application/json': {
                  schema: {
                    type: 'object',
                    properties: {
                      previous: {
                        type: 'object',
                        properties: {
                          from: { type: 'string', format: 'date-time' },
                          to: { type: 'string', format: 'date-time' },
                          gmvVnd: { type: ['string', 'null'] },
                          wholesaleOrders: { type: 'integer' },
                          retailOrders: { type: 'integer' },
                          tourBookings: { type: 'integer' },
                        },
                      },
                      finance: {
                        type: ['object', 'null'],
                        properties: {
                          dailyByChannel: {
                            type: 'array',
                            items: {
                              type: 'object',
                              properties: {
                                day: { type: 'string', format: 'date' },
                                wholesaleVnd: { type: 'string' },
                                retailVnd: { type: 'string' },
                                tourismVnd: { type: 'string' },
                              },
                            },
                          },
                        },
                      },
                    },
                  },
                },
              },
            },
          },
        },
      },
      '/admin/analytics/export.csv': {
        get: {
          tags: ['Analytics'],
          summary: 'Xuất CSV tài chính toàn sàn (Finance/Admin)',
          security: [{ cookieAuth: [] }],
          responses: { 200: { description: 'text/csv' } },
        },
      },
    },
  };
}

@Public()
@Controller('openapi.json')
export class OpenApiController {
  constructor(@Inject(APP_CONFIG) private readonly config: AppConfig) {}

  @Get()
  spec(@Req() req: Request & { user?: AuthUser }) {
    if (this.config.nodeEnv === 'production') {
      const user = req.user;
      if (!user || user.status !== 'active' || !hasRole(user.role, BQL_ROLES)) {
        throw forbidden('Tài liệu OpenAPI chỉ mở cho Ban quản lý trên môi trường vận hành.');
      }
    }
    return buildOpenApiDocument();
  }
}
