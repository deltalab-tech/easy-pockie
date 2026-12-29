import { useStore } from '../store';
import { formatMoneyValue } from '../lib/currencies';
import { formatDateShort } from '../lib/date';
import { useT } from '../lib/i18n';

/** Asks before a purchase changes the payment of a card bill that is already closed. */
export function InvoicePrompt() {
  const { invoicePrompt, answerInvoicePrompt } = useStore();
  const t = useT();
  if (!invoicePrompt) return null;
  return (
    <div className="sheet-backdrop center-dialog">
      <section className="dialog" role="alertdialog" aria-modal="true" aria-label={t('invoice.confirmTitle')}>
        <h3>{t('invoice.confirmTitle')}</h3>
        <p>{t('invoice.confirmMessage')}</p>
        <ul className="invoice-changes">
          {invoicePrompt.map((item) => (
            <li key={item.entryId}>
              <small>
                {t('invoice.closing', { account: item.account.name, date: formatDateShort(item.closingDate) })} ·{' '}
                {t(item.paid ? 'invoice.paid' : 'invoice.pending')}
              </small>
              <strong>
                {formatMoneyValue(item.from, item.account.currency)} → {formatMoneyValue(item.to, item.account.currency)}
              </strong>
            </li>
          ))}
        </ul>
        <div className="dialog-actions">
          <button type="button" className="btn btn-ghost" onClick={() => answerInvoicePrompt(false)}>
            {t('common.cancel')}
          </button>
          <button type="button" className="btn btn-primary" onClick={() => answerInvoicePrompt(true)}>
            {t('invoice.confirm')}
          </button>
        </div>
      </section>
    </div>
  );
}
