import { Link } from 'react-router-dom';
import { Clock3, Facebook, Instagram, MapPin, Phone, Twitter, Youtube } from 'lucide-react';
import { ArrowUpEnd } from './DirectionalIcons';
import { useLanguage } from '../context/LanguageContext';
import { useSettings } from '../hooks/useApi';
import { formatOpeningHours, isPhoneConfigured, whatsappUrl } from '../lib/utils';
import { Logo } from './Logo';
import styles from './Footer.module.css';

export function Footer() {
  const { t, language, pick } = useLanguage();
  const { data: settings } = useSettings();
  const hasPhone = isPhoneConfigured(settings.phone);
  const hasWhatsapp = isPhoneConfigured(settings.whatsapp);
  const openingHours = formatOpeningHours(settings.opening_hours, language);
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
          <p>{t('footerAbout')}</p>
          <div className={styles.socials} aria-label={t('followUs')}>
            {socials.map(({ icon: Icon, label }) => <span key={label} title={t('comingSoon', { name: label })} aria-label={t('comingSoon', { name: label })} aria-disabled="true"><Icon size={17} /></span>)}
          </div>
        </div>
        <div className={styles.linkColumn}>
          <h3>{t('quickLinks')}</h3>
          <nav>{links.map((link) => <Link key={link.to} to={link.to}>{link.label}<ArrowUpEnd size={14} /></Link>)}</nav>
        </div>
        <div className={styles.contactColumn}>
          <h3>{t('contactInfo')}</h3>
          {settings.address && <p><MapPin size={17} />{pick(settings, 'address')}</p>}
          {openingHours && <p><Clock3 size={17} />{openingHours}</p>}
          {hasPhone && <a href={`tel:${settings.phone}`}><Phone size={17} /><bdi>{settings.phone}</bdi></a>}
          {hasWhatsapp && <a href={whatsappUrl(settings.whatsapp, t('footerWhatsappMessage'))} target="_blank" rel="noreferrer">{t('whatsapp')}<ArrowUpEnd size={14} /></a>}
          {!hasPhone && !hasWhatsapp && <Link to="/contact" className={styles.contactLink}>{t('contactTitle')}<ArrowUpEnd size={14} /></Link>}
        </div>
        <div className={styles.ctaColumn}>
          <span>{t('heroEyebrow')}</span>
          <h3>{t('footerCtaTitle')}</h3>
          <Link to="/menu" className="btn btnPrimary">{t('orderNow')}<ArrowUpEnd size={17} /></Link>
        </div>
      </div>
      <div className={styles.watermark} aria-hidden="true">ELHAWY</div>
      <div className={`container ${styles.bottom}`}>
        <p>© {new Date().getFullYear()} {t('rights')} — {t('restaurantName')}</p>
        <span><i />{t('madeWithFire')}</span>
      </div>
    </footer>
  );
}
