import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { useSettings } from '../../hooks/useApi';
import type { ManageTable } from '../../types';
import { QrCode, tableUrl } from './QrCode';
import styles from './Tables.module.css';

/** A4 sheet of table cards, four per page. Rendered only while printing. */
export function TablesPrintSheet({ tables, onDone }: { tables: ManageTable[]; onDone: () => void }) {
  const { data: settings } = useSettings();
  useEffect(() => {
    document.body.classList.add('printing-qr');
    const finish = () => { document.body.classList.remove('printing-qr'); onDone(); };
    window.addEventListener('afterprint', finish, { once: true });
    const timer = window.setTimeout(() => window.print(), 80);
    return () => { window.clearTimeout(timer); window.removeEventListener('afterprint', finish); document.body.classList.remove('printing-qr'); };
  }, [onDone]);

  return createPortal(
    <div className={`${styles.sheet} qr-sheet`} dir="rtl" data-testid="qr-sheet">
      {tables.map((table) => (
        <article key={table.id} className={styles.printCard}>
          <strong className={styles.printBrand}>{settings.name}</strong>
          <QrCode value={tableUrl(table.token)} label={`كود ترابيزة ${table.label}`} className={styles.printQr} />
          <span className={styles.printTable}>ترابيزة {table.label}</span>
          <span className={styles.printHint}>صوّر الكود بكاميرا موبايلك واطلب من مكانك</span>
          <span className={styles.printBranch}>{table.branch_name}</span>
        </article>
      ))}
    </div>,
    document.body,
  );
}
