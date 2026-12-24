import { SavedAddress, BusinessProfile } from '../modules/auth/profile.entity.js';
import { ApplicationMetadata } from './metadata.entity.js';
import { StatusHistory } from '../common/history.js';
import { Account } from '../modules/auth/account.entity.js';
import { Session } from '../modules/auth/session.entity.js';
import { PasswordResetToken, RateLimitBucket } from '../modules/auth/password-reset.entity.js';
import { MediaFile } from '../modules/media/media.entity.js';
import { ArtisanProfile } from '../modules/artisans/artisan-profile.entity.js';
import { Certificate } from '../modules/artisans/certificate.entity.js';
import { FarmChangeRequest } from '../modules/artisans/farm-change-request.entity.js';
import { FarmStaff } from '../modules/artisans/farm-staff.entity.js';
import { FlowerCategory, Product, ProductVariant } from '../modules/catalog/catalog.entities.js';
import { FarmMetrics, Review } from '../modules/reviews/review.entities.js';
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
import { AccountFactor, EmailVerificationToken } from '../modules/auth/auth-extras.entities.js';
import { WholesalePriceEntry } from '../modules/community/price-board.entity.js';
import { Dispute } from '../modules/disputes/dispute.entities.js';
import { Shipment, ShipmentManifest } from '../modules/logistics/logistics.entities.js';
import { PendingUpload } from '../modules/media/pending-upload.entity.js';
import {
  Conversation,
  ConversationRead,
  Message,
  MessageRevision,
} from '../modules/messaging/messaging.entities.js';
import {
  NotificationOutbox,
  NotificationPreference,
} from '../modules/notifications/outbox.entities.js';
import { IdempotencyKey } from '../modules/operations/idempotency.entity.js';
import {
  EscrowLedgerEntry,
  FarmWallet,
  Invoice,
  PaymentCheckoutSession,
  PaymentTransaction,
  Payout,
  PayoutEvent,
  RefundAccount,
  RefundPayout,
} from '../modules/payments/payments.entities.js';
import {
  BidLineItem,
  BidRevisionPrice,
  BidRevisionRequest,
  RfqLineItem,
  RfqTargetFarm,
} from '../modules/quotations/quotation-lines.entities.js';
import {
  Cart,
  CartItem,
  RetailCheckoutGroup,
  RetailOrder,
  RetailOrderItem,
} from '../modules/retail/retail.entities.js';
import { TourBooking, TourExperience, TourSlot } from '../modules/tourism/tourism.entities.js';

/** Mọi bảng nghiệp vụ đều có entity ở đây; tên bảng khớp migration (không dùng synchronize). */
export const entities = [
  ApplicationMetadata,
  StatusHistory,
  Account,
  Session,
  SavedAddress,
  BusinessProfile,
  PasswordResetToken,
  RateLimitBucket,
  MediaFile,
  ArtisanProfile,
  Certificate,
  FarmChangeRequest,
  FarmStaff,
  FarmMetrics,
  Review,
  FlowerCategory,
  Product,
  ProductVariant,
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

  // Tài khoản và hạ tầng
  AccountFactor,
  EmailVerificationToken,
  IdempotencyKey,
  PendingUpload,
  // Thanh toán, ký quỹ, chứng từ
  PaymentTransaction,
  PaymentCheckoutSession,
  FarmWallet,
  EscrowLedgerEntry,
  Payout,
  PayoutEvent,
  Invoice,
  RefundAccount,
  RefundPayout,
  // Vận chuyển và tranh chấp
  ShipmentManifest,
  Shipment,
  Dispute,
  // Nhắn tin
  Conversation,
  Message,
  MessageRevision,
  ConversationRead,
  // Báo giá nhiều dòng
  RfqLineItem,
  RfqTargetFarm,
  BidLineItem,
  BidRevisionRequest,
  BidRevisionPrice,
  // Bán lẻ
  Cart,
  CartItem,
  RetailCheckoutGroup,
  RetailOrder,
  RetailOrderItem,
  // Du lịch trải nghiệm
  TourExperience,
  TourSlot,
  TourBooking,
  // Cộng đồng và thông báo
  WholesalePriceEntry,
  NotificationOutbox,
  NotificationPreference,
];
