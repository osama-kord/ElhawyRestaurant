import { useMemo, useState } from 'react';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { Search, ShieldAlert } from 'lucide-react';
import { api } from '../../lib/api';
import { errorMessage } from '../../hooks/useApi';
import type { ActivityEntry } from '../../types';
import styles from './Dashboard.module.css';
import ui from './Reports.module.css';

export const ACTIVITY_GROUPS: Array<[string, string]> = [
  ['', 'الكل'],
  ['order', 'الطلبات'],
  ['product,category', 'المنيو'],
  ['settings,zone,branch', 'الإعدادات'],
  ['coupon', 'الكوبونات'],
  ['staff,auth', 'الموظفين والدخول'],
  ['report', 'التقارير'],
];

const localDay = (iso: string) => {
  const date = new Date(iso);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
};

export const dayHeading = (day: string, now = new Date()) => {
  const today = localDay(now.toISOString());
  const yesterdayDate = new Date(now);
  yesterdayDate.setDate(now.getDate() - 1);
  if (day === today) return 'النهارده';
  if (day === localDay(yesterdayDate.toISOString())) return 'امبارح';
  return new Date(`${day}T12:00:00`).toLocaleDateString('ar-EG', { weekday: 'long', day: 'numeric', month: 'long', numberingSystem: 'latn' });
};

const timeOf = (iso: string) => new Date(iso).toLocaleTimeString('ar-EG', { hour: 'numeric', minute: '2-digit', numberingSystem: 'latn' });

function Entry({ entry }: { entry: ActivityEntry }) {
  const alert = entry.action === 'auth.failed' || entry.action === 'order.cancelled';
  const who = entry.actor_name && entry.actor_name !== '—' ? entry.actor_name : 'مجهول';
  const details = entry.changes.filter((change) => change.field !== 'status');
  const showDetails = details.length > 1 || details.some((change) => change.old.length + change.new.length > 50);
  return (
    <li className={`${ui.entry} ${alert ? ui.entryAlert : ''}`} data-testid="activity-row">
      <span className={`${ui.avatar} ${alert ? ui.avatarAlert : ''}`} aria-hidden="true">
        {entry.action === 'auth.failed' ? <ShieldAlert size={16} /> : who.slice(0, 1).toUpperCase()}
      </span>
      <div className={ui.entryText}>
        <strong>{who}</strong>
        <p>{entry.summary}</p>
        {showDetails && (
          <details className={ui.details}>
            <summary>التفاصيل</summary>
            <ul>
              {details.map((change) => (
                <li key={change.field}>
                  <b>{change.label}:</b> <span className={ui.old}>{change.old}</span> ← <span className={ui.new}>{change.new}</span>
                </li>
              ))}
            </ul>
          </details>
        )}
      </div>
      <div className={ui.entryMeta}>
        <time dateTime={entry.created_at}>{timeOf(entry.created_at)}</time>
        <span className={ui.typePill}>{entry.target_type_label}</span>
      </div>
    </li>
  );
}

export function DashboardActivityPage() {
  const [type, setType] = useState('');
  const [actor, setActor] = useState<number | ''>('');
  const [date, setDate] = useState('');
  const [search, setSearch] = useState('');
  const [q, setQ] = useState('');
  const staff = useQuery({ queryKey: ['manage', 'staff'], queryFn: api.manageStaff, retry: 1 });
  const filters = { type, actor, date, q };
  const query = useInfiniteQuery({
    queryKey: ['manage', 'activity', filters],
    queryFn: ({ pageParam }) => api.manageActivity({ ...filters, page: pageParam }),
    initialPageParam: 1,
    getNextPageParam: (last, pages) => (last.next ? pages.length + 1 : undefined),
    refetchInterval: 60_000,
    retry: 1,
  });

  const entries = useMemo(() => query.data?.pages.flatMap((page) => page.results) ?? [], [query.data]);
  const days = useMemo(() => {
    const groups: Array<[string, ActivityEntry[]]> = [];
    for (const entry of entries) {
      const day = localDay(entry.created_at);
      const last = groups[groups.length - 1];
      if (last && last[0] === day) last[1].push(entry); else groups.push([day, [entry]]);
    }
    return groups;
  }, [entries]);
  const total = query.data?.pages[0]?.count ?? 0;

  return (
    <section>
      <div className={styles.pageHead}>
        <div>
          <h1 className={styles.pageTitle}>سجل الحركات</h1>
          <p className={styles.pageSub}>مين عمل إيه وإمتى: الطلبات، والأسعار، والمنيو، والإعدادات، والكوبونات، والموظفين. محدش يقدر يعدّل فيه أو يمسحه.</p>
        </div>
      </div>

      <div className={styles.tabs} role="tablist" aria-label="نوع الحركة" style={{ marginBottom: '.8rem' }}>
        {ACTIVITY_GROUPS.map(([value, label]) => (
          <button key={label} type="button" role="tab" aria-selected={type === value} className={`${styles.tab} ${type === value ? styles.tabActive : ''}`} onClick={() => setType(value)}>{label}</button>
        ))}
      </div>
      <form className={ui.filters} onSubmit={(e) => { e.preventDefault(); setQ(search.trim()); }}>
        <label className={styles.searchInput} style={{ display: 'flex', alignItems: 'center', gap: '.4rem' }}>
          <Search size={15} />
          <input type="search" value={search} onChange={(e) => { setSearch(e.target.value); if (!e.target.value) setQ(''); }} onBlur={() => setQ(search.trim())} placeholder="دوّر: كباب، #482913، كوبون…" aria-label="بحث في السجل" style={{ flex: 1, minWidth: 0, border: 0, outline: 'none', background: 'transparent' }} />
        </label>
        <select value={actor} onChange={(e) => setActor(e.target.value ? Number(e.target.value) : '')} aria-label="الموظف">
          <option value="">كل الموظفين</option>
          {staff.data?.map((member) => <option key={member.id} value={member.id}>{member.name || member.username}</option>)}
        </select>
        <input type="date" value={date} onChange={(e) => setDate(e.target.value)} aria-label="اليوم" />
      </form>

      {query.isPending ? (
        <p className={styles.loading} role="status">جارٍ تحميل السجل…</p>
      ) : query.isError ? (
        <p className={styles.errorBox} role="alert">{errorMessage(query.error)}</p>
      ) : !entries.length ? (
        <p className={styles.empty}>{type || actor || date || q ? 'مفيش حركات بالفلتر ده.' : 'لسه مفيش حركات. أي تعديل في اللوحة هيظهر هنا.'}</p>
      ) : (
        <>
          <p className={styles.pageInfo}>{total} حركة</p>
          {days.map(([day, items]) => (
            <section key={day} className={ui.dayGroup} aria-label={dayHeading(day)}>
              <h2 className={ui.dayTitle}>{dayHeading(day)}</h2>
              <ul className={ui.entries}>{items.map((entry) => <Entry key={entry.id} entry={entry} />)}</ul>
            </section>
          ))}
          {query.hasNextPage && (
            <div className={ui.more}>
              <button type="button" className={styles.pageBtn} onClick={() => query.fetchNextPage()} disabled={query.isFetchingNextPage}>
                {query.isFetchingNextPage ? 'جارٍ التحميل…' : 'اعرض أقدم'}
              </button>
            </div>
          )}
        </>
      )}
    </section>
  );
}
