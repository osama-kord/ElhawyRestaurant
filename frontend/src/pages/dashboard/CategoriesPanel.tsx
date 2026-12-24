import { useRef, useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowDown, ArrowUp, ImagePlus, Plus, Trash2 } from 'lucide-react';
import { api, fieldErrors } from '../../lib/api';
import { errorMessage } from '../../hooks/useApi';
import { useToast } from '../../context/ToastContext';
import type { ManageCategory, ManageCategoryInput } from '../../types';
import { Switch } from './Switch';
import styles from './Dashboard.module.css';
import menu from './MenuEditor.module.css';

const KEY = ['manage', 'categories'] as const;

function CategoryRow({ category, index, total, onMove }: { category: ManageCategory; index: number; total: number; onMove: (by: number) => void }) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [name, setName] = useState(category.name);
  const [description, setDescription] = useState(category.description);
  const [nameEn, setNameEn] = useState(category.name_en ?? '');
  const [descriptionEn, setDescriptionEn] = useState(category.description_en ?? '');
  const file = useRef<HTMLInputElement>(null);
  const refresh = () => { queryClient.invalidateQueries({ queryKey: ['manage'] }); queryClient.invalidateQueries({ queryKey: ['categories'] }); };
  const changed = name.trim() !== category.name || description.trim() !== category.description
    || nameEn.trim() !== (category.name_en ?? '') || descriptionEn.trim() !== (category.description_en ?? '');

  const update = useMutation({
    mutationFn: (input: ManageCategoryInput) => api.manageUpdateCategory(category.id, input),
    onSuccess: (saved) => { toast(`تم حفظ قسم «${saved.name}».`); refresh(); },
    onError: (error) => toast(errorMessage(error), 'error'),
  });
  const upload = useMutation({
    mutationFn: (image: File) => api.manageCategoryImage(category.id, image),
    onSuccess: () => { toast('صورة القسم اترفعت.'); refresh(); },
    onError: (error) => toast(errorMessage(error), 'error'),
  });
  const remove = useMutation({
    mutationFn: () => api.manageDeleteCategory(category.id),
    onSuccess: () => { toast(`قسم «${category.name}» اتمسح.`); refresh(); },
    onError: (error) => toast(errorMessage(error), 'error'),
  });

  return (
    <li className={`${menu.categoryRow} ${category.is_active ? '' : menu.dishHidden}`} data-testid="category-row">
      <button type="button" className={menu.thumb} onClick={() => file.current?.click()} aria-label={`صورة قسم ${category.name}`} disabled={upload.isPending}>
        {category.image ? <img src={category.image} alt="" /> : <ImagePlus size={18} />}
      </button>
      <input ref={file} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={(e) => { const picked = e.target.files?.[0]; if (picked) upload.mutate(picked); e.target.value = ''; }} />
      <div className={menu.categoryFields}>
        <input className={styles.input} value={name} onChange={(e) => setName(e.target.value)} aria-label={`اسم قسم ${category.name}`} maxLength={80} />
        <input className={styles.input} value={description} onChange={(e) => setDescription(e.target.value)} aria-label={`وصف قسم ${category.name}`} placeholder="وصف قصير (اختياري)" maxLength={255} />
        <small className={menu.dishMeta}>{category.product_count} صنف</small>
        <input className={styles.input} dir="ltr" value={nameEn} onChange={(e) => setNameEn(e.target.value)} aria-label={`اسم قسم ${category.name} بالإنجليزي`} placeholder="English name" maxLength={120} />
        <input className={styles.input} dir="ltr" value={descriptionEn} onChange={(e) => setDescriptionEn(e.target.value)} aria-label={`وصف قسم ${category.name} بالإنجليزي`} placeholder="English description (optional)" maxLength={255} />
      </div>
      <div className={menu.categoryTools}>
        {changed && <button type="button" className={styles.priceSaveBtn} disabled={!name.trim() || update.isPending} onClick={() => update.mutate({ name: name.trim(), description: description.trim(), name_en: nameEn.trim(), description_en: descriptionEn.trim() })}>حفظ</button>}
        <Switch checked={category.is_active} onChange={(value) => update.mutate({ is_active: value })} label={`إظهار قسم ${category.name}`} disabled={update.isPending} />
        <button type="button" className={menu.iconBtn} onClick={() => onMove(-1)} disabled={index === 0} aria-label={`طلّع ${category.name} لفوق`}><ArrowUp size={15} /></button>
        <button type="button" className={menu.iconBtn} onClick={() => onMove(1)} disabled={index === total - 1} aria-label={`نزّل ${category.name} لتحت`}><ArrowDown size={15} /></button>
        <button type="button" className={menu.iconDanger} disabled={remove.isPending}
          onClick={() => {
            if (category.product_count) { toast('القسم ده فيه أصناف. انقلها لقسم تاني أو اخفي القسم بدل ما تمسحه.', 'error'); return; }
            if (window.confirm(`تمسح قسم «${category.name}»؟`)) remove.mutate();
          }}
          aria-label={`حذف قسم ${category.name}`}><Trash2 size={15} /></button>
      </div>
    </li>
  );
}

