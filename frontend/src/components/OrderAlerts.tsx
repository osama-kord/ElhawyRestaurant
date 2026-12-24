import { useEffect, useState } from 'react';
import { BellOff, BellRing, LoaderCircle, Share, SquarePlus } from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';
import { api } from '../lib/api';
import { currentSubscription, followedOrders, PushDenied, pushSupport, serverKey, setFollowed, subscribeBrowser } from '../lib/push';
import styles from './OrderAlerts.module.css';

type State = 'hidden' | 'off' | 'busy' | 'on' | 'denied' | 'ios-install' | 'error';

/** "Tell me when my order moves" — a notification for every status change. */
export function OrderAlerts({ orderNumber, finished }: { orderNumber: string; finished: boolean }) {
  const { language, t, pick } = useLanguage();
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
    <div className={`${styles.box} ${state === 'on' ? styles.on : ''}`} role="region" aria-label={t('orderAlertsOrderNotifications')}>
      <span className={styles.icon} aria-hidden>{state === 'denied' ? <BellOff size={22} /> : <BellRing size={22} />}</span>
      <div className={styles.text}>
        {state === 'on' ? (
          <>
            <strong>{t('orderAlertsWeLlKeepYou')}</strong>
            <span>{t('orderAlertsYouLlGetA')}</span>
          </>
        ) : state === 'denied' ? (
          <>
            <strong>{t('orderAlertsNotificationsAreBlocked')}</strong>
            <span>{t('orderAlertsAllowThemInYour')}</span>
          </>
        ) : state === 'ios-install' ? (
          <>
            <strong>{t('orderAlertsWantAHeadsUp')}</strong>
            <span className={styles.steps}>
              {t('orderAlertsOnIphoneInstallThe')}
              {' '}(<Share size={13} aria-hidden /> {t('orderAlertsShare')} ← <SquarePlus size={13} aria-hidden /> {t('orderAlertsAddToHomeScreen')})
              {t('orderAlertsThenOpenItAnd')}
            </span>
          </>
        ) : (
          <>
            <strong>{t('orderAlertsWantAHeadsUp2')}</strong>
            <span>{state === 'error' ? t('orderAlertsCouldnTTurnNotifications') : t('orderAlertsANotificationAtEvery')}</span>
          </>
        )}
      </div>
      {(state === 'off' || state === 'error' || state === 'busy') && (
        <button type="button" className="btn btnPrimary btnSm" onClick={turnOn} disabled={state === 'busy'}>
          {state === 'busy' ? <LoaderCircle size={15} className={styles.spin} /> : <BellRing size={15} />}{t('orderAlertsNotifyMe')}
        </button>
      )}
      {state === 'on' && <button type="button" className={styles.link} onClick={turnOff}>{t('orderAlertsTurnOff')}</button>}
    </div>
  );
}
