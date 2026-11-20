import type { Certificate, Media, Visit } from '../../lib/types';

export interface Registration {
  ownerName: string;
  phone: string;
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

export interface OwnerProfile {
  id: string;
  slug: string;
  accountStatus: 'active' | 'pending' | 'rejected' | 'suspended';
  statusReason: string | null;
  version: number;
  registration: Registration;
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
}

export const ownerProfilePath = '/api/artisans/me';
