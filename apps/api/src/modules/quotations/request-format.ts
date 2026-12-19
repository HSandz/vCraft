import type { QuotationRequest } from './quotation.entities.js';

/** Loại chủ sở hữu ảnh của yêu cầu báo giá (dùng cho `MediaService`). */
export const REQUEST_OWNER = 'quotation-request';

/** Các trường được chép khi khách mua sao chép một yêu cầu thành bản nháp mới. */
export function pickCopyFields(r: QuotationRequest) {
  return {
    categoryId: r.categoryId,
    referenceProductId: r.referenceProductId,
    title: r.title,
    specification: r.specification,
    quantity: r.quantity,
    unit: r.unit,
    receiveMethod: r.receiveMethod,
    deliveryTimeSlot: r.deliveryTimeSlot,
    deliveryAddress: r.deliveryAddress,
    desiredUnitPrice: r.desiredUnitPrice,
    scope: r.scope,
    targetArtisanId: r.targetArtisanId,
    contactName: r.contactName,
    contactPhone: r.contactPhone,
    contactEmail: r.contactEmail,
  };
}

export const unitName = (unit: string): string =>
  ({ canh: 'cành', bo: 'bó', chau: 'chậu', lang: 'lẵng', cay: 'cây', hop: 'hộp' })[unit] ?? unit;

/** "HH:mm dd/mm/yyyy" theo giờ Việt Nam, dùng trong lịch sử và thông báo. */
export const formatDeadline = (at: Date): string => {
  const shifted = new Date(at.getTime() + 7 * 3600_000).toISOString();
  return `${shifted.slice(11, 16)} ${formatDay(shifted.slice(0, 10))}`;
};

export const formatDay = (day: string): string => day.split('-').reverse().join('/');
