import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ExternalLink, Pencil, Plus, Printer, RefreshCw, Trash2, TriangleAlert } from 'lucide-react';
import { api } from '../../lib/api';
import { errorMessage } from '../../hooks/useApi';
import { useToast } from '../../context/ToastContext';
import type { ManageTable } from '../../types';
import { Switch } from './Switch';
import { QrCode, isTemporaryOrigin, tableUrl } from './QrCode';
import { TablesPrintSheet } from './TablesPrintSheet';
import styles from './Dashboard.module.css';
import tables from './Tables.module.css';

const TABLES_KEY = ['manage', 'tables'] as const;

function TableCard({ table, onPrint }: { table: ManageTable; onPrint: (table: ManageTable) => void }) {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const refresh = () => queryClient.invalidateQueries({ queryKey: TABLES_KEY });
  const onError = (error: unknown) => toast(errorMessage(error), 'error');
  const update = useMutation({
    mutationFn: (patch: Partial<Pick<ManageTable, 'label' | 'is_active'>>) => api.manageUpdateTable(table.id, patch),
    onSuccess: refresh, onError,
  });
  const rotate = useMutation({
    mutationFn: () => api.manageRotateTable(table.id),
    onSuccess: () => { toast(`ترابيزة ${table.label} ليها كود جديد. اطبعه وبدّل القديم.`); void refresh(); }, onError,
  });
  const remove = useMutation({ mutationFn: () => api.manageDeleteTable(table.id), onSuccess: refresh, onError });
  const busy = update.isPending || rotate.isPending || remove.isPending;

  const rename = () => {
    const label = window.prompt('الاسم أو الرقم الجديد للترابيزة:', table.label)?.trim();
    if (label && label !== table.label) update.mutate({ label });
  };
  const newCode = () => {
    if (window.confirm(`الكود المطبوع على ترابيزة ${table.label} هيبطّل يشتغل، ولازم تطبع الجديد. تكمّل؟`)) rotate.mutate();
  };
  const del = () => {
    if (window.confirm(`تمسح ترابيزة ${table.label}؟ الطلبات القديمة هتفضل في السجل.`)) remove.mutate();
  };

  return (
    <article className={`${tables.card} ${table.is_active ? '' : tables.cardOff}`} aria-label={`ترابيزة ${table.label}`}>
      <QrCode value={tableUrl(table.token)} label={`كود ترابيزة ${table.label}`} className={tables.qr} />
      <div className={tables.cardBody}>
        <div className={tables.cardHead}>
          <strong className={tables.label}>ترابيزة {table.label}</strong>
          <Switch checked={table.is_active} onChange={(is_active) => update.mutate({ is_active })} label={`استقبال طلبات ترابيزة ${table.label}`} disabled={busy} />
        </div>
        <span className={tables.meta}>{table.is_active ? `${table.order_count} طلب لحد دلوقتي` : 'مقفولة: الكود مش هيفتح'}</span>
        <div className={tables.actions}>
          <button type="button" className={tables.iconBtn} onClick={() => onPrint(table)} title="اطبع الكود"><Printer size={16} /><span>اطبع</span></button>
          <a className={tables.iconBtn} href={tableUrl(table.token)} target="_blank" rel="noreferrer" title="جرّب الكود"><ExternalLink size={16} /><span>جرّب</span></a>
          <button type="button" className={tables.iconBtn} onClick={rename} disabled={busy} aria-label={`غيّر اسم ترابيزة ${table.label}`} title="غيّر الاسم"><Pencil size={16} /></button>
          <button type="button" className={tables.iconBtn} onClick={newCode} disabled={busy} aria-label={`كود جديد لترابيزة ${table.label}`} title="كود جديد (لو الكود القديم اتصوّر أو اتسرق)"><RefreshCw size={16} /></button>
          <button type="button" className={`${tables.iconBtn} ${tables.danger}`} onClick={del} disabled={busy} aria-label={`امسح ترابيزة ${table.label}`} title="امسح"><Trash2 size={16} /></button>
        </div>
      </div>
    </article>
  );
}

