import { useEffect, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { BellRing, Banknote, Check, CreditCard, LoaderCircle, ReceiptText, X } from 'lucide-react';
import { useCart } from '../context/CartContext';
import { useLanguage } from '../context/LanguageContext';
import { useToast } from '../context/ToastContext';
import { api } from '../lib/api';
import { errorMessage, useSettings } from '../hooks/useApi';
import { formatPrice } from '../lib/utils';
import type { TableCall, TableCallKind, TableCallPayment, TableCallState } from '../types';
import styles from './TableService.module.css';

const ACTIVE = ['open', 'seen'];

export const isActiveCall = (call: TableCall) => ACTIVE.includes(call.status);

/** What the customer reads about a call they made. */
export function callStatusText(call: TableCall, ar = true): string {
  const waiter = call.kind === 'waiter';
  if (call.status === 'open') return ar ? (waiter ? 'بننادي الجرسون…' : 'طلبنا الحساب…') : (waiter ? 'Calling the waiter…' : 'Bill requested…');
  if (call.status === 'seen') return ar ? (waiter ? 'الجرسون شافك وجايلك 👍' : 'الحساب جايلك 👍') : (waiter ? 'The waiter is on the way' : 'Your bill is on the way');
  if (call.status === 'done') return ar ? (waiter ? 'تمام، اتلبّى ✓' : 'الحساب اتقفل، نورتنا ✓') : (waiter ? 'Done' : 'Bill settled, thank you');
  return ar ? 'اتلغى' : 'Cancelled';
}

/** "Call the waiter" and "bring the bill" for a customer sitting at a table. */
export function TableService() {
  const { table } = useCart();
  const { language } = useLanguage();
  const { toast } = useToast();
  const { data: settings } = useSettings();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [choosingPayment, setChoosingPayment] = useState(false);
  const ar = language === 'ar';
  const token = table?.token ?? '';
  const key = ['table-calls', token];

  const state = useQuery({
    queryKey: key,
    queryFn: () => api.tableCalls(token),
    enabled: Boolean(table),
    refetchInterval: (query) => {
      const calls = (query.state.data as TableCallState | undefined)?.calls ?? [];
      return calls.some(isActiveCall) ? 6000 : open ? 15_000 : 60_000;
    },
    retry: false,
  });
  const calls = state.data?.calls ?? [];
  const active = calls.filter(isActiveCall);
  const waiting = (kind: TableCallKind) => active.find((call) => call.kind === kind);

  // Tell the customer when someone answers, even with the sheet closed.
  const known = useRef<Map<number, string>>(new Map());
  useEffect(() => {
    for (const call of calls) {
      const before = known.current.get(call.id);
      if (before && before !== call.status && (call.status === 'seen' || call.status === 'done')) {
        toast(callStatusText(call, ar));
        if ('vibrate' in navigator) navigator.vibrate?.(180);
      }
      known.current.set(call.id, call.status);
    }
  }, [calls, ar, toast]);

  const press = useMutation({
    mutationFn: ({ kind, payment }: { kind: TableCallKind; payment?: TableCallPayment }) => api.tableCall(token, kind, payment),
    onSuccess: (data, { kind }) => {
      queryClient.setQueryData(key, data);
      setChoosingPayment(false);
      toast(kind === 'waiter'
        ? (ar ? 'وصل للجرسون، ثواني ويكون عندك.' : 'The waiter has been called.')
        : (ar ? 'وصل للكاشير، الحساب جايلك.' : 'Your bill is on its way.'));
    },
    onError: (error) => toast(errorMessage(error), 'error'),
  });
  const cancel = useMutation({
    mutationFn: (id: number) => api.cancelTableCall(token, id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: key }),
    onError: (error) => toast(errorMessage(error), 'error'),
  });

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') setOpen(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  if (!table) return null;
  const bill = state.data?.bill;
  const billTotal = Number(bill?.total ?? 0);
  const busy = press.isPending;

  return (
    <>
      <button
        type="button"
        className={styles.fab}
        onClick={() => setOpen(true)}
        aria-label={ar ? `خدمة ترابيزة ${table.label}` : `Table ${table.label} service`}
        aria-haspopup="dialog"
      >
        <BellRing size={24} aria-hidden="true" />
        <span>{ar ? 'نادي الجرسون' : 'Call waiter'}</span>
        {active.length > 0 && <i className={styles.dot} aria-hidden="true" />}
      </button>

      {open && (
        <div className={styles.overlay} onClick={() => setOpen(false)}>
          <div className={styles.sheet} role="dialog" aria-modal="true" aria-label={ar ? `خدمة ترابيزة ${table.label}` : `Table ${table.label} service`} onClick={(event) => event.stopPropagation()} dir={ar ? 'rtl' : 'ltr'}>
            <header className={styles.head}>
              <div>
                <h2>{ar ? `ترابيزة ${table.label}` : `Table ${table.label}`}</h2>
                <p>{table.branch_name}</p>
              </div>
              <button type="button" className={styles.close} onClick={() => setOpen(false)} aria-label={ar ? 'قفل' : 'Close'}><X size={20} /></button>
            </header>

            {calls.length > 0 && (
              <ul className={styles.statuses} aria-live="polite">
                {calls.map((call) => (
                  <li key={call.id} className={styles[call.status]}>
                    {call.status === 'open' ? <LoaderCircle size={18} className={styles.spin} aria-hidden="true" /> : <Check size={18} aria-hidden="true" />}
                    <span>{callStatusText(call, ar)}</span>
                    {call.status === 'open' && (
                      <button type="button" className={styles.undo} onClick={() => cancel.mutate(call.id)} disabled={cancel.isPending}>
                        {ar ? 'إلغاء' : 'Cancel'}
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            )}

            <div className={styles.actions}>
              <button
                type="button"
                className={styles.action}
                onClick={() => press.mutate({ kind: 'waiter' })}
                disabled={busy || Boolean(waiting('waiter'))}
              >
                <BellRing size={26} aria-hidden="true" />
                <strong>{ar ? 'نادي الجرسون' : 'Call the waiter'}</strong>
                <small>{waiting('waiter') ? (ar ? 'اتبعت ✓' : 'Sent ✓') : (ar ? 'مية، شوكة، أو تزوّد على طلبك' : 'Water, cutlery, or anything else')}</small>
              </button>

              {!choosingPayment ? (
                <button
                  type="button"
                  className={styles.action}
                  onClick={() => setChoosingPayment(true)}
                  disabled={busy || Boolean(waiting('bill'))}
                >
                  <ReceiptText size={26} aria-hidden="true" />
                  <strong>{ar ? 'هات الحساب' : 'Bring the bill'}</strong>
                  <small>
                    {waiting('bill')
                      ? (ar ? 'اتبعت ✓' : 'Sent ✓')
                      : bill && bill.orders > 0
                        ? (ar ? `حسابك لحد دلوقتي ${formatPrice(billTotal, settings.currency)}` : `So far ${formatPrice(billTotal, settings.currency)}`)
                        : (ar ? 'هنجيبلك الحساب على الترابيزة' : 'We bring it to your table')}
                  </small>
                </button>
              ) : (
                <div className={styles.payment} role="group" aria-label={ar ? 'هتدفع إزاي؟' : 'How will you pay?'}>
                  <p>
                    {ar ? 'هتدفع إزاي؟' : 'How will you pay?'}
                    {bill && bill.orders > 0 && <b> {formatPrice(billTotal, settings.currency)}</b>}
                  </p>
                  <div>
                    <button type="button" onClick={() => press.mutate({ kind: 'bill', payment: 'cash' })} disabled={busy}>
                      <Banknote size={20} aria-hidden="true" />{ar ? 'كاش' : 'Cash'}
                    </button>
                    <button type="button" onClick={() => press.mutate({ kind: 'bill', payment: 'card' })} disabled={busy}>
                      <CreditCard size={20} aria-hidden="true" />{ar ? 'كارت' : 'Card'}
                    </button>
                  </div>
                  <button type="button" className={styles.back} onClick={() => setChoosingPayment(false)}>{ar ? 'رجوع' : 'Back'}</button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
