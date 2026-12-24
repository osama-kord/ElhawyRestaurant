import { useState } from 'react';
import { Download, Share, SquarePlus, X } from 'lucide-react';
import { dismissInstall, promptInstall, useInstallState } from '../lib/pwa';
import { useLanguage } from '../context/LanguageContext';
import styles from './InstallCard.module.css';

/** "Put Elhawy on your home screen" — Android gets the real prompt, iPhone gets the two steps. */
export function InstallCard({ compact = false }: { compact?: boolean }) {
  const { language, t, pick } = useLanguage();
  const ar = language === 'ar';
  const { mode, dismissed } = useInstallState();
  const [showIosSteps, setShowIosSteps] = useState(false);
  if (!mode || (dismissed && !compact)) return null;

  const install = () => (mode === 'prompt' ? void promptInstall() : setShowIosSteps((open) => !open));
  const steps = showIosSteps && mode === 'ios' && (
    <ol className={styles.steps}>
      <li><Share size={16} aria-hidden />{t('installCardTapTheShareButton')}</li>
      <li><SquarePlus size={16} aria-hidden />{t('installCardChooseAddToHome')}</li>
    </ol>
  );

  if (compact) {
    return (
      <div className={styles.compact}>
        <button type="button" className={styles.compactButton} onClick={install}><Download size={17} />{t('installCardInstallTheElhawyApp')}</button>
        {steps}
      </div>
    );
  }

  return (
    <section className={styles.card} aria-labelledby="install-title">
      <img src="/icons/icon-192.png" alt="" width={56} height={56} className={styles.icon} />
      <div className={styles.body}>
        <h2 id="install-title">{t('installCardKeepElhawyOnYour')}</h2>
        <p>{t('installCardOneTapFromYour')}</p>
        <div className={styles.actions}>
          <button type="button" className="btn btnPrimary" onClick={install}><Download size={17} />{mode === 'prompt' ? t('installCardInstall') : t('installCardHowToAddIt')}</button>
          <button type="button" className="btn btnOutline" onClick={dismissInstall}>{t('installCardNotNow')}</button>
        </div>
        {steps}
      </div>
      <button type="button" className={styles.close} onClick={dismissInstall} aria-label={t('installCardClose')}><X size={18} /></button>
    </section>
  );
}
