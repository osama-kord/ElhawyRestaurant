import { useEffect, useId, useMemo, useRef, useState, type FormEvent } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ArrowDown, ArrowUp, ImagePlus, Plus, Trash2, X } from 'lucide-react';
import { api, fieldErrors, firstFieldMessage, ApiError } from '../../lib/api';
import { errorMessage } from '../../hooks/useApi';
import { useToast } from '../../context/ToastContext';
import type { ManageCategory, ManageProduct, ManageProductInput, MenuOptionGroupInput } from '../../types';
import { Switch } from './Switch';
import styles from './MenuEditor.module.css';

type Rule = 'one' | 'optional-one' | 'many';
interface OptionDraft { key: string; id?: number; name: string; name_en: string; price_delta: string; is_available: boolean }
interface GroupDraft { key: string; id?: number; name: string; name_en: string; rule: Rule; min: string; max: string; options: OptionDraft[] }
interface Draft {
  category: string; name: string; name_en: string; slug: string; description: string; description_en: string;
  long_description: string; long_description_en: string;
  price: string; old_price: string; preparation_minutes: string; calories: string; tags: string; tags_en: string;
  is_active: boolean; is_available: boolean; is_featured: boolean; is_popular: boolean;
  groups: GroupDraft[];
}

let keySeed = 0;
const newKey = () => `k${(keySeed += 1)}`;
const blankOption = (): OptionDraft => ({ key: newKey(), name: '', name_en: '', price_delta: '0', is_available: true });

export const RULE_LABELS: Record<Rule, string> = {
  one: 'لازم يختار واحد (زي الحجم)',
  'optional-one': 'اختياري: واحد بس',
  many: 'اختياري: أكتر من واحد (زي الإضافات)',
};

const ruleOf = (min: number, max: number): Rule => (min === 1 && max === 1 ? 'one' : min === 0 && max === 1 ? 'optional-one' : 'many');

const toDraft = (product: ManageProduct | null, fallbackCategory?: number): Draft => ({
  category: String(product?.category ?? fallbackCategory ?? ''),
  name: product?.name ?? '',
  name_en: product?.name_en ?? '',
  slug: product?.slug ?? '',
  description: product?.description ?? '',
  description_en: product?.description_en ?? '',
  long_description: product?.long_description ?? '',
  long_description_en: product?.long_description_en ?? '',
  price: product ? String(Number(product.price)) : '',
  old_price: product?.old_price != null ? String(Number(product.old_price)) : '',
  preparation_minutes: String(product?.preparation_minutes ?? 20),
  calories: product?.calories != null ? String(product.calories) : '',
  tags: (product?.tags ?? []).join('، '),
  tags_en: (product?.tags_en ?? []).join(', '),
  is_active: product?.is_active ?? true,
  is_available: product?.is_available ?? true,
  is_featured: product?.is_featured ?? false,
  is_popular: product?.is_popular ?? false,
  groups: (product?.option_groups ?? []).map((group) => ({
    key: newKey(), id: group.id, name: group.name, name_en: group.name_en ?? '', rule: ruleOf(group.min_select, group.max_select),
    min: String(group.min_select), max: String(group.max_select),
    options: group.options.map((option) => ({ key: newKey(), id: option.id, name: option.name, name_en: option.name_en ?? '', price_delta: String(Number(option.price_delta)), is_available: option.is_available })),
  })),
});