export function DashboardTablesPage() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const branches = useQuery({ queryKey: ['manage', 'branches'], queryFn: api.manageBranches });
  const [branchId, setBranchId] = useState<number | null>(null);
  useEffect(() => {
    if (branchId === null && branches.data?.length) setBranchId(branches.data[0].id);
  }, [branches.data, branchId]);
  const query = useQuery({ queryKey: TABLES_KEY, queryFn: () => api.manageTables() });
  const list = (query.data || []).filter((table) => table.branch === branchId);

  const [range, setRange] = useState({ start: '1', end: '10', prefix: '' });
  const [rangeError, setRangeError] = useState('');
  const bulk = useMutation({
    mutationFn: () => api.manageBulkTables({ branch: branchId!, start: Number(range.start), end: Number(range.end), prefix: range.prefix.trim() }),
    onSuccess: ({ created, skipped }) => {
      toast(created ? `اتضاف ${created} ترابيزة${skipped ? `، و${skipped} كانوا موجودين قبل كده` : ''}.` : 'كل الترابيزات دي موجودة قبل كده.', created ? 'success' : 'info');
      void queryClient.invalidateQueries({ queryKey: TABLES_KEY });
    },
    onError: (error) => setRangeError(errorMessage(error)),
  });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    setRangeError('');
    if (branchId !== null) bulk.mutate();
  };

  const [printing, setPrinting] = useState<ManageTable[] | null>(null);
  const donePrinting = useCallback(() => setPrinting(null), []);
  const activeList = list.filter((table) => table.is_active);
  const temporary = isTemporaryOrigin();

  return (
    <section>
      <div className={styles.pageHead}>
        <div>
          <h1 className={styles.pageTitle}>الترابيزات و QR</h1>
          <p className={styles.pageSub}>كل ترابيزة ليها كود. الزبون يصوّره بالموبايل، يطلب من المنيو، والطلب يدخل المطبخ على طول مكتوب عليه رقم الترابيزة.</p>
        </div>
        {activeList.length > 0 && (
          <button type="button" className={styles.saveBtn} onClick={() => setPrinting(activeList)}>
            <Printer size={17} /><span>اطبع كل الأكواد ({activeList.length})</span>
          </button>
        )}
      </div>

      {temporary && (
        <p className={tables.warning} role="note">
          <TriangleAlert size={18} aria-hidden="true" />
          <span>إنت فاتح اللوحة من عنوان مؤقت (<bdi>{window.location.host}</bdi>)، والأكواد بتتعمل على العنوان ده. اطبعها من اللينك الأساسي للموقع عشان تفضل شغالة.</span>
        </p>
      )}

      {branches.data && branches.data.length > 1 && (
        <div className={tables.branchTabs} role="tablist" aria-label="الفرع">
          {branches.data.map((branch) => (
            <button key={branch.id} type="button" role="tab" aria-selected={branch.id === branchId}
              className={`${tables.branchTab} ${branch.id === branchId ? tables.branchTabOn : ''}`} onClick={() => setBranchId(branch.id)}>
              {branch.name}
              <span>{(query.data || []).filter((table) => table.branch === branch.id).length}</span>
            </button>
          ))}
        </div>
      )}

      <form className={tables.addForm} onSubmit={submit} aria-label="إضافة ترابيزات">
        <div className={styles.field}>
          <label className={styles.label} htmlFor="tables-start">من رقم</label>
          <input id="tables-start" className={styles.input} type="number" min="1" inputMode="numeric" value={range.start} onChange={(e) => setRange({ ...range, start: e.target.value })} required />
        </div>
        <div className={styles.field}>
          <label className={styles.label} htmlFor="tables-end">لـ رقم</label>
          <input id="tables-end" className={styles.input} type="number" min="1" inputMode="numeric" value={range.end} onChange={(e) => setRange({ ...range, end: e.target.value })} required />
        </div>
        <div className={styles.field}>
          <label className={styles.label} htmlFor="tables-prefix">قبل الرقم <small>(اختياري)</small></label>
          <input id="tables-prefix" className={styles.input} value={range.prefix} onChange={(e) => setRange({ ...range, prefix: e.target.value })} maxLength={20} placeholder="مثال: تراس" />
        </div>
        <button type="submit" className={styles.saveBtn} disabled={bulk.isPending || branchId === null}><Plus size={17} /><span>ضيف الترابيزات</span></button>
        {rangeError && <p className={tables.formError} role="alert">{rangeError}</p>}
      </form>

      {query.isLoading || branches.isLoading ? (
        <p className={styles.loading} role="status">جارٍ تحميل الترابيزات…</p>
      ) : query.isError ? (
        <p className={styles.errorBox} role="alert">{errorMessage(query.error)}</p>
      ) : list.length === 0 ? (
        <p className={styles.empty}>مفيش ترابيزات في الفرع ده لسه. اكتب من رقم كام لكام ودوس «ضيف الترابيزات».</p>
      ) : (
        <div className={tables.grid}>
          {list.map((table) => <TableCard key={table.id} table={table} onPrint={(one) => setPrinting([one])} />)}
        </div>
      )}

      {printing && <TablesPrintSheet tables={printing} onDone={donePrinting} />}
    </section>
  );
}
