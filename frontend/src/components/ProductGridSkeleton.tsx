import styles from './ProductGridSkeleton.module.css';

export function ProductGridSkeleton({ count = 4 }: { count?: number }) {
  return <div className={styles.grid} aria-hidden="true">{Array.from({ length: count }, (_, index) => <div className={styles.card} key={index}><div className={`${styles.image} skeleton`} /><div className={styles.body}><div className={`${styles.line} skeleton`} style={{ width: '30%' }} /><div className={`${styles.line} skeleton`} style={{ width: '65%', height: 20 }} /><div className={`${styles.line} skeleton`} style={{ width: '90%' }} /><div className={`${styles.line} skeleton`} style={{ width: '70%' }} /><div className={`${styles.footer} skeleton`} /></div></div>)}</div>;
}
