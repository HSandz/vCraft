import { Injectable } from '@nestjs/common';
import PDFDocument from 'pdfkit';
import { fileURLToPath } from 'node:url';
import type { EntityManager } from 'typeorm';
import { conflict, forbidden, notFound } from '../../common/http.js';
import { ArtisanProfile } from '../artisans/artisan-profile.entity.js';
import { FINANCE_ROLES, hasRole } from '../auth/admin-roles.js';
import { Account } from '../auth/account.entity.js';
import type { AuthUser } from '../auth/auth.types.js';
import { BusinessProfile } from '../auth/profile.entity.js';
import { Allocation, Order } from '../orders/order.entities.js';
import { QuotationRequest } from '../quotations/quotation.entities.js';
import { Invoice as InvoiceRow, type InvoiceType } from './payments.entities.js';

const titles = {
  pro_forma: 'Hóa đơn chiếu lệ',
  payment_receipt: 'Biên nhận thanh toán',
  vat_request: 'Bản xuất yêu cầu hóa đơn GTGT',
};

interface Snapshot {
  code: string;
  title: string;
  buyerName: string;
  business?: { companyName: string; taxCode: string; billingAddress: string; invoiceEmail: string };
  lines: { farm: string; quantity: number; unitPrice: number; title?: string; unit?: string }[];
}

interface Invoice {
  id: string;
  invoiceNumber: string;
  type: InvoiceType;
  amountVnd: string;
  createdAt: Date;
  buyerId: string;
  snapshot: Snapshot;
}

const fonts = [
  '../../../assets/fonts/BeVietnamPro-Regular.woff2',
  '../../../assets/fonts/BeVietnamPro-SemiBold.woff2',
].map((relative) => fileURLToPath(new URL(relative, import.meta.url)));

@Injectable()
export class InvoicesService {
  async issue(
    manager: EntityManager,
    order: Order,
    request: QuotationRequest,
    type: InvoiceType,
    amount: bigint,
    paymentId: string | null = null,
  ) {
    const buyer = await manager.findOne(Account, {
      select: { fullName: true },
      where: { id: request.buyerId },
    });
    const profile = await manager.findOne(BusinessProfile, {
      select: { companyName: true, taxCode: true, billingAddress: true, invoiceEmail: true },
      where: { accountId: request.buyerId },
    });
    const business = profile
      ? {
          companyName: profile.companyName,
          taxCode: profile.taxCode,
          billingAddress: profile.billingAddress,
          invoiceEmail: profile.invoiceEmail,
        }
      : undefined;
    if (type === 'vat_request' && !business)
      throw conflict('Vui lòng khai báo hồ sơ doanh nghiệp và mã số thuế.');
    const rows = await manager
      .createQueryBuilder(Allocation, 'a')
      .innerJoin(ArtisanProfile, 'p', 'p.id = a.artisanId')
      .select(['a.id', 'a.quantity', 'a.unitPrice', 'a.contractSnapshot'])
      .addSelect('p.name', 'profileName')
      .where('a.orderId = :orderId', { orderId: order.id })
      .andWhere('a.status NOT IN (:...ended)', { ended: ['cancelled', 'reallocated'] })
      .orderBy('a.id')
      .getRawAndEntities();
    const allocations = rows.entities.map((allocation, index) => ({
      farm: allocation.contractSnapshot?.farmName ?? (rows.raw[index].profileName as string),
      quantity: allocation.quantity,
      unitPrice: allocation.unitPrice,
      breakdown: allocation.contractSnapshot?.lines ?? null,
    }));
    const snapshot: Snapshot = {
      code: request.code,
      title: request.title ?? request.code,
      buyerName: buyer!.fullName,
      business,
      lines: allocations.flatMap(
        ({ breakdown, farm, quantity, unitPrice }) =>
          breakdown?.map((line) => ({
            farm,
            quantity: line.quantity,
            unitPrice: Number(line.unitPriceVnd),
            title: line.title,
            unit: line.unit,
          })) ?? [{ farm, quantity, unitPrice }],
      ),
    };
    await manager
      .createQueryBuilder()
      .insert()
      .into(InvoiceRow)
      .values({ orderId: order.id, paymentId, type, amountVnd: amount.toString(), snapshot })
      .orIgnore()
      .execute();
  }

  async download(manager: EntityManager, user: AuthUser, id: string, format?: string) {
    const found = await manager
      .createQueryBuilder(InvoiceRow, 'i')
      .innerJoin(Order, 'o', 'o.id = i.orderId')
      .innerJoin(QuotationRequest, 'q', 'q.id = o.requestId')
      .addSelect('q.buyerId', 'buyerId')
      .where('i.id = :id', { id })
      .getRawAndEntities();
    const row = found.entities[0];
    if (!row) throw notFound('Không tìm thấy chứng từ.');
    const invoice = { ...row, buyerId: found.raw[0].buyerId as string } as Invoice;
    if (invoice.buyerId !== user.id && !hasRole(user.role, FINANCE_ROLES)) throw forbidden();
    if (format === 'json') {
      if (invoice.type !== 'vat_request') throw notFound('Chứng từ này chỉ có bản PDF.');
      const { invoiceNumber, type, amountVnd, snapshot, createdAt } = invoice;
      return {
        name: `vBloom-${invoiceNumber}.json`,
        contentType: 'application/json',
        data: Buffer.from(
          JSON.stringify({ invoiceNumber, type, amountVnd, snapshot, createdAt }, null, 2),
        ),
      };
    }
    const doc = new PDFDocument({ size: 'A4', margin: 56, info: { Title: titles[invoice.type] } });
    const buffer = new Promise<Buffer>((resolve, reject) => {
      const chunks: Buffer[] = [];
      doc.on('data', (chunk: Buffer) => chunks.push(chunk));
      doc.once('end', () => resolve(Buffer.concat(chunks)));
      doc.once('error', reject);
    });
    const { snapshot } = invoice;
    doc.font(fonts[1]!).fontSize(25).fillColor('#254237').text(titles[invoice.type]).moveDown();
    doc.font(fonts[0]!).fontSize(11).fillColor('#20231f');
    doc.text(`vBloom · ${invoice.invoiceNumber} · ${invoice.createdAt.toISOString().slice(0, 10)}`);
    doc.text(`${snapshot.code} · ${snapshot.title}`).text(`Khách mua: ${snapshot.buyerName}`);
    if (snapshot.business)
      doc
        .text(`${snapshot.business.companyName} · MST ${snapshot.business.taxCode}`)
        .text(snapshot.business.billingAddress);
    doc.moveDown();
    for (const line of snapshot.lines)
      doc.text(
        `${line.farm}${line.title ? ' · ' + line.title : ''} · ${line.quantity}${line.unit ? ' ' + ({ canh: 'cành', bo: 'bó', chau: 'chậu', lang: 'lẵng', cay: 'cây', hop: 'hộp' }[line.unit] ?? line.unit) : ''} × ${line.unitPrice.toLocaleString('vi-VN')} ₫`,
      );
    doc
      .moveDown()
      .font(fonts[1]!)
      .text(`${BigInt(invoice.amountVnd).toLocaleString('vi-VN')} ₫`);
    doc.end();
    return {
      name: `vBloom-${invoice.invoiceNumber}.pdf`,
      contentType: 'application/pdf',
      data: await buffer,
    };
  }
}
