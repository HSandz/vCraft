import { Icon } from '../../components/icons';
import { documents, type Invoice } from './api';
import { vnd } from './commercial';
import styles from './commercial.module.css';

/** Chứng từ tải về trình bày như một dòng tệp. */
export function InvoiceLinks({ invoice }: { invoice: Invoice }) {
  return (
    <li className={styles.file}>
      <Icon name="fileText" />
      <a href={`/api/invoices/${invoice.id}`} download>
        {documents[invoice.type] ?? 'Hóa đơn GTGT'} · số {invoice.invoiceNumber} (PDF)
      </a>
      <span>{vnd(invoice.amountVnd)}</span>
      {(invoice.type === 'vat_request' || !invoice.type) && (
        <a href={`/api/invoices/${invoice.id}?format=json`} download>
          Tải JSON
        </a>
      )}
    </li>
  );
}
