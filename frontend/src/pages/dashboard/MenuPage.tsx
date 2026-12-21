import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../../lib/api';
import { errorMessage } from '../../hooks/useApi';
import { useToast } from '../../context/ToastContext';
import type { ManageProduct, ManageProductPatch } from '../../types';
import { Switch } from './Switch';
import styles from './Dashboard.module.css';

interface ProductRowProps {
  product: ManageProduct;
  onPatch: (id: number, patch: ManageProductPatch) => void;
  busy: boolean;
}

function ProductRow({ product, onPatch, busy }: ProductRowProps) {
  const [price, setPrice] = useState(String(product.price));
  const priceChanged = Number(price) !== Number(product.price);

  return (
    <tr className={product.is_active ? '' : styles.rowInactive}>
      <td>
        <div className={styles.productName}>{product.name}</div>
        <div className={styles.categoryText}>
          {product.category_name}{product.is_active ? '' : ' — مخفي من المنيو'}
        </div>
      </td>
      <td>
        <div className={styles.priceCell}>
          <input
            className={styles.priceInput}
            type="number"
            min="0.01"
            step="0.01"
            value={price}
            onChange={(event) => setPrice(event.target.value)}
            aria-label={`سعر ${product.name}`}
          />
          {priceChanged && (
            <button
              type="button"
              className={styles.priceSaveBtn}
              disabled={busy || !price || Number(price) <= 0}
              onClick={() => onPatch(product.id, { price })}
            >
              حفظ
            </button>
          )}
        </div>
      </td>
      <td>
        <Switch
          checked={product.is_available}
          onChange={(checked) => onPatch(product.id, { is_available: checked })}
          label={`إتاحة ${product.name}`}
          disabled={busy}
        />
      </td>
      <td>
        <Switch
          checked={product.is_featured}
          onChange={(checked) => onPatch(product.id, { is_featured: checked })}
          label={`تمييز ${product.name}`}
          disabled={busy}
        />
      </td>
      <td>
        <Switch
          checked={product.is_active}
          onChange={(checked) => onPatch(product.id, { is_active: checked })}
          label={`تفعيل ${product.name}`}
          disabled={busy}
        />
      </td>
    </tr>
  );
}

export function DashboardMenuPage() {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: ['manage', 'products'],
    queryFn: api.manageProducts,
    retry: 1,
  });

  const patch = useMutation({
    mutationFn: ({ id, changes }: { id: number; changes: ManageProductPatch }) =>
      api.manageProductPatch(id, changes),
    onSuccess: (updated) => {
      toast(`تم تحديث «${updated.name}».`);
      queryClient.invalidateQueries({ queryKey: ['manage', 'products'] });
    },
    onError: (error) => toast(errorMessage(error), 'error'),
  });

  return (
    <section>
      <div className={styles.pageHead}>
        <div>
          <h1 className={styles.pageTitle}>المنيو</h1>
          <p className={styles.pageSub}>عدّل الأسعار والإتاحة مباشرة — {query.data?.length ?? 0} صنف</p>
        </div>
      </div>
      {query.isPending ? (
        <p className={styles.loading} role="status">جارٍ تحميل الأصناف…</p>
      ) : query.isError ? (
        <p className={styles.errorBox} role="alert">{errorMessage(query.error)}</p>
      ) : query.data && query.data.length === 0 ? (
        <p className={styles.loading} role="status">مفيش أصناف لعرضها حاليًا.</p>
      ) : (
        <div className={styles.tableWrap}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th>الصنف</th>
                <th>السعر</th>
                <th>متاح</th>
                <th>مميز</th>
                <th>مفعّل</th>
              </tr>
            </thead>
            <tbody>
              {query.data?.map((product) => (
                <ProductRow
                  key={product.id}
                  product={product}
                  busy={patch.isPending}
                  onPatch={(id, changes) => patch.mutate({ id, changes })}
                />
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}