/** The dashboard form → the API body. Blank option rows are dropped. */
export const draftToInput = (draft: Draft): ManageProductInput => ({
  category: Number(draft.category),
  name: draft.name.trim(),
  name_en: draft.name_en.trim(),
  slug: draft.slug.trim(),
  description: draft.description.trim(),
  description_en: draft.description_en.trim(),
  long_description: draft.long_description.trim(),
  long_description_en: draft.long_description_en.trim(),
  price: draft.price,
  old_price: draft.old_price.trim() ? draft.old_price : null,
  preparation_minutes: Math.max(0, Math.round(Number(draft.preparation_minutes) || 0)),
  calories: draft.calories.trim() ? Math.round(Number(draft.calories)) : null,
  tags: draft.tags.split(/[،,]/).map((tag) => tag.trim()).filter(Boolean),
  tags_en: draft.tags_en.split(/[،,]/).map((tag) => tag.trim()).filter(Boolean),
  is_active: draft.is_active,
  is_available: draft.is_available,
  is_featured: draft.is_featured,
  is_popular: draft.is_popular,
  option_groups: draft.groups.map((group): MenuOptionGroupInput => {
    const options = group.options.filter((option) => option.name.trim()).map((option) => ({
      ...(option.id ? { id: option.id } : {}), name: option.name.trim(), name_en: option.name_en.trim(), price_delta: option.price_delta || '0', is_available: option.is_available,
    }));
    const [min, max] = group.rule === 'one' ? [1, 1] : group.rule === 'optional-one' ? [0, 1]
      : [Math.max(0, Number(group.min) || 0), Math.max(1, Number(group.max) || options.length || 1)];
    return { ...(group.id ? { id: group.id } : {}), name: group.name.trim(), name_en: group.name_en.trim(), min_select: min, max_select: max, options };
  }),
});

const move = <T,>(list: T[], index: number, by: number) => {
  const target = index + by;
  if (target < 0 || target >= list.length) return list;
  const copy = [...list];
  [copy[index], copy[target]] = [copy[target], copy[index]];
  return copy;
};

interface Props {
  product: ManageProduct | null;
  categories: ManageCategory[];
  defaultCategory?: number;
  onClose: () => void;
}

