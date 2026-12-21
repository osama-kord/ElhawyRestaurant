import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { FolderOpen, Pencil, Plus, Search, UtensilsCrossed } from 'lucide-react';
import { api } from '../../lib/api';
import { errorMessage } from '../../hooks/useApi';
import { useToast } from '../../context/ToastContext';
import { useAuth } from '../../context/AuthContext';
import { formatPrice } from '../../lib/utils';
import type { ManageProduct } from '../../types';
import { Switch } from './Switch';
import { ProductEditor } from './ProductEditor';
import { CategoriesPanel } from './CategoriesPanel';
import { isManager } from './roles';
import styles from './Dashboard.module.css';
import menu from './MenuEditor.module.css';

const PRODUCTS_KEY = ['manage', 'products'] as const;
export const CATEGORIES_KEY = ['manage', 'categories'] as const;

export function DashboardMenuPage() {
  const { toast } = useToast();
  const { user } = useAuth();
  const manager = isManager(user);
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<'dishes' | 'categories'>('dishes');
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<number | 'all'>('all');
  const [editing, setEditing] = useState<ManageProduct | 'new' | null>(null);

  const products = useQuery({ queryKey: PRODUCTS_KEY, queryFn: api.manageProducts, retry: 1 });
  const categories = useQuery({ queryKey: CATEGORIES_KEY, queryFn: api.manageCategories, retry: 1 });

  const availability = useMutation({
    mutationFn: ({ id, value }: { id: number; value: boolean }) => api.manageProductPatch(id, { is_available: value }),
    onMutate: ({ id, value }) => {
      queryClient.setQueryData<ManageProduct[]>(PRODUCTS_KEY, (list) => list?.map((item) => (item.id === id ? { ...item, is_available: value } : item)));
    },
    onSuccess: (updated) => toast(updated.is_available ? `«${updated.name}» رجع متاح.` : `«${updated.name}» اتعلّم «خلص».`),
    onError: (error) => toast(errorMessage(error), 'error'),
    onSettled: () => queryClient.invalidateQueries({ queryKey: PRODUCTS_KEY }),
  });

  const groups = useMemo(() => {
    const needle = search.trim().toLowerCase();
    const visible = (products.data ?? []).filter((product) =>
      (categoryFilter === 'all' || product.category === categoryFilter)
      && (!needle || product.name.toLowerCase().includes(needle) || product.tags.some((tag) => tag.toLowerCase().includes(needle))));
    const byCategory = new Map<number, { name: string; items: ManageProduct[] }>();
    for (const product of visible) {
      const entry = byCategory.get(product.category) ?? { name: product.category_name, items: [] };
      entry.items.push(product);
      byCategory.set(product.category, entry);
    }
    const order = new Map((categories.data ?? []).map((category, index) => [category.id, index]));
    return [...byCategory.entries()].sort(([a], [b]) => (order.get(a) ?? 999) - (order.get(b) ?? 999));
  }, [products.data, categories.data, search, categoryFilter]);

  const soldOut = products.data?.filter((product) => product.is_active && !product.is_available).length ?? 0;

  return (
    <section>
      <div className={styles.pageHead}>
        <div>
          <h1 className={styles.pageTitle}>المنيو</h1>
          <p className={styles.pageSub}>
            {products.data?.length ?? 0} صنف{soldOut ? ` · ${soldOut} خلصانين النهارده` : ''}
            {manager ? ' — اضغط على أي صنف عشان تعدّله.' : ' — اقفل الصنف اللي خلص من الزرار.'}
          </p>
        </div>
        {manager && tab === 'dishes' && (
          <button type="button" className={styles.saveBtn} onClick={() => setEditing('new')} disabled={!categories.data?.length}>
            <Plus size={17} /><span>صنف جديد</span>
          </button>
        )}
      </div>

      {manager && (
        <div className={styles.tabs} role="tablist" aria-label="أجزاء المنيو" style={{ marginBottom: '1rem' }}>
          <button type="button" role="tab" aria-selected={tab === 'dishes'} className={`${styles.tab} ${tab === 'dishes' ? styles.tabActive : ''}`} onClick={() => setTab('dishes')}>
            <UtensilsCrossed size={14} /> الأصناف
          </button>
          <button type="button" role="tab" aria-selected={tab === 'categories'} className={`${styles.tab} ${tab === 'categories' ? styles.tabActive : ''}`} onClick={() => setTab('categories')}>
            <FolderOpen size={14} /> الأقسام
          </button>
        </div>
      )}

      {tab === 'categories' && manager ? (
        <CategoriesPanel />
      ) : (
        <>
          <div className={styles.toolbar}>
            <label className={menu.searchBox}>
              <Search size={16} />
              <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="دوّر على صنف…" aria-label="بحث في الأصناف" />
            </label>
            <select className={menu.filter} value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value === 'all' ? 'all' : Number(e.target.value))} aria-label="القسم">
              <option value="all">كل الأقسام</option>
              {categories.data?.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}
            </select>
          </div>

          {products.isPending ? (
            <p className={styles.loading} role="status">جارٍ تحميل الأصناف…</p>
          ) : products.isError ? (
            <p className={styles.errorBox} role="alert">{errorMessage(products.error)}</p>
          ) : !groups.length ? (
            <p className={styles.empty}>{products.data?.length ? 'مفيش أصناف بالاسم ده.' : 'المنيو فاضي. ابدأ بإضافة أول صنف.'}</p>
          ) : (
            groups.map(([categoryId, group]) => (
              <section key={categoryId} className={menu.categoryBlock} aria-label={group.name}>
                <h2 className={menu.categoryTitle}>{group.name} <span>{group.items.length}</span></h2>
                <ul className={menu.dishList}>
                  {group.items.map((product) => {
                    const choices = product.option_groups?.reduce((sum, g) => sum + g.options.length, 0) ?? 0;
                    return (
                      <li key={product.id} className={`${menu.dish} ${product.is_active ? '' : menu.dishHidden}`} data-testid="dish-row">
                        <button type="button" className={menu.dishMain} onClick={() => manager && setEditing(product)} disabled={!manager} aria-label={manager ? `تعديل ${product.name}` : undefined}>
                          <span className={menu.thumb}>{product.image ? <img src={product.image} alt="" loading="lazy" /> : <UtensilsCrossed size={18} />}</span>
                          <span className={menu.dishText}>
                            <strong>{product.name}</strong>
                            <span className={menu.dishMeta}>
                              <b>{formatPrice(product.price)}</b>
                              {product.old_price && <s>{formatPrice(product.old_price)}</s>}
                              {choices > 0 && <span>{choices} اختيار</span>}
                              {!product.is_active && <span className={menu.pillMuted}>مخفي</span>}
                              {product.is_featured && <span className={menu.pill}>مميز</span>}
                            </span>
                          </span>
                          {manager && <Pencil size={15} className={menu.editIcon} aria-hidden="true" />}
                        </button>
                        <span className={menu.availability}>
                          <Switch checked={product.is_available} onChange={(value) => availability.mutate({ id: product.id, value })} label={`${product.name} متاح`} />
                          <small>{product.is_available ? 'متاح' : 'خلص'}</small>
                        </span>
                      </li>
                    );
                  })}
                </ul>
              </section>
            ))
          )}
        </>
      )}

      {editing && categories.data && (
        <ProductEditor
          product={editing === 'new' ? null : editing}
          categories={categories.data}
          defaultCategory={categoryFilter === 'all' ? undefined : categoryFilter}
          onClose={() => setEditing(null)}
        />
      )}
    </section>
  );
}
