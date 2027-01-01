import { RetailCancellation1796200000000 } from './migrations/1796200000000-retail-cancellation.js';
import { WholesaleRecovery1796200100000 } from './migrations/1796200100000-wholesale-recovery.js';
import { TourProtection1796200200000 } from './migrations/1796200200000-tour-protection.js';
import { DeliveryDetails1796400000000 } from './migrations/1796400000000-delivery-details.js';
import { RefundPayouts1796200300000 } from './migrations/1796200300000-refund-payouts.js';
import { CleanDemoCopy1796200400000 } from './migrations/1796200400000-clean-demo-copy.js';
import { AddressProvinceAndCoords1796300000000 } from './migrations/1796300000000-address-province-and-coords.js';
import { SepayProvider1796100000000 } from './migrations/1796100000000-sepay-provider.js';
import { CommerceIntegrity1796000000000 } from './migrations/1796000000000-commerce-integrity.js';
import { UnifiedAccounts1795906400000 } from './migrations/1795906400000-unified-accounts.js';
import { Phase4CommunityNotificationsPrivacy1795820100000 } from './migrations/1795820100000-phase4-community-notifications-privacy.js';
import { Phase4CheckoutAndTourism1795820000000 } from './migrations/1795820000000-phase4-checkout-and-tourism.js';
import { Phase3Integrity1795737200000 } from './migrations/1795737200000-phase3-integrity.js';
import { RetailDisputes1795737100000 } from './migrations/1795737100000-retail-disputes.js';
import { CommercialRetail1795737000000 } from './migrations/1795737000000-commercial-retail.js';
import { CommercialRfqLines1795736900000 } from './migrations/1795736900000-commercial-rfq-lines.js';
import { CommercialMessaging1795736800000 } from './migrations/1795736800000-commercial-messaging.js';
import { CommercialWalletProvision1795650600000 } from './migrations/1795650600000-commercial-wallet-provision.js';
import { CommercialOrderSnapshots1795650500000 } from './migrations/1795650500000-commercial-order-snapshots.js';
import { CommercialPhase21795650400000 } from './migrations/1795650400000-commercial-phase2.js';
import { BatchDeliveryIntegrity1795564100000 } from './migrations/1795564100000-batch-delivery-integrity.js';
import { CommercialAccounts1795477600000 } from './migrations/1795477600000-commercial-accounts.js';
import { Phase1Commercial1795564000000 } from './migrations/1795564000000-phase1-commercial.js';
import { CommercialIntegrity1795391200000 } from './migrations/1795391200000-commercial-integrity.js';
import pg from 'pg';
import type { DataSourceOptions } from 'typeorm';
import { entities } from './entities.js';
import { InitializeEnvironment1794614400000 } from './migrations/1794614400000-initialize-environment.js';
import { BusinessSchema1794700000000 } from './migrations/1794700000000-business-schema.js';

import { IncompleteQuotationDrafts1794786400000 } from './migrations/1794786400000-incomplete-quotation-drafts.js';
import { OrderComplaints1794872800000 } from './migrations/1794872800000-order-complaints.js';
import { BidDeadlineExtension1794959200000 } from './migrations/1794959200000-bid-deadline-extension.js';
import { VillageLandmarks1795045600000 } from './migrations/1795045600000-village-landmarks.js';
import { OrderReallocations1795132000000 } from './migrations/1795132000000-order-reallocations.js';
import { PasswordReset1795218400000 } from './migrations/1795218400000-password-reset.js';
import { WidenOrderValuationBigint1795304800000 } from './migrations/1795304800000-widen-order-valuation-bigint.js';

// Cột `timestamp` không mang múi giờ và luôn là UTC (KT-09). Đọc/ghi Date phải theo UTC
// bất kể múi giờ của tiến trình, nếu không thời điểm lệch theo máy chạy.
pg.defaults.parseInputDatesAsUTC = true;
pg.types.setTypeParser(1114, (value: string) => new Date(`${value.replace(' ', 'T')}Z`));

export function databaseOptions(url: string): DataSourceOptions {
  return {
    type: 'postgres',
    url,
    entities,
    migrations: [
      InitializeEnvironment1794614400000,
      BusinessSchema1794700000000,
      IncompleteQuotationDrafts1794786400000,
      OrderComplaints1794872800000,
      BidDeadlineExtension1794959200000,
      VillageLandmarks1795045600000,
      OrderReallocations1795132000000,
      PasswordReset1795218400000,
      WidenOrderValuationBigint1795304800000,
      CommercialIntegrity1795391200000,
      CommercialAccounts1795477600000,
      Phase1Commercial1795564000000,
      BatchDeliveryIntegrity1795564100000,
      CommercialPhase21795650400000,
      CommercialOrderSnapshots1795650500000,
      CommercialWalletProvision1795650600000,
      CommercialMessaging1795736800000,
      CommercialRfqLines1795736900000,
      CommercialRetail1795737000000,
      RetailDisputes1795737100000,
      Phase3Integrity1795737200000,
      Phase4CheckoutAndTourism1795820000000,
      Phase4CommunityNotificationsPrivacy1795820100000,
      UnifiedAccounts1795906400000,
      CommerceIntegrity1796000000000,
      SepayProvider1796100000000,
      RetailCancellation1796200000000,
      WholesaleRecovery1796200100000,
      TourProtection1796200200000,
      RefundPayouts1796200300000,
      CleanDemoCopy1796200400000,
      AddressProvinceAndCoords1796300000000,
      DeliveryDetails1796400000000,
    ],
    synchronize: false,
    migrationsRun: false,
    migrationsTransactionMode: 'all',
    logging: false,
    extra: { options: '-c timezone=UTC', connectionTimeoutMillis: 5000 },
  };
}
