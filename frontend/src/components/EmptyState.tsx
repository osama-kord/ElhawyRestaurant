import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { cx } from '../lib/utils';
import styles from './EmptyState.module.css';

export function EmptyState({ icon: Icon, title, text, action, className }: { icon: LucideIcon; title: string; text: string; action?: ReactNode; className?: string }) {
  return <div className={cx(styles.empty, className)}><div className={styles.icon}><Icon size={34} strokeWidth={1.6} /></div><h2>{title}</h2><p>{text}</p>{action}</div>;
}
