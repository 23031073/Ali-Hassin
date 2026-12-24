export type OrderStatusKey =
  | 'deliver'
  | 'delivered'
  | 'postponed'
  | 'returned'
  | 'cancelled'
  | 'partial'
  | 'returned_paid'
  | 'transferred'
  | 'process'
  | 'done'
  | 'await'
  | 'priceRej';

export type FilterKey = '' | OrderStatusKey | 'unscanned';

export interface StatusMeta {
  k: OrderStatusKey;
  t: string;
  c: string;
  softBg: string;
  text: string;
}

// Primary 8 status tiles shown on the Home dashboard
export const ORDER_STATUSES: StatusMeta[] = [
  { k: 'delivered', t: 'تم التسليم', c: '#10a37f', softBg: '#ecfdf5', text: '#065f46' },
  { k: 'postponed', t: 'مؤجل', c: '#ea580c', softBg: '#fff7ed', text: '#9a3412' },
  { k: 'returned', t: 'راجع عند المندوب', c: '#991b1b', softBg: '#fef2f2', text: '#7f1d1d' },
  { k: 'returned_paid', t: 'راجع مع دفع الأجور', c: '#0369a1', softBg: '#f0f9ff', text: '#075985' },
  { k: 'partial', t: 'جزئي أو استبدال', c: '#6d28d9', softBg: '#f5f3ff', text: '#4c1d95' },
  { k: 'cancelled', t: 'ملغي', c: '#334155', softBg: '#f1f5f9', text: '#1e293b' },
  { k: 'transferred', t: 'تحويل الطلبات', c: '#0f766e', softBg: '#f0fdfa', text: '#115e59' },
  { k: 'process', t: 'قيد المعالجة', c: '#475569', softBg: '#f8fafc', text: '#334155' },
];

// Statuses selectable inside the unified Order Delivery Management sheet
export const DELIVERY_FORM_STATUSES: StatusMeta[] = [
  { k: 'delivered', t: 'تم التسليم', c: '#10a37f', softBg: '#ecfdf5', text: '#065f46' },
  { k: 'postponed', t: 'مؤجل', c: '#ea580c', softBg: '#fff7ed', text: '#9a3412' },
  { k: 'returned', t: 'راجع عند المندوب', c: '#991b1b', softBg: '#fef2f2', text: '#7f1d1d' },
  { k: 'cancelled', t: 'ملغي', c: '#334155', softBg: '#f1f5f9', text: '#1e293b' },
  { k: 'partial', t: 'جزئي أو استبدال', c: '#6d28d9', softBg: '#f5f3ff', text: '#4c1d95' },
  { k: 'returned_paid', t: 'راجع مع دفع الأجور', c: '#0369a1', softBg: '#f0f9ff', text: '#075985' },
  { k: 'transferred', t: 'تحويل الطلبات', c: '#0f766e', softBg: '#f0fdfa', text: '#115e59' },
  { k: 'deliver', t: 'قيد التسليم', c: '#d40000', softBg: '#fff1f1', text: '#990000' },
];

const LEGACY_STATUSES: StatusMeta[] = [
  { k: 'done', t: 'تمت المعالجة', c: '#475569', softBg: '#f8fafc', text: '#334155' },
  { k: 'await', t: 'بإنتظار موافقة التسليم', c: '#d97706', softBg: '#fffbeb', text: '#92400e' },
  { k: 'priceRej', t: 'تغيير سعر مرفوض', c: '#a21caf', softBg: '#fdf4ff', text: '#701a75' },
];

export const ALL_STATUSES: StatusMeta[] = [
  { k: 'deliver', t: 'قيد التسليم', c: '#d40000', softBg: '#fff1f1', text: '#990000' },
  ...ORDER_STATUSES,
  ...LEGACY_STATUSES,
];

export const STATUS_MAP: Record<string, StatusMeta> = Object.fromEntries(
  ALL_STATUSES.map((s) => [s.k, s])
);

export const UNSCANNED_META = {
  k: 'unscanned' as const,
  t: 'لم تُمسح بعد',
  c: '#ea580c',
  softBg: '#fff7ed',
  text: '#9a3412',
};

// Dynamic field option lists (exact Arabic wording requested)
export const DELIVERED_OPTIONS = [
  { k: 'normal', label: 'تم التسليم بنجاح' },
  { k: 'amount_changed', label: 'تم التسليم بنجاح مع تغيير مبلغ الوصل' },
] as const;

export const POSTPONED_REASONS = [
  'الزبون لا يرد',
  'الهاتف مغلق',
  'لا يرد بعد الاتفاق',
  'غلق الهاتف بعد الاتفاق',
  'مؤجل إلى غداً',
  'مؤجل ليلاً',
  'مؤجل يوم واحد',
  'مؤجل يومين أو ثلاثة أيام',
  'مؤجل بسبب غربة الزبون',
  'تم تغيير العنوان من قبل الزبون',
] as const;

export const RETURNED_REASONS = [
  'رفض الطلب',
  'الزبون حاضر المندوب',
  'رقم الزبون خاطئ',
  'رقم الزبون مكرر',
  'راجع بسبب اختلاف السعر',
] as const;

export const CANCELLED_REASONS = [
  'الزبون لم يطلب البضاعة',
  'البضاعة ليست هي المطلوبة',
  'رفض بسبب القياس',
  'الزبون كاذب',
  'الزبون مستلم الطلب سابقاً',
] as const;

