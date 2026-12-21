import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowRight, Bike, Check, ChefHat, Flame, LogOut, Maximize, Minimize, ShoppingBag, TriangleAlert, Undo2, UtensilsCrossed, Volume2, VolumeX, X } from 'lucide-react';
import { ApiError, api } from '../../lib/api';
import { errorMessage } from '../../hooks/useApi';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { audioUnlocked, playAlarm, playChime, unlockAudio } from '../../lib/chime';
import type { KitchenAction, KitchenBoard, KitchenTicket } from '../../types';
import { isKitchenOnly } from './roles';
import styles from './KitchenScreen.module.css';

const POLL_MS = 5000;
const FRESH_MS = 30_000;
const STRUCK_KEY = 'elhawy-kitchen-struck';
const DISMISSED_KEY = 'elhawy-kitchen-dismissed';
const SOUND_KEY = 'elhawy-kitchen-sound';
const BOARD_KEY = ['kitchen', 'board'] as const;

const readJson = <T,>(key: string, fallback: T): T => {
  try { return (JSON.parse(localStorage.getItem(key) || 'null') as T) ?? fallback; } catch { return fallback; }
};
const writeJson = (key: string, value: unknown) => {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* private mode */ }
};

/** "07:42" under an hour, "1:05:10" past it. */
export const formatElapsed = (ms: number) => {
  const total = Math.max(0, Math.floor(ms / 1000));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = String(total % 60).padStart(2, '0');
  return hours ? `${hours}:${String(minutes).padStart(2, '0')}:${seconds}` : `${String(minutes).padStart(2, '0')}:${seconds}`;
};

/** Green while there is time, amber in the last quarter, red once past the slowest dish's prep time. */
export const timerTone = (ms: number, targetMinutes: number): 'ok' | 'warn' | 'late' => {
  const target = Math.max(1, targetMinutes) * 60_000;
  if (ms >= target) return 'late';
  return ms >= target * 0.75 ? 'warn' : 'ok';
};

const readyAgo = (now: number, readyAt: string) => {
  const minutes = Math.round((now - new Date(readyAt).getTime()) / 60000);
  return minutes < 1 ? 'دلوقتي' : `من ${minutes} د`;
};

const since = (ticket: KitchenTicket) => ticket.confirmed_at || ticket.created_at;

/** Put the server's answer on the board right away instead of waiting for the next poll. */
export const applyAction = (board: KitchenBoard, ticket: KitchenTicket, action: KitchenAction): KitchenBoard => {
  const others = (list: KitchenTicket[]) => list.filter((item) => item.order_number !== ticket.order_number);
  if (action === 'ready') return { ...board, orders: others(board.orders), ready: [ticket, ...others(board.ready)] };
  const orders = [...others(board.orders), ticket].sort((a, b) => since(a).localeCompare(since(b)));
  return { ...board, orders, ready: others(board.ready) };
};

function FulfillmentBadge({ ticket }: { ticket: KitchenTicket }) {
  if (ticket.fulfillment_type === 'dine_in') {
    return (
      <span className={`${styles.badge} ${styles.badgeTable}`}>
        <UtensilsCrossed size={16} aria-hidden="true" />
        ترابيزة {ticket.table_label}{ticket.customer_first_name ? ` · ${ticket.customer_first_name}` : ''}
      </span>
    );
  }
  if (ticket.fulfillment_type === 'pickup') {
    return (
      <span className={`${styles.badge} ${styles.badgePickup}`}>
        <ShoppingBag size={16} aria-hidden="true" />
        استلام من الفرع{ticket.customer_first_name ? ` · ${ticket.customer_first_name}` : ''}
      </span>
    );
  }
  return <span className={`${styles.badge} ${styles.badgeDelivery}`}><Bike size={16} aria-hidden="true" />دليفري</span>;
}

interface TicketProps {
  ticket: KitchenTicket;
  now: number;
  fresh: boolean;
  struck: number[];
  busy: boolean;
  onStrike: (orderNumber: string, itemId: number) => void;
  onAction: (ticket: KitchenTicket, action: KitchenAction) => void;
}

