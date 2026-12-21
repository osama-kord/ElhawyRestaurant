import { useEffect, useState } from 'react';
import { BellOff, BellRing, LoaderCircle, Share, SquarePlus } from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';
import { api } from '../lib/api';
import { currentSubscription, followedOrders, PushDenied, pushSupport, serverKey, setFollowed, subscribeBrowser } from '../lib/push';
import styles from './OrderAlerts.module.css';

type State = 'hidden' | 'off' | 'busy' | 'on' | 'denied' | 'ios-install' | 'error';

/** "Tell me when my order moves" — a notification for every status change. */
export function OrderAlerts({ orderNumber, finished }: { orderNumber: string; finished: boolean }) {
  const { language } = useLanguage();
  const ar = language === 'ar';
  const [state, setState] = useState<State>('hidden');

  useEffect(() => {
    let alive = true;
    const support = pushSupport();
    if (finished || support === 'unsupported') { setState('hidden'); return; }
    serverKey().then(async (key) => {
      if (!alive) return;
      if (!key) return setState('hidden');
      if (support === 'ios-install') return setState('ios-install');
      if (Notification.permission === 'denied') return setState('denied');
      const following = followedOrders().includes(orderNumber) && Notification.permission === 'granted' && (await currentSubscription()) !== null;
      if (alive) setState(following ? 'on' : 'off');
    });
    return () => { alive = false; };
  }, [orderNumber, finished]);

  const turnOn = async () => {
    setState('busy');
    try {
      await api.subscribeOrderPush(orderNumber, await subscribeBrowser());
      setFollowed(orderNumber, true);
      setState('on');
    } catch (error) {
      setState(error instanceof PushDenied ? 'denied' : 'error');
    }
  };
  const turnOff = async () => {
    setState('busy');
    const subscription = await currentSubscription();
    if (subscription) await api.unsubscribeOrderPush(orderNumber, subscription.endpoint).catch(() => undefined);
    setFollowed(orderNumber, false);
    setState('off');
  };

  if (state === 'hidden') return null;
  return (
    <div className={`${styles.box} ${state === 'on' ? styles.on : ''}`} role="region" aria-label={ar ? 'إشعارات الطلب' : 'Order notifications'}>
      <span className={styles.icon} aria-hidden>{state === 'denied' ? <BellOff size={22} /> : <BellRing size={22} />}</span>
      <div className={styles.text}>
        {state === 'on' ? (
          <>
            <strong>{ar ? 'هنبلّغك أول بأول 🔔' : "We'll keep you posted 🔔"}</strong>
            <span>{ar ? 'هيوصلك إشعار لما الطلب يتأكد، ولما يبدأ يتجهز، ولما يخرج للتوصيل.' : "You'll get a notification when it's confirmed, cooking and on its way."}</span>
          </>
        ) : state === 'denied' ? (
          <>
            <strong>{ar ? 'الإشعارات مقفولة' : 'Notifications are blocked'}</strong>
            <span>{ar ? 'افتحها من إعدادات المتصفح للموقع ده، أو سيب الصفحة دي مفتوحة وهي بتتحدّث لوحدها.' : 'Allow them in your browser settings, or keep this page open; it updates by itself.'}</span>
          </>
        ) : state === 'ios-install' ? (
          <>
            <strong>{ar ? 'عايز إشعار لما طلبك يتحرك؟' : 'Want a heads-up as your order moves?'}</strong>
            <span className={styles.steps}>
              {ar ? 'على الآيفون: ثبّت التطبيق الأول' : 'On iPhone, install the app first'}
              {' '}(<Share size={13} aria-hidden /> {ar ? 'مشاركة' : 'Share'} ← <SquarePlus size={13} aria-hidden /> {ar ? 'إضافة إلى الشاشة الرئيسية' : 'Add to Home Screen'})
              {ar ? '، وافتحه وفعّل الإشعارات.' : ', then open it and turn notifications on.'}
            </span>
          </>
        ) : (
          <>
            <strong>{ar ? 'عايز نبلّغك لما طلبك يتحرك؟' : 'Want a heads-up as your order moves?'}</strong>
            <span>{state === 'error' ? (ar ? 'ما قدرناش نفعّل الإشعارات دلوقتي. جرّب تاني.' : "Couldn't turn notifications on. Try again.") : (ar ? 'إشعار على موبايلك مع كل خطوة، من غير ما تفضل فاتح الصفحة.' : 'A notification at every step, no need to keep this page open.')}</span>
          </>
        )}
      </div>
      {(state === 'off' || state === 'error' || state === 'busy') && (
        <button type="button" className="btn btnPrimary btnSm" onClick={turnOn} disabled={state === 'busy'}>
          {state === 'busy' ? <LoaderCircle size={15} className={styles.spin} /> : <BellRing size={15} />}{ar ? 'فعّل الإشعارات' : 'Notify me'}
        </button>
      )}
      {state === 'on' && <button type="button" className={styles.link} onClick={turnOff}>{ar ? 'إيقاف' : 'Turn off'}</button>}
    </div>
  );
}
