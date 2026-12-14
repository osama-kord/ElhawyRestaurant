import type { ReactNode } from 'react';
import { cx } from '../lib/utils';
import styles from './SectionHeading.module.css';

export function SectionHeading({ eyebrow, title, text, action, align = 'start', inverse = false }: { eyebrow: string; title: string; text?: string; action?: ReactNode; align?: 'start' | 'center'; inverse?: boolean }) {
  return (
    <div className={cx(styles.heading, align === 'center' && styles.center)}>
      <div>
        <span className="eyebrow">{eyebrow}</span>
        <h2 className="sectionTitle">{title}</h2>
        {text && <p className="sectionText">{text}</p>}
      </div>
      {action && <div className={styles.action}>{action}</div>}
    </div>
  );
}
