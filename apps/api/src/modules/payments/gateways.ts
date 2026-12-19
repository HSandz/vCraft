import { createHmac } from 'node:crypto';
import { safeEqual } from '../auth/factor-crypto.js';

export const GATEWAY_PROVIDERS = ['vietqr', 'vnpay', 'momo', 'sepay'] as const;
export type GatewayProvider = (typeof GATEWAY_PROVIDERS)[number];
export type PaymentProvider = GatewayProvider | 'manual_bank' | 'cod';

export interface GatewayEvent {
  paymentRef: string;
  externalEventId: string;
  amountVnd: string;
  timestamp: number;
}

export function gatewaySignature(provider: GatewayProvider, event: GatewayEvent, key: string) {
  const canonical = JSON.stringify([
    provider,
    event.paymentRef,
    event.externalEventId,
    event.amountVnd,
    event.timestamp,
  ]);
  return createHmac(provider === 'vnpay' ? 'sha512' : 'sha256', key)
    .update(canonical, 'utf8')
    .digest('hex');
}

export function verifyGatewayEvent(
  provider: GatewayProvider,
  event: GatewayEvent,
  signature: string,
  key: string,
  now: Date,
) {
  return (
    Math.abs(now.getTime() - event.timestamp) <= 5 * 60_000 &&
    safeEqual(gatewaySignature(provider, event, key), signature.toLowerCase())
  );
}

function tlv(tag: string, value: string) {
  return tag + Buffer.byteLength(value).toString().padStart(2, '0') + value;
}

