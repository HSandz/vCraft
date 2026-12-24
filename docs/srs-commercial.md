# Software Requirements Specification (SRS) — vBloom Commercial Edition (v2.0)

> **Version:** 2.0.0 · **Status:** Commercial Product Specification (Path B) · **Date:** 2026-11-26  
> **Product:** vBloom — Tây Tựu Flower Village Commercial Marketplace, Traceability & Agritourism Platform (Hanoi, Vietnam)  
> **Baseline Reference:** Extends [v1.1 Course SRS](srs.md) and [Original Assignment](assignment/original.md)

---

## Table of Contents

1. [Document Control, Purpose & Conventions](#1-document-control-purpose--conventions)
2. [Product Vision, Business Model & User Roles](#2-product-vision-business-model--user-roles)
3. [Conceptual Domain Model & Data Integrity](#3-conceptual-domain-model--data-integrity)
4. [Core State Machines & Concurrency Control](#4-core-state-machines--concurrency-control)
5. [Functional Requirements (15 Modules)](#5-functional-requirements-15-modules)
   - 5.1 [Identity, Auth, Verification & Account Profile (`AUTH`)](#51-identity-auth-verification--account-profile-auth)
   - 5.2 [Farm Storefronts, KYC & Reputation (`FARMS`)](#52-farm-storefronts-kyc--reputation-farms)
   - 5.3 [Catalog, Variants, Seasonal Discovery & Search (`CATALOG`)](#53-catalog-variants-seasonal-discovery--search-catalog)
   - 5.4 [Production Journal, Batch Capacity & QR Traceability (`TRACE`)](#54-production-journal-batch-capacity--qr-traceability-trace)
   - 5.5 [B2B Wholesale Multi-Line RFQ & Bidding (`RFQ`)](#55-b2b-wholesale-multi-line-rfq--bidding-rfq)
   - 5.6 [B2C Retail Cart, Sample Boxes & Direct Checkout (`CART`)](#56-b2c-retail-cart-sample-boxes--direct-checkout-cart)
   - 5.7 [Order Fulfillment, Split Allocations & Reallocation (`ORDERS`)](#57-order-fulfillment-split-allocations--reallocation-orders)
   - 5.8 [Payments, Escrow Milestones, Payouts & Invoicing (`PAYMENTS`)](#58-payments-escrow-milestones-payouts--invoicing-payments)
   - 5.9 [Logistics, Cold-Chain Delivery & Proof of Delivery (`LOGISTICS`)](#59-logistics-cold-chain-delivery--proof-of-delivery-logistics)
   - 5.10 [Ratings, Verified Reviews & Vendor Trust Score (`REVIEWS`)](#510-ratings-verified-reviews--vendor-trust-score-reviews)
   - 5.11 [In-App Messaging & Negotiation Threads (`MESSAGING`)](#511-in-app-messaging--negotiation-threads-messaging)
   - 5.12 [Disputes, Claims & Refund Mediation (`DISPUTES`)](#512-disputes-claims--refund-mediation-disputes)
   - 5.13 [Interactive Village Map & Agritourism Booking (`TOURISM`)](#513-interactive-village-map--agritourism-booking-tourism)
   - 5.14 [Community News, Wholesale Price Board & Omnichannel Notifications (`COMMUNITY`)](#514-community-news-wholesale-price-board--omnichannel-notifications-community)
   - 5.15 [Analytics Dashboards & Reporting (`ANALYTICS`)](#515-analytics-dashboards--reporting-analytics)
6. [Non-Functional Requirements (Production Standards)](#6-non-functional-requirements-production-standards)
7. [Information Architecture & Complete Screen Inventory](#7-information-architecture--complete-screen-inventory)
8. [Commercial End-to-End Acceptance Scenarios](#8-commercial-end-to-end-acceptance-scenarios)
9. [Phased Rollout Roadmap & Gap Matrix (`v1.1 → v2.0`)](#9-phased-rollout-roadmap--gap-matrix-v11--v20)

---

<a id="1-document-control-purpose--conventions"></a>

## 1. Document Control, Purpose & Conventions

### 1.1 Purpose & Scope

This Software Requirements Specification (SRS v2.0) defines the functional, business, data, security, operational, and UX requirements to evolve **vBloom** from an academic exhibition/RFQ prototype into a **production-ready commercial platform** serving the Tây Tựu Flower Village (Phường Tây Tựu, Hanoi, Vietnam).

While [SRS v1.1](srs.md) strictly bounded scope to the original university assignment ([`docs/assignment/original.md`](assignment/original.md)) and deferred commerce to §11 (*Ngoài phạm vi*), **SRS v2.0 explicitly lifts all §11 exclusions**. It retains every core strength of v1.1 (batch-level QR traceability, interactive village map, BQL cooperative coordination, pessimistic concurrency control) and builds the full commercial infrastructure required by real flower farms, wholesale buyers, retail consumers, tourists, and village cooperative operators.

### 1.2 Relationship to Existing Documentation

| Document | Role in Repository | Relationship to SRS v2.0 |
| --- | --- | --- |
| [docs/assignment/original.md](assignment/original.md) | Verbatim university assignment prompt | Preserved unchanged; v2.0 fulfills 100% of assignment goals as a superset. |
| [docs/requirements.md](requirements.md) | Consolidated course requirement IDs (`ORG-01`…`TEC-05`) | Preserved for grading traceability; v2.0 adds commercial modules beyond it. |
| [docs/srs.md](srs.md) | v1.1 Course Baseline SRS | Preserved as the historical v1.1 baseline; v2.0 supersedes it for commercial product development. |
| [docs/architecture.md](architecture.md) | Stack and technical conventions (`KT-01`…`KT-13`) | Target implementation architecture; must be updated when implementing Phase 1–3 upgrades (FKs, queues, WebSockets, payment gateways). |

### 1.3 Tagging & Identifier Conventions

- **Origin Tags:**
  - `[v1.1 Core — Retained]` — Existing v1.1 capability retained with current semantics.
  - `[v1.1 Core — Upgraded]` — Existing v1.1 capability hardened, expanded, or corrected for production.
  - `[v2.0 Commercial — New]` — New commercial capability lifting v1.1 §11 exclusions.
- **Requirement Identifiers:**
  - `FR-<MOD>-<NN>` — Functional Requirement for module `<MOD>`.
  - `BR-<MOD>-<NN>` — Business Rule, invariant, or validation constraint.
  - `SM-<NN>` — Formal State Machine definition.
  - `NFR-<CAT>-<NN>` — Non-Functional Requirement (`PERF`, `REL`, `SEC`, `OPS`, `UX`).
  - `AC-<MOD>-<NN>` — Verifiable Acceptance Criterion for module `<MOD>`.
  - `SC-<NN>` — End-to-End Commercial Acceptance Scenario.

### 1.4 Global Data, Time & Monetary Standards

1. **Timestamps & Business Timezone:** All timestamps are persisted in UTC (`timestamptz` / ISO-8601 UTC). Calendar dates (`neededOn`, `deliverableOn`, `validUntil`, `visitDate`, `expectedHarvestOn`), daily cutoffs, delivery slots, and day-end deadlines (`23:59:59`) are evaluated in **`Asia/Ho_Chi_Minh` (UTC+7)** at the server.
2. **Monetary Arithmetic:** All Vietnamese Dong (VND) monetary values (unit prices, line totals, shipping fees, commissions, deposits, escrow balances, payouts, refunds) MUST be stored as exact 64-bit signed integers (`BIGINT`), never floating-point numbers. Rounding for percentage calculations (e.g., 30% deposit, platform commission) MUST use deterministic half-up integer rounding (`Math.round` on exact rationals / BigInt basis points) with remainder reconciliation on final settlement lines so `sum(parts) === total`.
3. **Unified Product & Order Units:** Catalog, Retail Cart, Batch Capacity, and Wholesale RFQs MUST share one unified unit vocabulary:
   - `canh` (stem), `bo` (bouquet/bunch), `chau` (pot), `lang` (floral arrangement/basket), `cay` (seedling/sapling), `hop` (assorted sample/gift box).
   - *Fixes v1.1 gap:* `cay` (used by seedling products) MUST be supported across RFQs and Orders, and `bo` products with `bundleSize` support deterministic `bo ↔ canh` conversion.

### 1.5 Commercial Domain Glossary

| Vietnamese Term | English Commercial Term | Definition |
| --- | --- | --- |
| **Nhà vườn** | Verified Farm Vendor | Approved flower-growing household/cooperative member operating a public storefront. |
| **Lô hoa / Lứa hoa** | Harvest Batch | A single planting-to-harvest crop cycle of one product, tracked via production journal, shared QR, and live available capacity. |
| **Yêu cầu báo giá (YCBG)** | Wholesale Multi-Line RFQ | Formal B2B request for quotation containing 1–20 flower line items, delivery window, and optional reference images. |
| **Chào giá** | Vendor Bid / Quote | Sealed per-line pricing, offered quantity, committed delivery date, and validity period submitted by a farm. |
| **Phương án cung ứng** | Coordinated Supply Plan | Cooperative-assembled multi-farm fulfillment proposal when a buyer delegates splitting a large RFQ to BQL. |
| **Phần phân bổ** | Farm Allocation | One farm vendor's contracted slice of a wholesale order, tracked independently through packing, cold-chain transit, PoD, and escrow release. |
| **Đơn bán lẻ / Hộp mẫu** | Retail / Sample Order | Direct fixed-price B2C or sample-box order checked out via the shopping cart without RFQ bidding. |
| **Ký quỹ** | Escrow Hold | Funds held by the platform after buyer payment and released to the vendor wallet only after confirmed delivery or inspection window expiry. |
| **Ban quản lý (BQL)** | Village Cooperative & Platform Admin | Tây Tựu administrative & cooperative team managing KYC, supply coordination, cold-truck consolidation, dispute mediation, and settlements. |

---

<a id="2-product-vision-business-model--user-roles"></a>

## 2. Product Vision, Business Model & User Roles

### 2.1 Three Commercial Pillars

vBloom operates as a **unified three-pillar commercial ecosystem** for Tây Tựu Flower Village:

1. **B2B Wholesale Marketplace (Primary Revenue Engine):** Connects florists, wedding planners, event agencies, hotels, and wholesale distributors directly with verified Tây Tựu farms. Supports multi-line RFQs, real-time Q&A, buyer self-splitting across multiple bids, optional BQL cooperative coordination for mega-orders, milestone escrow deposits (30%/70%), consolidated cold-chain logistics, and VAT invoicing.
2. **B2C Retail & Sample Box Commerce:** Enables direct fixed-price purchasing of bouquets, potted plants, seedlings, and **Wholesale Sample Boxes** (*Hộp mẫu thử*) via a multi-farm shopping cart with instant VietQR/VNPay/MoMo/COD checkout and 1-click conversion from a completed sample order into a bulk wholesale RFQ.
3. **Agritourism & Village Experiences:** Turns the interactive village map into a live booking channel for farm photo passes, self-cut flower experiences, bouquet workshops, and school/group tours with capacity-controlled time slots and QR check-in passes.

### 2.2 Actors & Granular Role-Based Access Control (RBAC)

| Actor / Role | Account Acquisition & Lifecycle | Operational Scope |
| --- | --- | --- |
| **Guest / Visitor** | Unauthenticated | Browse public storefronts, catalog, reviews, batch QR trace pages, map, public news, price board; maintain session cart before login. |
| **Customer / Buyer** (`member` account) | Self-register with email, password, full name and policy consent; one shared `member` role for every self-registered user; **email verification** is required before opening a farm and before payment-sensitive actions | Purchase retail/sample orders; book farm tours; submit/manage RFQs; self-split or accept bids; chat with farms; confirm delivery; open disputes; post verified reviews. |
| **Verified Business Buyer** | `Customer / Buyer` + optional verified `BusinessProfile` | Adds company legal name, Tax ID (*Mã số thuế*), billing address, and receives corporate pro-forma & VAT e-invoices. |
| **Farm Vendor (`Owner`)** | A `member` who opens a farm ("Mở nhà vườn", like opening a shop) with KYC evidence & payout bank details → BQL approval of the **farm** status (`pending → active`; `rejected`, `suspended`), separate from account status (`active`, `suspended`). Keeps every member permission; may not buy from, request quotes from, review, book tours at or message their own farm (QT-TK-11 in [SRS](srs.md)) | Full control of farm storefront, staff accounts, products, batches/capacity, tours, wholesale bids, allocations, shipments, disputes, messaging, and **wallet/payouts**. |
| **Farm Staff (`Staff`)** | Existing `member` accounts added by email by `Farm Vendor (Owner)` (`max 10` per farm; one account belongs to at most one farm); keep member permissions | Operational helper: manage products, upload batch milestones/QR labels, pack allocations, check in tour QR passes, reply to buyer chats. **Blocked** from editing bank details, withdrawing payouts, or changing legal KYC fields. |
| **Logistics / Shipper** | Created by `Coordinator` / `Super Admin` | View assigned cooperative cold-truck manifests, scan/update pickup & transit events, capture mandatory Proof of Delivery (photo + recipient OTP/signature). |
| **BQL `Moderator`** | Provisioned by `Super Admin` | Approve/reject/suspend farm KYC and post-approval edits; verify certificates; revoke violating batches; moderate abusive reviews; manage public/internal news & price board. |
| **BQL `Coordinator`** | Provisioned by `Super Admin` | Draft/send Supply Plans when requested; reassign/reallocate stalled allocations; assign cooperative cold-truck shipments; mediate 3-party disputes (non-financial resolution recommendations or bounded adjustments). |
| **BQL `Finance Admin`** | Provisioned by `Super Admin` (2FA mandatory) | Reconcile VietQR/gateway webhooks; approve vendor payouts; execute dispute refunds/releases; issue/export VAT invoices & financial reconciliation ledgers. |
| **BQL `Super Admin`** | Bootstrapped at deployment (2FA mandatory) | Full system governance, admin role assignment, platform fee/escrow policy configuration, audit log inspection. |

### 2.3 Module-Level RBAC Permission Matrix

Legend: `R` = Read, `W` = Write/Mutate, `Own` = Restricted to owned/participating records, `Mod` = Moderate/Override, `—` = Denied at API guard/service layer (`401`/`403`).

| Module | Guest | Buyer / Business | Farm Owner | Farm Staff | Shipper | Moderator | Coordinator | Finance Admin | Super Admin |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 5.1 Auth & Profile | Reg/Login | R/W (Own) | R/W (Own) | R/W (Own) | R/W (Own) | R | R | R | R/W (All) |
| 5.2 Farm Storefront & KYC | R (Public) | R (Public) | R/W (Own) | R (Own) | R (Public) | R/Mod | R | R (Bank) | R/W/Mod |
| 5.3 Catalog & Search | R (Public) | R (Public) | R/W (Own) | R/W (Own) | R (Public) | Mod (Hide) | R | R | R/Mod |
| 5.4 Batches, Capacity & QR | R (Public) | R (Public) | R/W (Own) | R/W (Own) | R (Assigned) | Mod (Revoke) | R | — | R/Mod |
| 5.5 Wholesale Multi-Line RFQ | — | R/W (Own) | R/Bid (Invited) | R/Bid (Invited) | — | — | R/Plan | R | R/Cancel |
| 5.6 B2C Cart & Checkout | W (Anon Cart) | R/W (Own) | R (Own Orders) | R (Own Orders) | — | — | R | R | R |
| 5.7 Orders & Allocations | — | R/Confirm (Own) | R/Fulfill (Own) | R/Fulfill (Own) | R/Update (Assigned) | — | R/Reallocate | R | R/Cancel |
| 5.8 Payments, Escrow & Payouts | — | Pay/View (Own) | R/Withdraw (Own) | — | — | — | — | R/W/Reconcile | R/W |
| 5.9 Logistics & PoD | — | Track (Own) | Dispatch (Own) | Dispatch (Own) | W (Assigned PoD) | — | R/Assign | — | R/W |
| 5.10 Reviews & Trust Score | R (Public) | W (Verified Own) | R + 1 Reply | R | — | Mod (Abuse) | R | — | Mod |
| 5.11 In-App Messaging | — | R/W (Own) | R/W (Own) | R/W (Own) | — | R (Dispute) | R/W (Mediate) | — | R |
| 5.12 Disputes & Claims | — | Open/R (Own) | Respond/R (Own) | — | R (Evidence) | — | Mediate | Execute Refund | R/W |
| 5.13 Map & Tour Bookings | R (Public) | Book/R/Cancel | W Slots/Check-in | Check-in | — | R/Mod | R | R (Refund) | R/W |
| 5.14 News, Price Board & Notify | R (Public) | R (Public+Own) | R (Public+Internal) | R (Public+Internal) | R (Notify) | R/W (News/Price) | R/W (Notify) | — | R/W |
| 5.15 Analytics & Reports | — | R (Spend Own) | R (Own Farm) | — | — | R (Onboarding) | R (Ops/SLA) | R (Finance) | R/Export All |

---

<a id="3-conceptual-domain-model--data-integrity"></a>

## 3. Conceptual Domain Model & Data Integrity

### 3.1 Conceptual Entity-Relationship Diagram

```mermaid
erDiagram
    ACCOUNT ||--o| BUSINESS_PROFILE : "optional B2B tax profile"
    ACCOUNT ||--o| FARM_PROFILE : "owns farm"
    ACCOUNT ||--o{ FARM_STAFF : "works at"
    FARM_PROFILE ||--o{ FARM_STAFF : "employs"
    FARM_PROFILE ||--|| FARM_METRICS : "aggregates trust & sales"
    FARM_PROFILE ||--o{ CERTIFICATE : "holds"
    FARM_PROFILE ||--o{ PRODUCT : "lists"
    FLOWER_CATEGORY ||--o{ PRODUCT : "categorizes"
    PRODUCT ||--o{ PRODUCT_VARIANT : "offers"
    PRODUCT ||--o{ BATCH : "cultivates"
    BATCH ||--o{ MILESTONE : "logs"
    ACCOUNT ||--o| CART : "owns"
    CART ||--|{ CART_ITEM : "contains"
    PRODUCT_VARIANT ||--o{ CART_ITEM : "referenced by"
    ACCOUNT ||--o{ RETAIL_ORDER : "places"
    RETAIL_ORDER ||--|{ RETAIL_ORDER_ITEM : "contains"
    ACCOUNT ||--o{ WHOLESALE_RFQ : "requests"
    WHOLESALE_RFQ ||--|{ RFQ_LINE_ITEM : "specifies"
    WHOLESALE_RFQ ||--o{ INVITATION : "invites"
    FARM_PROFILE ||--o{ INVITATION : "receives"
    INVITATION ||--o| BID : "answers"
    BID ||--|{ BID_LINE_ITEM : "quotes"
    WHOLESALE_RFQ ||--o{ SUPPLY_PLAN : "coordinated via"
    WHOLESALE_RFQ ||--o| WHOLESALE_ORDER : "converts to"
    WHOLESALE_ORDER ||--|{ ALLOCATION : "splits into"
    FARM_PROFILE ||--o{ ALLOCATION : "fulfills"
    ALLOCATION }o--o{ BATCH : "draws inventory from"
    RETAIL_ORDER_ITEM }o--o| BATCH : "draws inventory from"
    ALLOCATION ||--o{ SHIPMENT : "ships via"
    RETAIL_ORDER ||--o{ SHIPMENT : "ships via"
    PAYMENT_TRANSACTION ||--o{ ESCROW_LEDGER : "funds"
    FARM_PROFILE ||--o{ PAYOUT : "receives"
    DISPUTE ||--o| ALLOCATION : "claims on"
    DISPUTE ||--o| RETAIL_ORDER : "claims on"
    REVIEW }o--|| FARM_PROFILE : "rates"
    CONVERSATION ||--|{ MESSAGE : "contains"
    FARM_PROFILE ||--o{ TOUR_EXPERIENCE : "hosts"
    TOUR_EXPERIENCE ||--o{ TOUR_SLOT : "schedules"
    TOUR_SLOT ||--o{ TOUR_BOOKING : "reserves"
```

### 3.2 Mandatory Data Integrity & Persistence Rules (`BR-DATA`)

| ID | Rule | Rationale |
| --- | --- | --- |
| `BR-DATA-01` | **Enforced Foreign Keys:** Every relational link in PostgreSQL MUST declare explicit `FOREIGN KEY` constraints (`ON DELETE RESTRICT` on financial/order/batch records; `ON DELETE CASCADE` only on dependent child rows such as cart items or session records). *Resolves v1.1's FK-less schema.* | Prevents orphan rows, broken joins, and silent corruption during migrations or concurrent writes. |
| `BR-DATA-02` | **Immutable Financial Ledger:** `PAYMENT_TRANSACTION`, `ESCROW_LEDGER`, `PAYOUT`, and `INVOICE` MUST be append-only. Corrections or reversals MUST be recorded as offsetting ledger entries (`credit` / `debit` / `credit_note`), never by `UPDATE` or `DELETE` of settled amounts. | Guarantees auditable financial reconciliation for farms, buyers, and Finance Admins. |
| `BR-DATA-03` | **Comprehensive Audit Trail:** Every state transition, KYC decision, post-approval edit approval, reallocation, dispute verdict, payout approval, and admin suspension MUST record `(entityType, entityId, fromState, toState, actorId, actorRole, reason, metadataJson, createdAt)` in `AUDIT_LOG`. | Required for dispute mediation, security forensics, and regulatory accountability. |
| `BR-DATA-04` | **Strict Media Visibility:** Media MUST enforce visibility policies at serving time (`GET /api/media/:id/:variant` or time-limited signed S3 URLs). `private` visibility is mandatory for KYC evidence, bank proofs, RFQ reference images, chat attachments, Proof-of-Delivery photos, and dispute evidence. *Fixes v1.1's public RFQ attachment leak.* | Prevents unauthenticated enumeration or leaks of commercial specifications, IDs, and customer addresses. |
| `BR-DATA-05` | **Soft Delete & Historical Snapshots:** Orders, allocations, invoices, and contracts MUST snapshot product names, unit prices, bundle sizes, farm names, and delivery addresses at acceptance/checkout time so subsequent catalog edits never rewrite past contracts. | Ensures legal/commercial integrity of historical orders. |
| `BR-DATA-06` | **Accent-Insensitive Search Indexing:** Searchable Vietnamese text entities (`FARM_PROFILE`, `PRODUCT`, `FLOWER_CATEGORY`, `NEWS_POST`) MUST maintain normalized diacritic-stripped search vectors/columns indexed with PostgreSQL `pg_trgm` / GIN. | Eliminates zero-result failures when buyers type unaccented Vietnamese (`"hoa cuc"`, `"tay tuu"`). |

---

<a id="4-core-state-machines--concurrency-control"></a>

## 4. Core State Machines & Concurrency Control

### 4.1 SM-01: Farm Vendor KYC & Post-Approval Moderation

```mermaid
stateDiagram-v2
    [*] --> Pending: Submit KYC + bank info
    Pending --> Active: Moderator approves
    Pending --> Rejected: Moderator rejects with reason
    Rejected --> Pending: Farm edits & resubmits
    Active --> Suspended: Moderator suspends with reason
    Suspended --> Active: Moderator unsuspends
    Active --> Deactivated: Farm closes or Admin permanently closes
    Suspended --> Deactivated: Admin permanently closes
```

- **Post-Approval Governance (`BR-FARM-04`):** Once `Active`, non-sensitive storefront fields (story, seasonal highlights, visit notes) update immediately. Sensitive fields (**farm legal name, garden address, GPS coordinates, new/edited certificates, payout bank account**) create a `FarmChangeRequest` (`pending` moderation queue) and **only take effect on the live storefront/payouts after Moderator approval**, keeping existing approved values visible in the meantime. *Closes v1.1's `QĐ-22` post-approval governance loophole.*

### 4.2 SM-02: Wholesale RFQ & Order Lifecycle

Preserves v1.1's mandatory 6-state core (`Draft Request → Sent to Artisans → Artisans Bidding → Buyer Accepted → In Production → Delivered`) while inserting commercial payment-gate, fulfillment, and completion states cleanly:

```mermaid
stateDiagram-v2
    [*] --> DraftRequest: Buyer creates RFQ
    DraftRequest --> SentToArtisans: Buyer submits
    SentToArtisans --> ArtisansBidding: First valid bid submitted
    ArtisansBidding --> BuyerAccepted: Buyer accepts bid / self-split / Supply Plan
    BuyerAccepted --> AwaitingDeposit: Deposit required > 0
    BuyerAccepted --> InProduction: Deposit = 0 (approved credit)
    AwaitingDeposit --> InProduction: Deposit verified & first allocation starts
    AwaitingDeposit --> Cancelled: Deposit TTL expires (24h) or Buyer/Admin cancels
    InProduction --> Delivered: All active allocations delivered with PoD
    Delivered --> Completed: Buyer confirms OR inspection window (48h) passes
    Delivered --> Disputed: Buyer opens claim within inspection window
    Disputed --> Completed: BQL resolves dispute & settles escrow
    DraftRequest --> Cancelled: Buyer cancels
    SentToArtisans --> Cancelled: Buyer or Admin cancels
    ArtisansBidding --> Cancelled: Buyer or Admin cancels
    SentToArtisans --> Unfulfilled: Bid deadline expires (0 bids) or all declined
    ArtisansBidding --> Unfulfilled: All bids expired/withdrawn after deadline
```

| Transition | Trigger / Actor | Guards | Side Effects |
| --- | --- | --- | --- |
| `Draft Request → Sent to Artisans` | Buyer | Valid line items, `neededOn > today`, `bidDeadline > now && <= neededOn end-of-day`, `>= 1` recipient farm. | Locks RFQ specs; snapshots invited farms; notifies invited farms. |
| `Artisans Bidding → Buyer Accepted` | Buyer | Valid `Idempotency-Key`; selected bid(s) `submitted` and unexpired; matching `version` tokens; sufficient `Batch` capacity if linked. | Creates `WHOLESALE_ORDER` + `ALLOCATION`(s); reserves batch capacity; marks chosen/not-chosen bids; sets `depositDueAt = now + 24h`. |
| `Awaiting Deposit → In Production` | Payment Webhook / Finance Admin + Farm | Deposit settled into `ESCROW_LEDGER`; first allocation transitions to `In Production`. | Unlocks farm fulfillment; generates deposit receipt PDF. |
| `In Production → Delivered` | System (on last Allocation PoD) | Every non-cancelled allocation has reached `Delivered` (with PoD). | Starts 48h fresh-flower inspection window (`inspectionEndsAt`). |
| `Delivered → Completed` | Buyer OR Scheduled Job | Buyer explicitly confirms all deliveries OR `now >= inspectionEndsAt` with zero `Open` disputes. | Releases held escrow to farm wallets minus commission; unlocks verified reviews. |

### 4.3 SM-03: Farm Allocation Lifecycle (Per-Farm Fulfillment Slice)

```mermaid
stateDiagram-v2
    [*] --> Pending: Order accepted & funded
    Pending --> InProduction: Farm starts preparation
    InProduction --> Packed: Farm packs & attaches Batch QR
    Packed --> InTransit: Handed to Shipper / 3PL / Pickup started
    InTransit --> Delivered: PoD photo + recipient verification uploaded
    InTransit --> Delivered: Coordinator closes short (part delivered, no open shipment)
    Delivered --> Confirmed: Buyer confirms or inspection timer expires
    Pending --> Reallocated: BQL reallocates + confirmations complete
    InProduction --> Reallocated: BQL reallocates + confirmations complete
    Delivered --> Disputed: Buyer files claim within 48h
    Disputed --> Confirmed: Dispute resolved
    Pending --> Cancelled: Order cancelled or BQL cancels part
    InProduction --> Cancelled: Order cancelled or BQL cancels part
    Packed --> Cancelled: Order cancelled or BQL cancels part
```

A shipment that cannot be handed over is marked failed with a reason; its quantity can then be planned on another shipment. Closing short refunds the undelivered quantity at settlement. Details: [logistics](features/logistics.md).

### 4.4 SM-04: B2C Retail & Sample Order Lifecycle

```mermaid
stateDiagram-v2
    [*] --> PendingPayment: Checkout submitted (Online)
    [*] --> Confirmed: Checkout submitted (Eligible COD)
    PendingPayment --> Confirmed: Gateway/VietQR webhook verified
    PendingPayment --> Cancelled: Payment TTL (30m) expired
    Confirmed --> Preparing: Farm accepts & packs
    Confirmed --> Cancelled: Buyer, farm or BQL cancels (paid orders refunded in full)
    Preparing --> Cancelled: Farm or BQL cancels; buyer once delivery is over 24h late
    Preparing --> InTransit: Shipper/3PL picks up
    InTransit --> Preparing: Delivery failed (reason recorded, new PIN and PoD required)
    InTransit --> Cancelled: BQL cancels
    InTransit --> Delivered: PoD uploaded
    Delivered --> Completed: Buyer confirms or 24h window passes
    Delivered --> Disputed: Buyer opens quality/missing-item claim within 24h
    Disputed --> Refunded: Full refund approved
    Disputed --> Completed: Partial refund or rejected claim settled
```

### 4.5 SM-05: Escrow & Payment Lifecycle

```mermaid
stateDiagram-v2
    [*] --> Initiated: Payment intent / VietQR created
    Initiated --> HeldInEscrow: Webhook / Finance verified
    Initiated --> Failed: Gateway error / signature mismatch
    Initiated --> Expired: Payment TTL elapsed
    HeldInEscrow --> PartiallyReleased: One allocation confirmed (multi-farm)
    PartiallyReleased --> Settled: Remaining allocations confirmed
    HeldInEscrow --> Settled: Single order confirmed
    HeldInEscrow --> Frozen: Dispute opened on allocation/order
    PartiallyReleased --> Frozen: Dispute opened on remaining allocation
    Frozen --> Settled: Dispute resolved (release &/or partial refund)
    Frozen --> Refunded: Dispute resolved (full refund)
    HeldInEscrow --> RefundPending: Order cancelled before fulfillment
    RefundPending --> Refunded: Gateway refund / bank reversal settled
```

### 4.6 SM-06: Agritourism Booking Lifecycle

```mermaid
stateDiagram-v2
    [*] --> PendingPayment: Visitor reserves time slot
    PendingPayment --> Confirmed: Payment verified -> QR pass issued
    PendingPayment --> Cancelled: Hold TTL (15m) expired
    Confirmed --> CheckedIn: Farm scans QR pass at gate
    CheckedIn --> Completed: Visit end time passed -> Review unlocked
    Confirmed --> Cancelled: Cancelled within farm free-cancel window
    Confirmed --> Cancelled: Farm closes the slot (full refund)
    Confirmed --> Cancelled: Buyer reports host absent, BQL rules refund
    Confirmed --> NoShow: 24h after slot end without check-in or report
    Confirmed --> NoShow: Buyer reports host absent, BQL rules for the farm
```

### 4.7 SM-07: Three-Party Dispute Lifecycle

```mermaid
stateDiagram-v2
    [*] --> Open: Buyer submits claim + evidence photos
    Open --> AwaitingVendorResponse: System freezes allocation escrow & notifies Farm
    AwaitingVendorResponse --> Resolved: Farm accepts buyer remedy
    AwaitingVendorResponse --> UnderMediation: Farm contests OR 24h SLA expires
    UnderMediation --> Resolved: BQL Coordinator issues binding verdict
    Resolved --> Closed: Finance Admin / Ledger executes refund or release
```

### 4.8 Concurrency, Locking & Idempotency Rules (`BR-CON`)

| ID | Rule |
| --- | --- |
| `BR-CON-01` | **Root Aggregate Pessimistic Locking:** All state-mutating commands on an RFQ/Wholesale Order cluster MUST acquire `SELECT ... FOR UPDATE` on `WHOLESALE_RFQ` first (same lock ordering across all endpoints to eliminate deadlocks). Retail orders lock `RETAIL_ORDER`; tour bookings lock `TOUR_SLOT`; vendor wallets lock `FARM_WALLET`. |
| `BR-CON-02` | **Optimistic Version Checks:** Mutable commercial records (`FARM_PROFILE`, `BID`, `SUPPLY_PLAN`, `RETAIL_ORDER`, `DISPUTE`) carry an integer `version` column. Stale mutations MUST return HTTP `409 Conflict` with `{ code, message, current }`. |
| `BR-CON-03` | **Mandatory Write Idempotency:** Payment creation, checkout, RFQ acceptance, allocation confirmation, dispute resolution, and payout requests MUST require an `Idempotency-Key` header (`UUID v4`) stored with a request hash and cached response for 24 hours. Duplicate keys return the original result without double-charging or double-allocating. |
| `BR-CON-04` | **Webhook Deduplication:** Payment and 3PL webhooks MUST verify HMAC signatures, verify source timestamp tolerances, and enforce a unique constraint on `(provider, externalEventId)` inside the ledger transaction. |
| `BR-CON-05` | **Atomic Capacity & Slot Reservations:** Decrementing `BATCH.availableQty`, `PRODUCT_VARIANT.stockQty`, or `TOUR_SLOT.bookedCount` MUST execute atomically inside the checkout/acceptance/booking transaction with a `CHECK (qty >= 0)` DB constraint, and MUST restore capacity atomically upon cancellation or TTL expiry. |
| `BR-CON-06` | **Post-Commit Storage & Outbox Safety:** Uploaded image blobs MUST NOT cause dangling files or premature deletion on DB rollback: deletions run only after DB commit, and orphan uploads from aborted transactions are tagged with `pending` status and garbage-collected by a background job. |
| `BR-CON-07` | **Background Worker Execution (No Lazy GET Sweeps):** Time-based transitions (bid deadline expiry, deposit TTL cancellation, inspection auto-complete, slot no-show, session/token pruning) MUST run in dedicated idempotent background worker jobs (`@nestjs/schedule` / BullMQ with distributed lock), **never** inside HTTP `GET` handlers. |
| `BR-CON-08` | **Quantity & Monetary Invariants:** At wholesale order creation, `sum(allocations.quantity) === wholesaleOrder.quantity` and `sum(allocations.subtotal) + shippingFee === wholesaleOrder.totalValue`; during reallocation, total order quantity remains invariant; `allocation.deliveredQty <= allocation.quantity`; `escrowReleased + escrowRefunded === escrowCaptured`. |

---

<a id="5-functional-requirements-15-modules"></a>

## 5. Functional Requirements (15 Modules)

### 5.1 Identity, Auth, Verification & Account Profile (`AUTH`)

**Purpose:** Secure multi-role authentication, verified buyer onboarding, editable user profiles, and abuse protection.

- **Functional Requirements:**
  - `FR-AUTH-01` `[v1.1 Core — Upgraded]`: Buyer self-registration collects `fullName`, `email`, `phone` (normalized VN format), `password` (8–128 chars, letters + digits, `argon2id`), and optional `organization`. Upon registration, account enters `unverified` state and sends a 1-time 24h email verification link; buyers CANNOT submit RFQs, checkout orders, or post messages until email is verified.
  - `FR-AUTH-02` `[v2.0 Commercial — New]`: Authenticated users can update their own profile on `/tai-khoan`: `fullName`, `phone` (re-verification optional), `organization`, avatar, and **Saved Delivery Addresses** (with Ward/District/Province + GPS pin + recipient phone + default flag). *Fixes v1.1's read-only `/tai-khoan` gap.*
  - `FR-AUTH-03` `[v2.0 Commercial — New]`: Buyers can submit an optional **Business Profile** (`companyName`, `taxCode` / MST 10 or 13 digits, `billingAddress`, `invoiceEmail`) for automated B2B VAT invoicing.
  - `FR-AUTH-04` `[v1.1 Core — Upgraded]`: Server-side `HttpOnly`, `SameSite=Lax`, `Secure` cookie sessions with `24h` idle TTL (cookie `maxAge` aligned to server idle/absolute TTL), CSRF custom header check on mutations, active session list view, and "Log out all other devices".
  - `FR-AUTH-05` `[v2.0 Commercial — New]`: Mandatory TOTP / email OTP 2FA for `Finance Admin` and `Super Admin`, and optional 2FA for `Farm Owner` (required before modifying payout bank details or approving withdrawals).
  - `FR-AUTH-06` `[v1.1 Core — Upgraded]`: Distributed/DB-backed IP + account rate limiting across `login` (5/15m), `register` (5/hour/IP), `artisans/apply` (5/hour/account; authenticated since the unified-member model, plans/003), `password-reset` (3/hour/email, 20/hour/IP), `rfq/send` (10/hour/buyer), and `media/upload`.
  - `FR-AUTH-07` `[v2.0 Commercial — New]`: Farm Owner can invite, assign (`Farm Staff`), and immediately revoke staff sub-accounts (with instant session revocation).
- **Acceptance Criteria (`AC-AUTH`):**
  - `AC-AUTH-01`: Unverified buyer attempting `POST /api/quotation-requests/:id/send` or `POST /api/cart/checkout` receives `403 EMAIL_NOT_VERIFIED`.
  - `AC-AUTH-02`: User edits `fullName`, `phone`, and adds a saved address on `/tai-khoan`; page reload and subsequent RFQ/checkout prefill reflect updated details.
  - `AC-AUTH-03`: `6th` consecutive `POST /api/auth/register` from the same IP within 1 hour returns `429 TOO_MANY_REQUESTS` before running `argon2id`; `6th` `POST /api/artisans/apply` by the same account within 1 hour returns `429` before running `sharp`.

---

### 5.2 Farm Storefronts, KYC & Reputation (`FARMS`)

**Purpose:** Transform `/nha-vuon/:slug` from a static profile into a high-trust commercial vendor storefront with verified metrics, KYC bank onboarding, and governed updates.

- **Functional Requirements:**
  - `FR-FARM-01` `[v1.1 Core — Upgraded]`: Farm registration requires owner identity, farm name, Tây Tựu address, primary flower category, 1–5 private KYC proof photos, **ID/cooperative document**, and **Payout Bank Details** (`bankCode`, `accountNumber`, `accountHolderName` matching owner/cooperative).
  - `FR-FARM-02` `[v2.0 Commercial — New]`: Each approved farm maintains a **Live Performance & Trust Metrics** record (`FarmMetrics`):
    - `averageRating` (0.00–5.00) & `reviewCount`
    - `completedOrdersCount` (Wholesale + Retail)
    - `totalUnitsSold` (stems/pots/bouquets/boxes delivered & confirmed)
    - `onTimeDeliveryRate` (% of allocations delivered `<= committedOn`)
    - `medianResponseMinutes` (median time from RFQ invitation to bid submission)
    - `repeatBuyerRate` (% of buyers ordering `>= 2` times)
  - `FR-FARM-03` `[v1.1 Core — Upgraded]`: Public farm storefront (`/nha-vuon/:slug`) MUST display:
    1. Hero banner, farm story, founding year & generations, verified badges (`BQL Verified`, `Top Rated`, `On-Time >= 95%`).
    2. **Trust Metrics Strip** (Rating ★, Reviews, Orders Completed, Stems Sold, On-Time %, Avg Quote Time).
    3. **Featured Flowers Showcase** (`Product.featured === true`, max 6 highlighted cards). *Fixes v1.1 dead `featured` flag.*
    4. **In-Store Catalog** with live search, category/form filter, channel filter (Wholesale vs Retail/Sample), and sort.
    5. **Active Harvest Batches** currently growing or recently harvested with direct QR trace links.
    6. **Verified Buyer Reviews** section with rating breakdown and filterable photo reviews.
    7. **Visiting Hours, Interactive Map Pin & Bookable Tour Experiences** sidebar.
    8. Direct CTAs: `"Yêu cầu báo giá riêng"` (Targeted RFQ), `"Nhắn tin với nhà vườn"` (In-app Chat), and `"Đặt lịch tham quan"` (Tour Booking).
  - `FR-FARM-04` `[v2.0 Commercial — New]`: Post-approval edit governance (`FarmChangeRequest`): editing `name`, `address`, `lat/lng`, `certificates`, or `bankAccount` on an `active` farm queues an approval task for `Moderator` without taking down the storefront; non-sensitive fields apply immediately.
- **Business Rules:**
  - `BR-FARM-01`: Only farms with `accountStatus = 'active'`, `publicReady = true`, and verified payout bank info can receive orders or bid on RFQs.
  - `BR-FARM-02`: Farm `totalUnitsSold` and `completedOrdersCount` MUST derive exclusively from `Confirmed` / `Completed` database records, never manually editable by farms or admins.
- **Acceptance Criteria (`AC-FARM`):**
  - `AC-FARM-01`: After an allocation of 2,000 stems transitions to `Confirmed` on time, `FarmMetrics.totalUnitsSold` increments by `deliveredQty` and `onTimeDeliveryRate` updates accurately on `/nha-vuon/:slug`.
  - `AC-FARM-02`: Marking a product `featured` in `/quan-ly/san-pham` displays it in the Featured Showcase section at the top of `/nha-vuon/:slug`.

---

### 5.3 Catalog, Variants, Seasonal Discovery & Search (`CATALOG`)

**Purpose:** Dual-channel commercial product catalog supporting both B2B wholesale specifications and B2C/sample fixed-price purchasing, with fast Vietnamese search.

- **Functional Requirements:**
  - `FR-CAT-01` `[v1.1 Core — Upgraded]`: Every `PRODUCT` supports dual commercial modes (either or both enabled):
    - **Wholesale Mode:** `referencePrice`, `minWholesaleQty`, tiered wholesale price hints (e.g., `>= 500 stems: 3,200đ`, `>= 2,000 stems: 2,900đ`), `bundleSize`, `specNote`.
    - **Retail / Sample Mode:** Fixed `retailPrice`, `stockQty` (or linked `Batch` available qty), `isSampleBox` flag, `maxPerOrder`, `leadTimeHours`.
  - `FR-CAT-02` `[v2.0 Commercial — New]`: Products support **Variants** (`PRODUCT_VARIANT`) for grade/stem-length/packaging (e.g., `"Grade A · 60 cm · 20 stems/bunch"`, `"Grade B · 45 cm · 20 stems/bunch"`, `"5-Variety Wholesale Sample Box"`), each with its own SKU, unit, price, and stock/batch linkage.
  - `FR-CAT-03` `[v1.1 Core — Upgraded]`: Public catalog (`/hoa`) supports **accent-insensitive & typo-tolerant Vietnamese search** (`unaccent(name)` + `pg_trgm`), combined filters (`category`, `farm`, `form`, `channel` [wholesale/retail/sample], `seasonMonth` [1–12], `inStockOnly`, `minRating`), and sorting (`newest`, `best_selling`, `top_rated`, `price_asc`, `price_desc`).
  - `FR-CAT-04` `[v2.0 Commercial — New]`: Dedicated lightweight autocomplete endpoint `GET /api/artisans/options?q=...` and `GET /api/products/suggest?q=...` returning up to 20 matching records in `< 100ms`, eliminating client-side multi-page fetching loops.
  - `FR-CAT-05` `[v1.1 Core — Upgraded]`: Standardized URL query parameters across homepage and catalog (`?phan-loai=<slug>&thang=<1..12>`), fixing v1.1's `?loai=` mismatch and broken duplicate homepage links; clicking the farm name on any product card navigates to `/nha-vuon/:slug` on **all** viewports including mobile (`< 768px`).
- **Acceptance Criteria (`AC-CAT`):**
  - `AC-CAT-01`: Searching `"hoa cuc"` or `"cuc pha le"` returns `"Hoa cúc pha lê vàng"` identically to searching with full Vietnamese diacritics.
  - `AC-CAT-02`: Clicking a flower in Month 2 on the homepage seasonal calendar navigates to `/hoa?phan-loai=<slug>&thang=2` and filters matching in-season flowers.

---

### 5.4 Production Journal, Batch Capacity & QR Traceability (`TRACE`)

**Purpose:** Combine Tây Tựu's signature batch-level storytelling & QR provenance with real-time inventory capacity control to prevent overselling.

- **Functional Requirements:**
  - `FR-TRC-01` `[v1.1 Core — Retained]`: Each `BATCH` belongs to one `PRODUCT` and `FARM_PROFILE`, auto-generates an immutable `code` (`TT-YYMM-NNNN`) and shared QR code pointing to `/lo/:code`, and stores chronological photo-backed `MILESTONE` entries.
  - `FR-TRC-02` `[v2.0 Commercial — New]`: **Live Batch Capacity Ledger:** Each batch tracks:
    - `expectedQty` (required upon publish when batch is linked to commercial sales)
    - `harvestedQty` (updated at harvest milestone)
    - `reservedQty` (atomically incremented when a wholesale allocation or retail order links to the batch)
    - `deliveredQty` (incremented on PoD)
    - Computed `availableQty = COALESCE(harvestedQty, expectedQty) - reservedQty`
  - `FR-TRC-03` `[v1.1 Core — Upgraded]`: Public Trace Page (`/lo/:code`) displays crop timeline, farm story, verified certificates, **batch freshness & remaining available stock**, farm rating badge, and direct buttons: `"Đặt mua từ lứa hoa này"` (if retail/sample active) or `"Yêu cầu báo giá sỉ"`.
- **Business Rules:**
  - `BR-TRC-01`: A batch with `reservedQty > 0` cannot reduce `expectedQty`/`harvestedQty` below `reservedQty`.
  - `BR-TRC-02`: All units from the same harvest batch share one QR code; QR URLs never change.
- **Acceptance Criteria (`AC-TRC`):**
  - `AC-TRC-01`: Batch `B1` has `availableQty = 1,000`. Two concurrent orders attempt to reserve `700` stems each from `B1`. Under DB row lock, one succeeds (`availableQty = 300`) and the second is rejected with `409 INSUFFICIENT_BATCH_CAPACITY`.

---

### 5.5 B2B Wholesale Multi-Line RFQ & Bidding (`RFQ`)

**Purpose:** Production-grade wholesale quotation workflow removing v1.1 bottlenecks while preserving cooperative coordination for mega-orders.

- **Functional Requirements:**
  - `FR-RFQ-01` `[v1.1 Core — Upgraded]`: Buyers can create **Multi-Line RFQs** containing **1 to 20 line items** (e.g., Line 1: 3,000 yellow chrysanthemum stems; Line 2: 1,500 white lily stems; Line 3: 200 rose seedlings). Supports all 6 unified units (`canh`, `bo`, `chau`, `lang`, `cay`, `hop`).
  - `FR-RFQ-02` `[v1.1 Core — Upgraded]`: RFQ specifies `neededOn`, preferred **delivery time-slot** (e.g., `04:00–07:00`, `08:00–11:00`, `14:00–17:00`), `receiveMethod` (`pickup`, `cooperative_cold_truck`, `farm_delivery`, `3pl`), delivery address, `bidDeadline`, `scope` (`general` to matching category farms, or `targeted` to 1–5 selected farms), and up to 10 **private** reference images (`visibility: 'private'`).
  - `FR-RFQ-03` `[v1.1 Core — Upgraded]`: Invited farms submit sealed per-line bids (`unitPrice`, `maxQuantity`, `deliverableOn`, `validUntil`, optional `batchId` link, optional `shippingFeeEstimate`, `notes`). Farms see only RFQ details and their own bid—never competitors' bids.
  - `FR-RFQ-04` `[v2.0 Commercial — New]`: **Pre-Bid Q&A & Counter-Offer:** Buyers and invited farms can clarify specs in a scoped RFQ Messaging thread (`5.11`). Before `bidDeadline`, a buyer may request **1 structured revision / counter-offer** on a submitted bid (target unit price or delivery date), which the farm may accept (submitting updated bid `version + 1`) or decline.
  - `FR-RFQ-05` `[v2.0 Commercial — New]`: **Three Flexible Acceptance Paths:**
    1. **Direct Single-Farm Accept:** Buyer accepts one farm's bid that covers 100% of all RFQ lines.
    2. **Buyer Self-Split (New):** Buyer selects multiple farms' bids directly in a split-allocation matrix (allocating quantities per line across farms up to each farm's `maxQuantity`) and confirms **without waiting for BQL**.
    3. **Delegate to BQL Cooperative Coordination (Upgraded v1.1):** For complex/large orders, buyer clicks `"Nhờ BQL điều phối"`; BQL drafts/sends a `SupplyPlan` (including partial supply with explicit shortfall acknowledgment) for buyer approval.
- **Business Rules:**
  - `BR-RFQ-01`: Reference images on RFQs MUST ONLY be accessible to the buyer owner, currently invited active farms, and authorized BQL admins (`404` to all others).
  - `BR-RFQ-02`: After `Sent to Artisans`, specs cannot be silently edited; if a buyer needs to change specs, they cancel or clone into a new draft (`copiedFromId`), or extend `bidDeadline` once before expiry.
- **Acceptance Criteria (`AC-RFQ`):**
  - `AC-RFQ-01`: Buyer creates a 3-line RFQ including `cay` (seedlings) and `canh` (cut stems), uploads 2 reference photos; an unauthenticated request to `/api/media/:id/large` returns `404`.
  - `AC-RFQ-02`: Buyer receives bids of 2,000 and 3,000 stems for a 5,000-stem line and completes a **Buyer Self-Split** checkout in one atomic transaction without BQL intervention.

---

### 5.6 B2C Retail Cart, Sample Boxes & Direct Checkout (`CART`)

**Purpose:** Enable direct fixed-price retail purchasing and low-friction B2B sample ordering.

- **Functional Requirements:**
  - `FR-CART-01` `[v2.0 Commercial — New]`: Server-persisted Shopping Cart (`CART`, `CART_ITEM`) supporting anonymous guest sessions (cookie cart token) automatically merged into the user's account cart upon login.
  - `FR-CART-02` `[v2.0 Commercial — New]`: Cart items are **grouped by Farm Vendor**, displaying per-farm delivery availability, cutoff timer (e.g., *"Order before 16:00 for tomorrow 06:00–09:00 delivery"*), estimated delivery fee, and subtotal.
  - `FR-CART-03` `[v2.0 Commercial — New]`: Supports **Wholesale Sample Boxes** (*Hộp mẫu thử*): buyers who complete a sample box order see a 1-click **"Đặt sỉ giống hoa này"** action that pre-fills a wholesale RFQ for the exact farm, category, and variant.
  - `FR-CART-04` `[v2.0 Commercial — New]`: Checkout validates real-time `stockQty` / `Batch.availableQty`, delivery zone & time-slot, promo/voucher eligibility, calculates total + shipping fee, and creates per-farm `RETAIL_ORDER` records atomically under a single `PAYMENT_TRANSACTION` (multi-farm checkout split).
- **Acceptance Criteria (`AC-CART`):**
  - `AC-CART-01`: Guest adds items from 2 farms, logs in, and sees both farm groups preserved; checking out creates 1 `PAYMENT_TRANSACTION` and 2 independent `RETAIL_ORDER` records.
  - `AC-CART-02`: Completing a sample box order and clicking `"Đặt sỉ giống hoa này"` opens `/yeu-cau-bao-gia/tao` pre-populated with the farm, flower category, and reference product.

---

### 5.7 Order Fulfillment, Split Allocations & Reallocation (`ORDERS`)

**Purpose:** Manage end-to-end fulfillment across wholesale allocations and retail orders with buyer-verified completion.

- **Functional Requirements:**
  - `FR-ORD-01` `[v1.1 Core — Upgraded]`: Wholesale allocations support `Pending → In Production → Packed → In Transit → Delivered → Confirmed`. Farms may link 1 or more published `BATCH` records (deducting `reservedQty`) and post dated progress notes + packing photos.
  - `FR-ORD-02` `[v2.0 Commercial — New]`: **Planned Multi-Drop Deliveries:** For large wholesale allocations (e.g., 5,000 stems delivered across 2 days), an allocation supports multiple `SHIPMENT` drops as long as `sum(shipments.deliveredQty) <= allocation.quantity`.
  - `FR-ORD-03` `[v2.0 Commercial — New]`: **Buyer-Gated Completion:** Marking an allocation/order `Delivered` starts a **48-hour inspection window** (24 hours for B2C retail). Completion (`Confirmed` / `Completed`) occurs ONLY when the buyer clicks `"Xác nhận đã nhận đủ & đạt chất lượng"` OR the inspection timer expires with no open dispute. *Fixes v1.1's unilateral seller-only completion flaw.*
  - `FR-ORD-04` `[v1.1 Core — Upgraded]`: **Atomic Reallocation (`QT-PB-18`):** If a farm cannot fulfill a pending/in-production allocation, BQL `Coordinator` proposes moving full or partial quantity to another farm with a valid bid. Requires target farm confirmation + buyer confirmation (if total value increases) and automatically adjusts `ESCROW_LEDGER` hold/top-up/partial-refund rules.
- **Acceptance Criteria (`AC-ORD`):**
  - `AC-ORD-01`: Farm uploads delivery PoD (`Delivered`); order stays `Delivered` (escrow still held) until buyer confirms receipt or the 48h inspection window expires.
  - `AC-ORD-02`: Farm delivers 2 batches of 1,500 stems against a 3,000-stem allocation via 2 `SHIPMENT` records; total delivered updates to `3,000 / 3,000`.

---

### 5.8 Payments, Escrow Milestones, Payouts & Invoicing (`PAYMENTS`)

**Purpose:** End-to-end commercial money flow with escrow safety for perishable wholesale and instant settlement tracking.

- **Functional Requirements:**
  - `FR-PAY-01` `[v2.0 Commercial — New]`: Supported payment methods:
    - **VietQR (Dynamic Bank QR):** Generates order-specific QR with unique payment reference code; auto-reconciled via bank webhook/API.
    - **VNPay & MoMo Gateways:** Hosted redirect / app-to-app checkout with HMAC-verified IPN callbacks.
    - **Manual Bank Transfer Proof (B2B Fallback):** Buyer uploads transfer receipt image (`private`); `Finance Admin` verifies & posts ledger entry.
    - **Cash on Delivery (COD):** Allowed only for B2C retail/sample orders `<= 2,000,000 VND` from farms opting into COD (with shipper PoD cash-collection reconciliation).
    - COD cash stays with the farm: the ledger records the sale, the cash already collected and the commission, so the wallet only moves by the commission and may go negative.
    - Every transfer receipt gets an answer. `Finance Admin` confirms it or rejects it with a reason; a rejected deposit receipt extends the deposit deadline by 24 hours. While a receipt is waiting, the deposit deadline does not cancel the order. Money confirmed after the order can no longer take it is recorded as a pending refund.
    - Refunds the gateway does not return automatically are listed for `Finance Admin`, who transfers to the buyer's saved refund account and records the bank reference.
  - `FR-PAY-02` `[v2.0 Commercial — New]`: **Wholesale Escrow Milestones:**
    - Default rule: **30% Deposit** due within 24 hours of `Buyer Accepted` (moves order to `In Production`), **70% Balance** due prior to dispatch (`Packed → In Transit`) OR held upfront (100% escrow option). Configurable per platform policy or verified corporate credit limit.
    - Funds enter `ESCROW_LEDGER` (`HeldInEscrow`) and are **never** disbursed to the farm until allocation completion or dispute verdict.
  - `FR-PAY-03` `[v2.0 Commercial — New]`: **Platform Commission & Farm Wallet:**
    - Each `FARM_PROFILE` has a `FARM_WALLET` (`pendingEscrow`, `availableBalance`, `totalWithdrawn`).
    - On allocation/order confirmation, platform deducts configurable commission (e.g., `3%` wholesale, `5%` retail, `5%` tourism—snapshotted at order creation) and credits net earnings to `availableBalance`.
    - Farm Owner requests payout (`>= 100,000 VND`) to verified KYC bank account (requiring 2FA if enabled); `Finance Admin` approves/executes batch payout (`Scheduled T+1 / Weekly`) with bank reference ID.
  - `FR-PAY-04` `[v2.0 Commercial — New]`: **Invoices & Receipts:** System generates downloadable PDF **Pro-Forma Invoice** (at acceptance), **Payment Receipt** (on each settled transaction), and **B2B VAT Invoice Request / Export** (XML/PDF template using `BusinessProfile` Tax ID).
- **Acceptance Criteria (`AC-PAY`):**
  - `AC-PAY-01`: Duplicate VietQR IPN webhook with the same `(provider, externalEventId)` does not double-credit `ESCROW_LEDGER` or wallet balances.
  - `AC-PAY-02`: For a `10,000,000 VND` order with 3% commission, confirming delivery moves `9,700,000 VND` from `pendingEscrow` to `availableBalance` and records `300,000 VND` in platform commission ledger.

---

### 5.9 Logistics, Cold-Chain Delivery & Proof of Delivery (`LOGISTICS`)

**Purpose:** Operational delivery orchestration tailored to fresh-cut flowers and Tây Tựu's early-morning wholesale schedule.

- **Functional Requirements:**
  - `FR-LOG-01` `[v2.0 Commercial — New]`: Four fulfillment modes selectable at RFQ/Checkout:
    1. `pickup` — Buyer collects at farm or Tây Tựu Night Market handover point (`0 đ`).
    2. `farm_delivery` — Farm delivers directly within Hanoi radius (farm-configured flat/distance fee).
    3. `cooperative_cold_truck` — **Village Cooperative Consolidated Cold-Truck** picking up allocations from multiple Tây Tựu farms and delivering in one consolidated drop to the buyer.
    4. `3pl` — On-demand third-party courier integration (Ahamove / Lalamove / GHTK adapter) with live tracking URL & webhook status sync.
  - `FR-LOG-02` `[v2.0 Commercial — New]`: Standardized **Delivery Time-Slots**: `04:00–07:00` (Early Market / Event Prep), `08:00–11:00` (Morning), `14:00–17:00` (Afternoon), `18:00–21:00` (Evening).
  - `FR-LOG-03` `[v2.0 Commercial — New]`: **Mandatory Proof of Delivery (PoD):** Transitioning any `SHIPMENT` to `Delivered` REQUIRES uploading **1–5 PoD photos** (`visibility: 'private'`) showing delivered flower boxes/stems at destination PLUS recipient verification (`recipientName` + 4-digit delivery PIN/OTP or signature).
- **Acceptance Criteria (`AC-LOG`):**
  - `AC-LOG-01`: Attempting to mark a shipment `Delivered` without a PoD photo returns `422 POD_PHOTO_REQUIRED`.
  - `AC-LOG-02`: Cooperative cold-truck manifest groups 3 allocations from 3 farms belonging to the same wholesale order into 1 consolidated route stop for the buyer.

---

### 5.10 Ratings, Verified Reviews & Vendor Trust Score (`REVIEWS`)

**Purpose:** Establish authentic marketplace reputation so buyers can evaluate farms before ordering.

- **Functional Requirements:**
  - `FR-REV-01` `[v2.0 Commercial — New]`: **Strictly Verified Reviews:** Only a buyer who completed an eligible transaction (`Confirmed` allocation, `Completed` retail order, or `Completed` tour booking) can submit 1 review per transaction within **14 days** of completion.
  - `FR-REV-02` `[v2.0 Commercial — New]`: Review captures:
    - Overall score (`1–5` stars)
    - Dimension sub-ratings (`1–5`): **Freshness & Quality**, **Packaging & Spec Accuracy**, **Timeliness**
    - Text comment (optional or `>= 10` chars) + up to 5 review photos (`public`)
    - Verified context badge (e.g., *"Đơn sỉ 5.000 cành · Cúc pha lê vàng"*, *"Hộp mẫu"*, *"Tham quan vườn"*)
  - `FR-REV-03` `[v2.0 Commercial — New]`: Farm Owner may post **1 public reply** per review. `Moderator` may hide abusive/spam reviews with mandatory audit reason (never altering raw rating math silently—hidden spam reviews are excluded from averages and logged).
  - `FR-REV-04` `[v2.0 Commercial — New]`: `FarmMetrics.averageRating` and `reviewCount` recalculate transactionally when a review is created or moderated.
- **Acceptance Criteria (`AC-REV`):**
  - `AC-REV-01`: Buyer who has never purchased from Farm X attempting `POST /api/reviews` receives `403 VERIFIED_PURCHASE_REQUIRED`.
  - `AC-REV-02`: Submitting a second review for the same allocation returns `409 REVIEW_ALREADY_EXISTS`.

---

### 5.11 In-App Messaging & Negotiation Threads (`MESSAGING`)

**Purpose:** Replace blind form-only transactions with real-time, auditable B2B/B2C communication.

- **Functional Requirements:**
  - `FR-MSG-01` `[v2.0 Commercial — New]`: Persisted conversation threads scoped by context:
    - `farm_inquiry` (Buyer ↔ Farm)
    - `rfq_thread` (Buyer ↔ Invited Farm, strictly isolated per farm so competitors never see each other's messages)
    - `order_thread` (Buyer ↔ Farm, or Buyer ↔ Farm ↔ BQL Coordinator)
    - `dispute_thread` (Buyer ↔ Farm ↔ BQL Coordinator/Finance)
  - `FR-MSG-02` `[v2.0 Commercial — New]`: Real-time delivery over **WebSocket or Server-Sent Events (SSE)** with unread message badges, read receipts, embedded structured cards (product card, batch card, bid card), and private image attachments (`max 5` per message).
  - `FR-MSG-03` `[v2.0 Commercial — New]`: All messages are retained as immutable audit evidence for dispute mediation; edits are disallowed after 5 minutes and deletions show `"Tin nhắn đã thu hồi"` placeholder to participants while retaining audit history for BQL mediation.
- **Acceptance Criteria (`AC-MSG`):**
  - `AC-MSG-01`: Farm A and Farm B invited to the same RFQ have completely isolated `rfq_thread` IDs; Farm A cannot read Farm B's thread (`403`/`404`).
  - `AC-MSG-02`: Sending a message pushes to the recipient's active browser tab within `<= 2 seconds` without page reload.

---

### 5.12 Disputes, Claims & Refund Mediation (`DISPUTES`)

**Purpose:** Fair, rapid resolution for perishable fresh-flower claims protecting both buyers and honest farms.

- **Functional Requirements:**
  - `FR-DIS-01` `[v2.0 Commercial — New]`: Within the inspection window (`48h` wholesale / `24h` retail) after `Delivered`, buyer can open a `DISPUTE` citing reason (`damaged_in_transit`, `wilted_or_poor_quality`, `wrong_variety_or_spec`, `short_quantity`, `never_arrived`), uploading **mandatory 1–6 evidence photos/videos** (`private`), and selecting requested remedy (`partial_refund`, `full_refund`, `replacement_delivery`).
  - `FR-DIS-02` `[v2.0 Commercial — New]`: Opening a dispute **immediately freezes escrow release** for that allocation/order (`Frozen`) and **notifies both the Farm Owner and BQL Coordinator**. *Fixes v1.1's silent complaint dead-end.*
  - `FR-DIS-03` `[v2.0 Commercial — New]`: Farm has a **24-hour SLA** (12h for urgent perishable claims) to either **Accept Remedy** (auto-resolving) or **Submit Counter-Evidence** (harvest/packing/PoD photos + response). If the farm misses the SLA or contests, the dispute escalates to `Under Mediation` for BQL Coordinator.
  - `FR-DIS-04` `[v2.0 Commercial — New]`: BQL Coordinator issues a binding verdict (`Full Refund`, `Partial Refund` of `X` VND, `Replacement`, or `Claim Rejected`), and Finance Admin / System executes the atomic `ESCROW_LEDGER` split between buyer refund and farm payout.
- **Acceptance Criteria (`AC-DIS`):**
  - `AC-DIS-01`: Opening a dispute on a `Delivered` allocation prevents the 48h auto-complete job from releasing escrow to the farm wallet.
  - `AC-DIS-02`: BQL resolves a `10,000,000 VND` allocation dispute with a `3,000,000 VND` partial refund; buyer receives `3,000,000 VND` refund entry and farm wallet receives `7,000,000 VND` minus commission.

---

### 5.13 Interactive Village Map & Agritourism Booking (`TOURISM`)

**Purpose:** Upgrade `/ban-do` from a passive pin map into a transactional agritourism booking channel.

- **Functional Requirements:**
  - `FR-TOU-01` `[v1.1 Core — Retained]`: Interactive Leaflet/OpenStreetMap village map showing verified farms (color + icon + label visit status: `open`, `closed`, `paused`, `none`), BQL-managed village landmarks (Tây Tựu Night Flower Market, Village Temple, Parking/Shuttle Hubs), external directions link, and accessible text list fallback.
  - `FR-TOU-02` `[v2.0 Commercial — New]`: Farms can publish bookable **Tour Experiences** (`TOUR_EXPERIENCE`): e.g., *Garden Photo Pass* (50k/person), *Self-Cut Chrysanthemum Experience* (120k/person), *Artisan Bouquet Workshop* (250k/person), *Group/School Field Trip*.
  - `FR-TOU-03` `[v2.0 Commercial — New]`: Each experience defines recurring or dated **Time Slots** (`TOUR_SLOT`) with `maxGuests`, `bookedGuests`, `pricePerGuest`, group discount rules, and cancellation policy (e.g., free cancel `>= 24h` prior).
  - `FR-TOU-04` `[v2.0 Commercial — New]`: Visitors book & pay online, receive a **QR Gate Pass** (`/ve-tham-quan/:code`), and Farm Owner/Staff check guests in via camera/code scanner on mobile (`/quan-ly/tham-quan`). Checked-in visitors unlock verified tourism reviews.
- **Acceptance Criteria (`AC-TOU`):**
  - `AC-TOU-01`: Slot has `2` spots remaining; two concurrent bookings for `2` guests each run under `TOUR_SLOT` lock—one succeeds (`bookedGuests = maxGuests`) and one receives `409 SLOT_FULL`.
  - `AC-TOU-02`: Farm Staff scans QR gate pass, transitioning booking `Confirmed → Checked In`; scanning the same pass again returns `409 ALREADY_CHECKED_IN`.

---

### 5.14 Community News, Wholesale Price Board & Omnichannel Notifications (`COMMUNITY`)

**Purpose:** Village operational communications, transparent daily/weekly reference pricing, and reliable multi-channel alerts.

- **Functional Requirements:**
  - `FR-COM-01` `[v1.1 Core — Retained]`: BQL manages rich community posts (`Công khai` vs `Nội bộ làng nghề`), pinned alerts, effective date ranges, and XSS-safe rendering.
  - `FR-COM-02` `[v2.0 Commercial — New]`: **Tây Tựu Wholesale Reference Price Board** (`/gia-hoa`): BQL-curated weekly/seasonal reference price ranges (min–max VND per unit by flower type & grade, e.g., *"Cúc pha lê loại 1: 3.000–3.800 đ/cành"*) updated with trend indicators (`▲`/`▼`) to anchor fair RFQ expectations.
  - `FR-COM-03` `[v2.0 Commercial — New]`: **Omnichannel Notifications:**
    - Real-time in-app notification feed (WebSocket/SSE push + unread badge).
    - Transactional email notifications (account verification, password reset, new RFQ invitation, bid accepted, deposit reminder, delivery PoD, dispute opened, payout sent).
    - Pluggable **Zalo OA / SMS** notification adapter for urgent farm operational alerts (new RFQ, 4h before delivery deadline, dispute SLA warning).
    - Per-user channel opt-in/opt-out preferences on `/tai-khoan` (security emails cannot be disabled).
- **Acceptance Criteria (`AC-COM`):**
  - `AC-COM-01`: When a buyer opens a dispute, an in-app push notification, transactional email, and optional Zalo/SMS job are queued within 5 seconds.

---

### 5.15 Analytics Dashboards & Reporting (`ANALYTICS`)

**Purpose:** Give farms and BQL actionable commercial visibility and financial reconciliation tools.

- **Functional Requirements:**
  - `FR-ANA-01` `[v2.0 Commercial — New]`: **Farm Vendor Dashboard (`/quan-ly/thong-ke`):**
    - Revenue & GMV by period (`7d`, `30d`, `90d`, `12m`) split by Wholesale, Retail/Sample, and Agritourism.
    - Pending Escrow vs Available Wallet Balance vs Settled Payouts.
    - RFQ Bid Win Rate (`chosen / submitted`), median quote response time, on-time fulfillment %, and rating trend.
    - Top-selling products/variants and low-stock batch alerts.
    - **CSV Export** of orders, allocations, and payout statements.
  - `FR-ANA-02` `[v2.0 Commercial — New]`: **BQL & Platform Executive Dashboard (`/quan-tri/thong-ke`):**
    - Total Platform GMV, Platform Commission Revenue, and Active Escrow Liability.
    - Sales breakdown by flower category, channel, and farm leaderboard.
    - Operational health: RFQ conversion rate, unfulfilled rate, late allocation heatmap, open dispute aging (`> 24h`), and KYC onboarding funnel.
    - **CSV / Excel Export** for cooperative accounting and tax reconciliation.
- **Acceptance Criteria (`AC-ANA`):**
  - `AC-ANA-01`: Farm dashboard GMV and Payout totals reconcile 1:1 with `ESCROW_LEDGER` and `PAYOUT` records for the selected date range.

---

<a id="6-non-functional-requirements-production-standards"></a>

## 6. Non-Functional Requirements (Production Standards)

| ID | Category | Measurable Requirement |
| --- | --- | --- |
| `NFR-PERF-01` | Performance | API response time under normal load (100 concurrent users): **p95 `< 250ms`** for public catalog/storefront reads; **p95 `< 600ms`** for transactional writes; search autocomplete **p95 `< 100ms`**. |
| `NFR-PERF-02` | Web Core Vitals | Public storefront/catalog/trace pages achieve **LCP `< 2.5s`**, **INP `< 200ms`**, **CLS `< 0.05`** on throttled 4G mobile devices; pre-compressed Brotli/gzip assets served with immutable cache headers; images served via CDN/S3 in `480px`/`960px`/`1600px` WebP. |
| `NFR-REL-01` | Availability & Background Jobs | Production API uptime target **`>= 99.5%`**; stateless horizontal app instances with PostgreSQL + Redis-backed job queue (`BullMQ` or equivalent). Background workers handle all deadline expiries, inspection auto-completes, webhook retries (exponential backoff), session/token cleanup, and orphan media GC. |
| `NFR-REL-02` | Backup & Recovery | Automated daily PostgreSQL snapshots + continuous WAL archiving (Point-in-Time Recovery): **RPO `<= 1 hour`**, **RTO `<= 4 hours`**. Object storage versioning enabled for KYC/invoice/PoD artifacts. |
| `NFR-SEC-01` | Application Security | Aligned with **OWASP ASVS Level 2**: `argon2id` passwords, strict server-side RBAC + ownership guards on every route, `HttpOnly`/`SameSite=Lax`/`Secure` cookies, CSRF header/token validation, Helmet CSP/HSTS, strict MIME + magic-byte decoding (`sharp`) + EXIF GPS stripping for public images, HMAC verification on all payment/3PL webhooks, zero raw credit card data stored (PCI-DSS SAQ-A via hosted gateways). |
| `NFR-SEC-02` | Data Privacy (Vietnam Decree 13/2023/ND-CP) | Explicit consent at registration; minimal PII exposure (buyer/farm phone numbers hidden until order acceptance/booking); user self-service **Data Export** and **Account Deletion / Anonymization** (anonymizes PII while preserving legally required immutable tax/invoice/ledger records). |
| `NFR-OPS-01` | Observability & API Contract | Structured JSON logging with `requestId`/`correlationId` (zero PII/passwords/tokens in logs); Prometheus/OpenTelemetry metrics (`http_duration`, `job_failures`, `escrow_balance_mismatch_alerts`); error tracking (Sentry); `/api/health` (liveness) & `/api/health/ready` (DB + Redis + S3 check); auto-generated **OpenAPI 3.1** specification. |
| `NFR-UX-01` | Accessibility & Field Usability | **WCAG 2.1 Level AA** compliance across public & workspace routes; zero horizontal overflow across `360px`–`1440px`; minimum `44×44px` touch targets; resilient draft persistence (`localStorage` + retry) for farmers uploading batch milestones from greenhouses on unstable 4G. |

---

<a id="7-information-architecture--complete-screen-inventory"></a>

## 7. Information Architecture & Complete Screen Inventory

### 7.1 Public & Tourist Routes

| Route | Screen | Key Capabilities |
| --- | --- | --- |
| `/` | Home Showcase | Night-garden hero, live monthly seasonal calendar (`?thang=`), featured seasonal flowers, featured farm story + trust score, active harvest batches, village map CTA, news & wholesale price snapshot. |
| `/hoa` | Flower Catalog | Accent-insensitive search, category/form/channel/season/rating filters, sort (`newest`, `best_selling`, `top_rated`, `price`), 24/page grid with clickable farm links on all screens. |
| `/hoa/:slug` | Product Detail | Variant selector, wholesale tiered pricing + MOQ, retail/sample direct "Add to Cart" (if enabled), 1-click "Request Wholesale Quote", farm trust card, active batch journal tabs. |
| `/nha-vuon` | Farm Directory | Filterable by flower category, open-now status, rating, and tour availability; displays farm trust badges & rating summary. |
| `/nha-vuon/:slug` | **Commercial Farm Storefront** | Heritage story, **Trust & Sales Metrics Strip**, Featured Products showcase, in-store catalog search/filter, active batches, verified reviews, visit hours + tour booking + chat + targeted RFQ CTAs. |
| `/ban-do` | Interactive Map & Tours | Leaflet map + village landmarks, visit status filters, experience filters, farm popup with direct "Book Visit" CTA, accessible list fallback. |
| `/trai-nghiem/:id` | Farm Experience Detail & Booking | Slot calendar, guest tier selector, cancellation policy, instant checkout. |
| `/lo/:code` & `/tra-cuu` | Batch Traceability & Lookup | Mobile-first crop timeline, photos, live batch stock, farm rating, printable QR label, direct ordering CTA. |
| `/gia-hoa` | Wholesale Reference Price Board | Weekly/seasonal BQL-curated Tây Tựu wholesale price table & trends. |
| `/tin-tuc`, `/tin-tuc/:slug` | Village News | Public stories & announcements (`internal` posts gated to farms/BQL). |
| `/gio-hang`, `/thanh-toan` | Cart & Multi-Farm Checkout | Multi-farm grouping, delivery slot picker, saved address selector, VietQR/VNPay/MoMo/COD checkout. |

### 7.2 Auth & Shared Account Routes

| Route | Screen | Key Capabilities |
| --- | --- | --- |
| `/dang-nhap`, `/dang-ky`, `/mo-nha-vuon` | Login, Registration & Open a farm | Minimal member signup (with email verification flow); a signed-in, verified member opens a farm (KYC + bank) at `/mo-nha-vuon` (`/dang-ky/nha-vuon` redirects there); forgot/reset password. |
| `/xac-minh-email` | Email Verification | Token verification landing & resend trigger. |
| `/tai-khoan` | Account & Business Settings | **Editable** personal info, saved delivery addresses, B2B Tax ID (`BusinessProfile`), notification channel toggles, password & 2FA setup, active sessions, privacy export/delete. |
| `/hop-thu`, `/hop-thu/:id` | In-App Inbox | Real-time buyer/farm/BQL conversations with embedded RFQ/order/product cards and private attachments. |
| `/thong-bao` | Notification Center | Tabbed/paginated notifications with deep-links & read controls. |

### 7.3 Buyer Workspace (`/khach-hang` & Transactional Routes)

| Route | Screen | Key Capabilities |
| --- | --- | --- |
| `/khach-hang` | **Buyer Dashboard** | Active RFQs needing action, pending deposits, deliveries awaiting confirmation, upcoming tour QR passes, spend summary. *(Fixes v1.1 missing buyer dashboard.)* |
| `/yeu-cau-bao-gia`, `/tao`, `/:id` | Wholesale RFQs | Multi-line draft/submit, sealed bid comparison, Q&A/counter-offer, **Buyer Self-Split Matrix**, BQL coordination delegation, Supply Plan review. |
| `/don-hang`, `/don-hang/:id` | Wholesale Orders | Allocation progress, batch QR links, delivery PoD viewer, deposit/balance payment, receipt/invoice PDFs, confirm receipt, open dispute, submit verified review. |
| `/don-mua`, `/don-mua/:id` | Retail & Sample Orders | Direct order tracking, PoD, 1-click "Convert Sample to Wholesale RFQ", dispute & review actions. |
| `/ve-tham-quan`, `/ve-tham-quan/:code` | My Tour Bookings | Upcoming/past farm visits, QR gate passes, cancel/reschedule, post-visit review. |
| `/khieu-nai`, `/khieu-nai/:id` | My Disputes | Claim status, SLA countdown, evidence upload, BQL verdict & refund status. |

### 7.4 Farm Vendor Workspace (`/quan-ly/*`)

| Route | Screen | Key Capabilities |
| --- | --- | --- |
| `/quan-ly` | Farm Dashboard | Today's packing/delivery deadlines, open RFQ invitations, pending disputes, community utility alerts, quick KPIs. |
| `/quan-ly/thong-ke` | Farm Analytics | Revenue by stream, bid win rate, fulfillment SLA, rating trends, CSV export. |
| `/quan-ly/ho-so` | Storefront, KYC & Staff | Edit public story/schedule, queue sensitive edits (`FarmChangeRequest`), manage certificates & Staff sub-accounts. |
| `/quan-ly/san-pham` | Catalog & Variants | Manage wholesale tiers, retail/sample SKUs, variants, stock, featured flags, images. |
| `/quan-ly/lo`, `/quan-ly/lo/:id` | Batches, Capacity & QR | Create batches, mobile-friendly milestone logging, live `availableQty` ledger, printable QR labels. |
| `/quan-ly/yeu-cau-nhan-duoc`, `/:id` | Invited RFQs & Bids | Multi-line bidding, batch linking, Q&A thread, counter-offer responses. |
| `/quan-ly/phan-viec`, `/:id` | Wholesale Allocations | Start production, pack, attach batches, book cold-truck/3PL or upload PoD, handle reallocations. |
| `/quan-ly/don-ban-le` | Retail & Sample Orders | Confirm, pack, dispatch, PoD upload. |
| `/quan-ly/tham-quan` | Agritourism & Gate Scanner | Manage experiences, slot capacities, mobile QR ticket scanner. |
| `/quan-ly/vi-tien` | Wallet & Payouts | Pending escrow, available balance, commission breakdown, withdrawal requests, payout receipts. |
| `/quan-ly/khieu-nai` | Farm Dispute Responses | View buyer claims within 24h SLA, accept remedy or upload counter-evidence. |

### 7.5 BQL Admin & Logistics Workspace (`/quan-tri/*` & `/giao-hang`)

| Route | Screen | Key Capabilities |
| --- | --- | --- |
| `/quan-tri` | BQL Operations Overview | Actionable work queues sorted by urgency/SLA (KYC, pending edits, supply plans, disputes, payouts, late deliveries). |
| `/quan-tri/thong-ke` | Platform Analytics | GMV, escrow liability, commission revenue, SLA heatmaps, CSV/Excel export. |
| `/quan-tri/duyet-nha-vuon`, `/:id` | KYC & Edit Moderation | Approve/reject new farms, review sensitive `FarmChangeRequest` diffs, verify certificates. |
| `/quan-tri/dieu-phoi`, `/:id` | Supply Plan Coordination | Multi-line supply plan builder with automated price/deadline optimizer. |
| `/quan-tri/don-hang`, `/:id` | Order & Logistics Control | Monitor wholesale & retail orders, assign cooperative cold-trucks, execute reallocations, cancel parts. |
| `/quan-tri/phan-anh`, `/:id` | Dispute Mediation | Review 3-party evidence & chat logs, issue binding partial/full refund or release verdicts. |
| `/quan-tri/tai-chinh` | Finance & Payouts | Reconcile VietQR/gateway transactions, approve/execute farm payouts, export VAT invoices. |
| `/quan-tri/danh-gia` | Review Moderation | Audit flagged reviews, enforce abuse rules. |
| `/quan-tri/gia-hoa` | Wholesale Price Board CMS | Publish weekly Tây Tựu reference prices. |
| `/quan-tri/lo`, `/loai-hoa`, `/diem-chung`, `/tin`, `/tai-khoan` | Governance & Content | Batch revocation, flower categories, village landmarks, community news, RBAC & account management. |
| `/giao-hang` | Shipper Manifest App | Mobile-first pickup/drop list, cold-truck route stops, PoD photo + recipient OTP capture. |

---

<a id="8-commercial-end-to-end-acceptance-scenarios"></a>

## 8. Commercial End-to-End Acceptance Scenarios

| ID | Scenario | Verification Focus |
| --- | --- | --- |
| `SC-01` | **Discovery & Unaccented Search:** Visitor searches `"cuc pha le"` without diacritics on mobile (`360px`), filters by Month 11 & rating `>= 4.5★`, clicks a farm link on the product card, and sees the farm's storefront with trust metrics, featured flowers, reviews, and live open status. | Accent-insensitive search, URL sync, mobile farm link, trust metrics accuracy. |
| `SC-02` | **Farm KYC & Governed Edits:** New farm submits KYC + payout bank account; Moderator rejects for blurry ID; farm resubmits and is approved (`Active`). Farm later changes its payout bank account; old bank account remains active for payouts until Moderator approves the queued `FarmChangeRequest`. | KYC workflow, private evidence protection, post-approval governance. |
| `SC-03` | **Batch Capacity & QR Provenance:** Farm publishes Batch `B1` (`expectedQty: 2,000` stems) with 4 photo milestones. Buyer scans QR (`/lo/TT-...`) unauthenticated and sees full timeline + live available stock (`2,000`). Ordering `1,200` stems atomically drops `availableQty` to `800`. | Shared QR stability, atomic inventory reservation, `409` on oversell. |
| `SC-04` | **B2C Cart, Sample Box & RFQ Conversion:** Guest adds a potted rose from Farm A and a Sample Box from Farm B, logs in (verified buyer), selects morning delivery slot, pays via VietQR webhook. After PoD & confirmation, buyer clicks `"Đặt sỉ giống hoa này"` to open a pre-filled wholesale RFQ. | Guest cart merge, multi-farm split checkout, idempotent webhook, sample-to-RFQ flow. |
| `SC-05` | **Multi-Line RFQ, Chat & Buyer Self-Split:** Verified Business Buyer sends a 2-line RFQ (`3,000` chrysanthemum stems + `200` rose seedlings `cay`) with 2 private photos. Buyer chats with Farm A & Farm B (isolated threads), requests 1 price revision from Farm A, and self-splits the order (`2,000` Farm A + `1,000` Farm B + `200` Farm B seedlings) without BQL intervention. | Multi-line RFQ, `cay` unit fix, private media (`404` to public), thread isolation, buyer self-split. |
| `SC-06` | **Mega-Order BQL Coordination & Cold-Truck Consolidation:** Buyer delegates a `5,000`-stem RFQ to BQL (`Nhờ BQL điều phối`). Coordinator sends a 3-farm Supply Plan; buyer accepts and pays 30% deposit via VNPay (`Awaiting Deposit → In Production`). BQL dispatches 1 cooperative cold-truck collecting all 3 allocations. | Supply Plan versioning, 30% escrow deposit gate, consolidated cold-truck manifest. |
| `SC-07` | **PoD, Inspection Window & Vendor Payout:** Shipper uploads PoD photos + recipient 4-digit OTP for all 3 allocations (`Delivered`). Buyer pays 70% balance, confirms 2 allocations immediately, and lets the 48h inspection window expire on the 3rd (background job transitions it to `Confirmed`). Farm wallet credits net revenue minus commission; Finance Admin executes payout. | Mandatory PoD, background auto-complete job, exact integer ledger math, payout audit log. |
| `SC-08` | **Perishable Quality Dispute & Escrow Freeze:** Buyer receives wilted flowers on a `10,000,000 VND` allocation, opens a dispute within 12 hours with 3 photos requesting a `3,000,000 VND` partial refund. Escrow freezes immediately; Farm gets notified and submits counter-evidence; BQL mediates and issues `3,000,000 VND` partial refund verdict; Finance ledger executes split atomically. | Buyer-gated dispute protection, escrow freeze, 3-party SLA notification, atomic split settlement. |
| `SC-09` | **Agritourism Slot Booking & Verified Review:** Tourist books 2 spots in Farm C's `09:00–11:00` photo-and-cutting workshop via MoMo, receives QR pass, and checks in via Farm Staff mobile scanner. After slot completion, tourist posts a 5★ photo review updating `FarmMetrics`. | Slot concurrency lock, QR gate check-in idempotency, verified-only review unlock. |
| `SC-10` | **Concurrency, Idempotency & Security Stress:** Concurrent accept/bid/checkout/webhook calls with identical `Idempotency-Key` or stale `version` tokens return cached results or `409`; unverified buyers, unauthorized cross-tenant reads, and unauthenticated private media fetches are rejected cleanly (`403`/`404`). | Pessimistic locks, optimistic versions, idempotency, OWASP ASVS L2 enforcement. |

---

<a id="9-phased-rollout-roadmap--gap-matrix-v11--v20"></a>

## 9. Phased Rollout Roadmap & Gap Matrix (`v1.1 → v2.0`)

| Module | Current v1.1 Repo State | Critical Gaps & Fixes Required in Current Codebase | Target Phase |
| --- | --- | --- | --- |
| **Database & Workers** | Partial (PostgreSQL + TypeORM, no FKs, lazy `GET` sweeps) | Add explicit `FOREIGN KEY` constraints across all entities; move `RequestLocker.sweep()`, TTL expiries, and GC into background worker queues; add `unaccent` + `pg_trgm` indexes. | **Phase 1** |
| **5.1 Auth & Profile** | Partial (`auth.service.ts` + read-only `/tai-khoan`) | Add email verification gate for buyers, editable `/tai-khoan` + saved addresses, B2B `BusinessProfile`, IP rate limits on registration/uploads, 2FA, and `Farm Staff` role. | **Phase 1** |
| **5.2 Farm Storefronts** | Partial (`artisans` module exists, brochure-only UI) | Add `FarmMetrics` (ratings, orders, stems sold, on-time %, response time), render `Product.featured` showcase, in-store filters, bank KYC, and `FarmChangeRequest` queue. | **Phase 1** |
| **5.3 Catalog & Search** | Partial (`catalog` module exists, diacritic-sensitive) | Add `unaccent` search, product variants, retail/sample prices, unified `cay`/`hop` units, fix homepage `?loai=` & duplicate links, mobile farm links, autocomplete endpoint. | **Phase 1** |
| **5.4 Traceability** | Strong (`traceability` module + QR) | Add live `Batch` capacity ledger (`expectedQty`, `reservedQty`, `availableQty`) atomically linked to allocations/orders. | **Phase 1** |
| **5.5 Wholesale RFQ** | Partial (`quotations` module, single-line, public media bug) | Fix `quotation-request` media to `private` + add `'cay'` unit; upgrade to multi-line RFQs, Buyer Self-Split, and pre-bid Q&A/counter-offer. | **Phase 2** |
| **5.6 Retail & Sample Cart** | Not Yet Built | Build `CART`, `CART_ITEM`, guest cart merge, multi-farm split checkout, Sample Boxes, and 1-click Sample-to-RFQ. | **Phase 2** |
| **5.7 Orders & Fulfillment** | Partial (`orders` module, unilateral seller `Delivered`) | Implement **Buyer-Gated Completion** (48h inspection window), multi-drop `SHIPMENT` support, and escrow-aware reallocation. | **Phase 1** |
| **5.8 Payments & Escrow** | Not Yet Built | Build `PAYMENT_TRANSACTION`, `ESCROW_LEDGER`, `FARM_WALLET`, `PAYOUT`, VietQR/VNPay/MoMo/COD integration, 30%/70% milestones, and PDF/VAT invoicing. | **Phase 1** |
| **5.9 Logistics & PoD** | Not Yet Built (text string only) | Build `SHIPMENT`, delivery time-slots, mandatory PoD photo + OTP, Cooperative Cold-Truck manifests, and 3PL adapters. | **Phase 2** |
| **5.10 Reviews & Trust** | Not Yet Built | Build `REVIEW` tied strictly to confirmed transactions, vendor replies, abuse moderation, and automatic `FarmMetrics` aggregation. | **Phase 1** |
| **5.11 Messaging** | Not Yet Built | Build WebSocket/SSE `CONVERSATION` & `MESSAGE` service with isolated RFQ threads, private attachments, and embedded cards. | **Phase 2** |
| **5.12 Disputes** | Minimal (`complaints.service.ts` text-only, farm hidden) | Replace/upgrade `OrderComplaint` into 3-party `DISPUTE` with evidence photos, escrow freeze, 24h farm SLA, and atomic split refunds. | **Phase 1–2** |
| **5.13 Map & Agritourism** | Partial (`village-map` Leaflet + landmarks) | Add bookable `TOUR_EXPERIENCE`, `TOUR_SLOT` capacity locking, paid QR gate passes, and mobile staff scanner. | **Phase 3** |
| **5.14 Community & Notify** | Partial (`community` + DB `notifications` + reset email) | Add Wholesale Reference Price Board (`/gia-hoa`), WebSocket push, transactional order emails, Zalo OA/SMS adapter, and user preferences. | **Phase 2–3** |
| **5.15 Analytics & Ops** | Not Yet Built | Build Farm & BQL dashboards, CSV/Excel exports, structured JSON logging, OpenTelemetry metrics, OpenAPI spec, and Decree 13 privacy tools. | **Phase 3** |
