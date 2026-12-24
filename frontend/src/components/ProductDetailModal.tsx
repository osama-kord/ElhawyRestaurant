import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Clock3, Flame, Info, Leaf, Plus, Share2, X } from 'lucide-react';
import { useCart } from '../context/CartContext';
import { useLanguage } from '../context/LanguageContext';
import { useDialog } from '../hooks/useDialog';
import { useProduct, useSettings } from '../hooks/useApi';
import { cx, formatPrice, optionSelectionErrors, optionsTotal } from '../lib/utils';
import type { Product, ProductOptionGroup, SelectedOption } from '../types';
import { QuantityControl } from './QuantityControl';
import { SmartImage } from './SmartImage';
import { useToast } from '../context/ToastContext';
import { dishUrl, shareLink } from '../lib/share';
import styles from './ProductDetailModal.module.css';

export function ProductDetailModal({ product, onClose }: { product: Product; onClose: () => void }) {
  const { t, language, pick, pickList } = useLanguage();
  const { addItem } = useCart();
  const { toast } = useToast();
  const { data: settings } = useSettings();
  const { data: fetched } = useProduct(product.slug);
  const current = fetched || product;
  const [quantity, setQuantity] = useState(1);
  const [note, setNote] = useState('');
  const groups: ProductOptionGroup[] = useMemo(() => current.option_groups ?? [], [current.option_groups]);
  // Required single-choice groups (like size) start on their first available option.
  const defaultSelection = useMemo(() => groups.flatMap((group) => (group.min_select === 1 && group.max_select === 1 ? group.options.filter((option) => option.is_available).slice(0, 1).map((option) => option.id) : [])), [groups]);
  const [selected, setSelected] = useState<number[]>(defaultSelection);
  const [showErrors, setShowErrors] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useDialog(ref, true, onClose);

  useEffect(() => { setQuantity(1); setNote(''); setShowErrors(false); setSelected([]); }, [product.id]);
  // When fresher product data arrives, keep the customer's picks that still exist and only
  // fill defaults for required single-choice groups that have nothing selected yet.
  useEffect(() => {
    setSelected((currentIds) => {
      const kept = currentIds.filter((id) => groups.some((group) => group.options.some((option) => option.id === id && option.is_available)));
      const fill = defaultSelection.filter((id) => {
        const group = groups.find((g) => g.options.some((option) => option.id === id));
        return group && !group.options.some((option) => kept.includes(option.id));
      });
      return [...kept, ...fill];
    });
  }, [groups, defaultSelection]);

  const errors = optionSelectionErrors(groups, selected, language);
  const chosen: SelectedOption[] = groups.flatMap((group) => group.options.filter((option) => selected.includes(option.id)).map((option) => ({ id: option.id, group_id: group.id, group: group.name, group_en: group.name_en, name: option.name, name_en: option.name_en, price_delta: option.price_delta })));
  const lineTotal = (Number(current.price) + optionsTotal(chosen)) * quantity;
  const toggle = (group: ProductOptionGroup, optionId: number) => {
    setSelected((currentIds) => {
      const groupIds = group.options.map((option) => option.id);
      if (group.max_select === 1) return [...currentIds.filter((id) => !groupIds.includes(id)), optionId];
      if (currentIds.includes(optionId)) return currentIds.filter((id) => id !== optionId);
      const inGroup = currentIds.filter((id) => groupIds.includes(id)).length;
      return inGroup >= group.max_select ? currentIds : [...currentIds, optionId];
    });
  };
  const share = async () => {
    const result = await shareLink({
      title: pick(current, 'name'),
      text: t('shareDishText', { dish: pick(current, 'name'), restaurant: pick(settings, 'name') }),
      url: dishUrl(current.slug),
    });
    if (result === 'copied') toast(t('dishLinkCopied'));
    else if (result === 'failed') toast(t('linkCopyFailed'), 'error');
  };
  const add = () => {
    if (Object.keys(errors).length) {
      setShowErrors(true);
      ref.current?.querySelector(`[data-group="${Object.keys(errors)[0]}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }
    addItem(current, quantity, note.trim() || undefined, chosen);
    onClose();
  };

  return (
    <div className={styles.overlay} onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <div className={styles.modal} ref={ref} role="dialog" aria-modal="true" aria-labelledby="product-dialog-title">
        <button type="button" className={styles.close} data-autofocus onClick={onClose} aria-label={t('close')}><X size={22} /></button>
        <div className={styles.visual}>
          <SmartImage src={current.image} alt={pick(current, 'name')} loading="eager" />
          <div className={styles.visualBadges}>
            {current.is_popular && <span><Flame size={14} />{t('popular')}</span>}
            {current.old_price && <span className={styles.offerBadge}>{t('special')}</span>}
          </div>
          <div className={styles.visualShade} />
        </div>
        <div className={styles.content}>
          <div className={styles.titleRow}>
            <div>
              <span className={styles.category}>{pick(current, 'category_name')}</span>
              <h2 id="product-dialog-title">{pick(current, 'name')}</h2>
            </div>
            <button type="button" className={styles.share} onClick={share} aria-label={t('shareDish', { dish: pick(current, 'name') })}><Share2 size={18} /></button>
          </div>
          <div className={styles.meta}>
            <span><Clock3 size={16} />{current.preparation_minutes} {t('minutes')}</span>
            {current.calories != null && <span><Leaf size={16} />{current.calories} {t('calories')}</span>}
          </div>
          <p className={styles.description}>{pick(current, 'long_description') || pick(current, 'description')}</p>
          {pickList(current, 'tags').length > 0 && <div className={styles.tags}>{pickList(current, 'tags').map((tag) => <span key={tag}>{tag}</span>)}</div>}
          <div className={styles.priceRow}>
            <div className={styles.prices}><span className="price">{formatPrice(current.price, settings.currency)}</span>{current.old_price && <span className="oldPrice">{formatPrice(current.old_price, settings.currency)}</span>}</div>
            {current.old_price && <span className="chip chipOlive">{t('saved')} {formatPrice(Number(current.old_price) - Number(current.price), settings.currency)}</span>}
          </div>
          {groups.map((group) => {
            const single = group.max_select === 1;
            const count = group.options.filter((option) => selected.includes(option.id)).length;
            return (
              <fieldset key={group.id} className={cx(styles.optionGroup, showErrors && errors[group.id] && styles.optionGroupError)} data-group={group.id}>
                <legend>
                  <strong>{pick(group, 'name')}</strong>
                  <span className={group.min_select > 0 ? styles.requiredTag : styles.optionalTag}>
                    {group.min_select > 0 ? t('requiredChoice') : t('optionalChoice')}{!single && ` · ${t('pickUpTo')} ${group.max_select}`}
                  </span>
                </legend>
                {showErrors && errors[group.id] && <p className={styles.optionError} role="alert">{errors[group.id]}</p>}
                <div className={styles.optionList}>
                  {group.options.map((option) => {
                    const checked = selected.includes(option.id);
                    const blocked = !option.is_available || (!single && !checked && count >= group.max_select);
                    return (
                      <label key={option.id} className={cx(styles.option, checked && styles.optionChecked, !option.is_available && styles.optionOff)}>
                        <input type={single ? 'radio' : 'checkbox'} name={`group-${group.id}`} checked={checked} disabled={blocked} onChange={() => toggle(group, option.id)} />
                        <span className={single ? styles.radioMark : styles.checkMark}>{checked && <Check size={12} strokeWidth={3} />}</span>
                        <span className={styles.optionName}>{pick(option, 'name')}{!option.is_available && <small> — {t('unavailable')}</small>}</span>
                        {Number(option.price_delta) > 0 && <span className={styles.optionPrice}>+{formatPrice(option.price_delta, settings.currency)}</span>}
                      </label>
                    );
                  })}
                </div>
              </fieldset>
            );
          })}
          <div className={styles.noteField}>
            <label htmlFor="product-note">{t('localNote')} <small>({t('optionalLower')})</small></label>
            <textarea id="product-note" value={note} onChange={(event) => setNote(event.target.value)} maxLength={160} placeholder={t('notesPlaceholder')} />
            <p><Info size={14} />{t('localNoteHint')}</p>
          </div>
          <div className={styles.addRow}>
            <QuantityControl value={quantity} onChange={setQuantity} />
            <button type="button" className={`btn btnPrimary ${styles.addButton}`} onClick={add} disabled={!current.is_available}><Plus size={18} />{current.is_available ? <><span>{t('addOrUpdate')}</span><b>{formatPrice(lineTotal, settings.currency)}</b></> : t('unavailable')}</button>
          </div>
          {!current.is_available && <p className={styles.unavailable}>{t('outOfStock')}</p>}
        </div>
      </div>
    </div>
  );
}