function Ticket({ ticket, now, fresh, struck, busy, onStrike, onAction }: TicketProps) {
  const elapsed = now - new Date(since(ticket)).getTime();
  const tone = timerTone(elapsed, ticket.target_minutes);
  const cooking = ticket.status === 'preparing';
  const allDone = ticket.items.length > 0 && ticket.items.every((item) => struck.includes(item.id));
  return (
    <article className={`${styles.ticket} ${styles[`tone_${tone}`]} ${fresh ? styles.fresh : ''}`} aria-label={`طلب رقم ${ticket.code}`}>
      <header className={styles.ticketHead}>
        <span className={styles.code}>#{ticket.code}</span>
        <span className={styles.timer} title={`الوقت المتوقع ${ticket.target_minutes} دقيقة`}>
          <span className={styles.srOnly}>من ساعة التأكيد </span>{formatElapsed(elapsed)}
        </span>
      </header>
      <div className={styles.ticketMeta}>
        <FulfillmentBadge ticket={ticket} />
        {ticket.branch_name && <span className={styles.branch}>{ticket.branch_name}</span>}
      </div>
      <ul className={styles.items}>
        {ticket.items.map((item) => {
          const done = struck.includes(item.id);
          return (
            <li key={item.id}>
              <button type="button" className={`${styles.item} ${done ? styles.itemDone : ''}`} aria-pressed={done} onClick={() => onStrike(ticket.order_number, item.id)}>
                <span className={styles.qty}>{item.quantity}×</span>
                <span className={styles.itemText}>
                  <span className={styles.itemName}>{item.name}</span>
                  {item.options.length > 0 && <span className={styles.options}>{item.options.join(' · ')}</span>}
                </span>
                {done && <Check size={20} className={styles.itemCheck} aria-hidden="true" />}
              </button>
            </li>
          );
        })}
      </ul>
      {ticket.notes && <p className={styles.notes}><strong>ملاحظة:</strong> {ticket.notes}</p>}
      <footer className={styles.actions}>
        {!cooking && (
          <button type="button" className={`${styles.btn} ${styles.btnStart}`} disabled={busy} onClick={() => onAction(ticket, 'start')}>
            <Flame size={20} aria-hidden="true" />ابدأ التحضير
          </button>
        )}
        <button type="button" className={`${styles.btn} ${cooking ? styles.btnReady : styles.btnGhost} ${cooking && allDone ? styles.btnPulse : ''}`}
          disabled={busy} onClick={() => onAction(ticket, 'ready')}>
          <Check size={20} aria-hidden="true" />جاهز
        </button>
      </footer>
    </article>
  );
}

interface LaneProps extends Pick<TicketProps, 'now' | 'onStrike' | 'onAction'> {
  title: string;
  hint: string;
  empty: string;
  tickets: KitchenTicket[];
  freshIds: Record<string, number>;
  struck: Record<string, number[]>;
  busyId: string | null;
}

function Lane({ title, hint, empty, tickets, freshIds, struck, busyId, now, onStrike, onAction }: LaneProps) {
  return (
    <section className={styles.lane} aria-label={title}>
      <h2 className={styles.laneTitle}>{title} <span className={styles.laneCount}>{tickets.length}</span><small>{hint}</small></h2>
      {tickets.length === 0
        ? <p className={styles.laneEmpty}>{empty}</p>
        : (
          <div className={styles.tickets}>
            {tickets.map((ticket) => (
              <Ticket key={ticket.order_number} ticket={ticket} now={now} fresh={(freshIds[ticket.order_number] || 0) > now}
                struck={struck[ticket.order_number] || []} busy={busyId === ticket.order_number} onStrike={onStrike} onAction={onAction} />
            ))}
          </div>
        )}
    </section>
  );
}

