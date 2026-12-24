import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import { CheckCircle2, Info, X, XCircle } from 'lucide-react';
import type { ToastMessage } from '../types';
import { useLanguage } from './LanguageContext';
import { translate } from '../i18n/translations';
import styles from './ToastContext.module.css';

interface ToastContextValue {
  toast: (message: string, tone?: ToastMessage['tone']) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [messages, setMessages] = useState<ToastMessage[]>([]);
  const { t, dir } = useLanguage();

  const dismiss = useCallback((id: number) => setMessages((current) => current.filter((item) => item.id !== id)), []);
  const toast = useCallback((message: string, tone: ToastMessage['tone'] = 'success') => {
    const id = Date.now() + Math.random();
    // Repeating the same message (e.g. "added to cart" x3) refreshes it instead of stacking copies.
    setMessages((current) => [...current.filter((item) => item.message !== message || item.tone !== tone).slice(-2), { id, message, tone }]);
    window.setTimeout(() => dismiss(id), 3600);
  }, [dismiss]);

  const value = useMemo(() => ({ toast }), [toast]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div className={styles.toastRegion} dir={dir} aria-live="polite" aria-label={translate(dir === 'rtl' ? 'ar' : 'en', 'notifications')}>
        {messages.map((message) => (
          <div key={message.id} className={`${styles.toast} ${styles[message.tone]}`} role="status">
            {message.tone === 'success' ? <CheckCircle2 size={20} /> : message.tone === 'error' ? <XCircle size={20} /> : <Info size={20} />}
            <span>{message.message}</span>
            <button type="button" onClick={() => dismiss(message.id)} aria-label={t('close')}><X size={17} /></button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export const useToast = () => {
  const context = useContext(ToastContext);
  if (!context) throw new Error('useToast must be used inside ToastProvider');
  return context;
};
