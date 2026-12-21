import { useEffect, useState } from 'react';
import { BellOff, BellRing, LoaderCircle } from 'lucide-react';
import { api } from '../../lib/api';
import { currentSubscription, PushDenied, pushSupport, serverKey, subscribeBrowser } from '../../lib/push';
import styles from './Dashboard.module.css';

const STAFF_KEY = 'elhawy-staff-push-v1';
type State = 'hidden' | 'off' | 'busy' | 'on' | 'denied' | 'error';

/** Lets the cashier's phone or laptop ring for every new order, even with the dashboard closed. */
export function StaffAlertsToggle() {
  const [state, setState] = useState<State>('hidden');

  useEffect(() => {
    let alive = true;
    if (pushSupport() !== 'supported') return;
    serverKey().then(async (key) => {
      if (!alive || !key) return;
      if (Notification.permission === 'denied') return setState('denied');
      const subscription = await currentSubscription();
      const on = Notification.permission === 'granted' && subscription !== null && localStorage.getItem(STAFF_KEY) === subscription.endpoint;
      if (alive) setState(on ? 'on' : 'off');
    });
    return () => { alive = false; };
  }, []);

  const toggle = async () => {
    const wasOn = state === 'on';
    setState('busy');
    try {
      if (wasOn) {
        const subscription = await currentSubscription();
        if (subscription) await api.unsubscribeStaffPush(subscription.endpoint);
        localStorage.removeItem(STAFF_KEY);
        setState('off');
      } else {
        const subscription = await subscribeBrowser();
        await api.subscribeStaffPush(subscription);
        localStorage.setItem(STAFF_KEY, subscription.endpoint ?? '');
        setState('on');
      }
    } catch (error) {
      setState(error instanceof PushDenied ? 'denied' : wasOn ? 'on' : 'error');
    }
  };

  if (state === 'hidden') return null;
  if (state === 'denied') {
    return <p className={styles.alertsNote}><BellOff size={15} /> إشعارات المتصفح مقفولة للموقع ده. افتحها من إعدادات المتصفح عشان الجهاز يرن مع كل طلب.</p>;
  }
  return (
    <button
      type="button"
      className={`${styles.pageBtn} ${state === 'on' ? styles.alertsOn : ''}`}
      onClick={toggle}
      disabled={state === 'busy'}
      aria-pressed={state === 'on'}
      title="إشعار على الجهاز ده مع كل طلب جديد، حتى لو اللوحة مقفولة"
    >
      {state === 'busy' ? <LoaderCircle size={14} /> : state === 'on' ? <BellRing size={14} /> : <BellOff size={14} />}
      {state === 'on' ? 'إشعارات الطلبات شغالة' : state === 'error' ? 'حاول تاني' : 'فعّل إشعارات الطلبات'}
    </button>
  );
}
