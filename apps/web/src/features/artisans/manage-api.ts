import { apiFetch, apiUpload, json } from '../../lib/api';
import type { Certificate, Media, Visit } from '../../lib/types';

export interface Registration {
  /** Chỉ đọc: lấy từ tài khoản chủ, sửa ở trang tài khoản. */
  ownerName?: string;
  phone?: string | null;
  name: string;
  address: string;
  mainCategoryId: string | null;
  note: string | null;
}

export interface VisitSettings {
  enabled: boolean;
  schedule: ({ open: string; close: string } | null)[];
  activities: string[];
  fee: string | null;
  notes: string | null;
  paused: boolean;
  pausedReason: string | null;
  reopenOn: string | null;
  status: Visit;
}

export interface FarmChangePayload {
  name?: string;
  address?: string;
  lat?: number;
  lng?: number;
  outsideArea?: boolean;
  bankCode?: string;
  bankAccountNumber?: string;
  bankAccountHolder?: string;
}

export interface FarmChangeRequest {
  id: string;
  artisanId: string;
  artisanName: string | null;
  artisanSlug: string | null;
  status: 'pending' | 'approved' | 'rejected';
  version: number;
  payload: FarmChangePayload;
  current: FarmChangePayload | null;
  reviewReason: string | null;
  createdAt: string;
  reviewedAt: string | null;
}

export interface FarmStaffMember {
  id: string;
  accountId: string;
  fullName: string;
  email: string;
  phone: string | null;
  title: string | null;
  active: boolean;
  revokedAt: string | null;
  createdAt: string;
}

export interface OwnerProfile {
  id: string;
  slug: string;
  status: 'active' | 'pending' | 'rejected' | 'suspended';
  statusReason: string | null;
  updatedAt?: string;
  version: number;
  submittedAt?: string;
  registration: Registration;
  bank?: {
    bankCode: string | null;
    bankAccountNumber: string | null;
    bankAccountHolder: string | null;
  };
  pendingChangeRequest?: FarmChangeRequest | null;
  changeRequests?: FarmChangeRequest[];
  evidence: Media[];
  review: { reason: string | null; reviewedAt: string | null };
  public: {
    story: string | null;
    foundedYear: number | null;
    generations: number | null;
    showPhone: boolean;
    avatar: Media | null;
    gardenPhotos: Media[];
    certificates: Certificate[];
    lat: number | null;
    lng: number | null;
    outsideArea: boolean;
  };
  visit: VisitSettings;
  publicReady: boolean;
  missingFields: string[];
  queuedChangeRequest?: boolean;
}

export const ownerProfilePath = '/api/artisans/me';

/** Hồ sơ đang hoạt động sửa phần công khai (`/public`); hồ sơ chờ duyệt sửa bản đăng ký (`/registration`). */
export const saveOwnerProfile = (active: boolean, body: Record<string, unknown>) =>
  apiFetch<OwnerProfile>(
    ownerProfilePath + (active ? '/public' : '/registration'),
    json('PUT', body),
  );
export const saveOwnerLocation = (body: { lat: number; lng: number; confirmOutside: boolean }) =>
  apiFetch<OwnerProfile & { queuedChangeRequest?: boolean }>(
    ownerProfilePath + '/location',
    json('PUT', body),
  );
export const saveOwnerBank = (body: Record<string, string>) =>
  apiFetch<OwnerProfile>(ownerProfilePath + '/bank', json('PUT', body));
export const addFarmStaff = (body: { email: string; title: string | null }) =>
  apiFetch<FarmStaffMember>(ownerProfilePath + '/staff', json('POST', body));
export const saveVisitSettings = (body: Record<string, unknown>) =>
  apiFetch(ownerProfilePath + '/visit', json('PUT', body));
export const saveCertificate = (id: string | undefined, body: Record<string, unknown>) =>
  apiFetch(
    ownerProfilePath + '/certificates' + (id ? '/' + id : ''),
    json(id ? 'PUT' : 'POST', body),
  );

/** Nộp hồ sơ mở nhà vườn (multipart: thông tin và ảnh minh chứng, có tiến trình tải). */
export const applyForFarm = (body: FormData, onProgress: (value: number) => void) =>
  apiUpload('/api/artisans/apply', body, onProgress);
