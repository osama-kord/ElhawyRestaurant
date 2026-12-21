import { useEffect, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { BellRing, Check, Footprints, ReceiptText } from 'lucide-react';
import { useToast } from '../../context/ToastContext';
import { api } from '../../lib/api';
import { errorMessage, useSettings } from '../../hooks/useApi';
import { playChime } from '../../lib/chime';
import { formatPrice } from '../../lib/utils';
import type { StaffTableCall } from '../../types';
import styles from './TableCalls.module.css';

/** "Since 3 min" style age of a call. */
export function callAge(createdAt: string, now = Date.now()): string {
  const minutes = Math.max(0, Math.floor((now - new Date(createdAt).getTime()) / 60_000));
  return minutes < 1 ? 'دلوقتي' : `من ${minutes} د`;
}

export function callTitle(call: Pick<StaffTableCall, 'kind' | 'table_label'>): string {
  return call.kind === 'bill' ? `ترابيزة ${call.table_label} عاوزة الحساب` : `ترابيزة ${call.table_label} بتنادي`;
}

/** Tables waiting for someone, on top of the orders page. Rings for each new call. */
export function TableCallsPanel() {
  const { toast } = useToast();
  const { data: settings } = useSettings();
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: ['manage', 'table-calls'], queryFn: api.manageTableCalls, refetchInterval: 5000, retry: 1 });
  const calls = Array.isArray(query.data) ? query.data : [];

  const [, tick] = useState(0); // keeps "since N min" fresh
  useEffect(() => { const timer = window.setInterval(() => tick((n) => n + 1), 30_000); return () => window.clearInterval(timer); }, []);

  const known = useRef<Set<number> | null>(null);
  useEffect(() => {
    if (!Array.isArray(query.data)) return;
    const ids = query.data.map((call) => call.id);
    if (known.current === null) { known.current = new Set(ids); return; }
    const fresh = query.data.filter((call) => !known.current!.has(call.id));
    ids.forEach((id) => known.current!.add(id));
    if (fresh.length) {
      playChime();
      toast(`🔔 ${callTitle(fresh[0])}${fresh.length > 1 ? ` (+${fresh.length - 1})` : ''}`);
    }
  }, [query.data, toast]);

  const act = useMutation({
    mutationFn: ({ call, action }: { call: StaffTableCall; action: 'seen' | 'done' }) => api.manageTableCallAction(call.id, action),
    onSuccess: (updated, { action }) => {
      if (action === 'done') toast(updated.kind === 'bill' ? `اتقفل حساب ترابيزة ${updated.table_label}.` : `تمام، ترابيزة ${updated.table_label} اتلبّت.`);
      queryClient.invalidateQueries({ queryKey: ['manage', 'table-calls'] });
    },
    onError: (error) => { toast(errorMessage(error), 'error'); queryClient.invalidateQueries({ queryKey: ['manage', 'table-calls'] }); },
  });

  if (!calls.length) return null;
  const branches = new Set(calls.map((call) => call.branch)).size;
  return (
    <section className={styles.panel} aria-label="نداءات الترابيزات">
      <h2 className={styles.title}><BellRing size={18} aria-hidden="true" /> ترابيزات مستنية ({calls.length})</h2>
      <ul className={styles.list}>
        {calls.map((call) => {
          const bill = call.kind === 'bill';
          const busy = act.isPending && act.variables?.call.id === call.id;
          return (
            <li key={call.id} className={`${styles.card} ${bill ? styles.bill : ''} ${call.status === 'seen' ? styles.seen : ''}`} aria-label={callTitle(call)}>
              <span className={styles.icon} aria-hidden="true">{bill ? <ReceiptText size={22} /> : <BellRing size={22} />}</span>
              <div className={styles.body}>
                <strong>ترابيزة {call.table_label} <em>{bill ? 'الحساب' : 'بتنادي'}</em></strong>
                <small>
                  {callAge(call.created_at)}
                  {branches > 1 && ` · ${call.branch_name}`}
                  {bill && call.bill_orders > 0 && <> · <b>{formatPrice(call.bill_total ?? 0, settings.currency)}</b></>}
                  {bill && call.payment && ` · ${call.payment === 'card' ? 'كارت' : 'كاش'}`}
                  {call.status === 'seen' && ` · رايحله ${call.handled_by_name}`}
                </small>
              </div>
              <div className={styles.buttons}>
                {call.status === 'open' && (
                  <button type="button" className={styles.coming} onClick={() => act.mutate({ call, action: 'seen' })} disabled={busy}>
                    <Footprints size={16} aria-hidden="true" />جاي
                  </button>
                )}
                <button type="button" className={styles.done} onClick={() => act.mutate({ call, action: 'done' })} disabled={busy}>
                  <Check size={16} aria-hidden="true" />{bill ? 'اتقفل' : 'تم'}
                </button>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
