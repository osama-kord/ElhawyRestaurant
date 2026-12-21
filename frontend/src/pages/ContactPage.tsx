import { useState, type FormEvent } from 'react';
import { Clock3, Mail, MapPin, MessageCircle, Phone, Send } from 'lucide-react';
import { OfflineNotice } from '../components/OfflineNotice';
import { useToast } from '../context/ToastContext';
import { useLanguage } from '../context/LanguageContext';
import { useSettings } from '../hooks/useApi';
import { formatOpeningHours, isPhoneConfigured, whatsappUrl } from '../lib/utils';
import styles from './ContactPage.module.css';
import { Eyebrow } from '../components/Eyebrow';
import { useDocumentMeta } from '../hooks/useDocumentMeta';

export function ContactPage() {
  useDocumentMeta('كلّمنا');
  const { t, language } = useLanguage();
  const { data: settings, isFallback } = useSettings();
  const { toast } = useToast();
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [message, setMessage] = useState('');
  const [errors, setErrors] = useState<{ name?: string; message?: string }>({});
  const phoneConfigured = isPhoneConfigured(settings.phone);
  const whatsappConfigured = isPhoneConfigured(settings.whatsapp);
  const openingHours = formatOpeningHours(settings.opening_hours);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const nextErrors: typeof errors = {};
    if (!name.trim()) nextErrors.name = t('required');
    if (!message.trim()) nextErrors.message = t('required');
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length) return;
    if (!whatsappConfigured) { toast(t('noContact'), 'info'); return; }
    const fullMessage = `${language === 'ar' ? 'السلام عليكم، أنا' : 'Hello, I am'} ${name.trim()}${phone.trim() ? `\n${language === 'ar' ? 'رقمي' : 'My number'}: ${phone.trim()}` : ''}\n\n${message.trim()}`;
    window.open(whatsappUrl(settings.whatsapp, fullMessage), '_blank', 'noopener,noreferrer');
    toast(t('formSent'));
  };

  return (
    <>
      <section className="pageHero"><div className="container pageHeroContent"><Eyebrow ar="كلّمنا" en="ELHAWY CONTACT" /><h1>{t('contactTitle')}</h1><p>{t('contactSubtitle')}</p></div></section>
      <section className="pageBody"><div className="container">
        {isFallback && <OfflineNotice />}
        <div className={styles.layout}>
          <div className={styles.infoColumn}>
            <span className="eyebrow">{t('contactInfo')}</span><h2>{language === 'ar' ? 'اختار الطريقة اللي تريحك' : 'Choose whatever works for you'}</h2><p className={styles.intro}>{language === 'ar' ? 'فريق الحاوي جاهز يسمعك. للطلبات الكبيرة، المناسبات أو أي استفسار، كلّمنا مباشرة.' : 'The Elhawy team is ready to listen. For large orders, events or any question, talk to us directly.'}</p>
            <div className={styles.contactCards}>
              <a href={settings.address ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(settings.address)}` : '/branches'} className={styles.contactCard}><span><MapPin size={21} /></span><div><strong>{t('address')}</strong><p>{settings.address || t('branchesTitle')}</p></div></a>
              {phoneConfigured ? <a href={`tel:${settings.phone}`} className={styles.contactCard}><span><Phone size={21} /></span><div><strong>{t('phone')}</strong><p><bdi>{settings.phone}</bdi></p></div></a> : <div className={styles.contactCard}><span><Phone size={21} /></span><div><strong>{t('phone')}</strong><p>{t('noContact')}</p></div></div>}
              <div className={styles.contactCard}><span><Clock3 size={21} /></span><div><strong>{t('openingHours')}</strong><p>{openingHours}</p></div></div>
              <div className={styles.contactCard}><span><Mail size={21} /></span><div><strong>{t('email')}</strong><p>{language === 'ar' ? 'متاح عبر نموذج التواصل' : 'Use the contact form'}</p></div></div>
            </div>
            <div className={styles.directActions}>{whatsappConfigured && <a href={whatsappUrl(settings.whatsapp, 'السلام عليكم، نفسي أتواصل مع مطعم الحاوي.')} target="_blank" rel="noreferrer" className="btn btnPrimary"><MessageCircle size={18} />{t('whatsapp')}</a>}{phoneConfigured && <a href={`tel:${settings.phone}`} className="btn btnOutline"><Phone size={17} />{t('callUs')}</a>}</div>
          </div>
          <div className={styles.formCard}>
            <span className="eyebrow">{language === 'ar' ? 'ابعتلنا رسالة' : 'Send a message'}</span><h2>{language === 'ar' ? 'احنا بنسمعك' : 'We are listening'}</h2><p>{language === 'ar' ? 'املأ بياناتك وهنفتح لك واتساب برسالة جاهزة. إنت اللي بتضغط إرسال في النهاية.' : 'Fill in your details and we will open WhatsApp with a ready message. You press send at the end.'}</p>
            <form onSubmit={submit} noValidate>
              <div className="field"><label htmlFor="contact-name">{t('name')}</label><input id="contact-name" value={name} onChange={(event) => setName(event.target.value)} placeholder={t('contactNamePlaceholder')} aria-invalid={Boolean(errors.name)} aria-describedby={errors.name ? 'contact-name-error' : undefined} autoComplete="name" />{errors.name && <span id="contact-name-error" className="fieldError">{errors.name}</span>}</div>
              <div className="field"><label htmlFor="contact-phone">{t('phone')} <small className="textMuted">({language === 'ar' ? 'اختياري' : 'optional'})</small></label><input id="contact-phone" type="tel" value={phone} onChange={(event) => setPhone(event.target.value)} placeholder="01xxxxxxxxx" autoComplete="tel" dir="ltr" /></div>
              <div className="field"><label htmlFor="contact-message">{language === 'ar' ? 'رسالتك' : 'Message'}</label><textarea id="contact-message" value={message} onChange={(event) => setMessage(event.target.value)} placeholder={t('contactMessagePlaceholder')} maxLength={800} aria-invalid={Boolean(errors.message)} aria-describedby={errors.message ? 'contact-message-error' : undefined} />{errors.message && <span id="contact-message-error" className="fieldError">{errors.message}</span>}</div>
              <button type="submit" className="btn btnPrimary btnBlock" disabled={!whatsappConfigured}><Send size={17} />{t('sendWhatsapp')}</button>
              {!whatsappConfigured && <p className={styles.formNote}>{t('noContact')}</p>}
            </form>
          </div>
        </div>
      </div></section>
    </>
  );
}