export const FIELD_LIMITS = {
  codeMax: 100,
  noteMax: 500,
  productsMax: 500,
  custMax: 150,
  phoneMax: 40,
  addrMax: 300,
  nameMax: 100,
  usernameMax: 40,
  passcodeMin: 4,
  passcodeMax: 64,
  reasonMax: 200,
  transferToMax: 250,
  amtMax: 100000000,
  feeMax: 1000000,
  piecesMax: 10000,
};

export interface AuthUser {
  role: 'manager' | 'courier';
  id: string;
  name: string;
  username: string;
}

export interface OrderStatusDetails {
  subType?: string;
  reason?: string;
  newAmount?: number;
  returnedPieces?: number;
  collectedAmount?: number;
  transferTo?: string;
  note?: string;
  updatedBy?: string;
  updatedByRole?: 'manager' | 'courier';
  updatedAt?: number;
}

export interface OrderHistoryEntry {
  id: string;
  st: OrderStatusKey;
  subType?: string;
  reason?: string;
  amt?: number;
  previousAmt?: number;
  returnedPieces?: number;
  collectedAmount?: number;
  transferTo?: string;
  note?: string;
  updatedBy: string;
  updatedByRole: 'manager' | 'courier';
  updatedAt: number;
}

export interface OrderDoc {
  code: string;
  st: OrderStatusKey;
  amt: number;
  originalAmt?: number;
  fee: number;
  pieces?: number;
  products?: string;
  note: string;
  cust: string;
  phone: string;
  addr: string;
  cid: string;
  rc: boolean;
  xl: boolean;
  settled: boolean;
  addedByScan?: boolean;
  scannedBy?: string;
  scannedById?: string;
  scannedAt?: number;
  statusDetails?: OrderStatusDetails;
  history?: OrderHistoryEntry[];
  createdAt: number;
  updatedAt: number;
}

export type ScanAction =
  | 'claimed'
  | 'received'
  | 'duplicate'
  | 'other'
  | 'not_found'
  | 'settled';

export type ScanSource = 'camera' | 'scanner' | 'manual';

export interface ScanLogDoc {
  id: string;
  code: string;
  action: ScanAction;
  ok: boolean;
  msg: string;
  actorId: string;
  actorName: string;
  actorRole: 'manager' | 'courier';
  source: ScanSource;
  createdAt: number;
}

export interface ScanApiResponse {
  ok: boolean;
  action: ScanAction;
  msg: string;
  order?: OrderDoc;
}

export interface CourierDoc {
  id: string;
  name: string;
  phone: string;
  username: string;
  active: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface AppConfig {
  fee: number;
  ret: number;
  updatedAt: number;
}

export interface CompanyDoc {
  id: string;
  name: string;
  ordersCount: number;
  amount: number;
  note: string;
  createdAt: number;
  updatedAt: number;
}

export function formatIQD(value: number | undefined | null): string {
  return Number(value || 0).toLocaleString('en-US');
}

export function formatDateTimeAr(ms: number | undefined | null): string {
  if (!ms) return '';
  try {
    return new Intl.DateTimeFormat('ar-IQ', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(ms));
  } catch {
    return new Date(ms).toLocaleString();
  }
}

export function parseNumeric(value: string | number | undefined | null): number {
  const n = Number(String(value ?? '').replace(/[^\d]/g, ''));
  return Number.isFinite(n) && n >= 0 ? n : 0;
}

export function parseExcelAmount(value: unknown): number {
  const n = Math.round(parseFloat(String(value ?? '').replace(/[^\d.-]/g, '')) || 0);
  return Math.min(FIELD_LIMITS.amtMax, Math.max(0, n));
}

export function sanitizeCode(raw: string): string {
  return String(raw ?? '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, FIELD_LIMITS.codeMax);
}

export function generateSimplePasscode(): string {
  const digits = new Uint32Array(6);
  crypto.getRandomValues(digits);
  return Array.from(digits, (n) => String(n % 10)).join('');
}

export function generateUsername(): string {
  const digits = new Uint32Array(4);
  crypto.getRandomValues(digits);
  return 'zm' + Array.from(digits, (n) => String(n % 10)).join('');
}

export function dueOfOrder(order: OrderDoc, cfg: AppConfig): number {
  if (order.settled) return 0;
  if (order.st === 'delivered') return order.fee || 0;
  if (
    order.st === 'returned' ||
    order.st === 'partial' ||
    order.st === 'returned_paid'
  ) {
    return cfg.ret || 0;
  }
  return 0;
}

export function orderTimestampMs(order: OrderDoc): number {
  return order.updatedAt || order.createdAt || 0;
}

export function summarizeStatusDetail(order: OrderDoc): string {
  const d = order.statusDetails;
  if (!d) return '';
  if (order.st === 'delivered' && d.subType === 'amount_changed') {
    return `تغيير المبلغ إلى ${formatIQD(d.newAmount ?? order.amt)}`;
  }
  if (order.st === 'delivered' && d.subType === 'normal') {
    return 'تم التسليم بنجاح';
  }
  if (d.reason) return d.reason;
  if (order.st === 'partial' && d.returnedPieces) {
    return `راجع ${d.returnedPieces} قطعة`;
  }
  if (order.st === 'transferred' && d.transferTo) {
    return `تحويل إلى: ${d.transferTo}`;
  }
  return '';
}