const useWakeLock = () => {
  useEffect(() => {
    if (!('wakeLock' in navigator)) return undefined;
    let lock: WakeLockSentinel | null = null;
    let stopped = false;
    const request = async () => {
      if (document.visibilityState !== 'visible' || stopped) return;
      try { lock = await navigator.wakeLock.request('screen'); } catch { /* battery saver or not allowed */ }
    };
    void request();
    // The browser drops the lock whenever the tab is hidden.
    document.addEventListener('visibilitychange', request);
    return () => { stopped = true; document.removeEventListener('visibilitychange', request); void lock?.release().catch(() => undefined); };
  }, []);
};

const useFullscreen = () => {
  const [on, setOn] = useState(() => Boolean(document.fullscreenElement));
  useEffect(() => {
    const sync = () => setOn(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', sync);
    return () => document.removeEventListener('fullscreenchange', sync);
  }, []);
  const toggle = () => {
    const done = on ? document.exitFullscreen?.() : document.documentElement.requestFullscreen?.();
    void done?.catch(() => undefined);
  };
  return { supported: Boolean(document.fullscreenEnabled), on, toggle };
};

export function DashboardKitchenPage() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const kitchenOnly = isKitchenOnly(user);
  const fullscreen = useFullscreen();
  useWakeLock();

  const query = useQuery({
    queryKey: BOARD_KEY,
    queryFn: api.kitchenBoard,
    refetchInterval: POLL_MS,
    refetchIntervalInBackground: true,
    retry: 1,
  });
  const board = query.data;

  // Timers follow the server's clock, so a tablet with the wrong time still counts right.
  const skew = useRef(0);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (board?.server_time) skew.current = new Date(board.server_time).getTime() - Date.now();
    setNow(Date.now() + skew.current);
  }, [board?.server_time]);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now() + skew.current), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const [soundOn, setSoundOn] = useState(() => readJson(SOUND_KEY, true));
  const [unlocked, setUnlocked] = useState(audioUnlocked);
  useEffect(() => {
    if (unlocked) return undefined;
    const unlock = () => { void unlockAudio().then(setUnlocked); };
    window.addEventListener('pointerdown', unlock);
    window.addEventListener('keydown', unlock);
    return () => { window.removeEventListener('pointerdown', unlock); window.removeEventListener('keydown', unlock); };
  }, [unlocked]);
  const toggleSound = () => {
    const next = !soundOn;
    setSoundOn(next);
    writeJson(SOUND_KEY, next);
    if (next) { void unlockAudio().then((ok) => { setUnlocked(ok); if (ok) playChime(); }); }
  };

  // Ring for orders the kitchen hasn't seen yet; the very first load is silent.
  const seen = useRef<Set<string> | null>(null);
  const seenCancelled = useRef<Set<string> | null>(null);
  const [freshIds, setFreshIds] = useState<Record<string, number>>({});
  useEffect(() => {
    if (!board) return;
    const ids = board.orders.map((ticket) => ticket.order_number);
    const cancelledIds = board.cancelled.map((ticket) => ticket.order_number);
    if (seen.current && seenCancelled.current) {
      const known = seen.current;
      const fresh = board.orders.filter((ticket) => ticket.status === 'confirmed' && !known.has(ticket.order_number));
      const newlyCancelled = cancelledIds.filter((id) => !seenCancelled.current!.has(id));
      if (fresh.length) {
        const until = Date.now() + skew.current + FRESH_MS;
        setFreshIds((current) => ({ ...current, ...Object.fromEntries(fresh.map((ticket) => [ticket.order_number, until])) }));
      }
      if (soundOn) {
        if (newlyCancelled.length) playAlarm();
        else if (fresh.length) playChime();
      }
    }
    seen.current = new Set([...(seen.current || []), ...ids, ...board.ready.map((ticket) => ticket.order_number)]);
    seenCancelled.current = new Set([...(seenCancelled.current || []), ...cancelledIds]);
  }, [board, soundOn]);

  // Crossed-off dishes survive a reload; forget the ones whose orders have left the board.
  const [struck, setStruck] = useState<Record<string, number[]>>(() => readJson(STRUCK_KEY, {}));
  useEffect(() => {
    if (!board) return;
    setStruck((current) => {
      const live = new Set(board.orders.map((ticket) => ticket.order_number));
      const kept = Object.fromEntries(Object.entries(current).filter(([id]) => live.has(id)));
      if (Object.keys(kept).length === Object.keys(current).length) return current;
      writeJson(STRUCK_KEY, kept);
      return kept;
    });
  }, [board]);
  const strike = useCallback((orderNumber: string, itemId: number) => {
    setStruck((current) => {
      const list = current[orderNumber] || [];
      const next = { ...current, [orderNumber]: list.includes(itemId) ? list.filter((id) => id !== itemId) : [...list, itemId] };
      writeJson(STRUCK_KEY, next);
      return next;
    });
  }, []);

  const [dismissed, setDismissed] = useState<string[]>(() => readJson(DISMISSED_KEY, []));
  const dismiss = (orderNumber: string) => {
    // Cancelled orders drop off the board after 15 minutes, so the list stays short.
    const live = new Set(board?.cancelled.map((ticket) => ticket.order_number));
    const next = [...dismissed.filter((id) => live.has(id)), orderNumber];
    setDismissed(next);
    writeJson(DISMISSED_KEY, next);
  };

  const action = useMutation({
    mutationFn: ({ ticket, kind }: { ticket: KitchenTicket; kind: KitchenAction }) => api.kitchenAction(ticket.order_number, kind),
    onSuccess: (ticket, { kind }) => {
      queryClient.setQueryData<KitchenBoard>(BOARD_KEY, (current) => (current ? applyAction(current, ticket, kind) : current));
      if (kind === 'ready') toast(`الطلب #${ticket.code} جاهز ✓`);
    },
    onError: (error) => {
      toast(errorMessage(error), 'error');
      void queryClient.invalidateQueries({ queryKey: BOARD_KEY });
    },
  });
  const { mutate } = action;
  const onAction = useCallback((ticket: KitchenTicket, kind: KitchenAction) => mutate({ ticket, kind }), [mutate]);
  const busyId = action.isPending ? action.variables?.ticket.order_number ?? null : null;

  const orders = board?.orders || [];
  const waiting = orders.filter((ticket) => ticket.status === 'confirmed');
  const cooking = orders.filter((ticket) => ticket.status === 'preparing');
  const cancelled = (board?.cancelled || []).filter((ticket) => !dismissed.includes(ticket.order_number));

  useEffect(() => {
    document.title = waiting.length ? `(${waiting.length}) شاشة المطبخ — الحاوي` : 'شاشة المطبخ — الحاوي';
  }, [waiting.length]);

  const sessionGone = query.error instanceof ApiError && (query.error.status === 401 || query.error.status === 403);
  const handleLogout = async () => {
    await logout();
    navigate('/dashboard/login', { replace: true });
  };
  const clock = new Date(now).toLocaleTimeString('ar-EG', { hour: 'numeric', minute: '2-digit' });
  const shared = { now, freshIds, struck, busyId, onStrike: strike, onAction };

  return (
    <div className={styles.screen} dir="rtl">
      <header className={styles.top}>
        <div className={styles.brand}>
          <ChefHat size={30} aria-hidden="true" />
          <div>
            <h1 className={styles.title}>المطبخ</h1>
            <span className={styles.clock} aria-label="الساعة">{clock}</span>
          </div>
        </div>
        <div className={styles.stats}>
          <span className={styles.stat}><b>{waiting.length}</b> جديد</span>
          <span className={styles.stat}><b>{cooking.length}</b> على النار</span>
          {Boolean(board?.pending_count) && (
            <span className={`${styles.stat} ${styles.statMuted}`}><b>{board!.pending_count}</b> مستني تأكيد الكاشير</span>
          )}
        </div>
        <div className={styles.tools}>
          <button type="button" className={styles.tool} onClick={toggleSound} aria-pressed={soundOn} title={soundOn ? 'كتم صوت التنبيه' : 'تشغيل صوت التنبيه'}>
            {soundOn ? <Volume2 size={22} /> : <VolumeX size={22} />}
            <span className={styles.toolLabel}>{soundOn ? 'الصوت شغّال' : 'الصوت مقفول'}</span>
          </button>
          {fullscreen.supported && (
            <button type="button" className={styles.tool} onClick={fullscreen.toggle} title={fullscreen.on ? 'خروج من ملء الشاشة' : 'ملء الشاشة'}>
              {fullscreen.on ? <Minimize size={22} /> : <Maximize size={22} />}
              <span className={styles.toolLabel}>{fullscreen.on ? 'تصغير' : 'ملء الشاشة'}</span>
            </button>
          )}
          {kitchenOnly
            ? <button type="button" className={styles.tool} onClick={handleLogout} title="تسجيل الخروج"><LogOut size={22} /><span className={styles.toolLabel}>خروج</span></button>
            : <Link to="/dashboard" className={styles.tool} title="رجوع للوحة التحكم"><ArrowRight size={22} /><span className={styles.toolLabel}>اللوحة</span></Link>}
        </div>
      </header>

      {soundOn && !unlocked && (
        <p className={styles.soundHint} role="status">🔈 المس الشاشة مرة عشان يشتغل صوت التنبيه مع الطلبات الجديدة.</p>
      )}
      {sessionGone && (
        <div className={styles.alert} role="alert">
          <span>الجلسة خلصت، لازم تسجّل الدخول تاني.</span>
          <button type="button" className={styles.alertBtn} onClick={handleLogout}>تسجيل الدخول</button>
        </div>
      )}
      {!sessionGone && query.isError && (
        <p className={styles.offline} role="alert">
          الاتصال بالسيرفر واقف — بنحاول تاني كل {POLL_MS / 1000} ثواني.
          {query.dataUpdatedAt > 0 && ` آخر تحديث ${new Date(query.dataUpdatedAt).toLocaleTimeString('ar-EG', { hour: 'numeric', minute: '2-digit' })}.`}
        </p>
      )}

      {cancelled.map((ticket) => (
        <div key={ticket.order_number} className={styles.cancelled} role="alert">
          <TriangleAlert size={26} aria-hidden="true" />
          <div className={styles.cancelledText}>
            <strong>اتلغى الطلب #{ticket.code} — وقّف تحضيره</strong>
            <span>{ticket.items.map((item) => `${item.quantity}× ${item.name}`).join('، ')}</span>
          </div>
          <button type="button" className={styles.cancelledBtn} onClick={() => dismiss(ticket.order_number)} aria-label={`تمام، شيل تنبيه الطلب ${ticket.code}`}>
            <X size={18} aria-hidden="true" />تمام
          </button>
        </div>
      ))}

      {query.isLoading ? (
        <p className={styles.loading} role="status">جارٍ تحميل الطلبات…</p>
      ) : (
        <main className={styles.lanes}>
          <Lane title="جديد" hint="اتأكد ومستني يبدأ" tickets={waiting} empty="مفيش طلبات جديدة دلوقتي." {...shared} />
          <Lane title="على النار" hint="بيتحضّر — المس الصنف لما يخلص" tickets={cooking} empty="مفيش حاجة على النار." {...shared} />
        </main>
      )}

      {Boolean(board?.ready.length) && (
        <section className={styles.readyBar} aria-label="جاهز في آخر ربع ساعة">
          <h2 className={styles.readyTitle}>جاهز</h2>
          <ul className={styles.readyList}>
            {board!.ready.map((ticket) => (
              <li key={ticket.order_number} className={styles.readyChip}>
                <span className={styles.readyCode}>#{ticket.code}</span>
                <span className={styles.readyMeta}>
                  {ticket.fulfillment_type === 'dine_in' ? `ترابيزة ${ticket.table_label}` : ticket.fulfillment_type === 'pickup' ? `استلام${ticket.customer_first_name ? ` · ${ticket.customer_first_name}` : ''}` : 'دليفري'}
                  {ticket.ready_at && ` · ${readyAgo(now, ticket.ready_at)}`}
                </span>
                <button type="button" className={styles.undo} disabled={busyId === ticket.order_number}
                  onClick={() => onAction(ticket, 'undo-ready')} aria-label={`رجّع الطلب ${ticket.code} للمطبخ`}>
                  <Undo2 size={16} aria-hidden="true" />رجّعه
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
