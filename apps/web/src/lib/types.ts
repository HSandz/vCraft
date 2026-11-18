export interface Media {
  id: string;
  alt: string | null;
  thumb: string;
  medium: string;
  large: string;
  width: number;
  height: number;
}
export interface Category {
  id: string;
  slug: string;
  name: string;
  productCount: number;
}
export interface Page<T> {
  items: T[];
  total: number;
  page?: number;
  pageSize?: number;
}
export interface Visit {
  state: 'open' | 'closed' | 'paused' | 'none';
  label: string;
  todayHours: string | null;
}
export interface Certificate {
  id: string;
  name: string;
  issuer: string;
  issuedOn: string;
  expiresOn: string | null;
  expired: boolean;
  verified: boolean;
  image?: Media | null;
}
