/** The table a customer scanned. Orders go to that table until it expires or they leave. */
export interface TableSession {
  token: string;
  label: string;
  branch: number;
  branch_name: string;
  branch_name_en?: string;
  /** When it was scanned (ms); a visit is assumed over after a few hours. */
  at: number;
}

const KEY = 'elhawy-table-v1';
export const TABLE_SESSION_HOURS = 4;

export const readTableSession = (now = Date.now()): TableSession | null => {
  try {
    const value = JSON.parse(localStorage.getItem(KEY) || 'null') as TableSession | null;
    if (!value?.token || !value.label || now - value.at > TABLE_SESSION_HOURS * 3_600_000) return null;
    return value;
  } catch {
    return null;
  }
};

export const writeTableSession = (session: TableSession | null) => {
  try {
    if (session) localStorage.setItem(KEY, JSON.stringify(session));
    else localStorage.removeItem(KEY);
  } catch { /* storage unavailable: the session lasts for this page only */ }
};
