import { useState } from 'react';
import { Download, Share, SquarePlus, X } from 'lucide-react';
import { dismissInstall, promptInstall, useInstallState } from '../lib/pwa';
import { useLanguage } from '../context/LanguageContext';
import styles from './InstallCard.module.css';

/** "Put Elhawy on your home screen" — Android gets the real prompt, iPhone gets the two steps. */
export function InstallCard({ compact = false }: { compact?: boolean }) {
  const { language } = useLanguage();
  const ar = language === 'ar';
  const { mode, dismissed } = useInstallState();
  const [showIosSteps, setShowIosSteps] = useState(false);
  if (!mode || (dismissed && !compact)) return null;

  const install = () => (mode === 'prompt' ? void promptInstall() : setShowIosSteps((open) => !open));
  const steps = showIosSteps && mode === 'ios' && (
    <ol className={styles.steps}>
      <li><Share size={16} aria-hidden />{ar ? 'دوس على زرار المشاركة تحت في Safari' : 'Tap the Share button in Safari'}</li>
      <li><SquarePlus size={16} aria-hidden />{ar ? 'اختار «إضافة إلى الشاشة الرئيسية»' : 'Choose “Add to Home Screen”'}</li>
    </ol>
  );

  if (compact) {
    return (
      <div className={styles.compact}>
        <button type="button" className={styles.compactButton} onClick={install}><Download size={17} />{ar ? 'نزّل تطبيق الحاوي' : 'Install the Elhawy app'}</button>
        {steps}
      </div>
    );
  }

  return (
    <section className={styles.card} aria-labelledby="install-title">
      <img src="/icons/icon-192.png" alt="" width={56} height={56} className={styles.icon} />
      <div className={styles.body}>
        <h2 id="install-title">{ar ? 'خلّي الحاوي على موبايلك' : 'Keep Elhawy on your phone'}</h2>
        <p>{ar ? 'أيقونة على الشاشة الرئيسية، يفتح في ثانية ويشتغل حتى لو النت ضعيف. من غير متجر ولا مساحة.' : 'One tap from your home screen, opens instantly and works on weak connections. No app store needed.'}</p>
        <div className={styles.actions}>
          <button type="button" className="btn btnPrimary" onClick={install}><Download size={17} />{mode === 'prompt' ? (ar ? 'ثبّت التطبيق' : 'Install') : (ar ? 'إزاي أضيفه؟' : 'How to add it')}</button>
          <button type="button" className="btn btnOutline" onClick={dismissInstall}>{ar ? 'مش دلوقتي' : 'Not now'}</button>
        </div>
        {steps}
      </div>
      <button type="button" className={styles.close} onClick={dismissInstall} aria-label={ar ? 'اقفل' : 'Close'}><X size={18} /></button>
    </section>
  );
}