export function CategoriesPanel() {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: KEY, queryFn: api.manageCategories, retry: 1 });
  const [name, setName] = useState('');
  const [error, setError] = useState('');

  const create = useMutation({
    mutationFn: (input: ManageCategoryInput) => api.manageCreateCategory(input),
    onSuccess: (saved) => { toast(`قسم «${saved.name}» اتضاف.`); setName(''); queryClient.invalidateQueries({ queryKey: ['manage'] }); queryClient.invalidateQueries({ queryKey: ['categories'] }); },
    onError: (err) => { setError(fieldErrors(err).name || errorMessage(err)); },
  });
  const reorder = useMutation({
    mutationFn: async (list: ManageCategory[]) => {
      await Promise.all(list.map((category, order) => (category.order === order ? null : api.manageUpdateCategory(category.id, { order }))));
    },
    onMutate: (list) => queryClient.setQueryData(KEY, list.map((category, order) => ({ ...category, order }))),
    onError: (err) => toast(errorMessage(err), 'error'),
    onSettled: () => { queryClient.invalidateQueries({ queryKey: ['manage'] }); queryClient.invalidateQueries({ queryKey: ['categories'] }); },
  });

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!name.trim()) { setError('اكتب اسم القسم.'); return; }
    create.mutate({ name: name.trim() });
  };

  const list = query.data ?? [];
  const move = (index: number, by: number) => {
    const copy = [...list];
    const target = index + by;
    if (target < 0 || target >= copy.length) return;
    [copy[index], copy[target]] = [copy[target], copy[index]];
    reorder.mutate(copy);
  };

  return (
    <div>
      <form className={menu.addCategory} onSubmit={submit} noValidate>
        <input className={styles.input} value={name} onChange={(e) => { setName(e.target.value); setError(''); }} placeholder="اسم القسم الجديد: الحلويات" aria-label="اسم القسم الجديد" maxLength={80} />
        <button type="submit" className={styles.saveBtn} disabled={create.isPending}><Plus size={16} /><span>إضافة قسم</span></button>
        {error && <small className={styles.fieldErr} role="alert">{error}</small>}
      </form>
      <p className={menu.note}>الترتيب هنا هو ترتيب الأقسام في المنيو عند العميل. القسم المخفي بيختفي هو وأصنافه.</p>
      {query.isPending ? (
        <p className={styles.loading} role="status">جارٍ تحميل الأقسام…</p>
      ) : query.isError ? (
        <p className={styles.errorBox} role="alert">{errorMessage(query.error)}</p>
      ) : (
        <ul className={menu.categoryList}>
          {list.map((category, index) => (
            <CategoryRow key={`${category.id}-${category.name}-${category.description}-${category.name_en ?? ''}-${category.description_en ?? ''}`} category={category} index={index} total={list.length} onMove={(by) => move(index, by)} />
          ))}
        </ul>
      )}
    </div>
  );
}
