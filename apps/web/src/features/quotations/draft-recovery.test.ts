import { describe, expect, it } from 'vitest';
import { ApiError } from '../../lib/api';
import { fieldErrorsFrom } from '../../lib/field-errors';
import { draftFieldAlias } from './api';
import {
  draftFeedbackError,
  findFirstVisibleInvalid,
  hiddenDraftFieldMessages,
  isDraftFieldVisible,
  stepForDraftField,
  targetStepForDraftErrors,
} from './draft-recovery';

const validationError = (fields: Record<string, string[]>) =>
  new ApiError(422, {
    code: 'VALIDATION_ERROR',
    message: 'Vui lòng kiểm tra dữ liệu đã nhập.',
    fields,
  });

describe('điều hướng bước và hiển thị lỗi 422 của biểu mẫu nháp', () => {
  it('ánh xạ đúng trường sang bước 0, bước 1 hoặc ngoài bước', () => {
    expect(stepForDraftField('categoryId')).toBe(0);
    expect(stepForDraftField('desiredUnitPrice')).toBe(0);
    expect(stepForDraftField('title-0')).toBe(0);
    expect(stepForDraftField('quantity-2')).toBe(0);
    expect(stepForDraftField('lineItems.1.title')).toBe(0);
    expect(stepForDraftField('files')).toBe(0);

    expect(stepForDraftField('neededOn')).toBe(1);
    expect(stepForDraftField('deliveryAddress')).toBe(1);
    expect(stepForDraftField('scope')).toBe(1);
    expect(stepForDraftField('targetArtisanSlug')).toBe(1);
    expect(stepForDraftField('contactPhone')).toBe(1);
    expect(stepForDraftField('bidDeadline')).toBe(1);

    expect(stepForDraftField('referenceProductId')).toBeNull();
    expect(stepForDraftField('unexpected')).toBeNull();
  });

  it('không kẹt ở bước 2 khi gửi nháp nhận lỗi 422 từ backend', () => {
    const step1Fields = fieldErrorsFrom(
      validationError({
        contactPhone: ['Số điện thoại Việt Nam không hợp lệ.'],
        bidDeadline: ['Hạn nhận chào giá phải sau thời điểm hiện tại.'],
      }),
      draftFieldAlias,
    );
    expect(targetStepForDraftErrors(step1Fields, 2)).toBe(1);

    const step0ExtraFields = fieldErrorsFrom(
      validationError({
        'lineItems.1.title': ['Nhập tên hoa.'],
      }),
      draftFieldAlias,
    );
    expect(step0ExtraFields).toEqual({ 'title-0': ['Nhập tên hoa.'] });
    expect(targetStepForDraftErrors(step0ExtraFields, 2)).toBe(0);

    const targetedFarmFields = fieldErrorsFrom(
      validationError({
        'targetArtisanSlugs.0': ['Một nhà vườn hiện không nhận yêu cầu.'],
      }),
      draftFieldAlias,
    );
    expect(targetedFarmFields).toEqual({
      targetArtisanSlug: ['Một nhà vườn hiện không nhận yêu cầu.'],
    });
    expect(targetStepForDraftErrors(targetedFarmFields, 2)).toBe(1);
  });

  it('khi bấm gửi gặp lỗi đếm nhà vườn hoặc 0 nhà vườn (gắn trên scope) sẽ chuyển về bước 1', () => {
    expect(
      targetStepForDraftErrors(
        { scope: ['Chưa đếm được số nhà vườn phù hợp. Bấm “Thử lại” ở dưới rồi gửi lại.'] },
        2,
      ),
    ).toBe(1);
    expect(
      targetStepForDraftErrors(
        { scope: ['Đổi phân loại hoa hoặc gửi chỉ định cho một nhà vườn.'] },
        2,
      ),
    ).toBe(1);
  });

  it('ưu tiên bước hợp lý khi lỗi trải trên cả hai bước hoặc chỉ là lỗi ngoài bước', () => {
    const both = { title: ['Quá ngắn.'], contactPhone: ['Sai số.'] };
    expect(targetStepForDraftErrors(both, 2)).toBe(0);
    expect(targetStepForDraftErrors(both, 0)).toBe(0);
    expect(targetStepForDraftErrors(both, 1)).toBe(1);
    expect(targetStepForDraftErrors({ contactEmail: ['Email sai.'] }, 0)).toBe(1);
    expect(targetStepForDraftErrors({ referenceProductId: ['Không tồn tại.'] }, 2)).toBeNull();
  });

  it('không nuốt thông báo 422 của trường đang ở bước ẩn hoặc ô không dựng theo điều kiện', () => {
    const err = validationError({
      title: ['Tiêu đề từ 5 đến 150 ký tự.'],
      contactPhone: ['Số điện thoại Việt Nam không hợp lệ.'],
    });
    const fields = fieldErrorsFrom(err, draftFieldAlias);

    // Ở bước 2 mọi ô của bước 0 và 1 đều ẩn: cả hai thông báo phải hiện trong lỗi chung.
    const onStep2 = draftFeedbackError(err, fields, {
      step: 2,
      scope: 'general',
      receiveMethod: 'pickup',
      extraCount: 0,
    });
    expect(onStep2?.message).toContain('Tiêu đề từ 5 đến 150 ký tự.');
    expect(onStep2?.message).toContain('Số điện thoại Việt Nam không hợp lệ.');

    // Khi đã chuyển về bước 0, title hiện ngay cạnh ô, còn contactPhone ở bước 1 vẫn hiện ở lỗi chung.
    const onStep0 = draftFeedbackError(err, fields, {
      step: 0,
      scope: 'general',
      receiveMethod: 'pickup',
      extraCount: 0,
    });
    expect(onStep0?.message).not.toContain('Tiêu đề từ 5 đến 150 ký tự.');
    expect(onStep0?.message).toContain('Số điện thoại Việt Nam không hợp lệ.');

    // Khi đang ở bước 1 nhưng nhận tại vườn (không dựng deliveryAddress) hoặc gửi chung (không dựng targetArtisanSlug).
    expect(
      isDraftFieldVisible('deliveryAddress', {
        step: 1,
        scope: 'general',
        receiveMethod: 'pickup',
        extraCount: 0,
      }),
    ).toBe(false);
    expect(
      isDraftFieldVisible('targetArtisanSlug', {
        step: 1,
        scope: 'general',
        receiveMethod: 'delivery',
        extraCount: 0,
      }),
    ).toBe(false);
    expect(
      hiddenDraftFieldMessages(
        {
          deliveryAddress: ['Địa chỉ nhận hàng từ 5 đến 255 ký tự.'],
          targetArtisanSlug: ['Vui lòng chọn nhà vườn nhận yêu cầu.'],
        },
        { step: 1, scope: 'general', receiveMethod: 'pickup', extraCount: 0 },
      ),
    ).toEqual(['Địa chỉ nhận hàng từ 5 đến 255 ký tự.', 'Vui lòng chọn nhà vườn nhận yêu cầu.']);
  });

  it('giữ thông điệp OWN_FARM và tránh lặp thông báo khi thông điệp gốc đã có', () => {
    const ownFarm = new ApiError(403, { code: 'OWN_FARM', message: 'Bị chặn.' });
    expect(
      draftFeedbackError(
        ownFarm,
        {},
        {
          step: 1,
          scope: 'targeted',
          receiveMethod: 'pickup',
          extraCount: 0,
        },
      )?.message,
    ).toContain('chính nhà vườn mình');

    const alreadyAppended = new ApiError(422, {
      code: 'VALIDATION_ERROR',
      message: 'Vui lòng kiểm tra dữ liệu đã nhập. Lỗi ẩn.',
      fields: { unexpected: ['Lỗi ẩn.'] },
    });
    expect(
      draftFeedbackError(
        alreadyAppended,
        { unexpected: ['Lỗi ẩn.'] },
        { step: 1, scope: 'general', receiveMethod: 'pickup', extraCount: 0 },
      )?.message,
    ).toBe('Vui lòng kiểm tra dữ liệu đã nhập. Lỗi ẩn.');
  });

  it('findFirstVisibleInvalid bỏ qua ô trong bước hidden hoặc details đang đóng', () => {
    const makeEl = (id: string, options: { hidden?: boolean; closedDetails?: boolean } = {}) =>
      ({
        id,
        closest: (selector: string) => {
          if (selector === '[hidden]' && options.hidden) return {};
          if (selector === 'details:not([open])' && options.closedDetails) return {};
          return null;
        },
      }) as unknown as HTMLElement;

    const hiddenStep0 = makeEl('title', { hidden: true });
    const closedDeadline = makeEl('bidDeadline', { closedDetails: true });
    const visiblePhone = makeEl('contactPhone');
    const form = {
      querySelectorAll: () => [hiddenStep0, closedDeadline, visiblePhone],
    } as unknown as ParentNode;

    expect(findFirstVisibleInvalid(form)).toBe(visiblePhone);
    expect(
      findFirstVisibleInvalid({
        querySelectorAll: () => [hiddenStep0, closedDeadline],
      } as unknown as ParentNode),
    ).toBeNull();
  });
});
