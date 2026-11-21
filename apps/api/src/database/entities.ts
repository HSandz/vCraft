import { ApplicationMetadata } from './metadata.entity.js';
import { StatusHistory } from '../common/history.js';
import { Account } from '../modules/auth/account.entity.js';
import { Session } from '../modules/auth/session.entity.js';
import { PasswordResetToken, RateLimitBucket } from '../modules/auth/password-reset.entity.js';
import { MediaFile } from '../modules/media/media.entity.js';
import { ArtisanProfile } from '../modules/artisans/artisan-profile.entity.js';
import { Certificate } from '../modules/artisans/certificate.entity.js';
import { FlowerCategory, Product } from '../modules/catalog/catalog.entities.js';
import { Batch, Milestone } from '../modules/traceability/traceability.entities.js';
import { Bid, Invitation, QuotationRequest } from '../modules/quotations/quotation.entities.js';
import {
  Allocation,
  AllocationBatch,
  AllocationNote,
  Order,
  PlanLine,
  SupplyPlan,
} from '../modules/orders/order.entities.js';
import { OrderComplaint } from '../modules/orders/complaint.entity.js';
import { ReallocationProposal } from '../modules/orders/reallocation.entity.js';
import { VillageLandmark } from '../modules/village-map/landmark.entity.js';
import { NewsPost } from '../modules/community/news.entity.js';
import { Notification } from '../modules/notifications/notification.entity.js';

export const entities = [
  ApplicationMetadata,
  StatusHistory,
  Account,
  Session,
  PasswordResetToken,
  RateLimitBucket,
  MediaFile,
  ArtisanProfile,
  Certificate,
  FlowerCategory,
  Product,
  Batch,
  Milestone,
  QuotationRequest,
  Invitation,
  Bid,
  SupplyPlan,
  PlanLine,
  Order,
  Allocation,
  AllocationNote,
  AllocationBatch,
  OrderComplaint,
  ReallocationProposal,
  NewsPost,
  Notification,
  VillageLandmark,
];