function crc16(value: string): string {
  let crc = 0xffff;
  for (const byte of Buffer.from(value)) {
    crc ^= byte << 8;
    for (let bit = 0; bit < 8; bit++) crc = ((crc << 1) ^ (crc & 0x8000 ? 0x1021 : 0)) & 0xffff;
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}

export function vietQrPayload(bin: string, account: string, amount: string, reference: string) {
  const beneficiary = tlv('00', bin) + tlv('01', account);
  const network = tlv('00', 'A000000727') + tlv('01', beneficiary) + tlv('02', 'QRIBFTTA');
  const payload =
    tlv('00', '01') +
    tlv('01', '12') +
    tlv('38', network) +
    tlv('53', '704') +
    tlv('54', amount) +
    tlv('58', 'VN') +
    tlv('62', tlv('08', reference)) +
    '6304';
  return payload + crc16(payload);
}

function merchantUrl(endpoint: string) {
  const url = new URL(endpoint);
  if (url.protocol !== 'https:') throw new Error('Cổng thanh toán phải dùng HTTPS.');
  return url;
}

function vnTimestamp(date: Date) {
  return new Date(date.getTime() + 7 * 3600_000).toISOString().slice(0, 19).replace(/[-:T]/g, '');
}

function vnCanonical(data: Record<string, string>) {
  return Object.keys(data)
    .sort()
    .map(
      (key) =>
        `${encodeURIComponent(key)}=${encodeURIComponent(data[key]!).replaceAll('%20', '+')}`,
    )
    .join('&');
}

export function vnPayCheckout(options: {
  endpoint: string;
  merchant: string;
  key: string;
  reference: string;
  amount: string;
  returnUrl: string;
  ip: string;
  now: Date;
  expiry: Date;
}) {
  const params = {
    vnp_Version: '2.1.0',
    vnp_Command: 'pay',
    vnp_TmnCode: options.merchant,
    vnp_Amount: String(BigInt(options.amount) * 100n),
    vnp_CurrCode: 'VND',
    vnp_TxnRef: options.reference,
    vnp_OrderInfo: `vBloom ${options.reference}`,
    vnp_Locale: 'vn',
    vnp_OrderType: 'other',
    vnp_ReturnUrl: options.returnUrl,
    vnp_IpAddr: options.ip,
    vnp_CreateDate: vnTimestamp(options.now),
    vnp_ExpireDate: vnTimestamp(options.expiry),
  };
  const url = merchantUrl(options.endpoint);
  const canonical = vnCanonical(params);
  const signature = createHmac('sha512', options.key).update(canonical).digest('hex');
  url.search = `${canonical}&vnp_SecureHash=${signature}`;
  return url.toString();
}

function vnParsedDate(value: string) {
  if (!/^\d{14}$/.test(value)) return Number.NaN;
  return Date.parse(
    `${value.slice(0, 4)}-${value.slice(4, 6)}-${value.slice(6, 8)}T${value.slice(8, 10)}:${value.slice(10, 12)}:${value.slice(12, 14)}+07:00`,
  );
}

export function vnPayEvent(
  input: Record<string, unknown>,
  merchant: string,
  key: string,
): GatewayEvent | null {
  const data: Record<string, string> = {};
  for (const [field, value] of Object.entries(input)) {
    if (field.startsWith('vnp_') && field !== 'vnp_SecureHash' && field !== 'vnp_SecureHashType') {
      if (typeof value !== 'string') return null;
      data[field] = value;
    }
  }
  const signature = createHmac('sha512', key).update(vnCanonical(data)).digest('hex');
  if (
    typeof input.vnp_SecureHash !== 'string' ||
    !safeEqual(signature, input.vnp_SecureHash.toLowerCase()) ||
    data.vnp_TmnCode !== merchant ||
    data.vnp_ResponseCode !== '00' ||
    data.vnp_TransactionStatus !== '00' ||
    !/^\d{1,20}00$/.test(data.vnp_Amount ?? '') ||
    !data.vnp_TxnRef ||
    !data.vnp_TransactionNo
  )
    return null;
  return {
    paymentRef: data.vnp_TxnRef,
    externalEventId: data.vnp_TransactionNo,
    amountVnd: String(BigInt(data.vnp_Amount!) / 100n),
    timestamp: vnParsedDate(data.vnp_PayDate ?? ''),
  };
}

const MOMO_CREATE_FIELDS = [
  'amount',
  'extraData',
  'ipnUrl',
  'orderId',
  'orderInfo',
  'partnerCode',
  'redirectUrl',
  'requestId',
  'requestType',
];
const MOMO_IPN_FIELDS = [
  'amount',
  'extraData',
  'message',
  'orderId',
  'orderInfo',
  'orderType',
  'partnerCode',
  'payType',
  'requestId',
  'responseTime',
  'resultCode',
  'transId',
];

function momoSignature(
  accessKey: string,
  key: string,
  fields: string[],
  data: Record<string, unknown>,
) {
  const canonical = `accessKey=${accessKey}&${fields.map((field) => `${field}=${String(data[field] ?? '')}`).join('&')}`;
  return createHmac('sha256', key).update(canonical).digest('hex');
}

export async function momoCheckout(options: {
  endpoint: string;
  merchant: string;
  accessKey: string;
  key: string;
  reference: string;
  amount: string;
  returnUrl: string;
  ipnUrl: string;
}) {
  const data = {
    partnerCode: options.merchant,
    requestId: options.reference,
    orderId: options.reference,
    amount: options.amount,
    orderInfo: `vBloom ${options.reference}`,
    redirectUrl: options.returnUrl,
    ipnUrl: options.ipnUrl,
    requestType: 'captureWallet',
    extraData: '',
    lang: 'vi',
    autoCapture: true,
  };
  const signature = momoSignature(options.accessKey, options.key, MOMO_CREATE_FIELDS, data);
  const response = await fetch(merchantUrl(options.endpoint), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...data, signature }),
    signal: AbortSignal.timeout(8_000),
  });
  if (!response.ok) throw new Error('MoMo không tạo được phiên thanh toán.');
  const result = (await response.json()) as { resultCode?: number; payUrl?: string };
  if (result.resultCode !== 0 || !result.payUrl)
    throw new Error('MoMo không tạo được phiên thanh toán.');
  return merchantUrl(result.payUrl).toString();
}

export function momoEvent(
  data: Record<string, unknown>,
  merchant: string,
  accessKey: string,
  key: string,
): GatewayEvent | null {
  if (
    data.partnerCode !== merchant ||
    data.resultCode !== 0 ||
    typeof data.signature !== 'string' ||
    typeof data.orderId !== 'string' ||
    typeof data.responseTime !== 'number' ||
    !Number.isSafeInteger(data.amount) ||
    !Number.isSafeInteger(data.transId)
  )
    return null;
  const signature = momoSignature(accessKey, key, MOMO_IPN_FIELDS, data);
  if (!safeEqual(signature, data.signature.toLowerCase())) return null;
  return {
    paymentRef: data.orderId,
    externalEventId: String(data.transId),
    amountVnd: String(data.amount),
    timestamp: data.responseTime,
  };
}
