import { Link } from 'react-router-dom';
import { ArrowUpLeft, Clock3, Facebook, Instagram, MapPin, Phone, Twitter, Youtube } from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';
import { useSettings } from '../hooks/useApi';
import { formatOpeningHours, isPhoneConfigured, whatsappUrl } from '../lib/utils';
import { Logo } from './Logo';
import styles from './Footer.module.css';

export function Footer() {
  const { t, language } = useLanguage();
  const { data: settings } = useSettings();
  const hasPhone = isPhoneConfigured(settings.phone);
  const hasWhatsapp = isPhoneConfigured(settings.whatsapp);
  const openingHours = formatOpeningHours(settings.opening_hours);
  const links = [
    { to: '/menu', label: t('menu') },
    { to: '/offers', label: t('offers') },
    { to: '/branches', label: t('branches') },
    { to: '/about', label: t('about') },
    { to: '/contact', label: t('contact') },
  ];
  const socials = [
    { icon: Instagram, label: 'Instagram' },
    { icon: Facebook, label: 'Facebook' },
    { icon: Twitter, label: 'X' },
    { icon: Youtube, label: 'YouTube' },
  ];
  return (
    <footer className={styles.footer}>
      <div className={`container ${styles.main}`}>
        <div className={styles.brandColumn}>
          <Logo inverse />
          <p>{language === 'ar' ? 'مشويات على الفحم، نكهات مصرية أصيلة، ولمة بتفضل في القلب. من الحاوي.. لكل الوحوش.' : 'Charcoal grills, bold Egyptian flavour and tables worth gathering around.'}</p>
          <div className={styles.socials} aria-label={t('followUs')}>
            {socials.map(({ icon: Icon, label }) => <span key={label} title={`${label} — coming soon`} aria-label={`${label} coming soon`} aria-disabled="true"><Icon size={17} /></span>)}
          </div>
        </div>
        <div className={styles.linkColumn}>
          <h3>{t('quickLinks')}</h3>
          <nav>{links.map((link) => <Link key={link.to} to={link.to}>{link.label}<ArrowUpLeft size={14} /></Link>)}</nav>
        </div>
        <div className={styles.contactColumn}>
          <h3>{t('contactInfo')}</h3>
          {settings.address && <p><MapPin size={17} />{settings.address}</p>}
          {openingHours && <p><Clock3 size={17} />{openingHours}</p>}
          {hasPhone && <a href={`tel:${settings.phone}`}><Phone size={17} /><bdi>{settings.phone}</bdi></a>}
          {hasWhatsapp && <a href={whatsappUrl(settings.whatsapp, 'السلام عليكم، نفسي أتواصل مع مطعم الحاوي.')} target="_blank" rel="noreferrer">{t('whatsapp')}<ArrowUpLeft size={14} /></a>}
          {!hasPhone && !hasWhatsapp && <Link to="/contact" className={styles.contactLink}>{t('contactTitle')}<ArrowUpLeft size={14} /></Link>}
        </div>
        <div className={styles.ctaColumn}>
          <span>{t('heroEyebrow')}</span>
          <h3>{language === 'ar' ? 'جاهز تذوق الحاوي؟' : 'Ready for Elhawy?'}</h3>
          <Link to="/menu" className="btn btnPrimary">{t('orderNow')}<ArrowUpLeft size={17} /></Link>
        </div>
      </div>
      <div className={styles.watermark} aria-hidden="true">ELHAWY</div>
      <div className={`container ${styles.bottom}`}>
        <p>© {new Date().getFullYear()} {t('rights')} — {language === 'ar' ? 'مطعم الحاوي' : 'Elhawy Restaurant'}</p>
        <span><i />{t('madeWithFire')}</span>
      </div>
    </footer>
  );
}