export function ProductEditor({ product, categories, defaultCategory, onClose }: Props) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const formId = useId();
  const [draft, setDraft] = useState(() => toDraft(product, defaultCategory ?? categories[0]?.id));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [image, setImage] = useState<string | null>(product?.image ?? null);
  const [pendingFile, setPendingFile] = useState<File | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const dialog = useRef<HTMLDivElement>(null);
  const isNew = !product;

  useEffect(() => {
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    dialog.current?.querySelector<HTMLElement>('input, select, textarea')?.focus();
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => { document.body.style.overflow = previous; window.removeEventListener('keydown', onKey); };
  }, [onClose]);

  const preview = useMemo(() => (pendingFile ? URL.createObjectURL(pendingFile) : null), [pendingFile]);
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ['manage'] });
    queryClient.invalidateQueries({ queryKey: ['products'] });
    queryClient.invalidateQueries({ queryKey: ['product'] });
    queryClient.invalidateQueries({ queryKey: ['categories'] });
  };

  const set = <K extends keyof Draft>(field: K, value: Draft[K]) => {
    setDraft((current) => ({ ...current, [field]: value }));
    setErrors((current) => ({ ...current, [field]: '' }));
  };
  const setGroup = (key: string, patch: Partial<GroupDraft>) =>
    setDraft((current) => ({ ...current, groups: current.groups.map((group) => (group.key === key ? { ...group, ...patch } : group)) }));
  const setOption = (groupKey: string, optionKey: string, patch: Partial<OptionDraft>) =>
    setDraft((current) => ({
      ...current,
      groups: current.groups.map((group) => (group.key !== groupKey ? group : {
        ...group, options: group.options.map((option) => (option.key === optionKey ? { ...option, ...patch } : option)),
      })),
    }));

  const save = useMutation({
    mutationFn: async (input: ManageProductInput) => {
      const saved = isNew ? await api.manageCreateProduct(input) : await api.manageUpdateProduct(product.id, input);
      if (pendingFile) {
        try { return await api.manageProductImage(saved.id, pendingFile); } catch (error) {
          toast(`الصنف اتحفظ، بس الصورة ما اترفعتش: ${errorMessage(error)}`, 'error');
        }
      }
      return saved;
    },
    onSuccess: (saved) => { toast(isNew ? `«${saved.name}» اتضاف للمنيو.` : `تم حفظ «${saved.name}».`); refresh(); onClose(); },
    onError: (error) => {
      const found = fieldErrors(error);
      if (error instanceof ApiError && error.details && typeof error.details === 'object' && 'option_groups' in (error.details as object)) {
        found.option_groups = firstFieldMessage((error.details as Record<string, unknown>).option_groups);
      }
      setErrors(found);
      toast(errorMessage(error), 'error');
    },
  });

  const upload = useMutation({
    mutationFn: (file: File) => api.manageProductImage(product!.id, file),
    onSuccess: (saved) => { setImage(saved.image); toast('الصورة اترفعت.'); refresh(); },
    onError: (error) => toast(errorMessage(error), 'error'),
  });
  const dropImage = useMutation({
    mutationFn: () => api.manageDeleteProductImage(product!.id),
    onSuccess: () => { setImage(null); toast('الصورة اتشالت.'); refresh(); },
    onError: (error) => toast(errorMessage(error), 'error'),
  });
  const remove = useMutation({
    mutationFn: () => api.manageDeleteProduct(product!.id),
    onSuccess: () => { toast(`«${product!.name}» اتشال من المنيو.`); refresh(); onClose(); },
    onError: (error) => toast(errorMessage(error), 'error'),
  });

  const pickFile = (file: File | undefined) => {
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) { toast('الصورة أكبر من 10 ميجا.', 'error'); return; }
    if (isNew) setPendingFile(file); else upload.mutate(file);
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const local: Record<string, string> = {};
    if (!draft.name.trim()) local.name = 'اكتب اسم الصنف.';
    if (!(Number(draft.price) > 0)) local.price = 'السعر لازم يكون أكبر من صفر.';
    if (!draft.category) local.category = 'اختار القسم.';
    if (draft.old_price.trim() && Number(draft.old_price) < Number(draft.price)) local.old_price = 'السعر قبل الخصم لازم يكون أعلى من السعر الحالي.';
    const badGroup = draft.groups.find((group) => !group.name.trim() || !group.options.some((option) => option.name.trim()));
    if (badGroup) local.option_groups = 'كل مجموعة اختيارات محتاجة اسم واختيار واحد على الأقل.';
    if (Object.keys(local).length) { setErrors(local); return; }
    save.mutate(draftToInput(draft));
  };

  const err = (name: string) => errors[name] && <small className={styles.err} role="alert">{errors[name]}</small>;
  const shownImage = preview || image;
  const busy = save.isPending || remove.isPending;

  return (
    <div className={styles.overlay} onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <div className={styles.dialog} role="dialog" aria-modal="true" aria-labelledby={`${formId}-title`} ref={dialog} dir="rtl">
        <header className={styles.head}>
          <h2 id={`${formId}-title`}>{isNew ? 'صنف جديد' : `تعديل «${product.name}»`}</h2>
          <button type="button" className={styles.iconBtn} onClick={onClose} aria-label="إغلاق"><X size={18} /></button>
        </header>

        <form id={formId} className={styles.body} onSubmit={submit} noValidate>
          <section className={styles.photoRow}>
            <div className={styles.photo}>
              {shownImage ? <img src={shownImage} alt="" /> : <span>مفيش صورة</span>}
            </div>
            <div className={styles.photoActions}>
              <input ref={fileInput} type="file" accept="image/jpeg,image/png,image/webp" hidden aria-label="صورة الصنف" onChange={(event) => { pickFile(event.target.files?.[0]); event.target.value = ''; }} />
              <button type="button" className={styles.ghostBtn} onClick={() => fileInput.current?.click()} disabled={upload.isPending}>
                <ImagePlus size={16} /><span>{upload.isPending ? 'جارٍ الرفع…' : shownImage ? 'تغيير الصورة' : 'رفع صورة'}</span>
              </button>
              {shownImage && (
                <button type="button" className={styles.linkDanger} disabled={dropImage.isPending} onClick={() => (isNew ? setPendingFile(null) : dropImage.mutate())}>شيل الصورة</button>
              )}
              <small className={styles.hint}>صورة من الموبايل تنفع. هنصغرها لوحدنا (JPG أو PNG أو WEBP لحد 10 ميجا).</small>
            </div>
          </section>

          <div className={styles.grid}>
            <label className={styles.field}>
              <span>اسم الصنف *</span>
              <input className={styles.input} value={draft.name} onChange={(e) => set('name', e.target.value)} maxLength={120} required />
              {err('name')}
            </label>
            <label className={styles.field}>
              <span>الاسم بالإنجليزي</span>
              <input className={styles.input} dir="ltr" value={draft.name_en} onChange={(e) => set('name_en', e.target.value)} maxLength={120} placeholder="Elhawy Kebab" />
              {err('name_en')}
            </label>
            <label className={styles.field}>
              <span>القسم *</span>
              <select className={styles.input} value={draft.category} onChange={(e) => set('category', e.target.value)} required>
                {!draft.category && <option value="">اختار…</option>}
                {categories.map((category) => <option key={category.id} value={category.id}>{category.name}{category.is_active ? '' : ' (مخفي)'}</option>)}
              </select>
              {err('category')}
            </label>
            <label className={styles.field}>
              <span>السعر (ج.م) *</span>
              <input className={styles.input} type="number" min="0.01" step="0.01" inputMode="decimal" value={draft.price} onChange={(e) => set('price', e.target.value)} required />
              {err('price')}
            </label>
            <label className={styles.field}>
              <span>السعر قبل الخصم</span>
              <input className={styles.input} type="number" min="0" step="0.01" inputMode="decimal" value={draft.old_price} onChange={(e) => set('old_price', e.target.value)} placeholder="سيبه فاضي لو مفيش عرض" />
              {err('old_price')}
            </label>
            <label className={`${styles.field} ${styles.wide}`}>
              <span>وصف قصير (بيظهر في كارت الصنف)</span>
              <input className={styles.input} value={draft.description} onChange={(e) => set('description', e.target.value)} maxLength={255} placeholder="مثال: كباب ضاني على الفحم مع عيش وسلطة" />
              {err('description')}
            </label>
            <label className={`${styles.field} ${styles.wide}`}>
              <span>الوصف القصير بالإنجليزي</span>
              <input className={styles.input} dir="ltr" value={draft.description_en} onChange={(e) => set('description_en', e.target.value)} maxLength={255} placeholder="Charcoal-grilled lamb kebab with bread and salad" />
              {err('description_en')}
            </label>
            <label className={`${styles.field} ${styles.wide}`}>
              <span>تفاصيل أكتر (بتظهر لما العميل يفتح الصنف)</span>
              <textarea className={styles.input} rows={3} value={draft.long_description} onChange={(e) => set('long_description', e.target.value)} />
            </label>
            <label className={`${styles.field} ${styles.wide}`}>
              <span>التفاصيل بالإنجليزي</span>
              <textarea className={styles.input} dir="ltr" rows={3} value={draft.long_description_en} onChange={(e) => set('long_description_en', e.target.value)} />
            </label>
            <label className={styles.field}>
              <span>وقت التحضير (دقيقة)</span>
              <input className={styles.input} type="number" min="0" max="240" inputMode="numeric" value={draft.preparation_minutes} onChange={(e) => set('preparation_minutes', e.target.value)} />
              {err('preparation_minutes')}
            </label>
            <label className={styles.field}>
              <span>السعرات (اختياري)</span>
              <input className={styles.input} type="number" min="0" inputMode="numeric" value={draft.calories} onChange={(e) => set('calories', e.target.value)} />
            </label>
            <label className={`${styles.field} ${styles.wide}`}>
              <span>كلمات للبحث (افصل بفاصلة)</span>
              <input className={styles.input} value={draft.tags} onChange={(e) => set('tags', e.target.value)} placeholder="مشويات، حار، عائلي" />
              {err('tags')}
            </label>
            <label className={`${styles.field} ${styles.wide}`}>
              <span>كلمات البحث بالإنجليزي</span>
              <input className={styles.input} dir="ltr" value={draft.tags_en} onChange={(e) => set('tags_en', e.target.value)} placeholder="Grills, Spicy, Family" />
              {err('tags_en')}
            </label>
            {!isNew && (
              <label className={`${styles.field} ${styles.wide}`}>
                <span>رابط الصنف</span>
                <input className={styles.input} dir="ltr" value={draft.slug} onChange={(e) => set('slug', e.target.value)} maxLength={140} />
                <small className={styles.hint}>الحروف الإنجليزي بس. لو غيرته، الروابط القديمة اللي اتبعتت مش هتفتح.</small>
                {err('slug')}
              </label>
            )}
          </div>

          <div className={styles.flags}>
            {([
              ['is_active', 'ظاهر في المنيو'],
              ['is_available', 'متاح للطلب دلوقتي'],
              ['is_featured', 'مميز في الصفحة الرئيسية'],
              ['is_popular', 'عليه علامة «الأكثر طلبًا»'],
            ] as const).map(([field, label]) => (
              <div key={field} className={styles.flag}>
                <Switch checked={draft[field]} onChange={(checked) => set(field, checked)} label={label} />
                <span>{label}</span>
              </div>
            ))}
          </div>

          <section className={styles.groups} aria-labelledby={`${formId}-groups`}>
            <div className={styles.groupsHead}>
              <div>
                <h3 id={`${formId}-groups`}>الاختيارات والإضافات</h3>
                <p className={styles.hint}>زي الحجم (ربع / نص كيلو) أو الإضافات (عيش زيادة، طحينة). الفرق في السعر بيتضاف على سعر الصنف.</p>
              </div>
              <button type="button" className={styles.ghostBtn} disabled={draft.groups.length >= 10}
                onClick={() => setDraft((current) => ({ ...current, groups: [...current.groups, { key: newKey(), name: '', name_en: '', rule: 'one', min: '1', max: '1', options: [blankOption(), blankOption()] }] }))}>
                <Plus size={16} /><span>مجموعة جديدة</span>
              </button>
            </div>
            {err('option_groups')}
            {draft.groups.map((group, groupIndex) => (
              <fieldset key={group.key} className={styles.group} aria-label={`مجموعة ${group.name || groupIndex + 1}`}>
                <div className={styles.groupTop}>
                  <input className={styles.input} value={group.name} onChange={(e) => setGroup(group.key, { name: e.target.value })} placeholder="اسم المجموعة: الحجم" aria-label={`اسم المجموعة ${groupIndex + 1}`} maxLength={80} />
                  <input className={`${styles.input} ${styles.groupEn}`} dir="ltr" value={group.name_en} onChange={(e) => setGroup(group.key, { name_en: e.target.value })} placeholder="Size" aria-label={`اسم المجموعة ${groupIndex + 1} بالإنجليزي`} maxLength={80} />
                  <select className={styles.input} value={group.rule} onChange={(e) => setGroup(group.key, { rule: e.target.value as Rule })} aria-label={`نوع الاختيار في المجموعة ${groupIndex + 1}`}>
                    {(Object.keys(RULE_LABELS) as Rule[]).map((rule) => <option key={rule} value={rule}>{RULE_LABELS[rule]}</option>)}
                  </select>
                  <div className={styles.rowTools}>
                    <button type="button" className={styles.iconBtn} onClick={() => setDraft((c) => ({ ...c, groups: move(c.groups, groupIndex, -1) }))} disabled={groupIndex === 0} aria-label="طلّع المجموعة لفوق"><ArrowUp size={15} /></button>
                    <button type="button" className={styles.iconBtn} onClick={() => setDraft((c) => ({ ...c, groups: move(c.groups, groupIndex, 1) }))} disabled={groupIndex === draft.groups.length - 1} aria-label="نزّل المجموعة لتحت"><ArrowDown size={15} /></button>
                    <button type="button" className={styles.iconDanger} onClick={() => setDraft((c) => ({ ...c, groups: c.groups.filter((g) => g.key !== group.key) }))} aria-label={`حذف مجموعة ${group.name || groupIndex + 1}`}><Trash2 size={15} /></button>
                  </div>
                </div>
                {group.rule === 'many' && (
                  <div className={styles.limits}>
                    <label>أقل عدد <input className={styles.input} type="number" min="0" inputMode="numeric" value={group.min} onChange={(e) => setGroup(group.key, { min: e.target.value })} /></label>
                    <label>أقصى عدد <input className={styles.input} type="number" min="1" inputMode="numeric" value={group.max} onChange={(e) => setGroup(group.key, { max: e.target.value })} /></label>
                  </div>
                )}
                <ul className={styles.options}>
                  {group.options.map((option, optionIndex) => (
                    <li key={option.key} className={styles.option}>
                      <input className={styles.input} value={option.name} onChange={(e) => setOption(group.key, option.key, { name: e.target.value })} placeholder={optionIndex === 0 ? 'ربع كيلو' : 'نص كيلو'} aria-label={`اسم الاختيار ${optionIndex + 1}`} maxLength={80} />
                      <input className={`${styles.input} ${styles.optionEn}`} dir="ltr" value={option.name_en} onChange={(e) => setOption(group.key, option.key, { name_en: e.target.value })} placeholder={optionIndex === 0 ? 'Quarter kilo' : 'Half kilo'} aria-label={`اسم الاختيار ${optionIndex + 1} بالإنجليزي`} maxLength={80} />
                      <label className={styles.delta}>
                        <span>+ج.م</span>
                        <input className={styles.input} type="number" min="0" step="0.5" inputMode="decimal" value={option.price_delta} onChange={(e) => setOption(group.key, option.key, { price_delta: e.target.value })} aria-label={`زيادة السعر لـ ${option.name || `الاختيار ${optionIndex + 1}`}`} />
                      </label>
                      <Switch checked={option.is_available} onChange={(checked) => setOption(group.key, option.key, { is_available: checked })} label={`${option.name || 'الاختيار'} متاح`} />
                      <button type="button" className={styles.iconDanger} onClick={() => setGroup(group.key, { options: group.options.filter((o) => o.key !== option.key) })} aria-label={`حذف ${option.name || `الاختيار ${optionIndex + 1}`}`}><Trash2 size={14} /></button>
                    </li>
                  ))}
                </ul>
                <button type="button" className={styles.addOption} onClick={() => setGroup(group.key, { options: [...group.options, blankOption()] })} disabled={group.options.length >= 30}>
                  <Plus size={14} /><span>اختيار كمان</span>
                </button>
              </fieldset>
            ))}
          </section>
        </form>

        <footer className={styles.foot}>
          {!isNew && (
            <button type="button" className={styles.linkDanger} disabled={busy}
              onClick={() => { if (window.confirm(`تشيل «${product.name}» من المنيو؟ لو اتطلب قبل كده هيتخفي بس عشان الطلبات القديمة تفضل سليمة.`)) remove.mutate(); }}>
              <Trash2 size={15} /><span>حذف الصنف</span>
            </button>
          )}
          <span className={styles.spacer} />
          <button type="button" className={styles.ghostBtn} onClick={onClose}>إلغاء</button>
          <button type="submit" form={formId} className={styles.saveBtn} disabled={busy}>{save.isPending ? 'جارٍ الحفظ…' : isNew ? 'إضافة للمنيو' : 'حفظ التعديلات'}</button>
        </footer>
      </div>
    </div>
  );
}
