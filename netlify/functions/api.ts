import crypto from 'node:crypto';
import { getStore } from '@netlify/blobs';
import type { Config, Context } from '@netlify/functions';

export const config: Config = {
  path: '/api/*',
};

const STORE_NAME = 'zaman-orders';
const DATA_KEY = 'state-v1';
const SECRET_KEY = 'signing-secret-v1';

const VALID_STATUSES = new Set([
  'deliver',
  'delivered',
  'postponed',
  'returned',
  'cancelled',
  'partial',
  'returned_paid',
  'transferred',
  'process',
  'done',
  'await',
  'priceRej',
]);

const POSTPONED_REASONS = new Set([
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
]);

const RETURNED_REASONS = new Set([
  'رفض الطلب',
  'الزبون حاضر المندوب',
  'رقم الزبون خاطئ',
  'رقم الزبون مكرر',
  'راجع بسبب اختلاف السعر',
]);

const CANCELLED_REASONS = new Set([
  'الزبون لم يطلب البضاعة',
  'البضاعة ليست هي المطلوبة',
  'رفض بسبب القياس',
  'الزبون كاذب',
  'الزبون مستلم الطلب سابقاً',
]);

const LIMITS = {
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

interface StoredStatusDetails {
  subType?: string;
  reason?: string;
  newAmount?: number;
  returnedPieces?: number;
  collectedAmount?: number;
  transferTo?: string;
  note?: string;
  updatedBy: string;
  updatedByRole: 'manager' | 'courier';
  updatedAt: number;
}

interface StoredHistoryEntry {
  id: string;
  st: string;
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

interface StoredOrder {
  code: string;
  st: string;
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
  statusDetails?: StoredStatusDetails;
  history?: StoredHistoryEntry[];
  createdAt: number;
  updatedAt: number;
}

interface StoredScanLog {
  id: string;
  code: string;
  action: 'claimed' | 'received' | 'duplicate' | 'other' | 'not_found' | 'settled';
  ok: boolean;
  msg: string;
  actorId: string;
  actorName: string;
  actorRole: 'manager' | 'courier';
  source: 'camera' | 'scanner' | 'manual';
  createdAt: number;
}

interface StoredCourier {
  id: string;
  name: string;
  phone: string;
  username: string;
  passcodeHash: string;
  active: boolean;
  tokenVersion: number;
  createdAt: number;
  updatedAt: number;
}

interface StoredCfg {
  fee: number;
  ret: number;
  updatedAt: number;
}

interface StoredCompany {
  id: string;
  name: string;
  ordersCount: number;
  amount: number;
  note: string;
  createdAt: number;
  updatedAt: number;
}

interface StoreData {
  managerPasscodeHash: string;
  managerTokenVersion: number;
  cfg: StoredCfg;
  couriers: StoredCourier[];
  orders: StoredOrder[];
  companies: StoredCompany[];
  scanLogs: StoredScanLog[];
}

interface TokenPayload {
  role: 'manager' | 'courier';
  userId: string;
  name: string;
  username: string;
  tv: number;
  exp: number;
}

const SESSION_TTL_MS = 24 * 60 * 60 * 1000;

// Best-effort per-instance rate limiter for auth routes
const authAttempts = new Map<string, { count: number; resetAt: number }>();
const AUTH_RATE_MAX = 25;
const AUTH_RATE_WINDOW_MS = 10 * 60 * 1000;

function checkAuthRate(ip: string): boolean {
  const now = Date.now();
  const entry = authAttempts.get(ip);
  if (!entry || now > entry.resetAt) {
    authAttempts.set(ip, { count: 1, resetAt: now + AUTH_RATE_WINDOW_MS });
    return true;
  }
  if (entry.count >= AUTH_RATE_MAX) {
    return false;
  }
  entry.count += 1;
  return true;
}

function getBlobStore() {
  return getStore({ name: STORE_NAME, consistency: 'strong' });
}

function defaultStore(): StoreData {
  return {
    managerPasscodeHash: '',
    managerTokenVersion: 1,
    cfg: { fee: 3000, ret: 0, updatedAt: Date.now() },
    couriers: [],
    orders: [],
    companies: [],
    scanLogs: [],
  };
}

async function loadStore(): Promise<StoreData> {
  const blob = getBlobStore();
  const raw = await blob.get(DATA_KEY, { type: 'json' });
  if (!raw || typeof raw !== 'object') {
    return defaultStore();
  }
  const parsed = raw as Partial<StoreData>;
  return {
    managerPasscodeHash:
      typeof parsed.managerPasscodeHash === 'string' ? parsed.managerPasscodeHash : '',
    managerTokenVersion:
      typeof parsed.managerTokenVersion === 'number' && parsed.managerTokenVersion >= 1
        ? parsed.managerTokenVersion
        : 1,
    cfg: {
      fee:
        typeof parsed.cfg?.fee === 'number' && Number.isFinite(parsed.cfg.fee)
          ? clampNum(parsed.cfg.fee, 0, LIMITS.feeMax)
          : 3000,
      ret:
        typeof parsed.cfg?.ret === 'number' && Number.isFinite(parsed.cfg.ret)
          ? clampNum(parsed.cfg.ret, 0, LIMITS.feeMax)
          : 0,
      updatedAt: typeof parsed.cfg?.updatedAt === 'number' ? parsed.cfg.updatedAt : Date.now(),
    },
    couriers: Array.isArray(parsed.couriers)
      ? parsed.couriers.map((c) => ({
          ...c,
          tokenVersion: typeof c.tokenVersion === 'number' ? c.tokenVersion : 1,
        }))
      : [],
    orders: Array.isArray(parsed.orders) ? parsed.orders : [],
    companies: Array.isArray(parsed.companies) ? parsed.companies : [],
    scanLogs: Array.isArray(parsed.scanLogs) ? parsed.scanLogs : [],
  };
}

async function saveStore(data: StoreData): Promise<void> {
  const blob = getBlobStore();
  await blob.setJSON(DATA_KEY, data);
}

let cachedSecret = '';
async function getSigningSecret(): Promise<string> {
  const envSecret = String(process.env.SESSION_SECRET || '').trim();
  if (envSecret) return envSecret;
  if (cachedSecret) return cachedSecret;

  const blob = getBlobStore();
  const existing = await blob.get(SECRET_KEY, { type: 'text' });
  if (existing && existing.trim().length >= 32) {
    cachedSecret = existing.trim();
    return cachedSecret;
  }

  const generated = crypto.randomBytes(32).toString('hex');
  await blob.set(SECRET_KEY, generated);
  cachedSecret = generated;
  return generated;
}

function hashPasscode(passcode: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(passcode, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPasscodeHash(passcode: string, storedHash: string): boolean {
  if (!passcode || !storedHash || !storedHash.includes(':')) return false;
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  if (!salt || !keyHex) return false;
  try {
    const derived = crypto.scryptSync(passcode, salt, 64);
    const expected = Buffer.from(keyHex, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

function getEnvManagerPasscode(): string {
  return String(process.env.MANAGER_PASSCODE || '').trim();
}

function verifyManagerPasscode(input: string, store: StoreData, secret: string): boolean {
  const envPass = getEnvManagerPasscode();
  if (envPass) {
    const a = crypto.createHmac('sha256', secret).update(input).digest();
    const b = crypto.createHmac('sha256', secret).update(envPass).digest();
    return crypto.timingSafeEqual(a, b);
  }
  if (store.managerPasscodeHash) {
    return verifyPasscodeHash(input, store.managerPasscodeHash);
  }
  return false;
}

function needsManagerSetup(store: StoreData): boolean {
  return !getEnvManagerPasscode() && !store.managerPasscodeHash;
}

function signToken(payload: TokenPayload, secret: string): string {
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', secret).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

function verifyToken(token: string, secret: string): TokenPayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  if (!encoded || !sig) return null;
  try {
    const expected = crypto.createHmac('sha256', secret).update(encoded).digest();
    const actual = Buffer.from(sig, 'base64url');
    if (expected.length !== actual.length || !crypto.timingSafeEqual(expected, actual)) {
      return null;
    }
    const payload = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as TokenPayload;
    if (!payload || typeof payload.exp !== 'number' || Date.now() > payload.exp) {
      return null;
    }
    if (payload.role !== 'manager' && payload.role !== 'courier') return null;
    return payload;
  } catch {
    return null;
  }
}

function clampNum(v: unknown, min: number, max: number): number {
  const n = Math.round(Number(v) || 0);
  if (!Number.isFinite(n)) return min;
  return Math.max(min, Math.min(max, n));
}

function cleanStr(v: unknown, maxLen: number): string {
  if (typeof v !== 'string') return '';
  return v.trim().slice(0, maxLen);
}

function sanitizeCode(raw: unknown): string {
  return String(raw ?? '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, LIMITS.codeMax);
}

function sanitizeUsername(raw: unknown): string {
  return String(raw ?? '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_.-]+/g, '')
    .slice(0, LIMITS.usernameMax);
}

function sanitizeCourier(c: StoredCourier) {
  return {
    id: c.id,
    name: c.name,
    phone: c.phone,
    username: c.username,
    active: c.active,
    createdAt: c.createdAt,
    updatedAt: c.updatedAt,
  };
}

function dueOfOrder(order: StoredOrder, cfg: StoredCfg): number {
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

function applyDeliveryStatusUpdate(
  order: StoredOrder,
  body: Record<string, unknown>,
  session: TokenPayload
): { ok: true } | { ok: false; error: string } {
  const now = Date.now();
  const nextSt =
    typeof body.st === 'string' && VALID_STATUSES.has(body.st) ? body.st : order.st;
  const detailsRaw =
    body.statusDetails && typeof body.statusDetails === 'object'
      ? (body.statusDetails as Record<string, unknown>)
      : null;

  const previousAmt = order.amt;
  const statusNote = detailsRaw
    ? cleanStr(detailsRaw.note, LIMITS.noteMax)
    : typeof body.note === 'string'
    ? cleanStr(body.note, LIMITS.noteMax)
    : order.note;

  if (detailsRaw) {
    const details: StoredStatusDetails = {
      updatedBy: session.name,
      updatedByRole: session.role,
      updatedAt: now,
    };
    const entry: StoredHistoryEntry = {
      id: `h_${crypto.randomBytes(5).toString('hex')}`,
      st: nextSt,
      previousAmt,
      updatedBy: session.name,
      updatedByRole: session.role,
      updatedAt: now,
    };

    if (nextSt === 'delivered') {
      const subType =
        detailsRaw.subType === 'amount_changed' ? 'amount_changed' : 'normal';
      details.subType = subType;
      entry.subType = subType;
      if (subType === 'amount_changed') {
        const rawNew = Number(detailsRaw.newAmount);
        if (!Number.isFinite(rawNew) || rawNew < 0 || rawNew > LIMITS.amtMax) {
          return { ok: false, error: 'يرجى إدخال مبلغ الوصل الجديد بشكل صحيح.' };
        }
        const newAmt = Math.round(rawNew);
        if (order.originalAmt === undefined) order.originalAmt = previousAmt;
        order.amt = newAmt;
        details.newAmount = newAmt;
        entry.amt = newAmt;
      } else {
        entry.amt = order.amt;
      }
    } else if (nextSt === 'postponed') {
      const reason = cleanStr(detailsRaw.reason, LIMITS.reasonMax);
      if (!reason || !POSTPONED_REASONS.has(reason)) {
        return { ok: false, error: 'يرجى اختيار سبب التأجيل.' };
      }
      details.reason = reason;
      entry.reason = reason;
    } else if (nextSt === 'returned') {
      const reason = cleanStr(detailsRaw.reason, LIMITS.reasonMax);
      if (!reason || !RETURNED_REASONS.has(reason)) {
        return { ok: false, error: 'يرجى اختيار سبب الراجع.' };
      }
      details.reason = reason;
      entry.reason = reason;
    } else if (nextSt === 'cancelled') {
      const reason = cleanStr(detailsRaw.reason, LIMITS.reasonMax);
      if (!reason || !CANCELLED_REASONS.has(reason)) {
        return { ok: false, error: 'يرجى اختيار سبب الإلغاء.' };
      }
      details.reason = reason;
      entry.reason = reason;
    } else if (nextSt === 'partial') {
      const pieces = Math.round(Number(detailsRaw.returnedPieces));
      if (!Number.isFinite(pieces) || pieces < 1 || pieces > LIMITS.piecesMax) {
        return { ok: false, error: 'يرجى إدخال عدد القطع الراجعة (1 فأكثر).' };
      }
      const receiptRaw =
        detailsRaw.newAmount !== undefined ? Number(detailsRaw.newAmount) : order.amt;
      if (!Number.isFinite(receiptRaw) || receiptRaw < 0 || receiptRaw > LIMITS.amtMax) {
        return { ok: false, error: 'يرجى إدخال مبلغ الوصل بشكل صحيح.' };
      }
      const receiptAmt = Math.round(receiptRaw);
      if (receiptAmt !== previousAmt && order.originalAmt === undefined) {
        order.originalAmt = previousAmt;
      }
      order.amt = receiptAmt;
      details.newAmount = receiptAmt;
      details.returnedPieces = pieces;
      entry.amt = receiptAmt;
      entry.returnedPieces = pieces;
    } else if (nextSt === 'returned_paid') {
      const reason = cleanStr(detailsRaw.reason, LIMITS.reasonMax);
      if (!reason || !RETURNED_REASONS.has(reason)) {
        return { ok: false, error: 'يرجى اختيار سبب الراجع.' };
      }
      const rawCollected = Number(detailsRaw.collectedAmount);
      if (
        detailsRaw.collectedAmount === undefined ||
        detailsRaw.collectedAmount === '' ||
        !Number.isFinite(rawCollected) ||
        rawCollected < 0 ||
        rawCollected > LIMITS.amtMax
      ) {
        return { ok: false, error: 'يرجى إدخال المبلغ المستلم من الزبون.' };
      }
      const collected = Math.round(rawCollected);
      details.reason = reason;
      details.collectedAmount = collected;
      entry.reason = reason;
      entry.collectedAmount = collected;
    } else if (nextSt === 'transferred') {
      const transferTo = cleanStr(detailsRaw.transferTo, LIMITS.transferToMax);
      if (!transferTo) {
        return { ok: false, error: 'يرجى كتابة تفاصيل التحويل أو الجهة المحوّل إليها.' };
      }
      details.transferTo = transferTo;
      entry.transferTo = transferTo;
    }

    if (statusNote) {
      details.note = statusNote;
      entry.note = statusNote;
      order.note = statusNote;
    }
    order.st = nextSt;
    order.statusDetails = details;
    order.history = [entry, ...(Array.isArray(order.history) ? order.history : [])].slice(0, 50);
  } else {
    const prevSt = order.st;
    order.st = nextSt;
    if (body.amt !== undefined) {
      const nextAmt = clampNum(body.amt, 0, LIMITS.amtMax);
      if (nextAmt !== previousAmt && order.originalAmt === undefined) {
        order.originalAmt = previousAmt;
      }
      order.amt = nextAmt;
    }
    if (typeof body.note === 'string') {
      order.note = cleanStr(body.note, LIMITS.noteMax);
    }
    if (nextSt !== prevSt) {
      const entry: StoredHistoryEntry = {
        id: `h_${crypto.randomBytes(5).toString('hex')}`,
        st: nextSt,
        previousAmt,
        amt: order.amt,
        note: order.note || undefined,
        updatedBy: session.name,
        updatedByRole: session.role,
        updatedAt: now,
      };
      order.history = [entry, ...(Array.isArray(order.history) ? order.history : [])].slice(0, 50);
    }
  }

  order.updatedAt = now;
  return { ok: true };
}

function jsonRes(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
      'Cache-Control': 'no-store',
    },
  });
}

async function readJsonBody(req: Request): Promise<Record<string, unknown>> {
  try {
    const data = await req.json();
    return data && typeof data === 'object' ? (data as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

function getBearerToken(req: Request): string {
  const header = req.headers.get('authorization');
  if (!header) return '';
  const match = header.match(/^Bearer\s+([A-Za-z0-9_.-]+)$/);
  return match ? match[1] : '';
}

function safeDecode(seg: string): string {
  try {
    return decodeURIComponent(seg);
  } catch {
    return seg;
  }
}

async function authenticate(
  req: Request,
  store: StoreData,
  secret: string
): Promise<{ session: TokenPayload | null; errorRes: Response | null }> {
  const token = getBearerToken(req);
  if (!token) {
    return { session: null, errorRes: jsonRes({ error: 'يرجى تسجيل الدخول أولاً.' }, 401) };
  }
  const payload = verifyToken(token, secret);
  if (!payload) {
    return {
      session: null,
      errorRes: jsonRes({ error: 'انتهت الجلسة. يرجى تسجيل الدخول مجدداً.' }, 401),
    };
  }
  if (payload.role === 'manager') {
    if (payload.tv !== store.managerTokenVersion) {
      return {
        session: null,
        errorRes: jsonRes({ error: 'تم تغيير رمز المدير. يرجى تسجيل الدخول مجدداً.' }, 401),
      };
    }
    return { session: payload, errorRes: null };
  }

  const courier = store.couriers.find((c) => c.id === payload.userId);
  if (!courier || !courier.active) {
    return {
      session: null,
      errorRes: jsonRes({ error: 'تم إيقاف حساب المندوب من قبل المدير.' }, 403),
    };
  }
  if (payload.tv !== courier.tokenVersion) {
    return {
      session: null,
      errorRes: jsonRes({ error: 'تم تغيير رمز الحساب. يرجى تسجيل الدخول مجدداً.' }, 401),
    };
  }
  return {
    session: { ...payload, name: courier.name },
    errorRes: null,
  };
}

export default async function handler(req: Request, context: Context): Promise<Response> {
  const url = new URL(req.url);
  const method = req.method.toUpperCase();
  const pathname = url.pathname
    .replace(/^\/\.netlify\/functions\/api/, '/api')
    .replace(/\/+$/, '');
  const ip = context.ip || req.headers.get('x-nf-client-connection-ip') || 'unknown';

  const store = await loadStore();
  const secret = await getSigningSecret();

  // ---------------------------------------------------------
  // Auth Routes
  // ---------------------------------------------------------
  if (method === 'GET' && pathname === '/api/auth/status') {
    return jsonRes({
      needsManagerSetup: needsManagerSetup(store),
      managerPasscodeManagedByEnv: Boolean(getEnvManagerPasscode()),
    });
  }

  if (method === 'POST' && pathname === '/api/auth/setup-manager') {
    if (!checkAuthRate(ip)) {
      return jsonRes({ error: 'محاولات كثيرة. انتظر قليلاً ثم أعد المحاولة.' }, 429);
    }
    if (!needsManagerSetup(store)) {
      return jsonRes({ error: 'تم تعيين رمز المدير مسبقاً.' }, 409);
    }
    const body = await readJsonBody(req);
    const passcode = cleanStr(body.passcode, LIMITS.passcodeMax);
    if (passcode.length < LIMITS.passcodeMin) {
      return jsonRes({ error: 'يجب أن يتكون الرمز من 4 أحرف أو أرقام على الأقل.' }, 400);
    }

    store.managerPasscodeHash = hashPasscode(passcode);
    store.managerTokenVersion += 1;
    await saveStore(store);

    const payload: TokenPayload = {
      role: 'manager',
      userId: 'manager',
      name: 'المدير',
      username: 'manager',
      tv: store.managerTokenVersion,
      exp: Date.now() + SESSION_TTL_MS,
    };
    return jsonRes(
      {
        token: signToken(payload, secret),
        user: { role: 'manager', id: 'manager', name: 'المدير', username: 'manager' },
      },
      201
    );
  }

  if (method === 'POST' && pathname === '/api/auth/manager-login') {
    if (!checkAuthRate(ip)) {
      return jsonRes({ error: 'محاولات كثيرة. انتظر قليلاً ثم أعد المحاولة.' }, 429);
    }
    if (needsManagerSetup(store)) {
      return jsonRes({ error: 'لم يتم تعيين رمز المدير بعد.', needsManagerSetup: true }, 409);
    }
    const body = await readJsonBody(req);
    const passcode = cleanStr(body.passcode, LIMITS.passcodeMax);
    if (!verifyManagerPasscode(passcode, store, secret)) {
      return jsonRes({ error: 'رمز المدير غير صحيح.' }, 401);
    }

    const payload: TokenPayload = {
      role: 'manager',
      userId: 'manager',
      name: 'المدير',
      username: 'manager',
      tv: store.managerTokenVersion,
      exp: Date.now() + SESSION_TTL_MS,
    };
    return jsonRes({
      token: signToken(payload, secret),
      user: { role: 'manager', id: 'manager', name: 'المدير', username: 'manager' },
    });
  }

  if (method === 'POST' && pathname === '/api/auth/courier-login') {
    if (!checkAuthRate(ip)) {
      return jsonRes({ error: 'محاولات كثيرة. انتظر قليلاً ثم أعد المحاولة.' }, 429);
    }
    const body = await readJsonBody(req);
    const username = sanitizeUsername(body.username);
    const passcode = cleanStr(body.passcode, LIMITS.passcodeMax);
    if (!username || !passcode) {
      return jsonRes({ error: 'يرجى إدخال اسم الدخول والرمز السري.' }, 400);
    }

    const courier = store.couriers.find((c) => c.username === username);
    if (!courier || !verifyPasscodeHash(passcode, courier.passcodeHash)) {
      return jsonRes({ error: 'بيانات الدخول غير صحيحة.' }, 401);
    }
    if (!courier.active) {
      return jsonRes({ error: 'تم إيقاف حسابك مؤقتاً من قبل المدير.' }, 403);
    }

    const payload: TokenPayload = {
      role: 'courier',
      userId: courier.id,
      name: courier.name,
      username: courier.username,
      tv: courier.tokenVersion,
      exp: Date.now() + SESSION_TTL_MS,
    };
    return jsonRes({
      token: signToken(payload, secret),
      user: {
        role: 'courier',
        id: courier.id,
        name: courier.name,
        username: courier.username,
      },
    });
  }

  if (method === 'POST' && pathname === '/api/auth/logout') {
    return jsonRes({ ok: true });
  }

  // All routes below require authentication
  const { session, errorRes } = await authenticate(req, store, secret);
  if (errorRes || !session) return errorRes!;

  if (method === 'GET' && pathname === '/api/auth/me') {
    return jsonRes({
      user: {
        role: session.role,
        id: session.userId,
        name: session.name,
        username: session.username,
      },
      managerPasscodeManagedByEnv: Boolean(getEnvManagerPasscode()),
    });
  }

  if (method === 'PUT' && pathname === '/api/auth/manager-passcode') {
    if (session.role !== 'manager') {
      return jsonRes({ error: 'هذه الصلاحية للمدير فقط.' }, 403);
    }
    if (getEnvManagerPasscode()) {
      return jsonRes(
        { error: 'رمز المدير يُدار عبر متغير البيئة MANAGER_PASSCODE في إعدادات Netlify.' },
        400
      );
    }
    const body = await readJsonBody(req);
    const currentPasscode = cleanStr(body.currentPasscode, LIMITS.passcodeMax);
    const newPasscode = cleanStr(body.newPasscode, LIMITS.passcodeMax);
    if (!verifyManagerPasscode(currentPasscode, store, secret)) {
      return jsonRes({ error: 'الرمز الحالي غير صحيح.' }, 401);
    }
    if (newPasscode.length < LIMITS.passcodeMin) {
      return jsonRes({ error: 'الرمز الجديد يجب أن يكون 4 أحرف أو أرقام على الأقل.' }, 400);
    }
    store.managerPasscodeHash = hashPasscode(newPasscode);
    store.managerTokenVersion += 1;
    await saveStore(store);
    return jsonRes({ ok: true });
  }

  // ---------------------------------------------------------
  // Scoped Data & Settings
  // ---------------------------------------------------------
  if (method === 'GET' && pathname === '/api/data') {
    if (session.role === 'manager') {
      const orders = [...store.orders].sort((a, b) => b.updatedAt - a.updatedAt);
      const companies = [...store.companies].sort((a, b) => b.updatedAt - a.updatedAt);
      const scanLogs = [...store.scanLogs]
        .sort((a, b) => b.createdAt - a.createdAt)
        .slice(0, 500);
      return jsonRes({
        cfg: store.cfg,
        orders,
        couriers: store.couriers.map(sanitizeCourier),
        companies,
        scanLogs,
        managerPasscodeManagedByEnv: Boolean(getEnvManagerPasscode()),
      });
    }
    const orders = store.orders
      .filter((o) => o.cid === session.userId)
      .sort((a, b) => b.updatedAt - a.updatedAt);
    return jsonRes({
      cfg: store.cfg,
      orders,
      couriers: [],
      companies: [],
      scanLogs: [],
      managerPasscodeManagedByEnv: false,
    });
  }

  // ---------------------------------------------------------
  // Companies Routes (Manager Only)
  // ---------------------------------------------------------
  if (method === 'POST' && pathname === '/api/companies') {
    if (session.role !== 'manager') {
      return jsonRes({ error: 'هذه الصلاحية للمدير فقط.' }, 403);
    }
    const body = await readJsonBody(req);
    const name = cleanStr(body.name, 120);
    if (!name) return jsonRes({ error: 'يرجى إدخال اسم الشركة.' }, 400);

    const now = Date.now();
    const company: StoredCompany = {
      id: `co_${crypto.randomBytes(6).toString('hex')}`,
      name,
      ordersCount: clampNum(body.ordersCount, 0, 1000000),
      amount: clampNum(body.amount, 0, 1000000000),
      note: cleanStr(body.note, 300),
      createdAt: now,
      updatedAt: now,
    };
    store.companies.push(company);
    await saveStore(store);
    return jsonRes({ company }, 201);
  }

  const companyMatch = pathname.match(/^\/api\/companies\/([^/]+)$/);
  if (companyMatch && (method === 'PATCH' || method === 'DELETE')) {
    if (session.role !== 'manager') {
      return jsonRes({ error: 'هذه الصلاحية للمدير فقط.' }, 403);
    }
    const companyId = safeDecode(companyMatch[1]);
    if (method === 'DELETE') {
      const idx = store.companies.findIndex((c) => c.id === companyId);
      if (idx < 0) return jsonRes({ error: 'الشركة غير موجودة.' }, 404);
      store.companies.splice(idx, 1);
      await saveStore(store);
      return jsonRes({ ok: true });
    }
    const company = store.companies.find((c) => c.id === companyId);
    if (!company) return jsonRes({ error: 'الشركة غير موجودة.' }, 404);
    const body = await readJsonBody(req);
    if (typeof body.name === 'string') {
      const cleanName = cleanStr(body.name, 120);
      if (!cleanName) return jsonRes({ error: 'يرجى إدخال اسم الشركة.' }, 400);
      company.name = cleanName;
    }
    if (body.ordersCount !== undefined) {
      company.ordersCount = clampNum(body.ordersCount, 0, 1000000);
    }
    if (body.amount !== undefined) {
      company.amount = clampNum(body.amount, 0, 1000000000);
    }
    if (typeof body.note === 'string') {
      company.note = cleanStr(body.note, 300);
    }
    company.updatedAt = Date.now();
    await saveStore(store);
    return jsonRes({ company });
  }

  if (method === 'PUT' && pathname === '/api/cfg') {
    if (session.role !== 'manager') {
      return jsonRes({ error: 'هذه الصلاحية للمدير فقط.' }, 403);
    }
    const body = await readJsonBody(req);
    store.cfg = {
      fee: clampNum(body.fee, 0, LIMITS.feeMax),
      ret: clampNum(body.ret, 0, LIMITS.feeMax),
      updatedAt: Date.now(),
    };
    await saveStore(store);
    return jsonRes({ cfg: store.cfg });
  }

  // ---------------------------------------------------------
  // Courier Management (Manager Only)
  // ---------------------------------------------------------
  if (method === 'POST' && pathname === '/api/couriers') {
    if (session.role !== 'manager') {
      return jsonRes({ error: 'هذه الصلاحية للمدير فقط.' }, 403);
    }
    const body = await readJsonBody(req);
    const name = cleanStr(body.name, LIMITS.nameMax);
    const phone = cleanStr(body.phone, LIMITS.phoneMax);
    const username = sanitizeUsername(body.username);
    const passcode = cleanStr(body.passcode, LIMITS.passcodeMax);

    if (!name) return jsonRes({ error: 'يرجى إدخال اسم المندوب.' }, 400);
    if (!username || username.length < 2) {
      return jsonRes(
        { error: 'اسم الدخول يجب أن يحتوي على حرفين/رقمين إنجليزيين على الأقل.' },
        400
      );
    }
    if (passcode.length < LIMITS.passcodeMin) {
      return jsonRes({ error: 'الرمز السري يجب أن يتكون من 4 أحرف أو أرقام على الأقل.' }, 400);
    }
    if (store.couriers.some((c) => c.username === username)) {
      return jsonRes({ error: 'اسم الدخول مستخدم بالفعل لمندوب آخر.' }, 409);
    }

    const now = Date.now();
    const courier: StoredCourier = {
      id: `c_${crypto.randomBytes(6).toString('hex')}`,
      name,
      phone,
      username,
      passcodeHash: hashPasscode(passcode),
      active: true,
      tokenVersion: 1,
      createdAt: now,
      updatedAt: now,
    };
    store.couriers.push(courier);
    await saveStore(store);
    return jsonRes({ courier: sanitizeCourier(courier) }, 201);
  }

  const settleMatch = pathname.match(/^\/api\/couriers\/([^/]+)\/settle$/);
  if (method === 'POST' && settleMatch) {
    if (session.role !== 'manager') {
      return jsonRes({ error: 'هذه الصلاحية للمدير فقط.' }, 403);
    }
    const courierId = safeDecode(settleMatch[1]);
    const courier = store.couriers.find((c) => c.id === courierId);
    if (!courier) return jsonRes({ error: 'المندوب غير موجود.' }, 404);

    let count = 0;
    const now = Date.now();
    for (const o of store.orders) {
      if (
        o.cid === courier.id &&
        !o.settled &&
        (dueOfOrder(o, store.cfg) > 0 || o.st === 'delivered')
      ) {
        o.settled = true;
        o.updatedAt = now;
        count += 1;
      }
    }
    await saveStore(store);
    return jsonRes({ settledCount: count });
  }

  const courierMatch = pathname.match(/^\/api\/couriers\/([^/]+)$/);
  if (courierMatch && (method === 'PATCH' || method === 'DELETE')) {
    if (session.role !== 'manager') {
      return jsonRes({ error: 'هذه الصلاحية للمدير فقط.' }, 403);
    }
    const courierId = safeDecode(courierMatch[1]);
    if (method === 'PATCH') {
      const courier = store.couriers.find((c) => c.id === courierId);
      if (!courier) return jsonRes({ error: 'المندوب غير موجود.' }, 404);
      const body = await readJsonBody(req);

      if (typeof body.name === 'string') {
        const cleanName = cleanStr(body.name, LIMITS.nameMax);
        if (cleanName) courier.name = cleanName;
      }
      if (typeof body.phone === 'string') {
        courier.phone = cleanStr(body.phone, LIMITS.phoneMax);
      }
      if (typeof body.active === 'boolean') {
        courier.active = body.active;
        if (!courier.active) courier.tokenVersion += 1;
      }
      if (typeof body.passcode === 'string' && body.passcode.trim().length > 0) {
        const nextPass = cleanStr(body.passcode, LIMITS.passcodeMax);
        if (nextPass.length < LIMITS.passcodeMin) {
          return jsonRes({ error: 'الرمز الجديد يجب أن يكون 4 أحرف أو أرقام على الأقل.' }, 400);
        }
        courier.passcodeHash = hashPasscode(nextPass);
        courier.tokenVersion += 1;
      }
      courier.updatedAt = Date.now();
      await saveStore(store);
      return jsonRes({ courier: sanitizeCourier(courier) });
    }

    const idx = store.couriers.findIndex((c) => c.id === courierId);
    if (idx < 0) return jsonRes({ error: 'المندوب غير موجود.' }, 404);
    const [removed] = store.couriers.splice(idx, 1);
    const now = Date.now();
    for (const o of store.orders) {
      if (o.cid === removed.id && !o.settled) {
        o.cid = '';
        o.updatedAt = now;
      }
    }
    await saveStore(store);
    return jsonRes({ ok: true });
  }

  // ---------------------------------------------------------
  // Orders Routes
  // ---------------------------------------------------------
  if (method === 'POST' && pathname === '/api/orders/scan') {
    const body = await readJsonBody(req);
    const code = sanitizeCode(body.code);
    const rawSource = body.source;
    const source: 'camera' | 'scanner' | 'manual' =
      rawSource === 'camera' || rawSource === 'scanner' ? rawSource : 'manual';
    if (!code) return jsonRes({ error: 'رقم الباركود غير صالح.' }, 400);

    const now = Date.now();
    const recordLog = (
      action: StoredScanLog['action'],
      ok: boolean,
      msg: string
    ) => {
      const entry: StoredScanLog = {
        id: `sl_${crypto.randomBytes(5).toString('hex')}`,
        code,
        action,
        ok,
        msg,
        actorId: session.userId,
        actorName: session.name,
        actorRole: session.role,
        source,
        createdAt: now,
      };
      store.scanLogs = [entry, ...store.scanLogs].slice(0, 500);
    };

    const existing = store.orders.find((o) => o.code === code);
    if (!existing) {
      const msg = 'الطلب غير موجود';
      recordLog('not_found', false, msg);
      await saveStore(store);
      return jsonRes({ ok: false, action: 'not_found', msg });
    }

    if (session.role === 'courier') {
      if (existing.cid && existing.cid !== session.userId) {
        const msg = `الطلب #${code} مسجل لدى مندوب آخر ولا يمكن نقله تلقائياً`;
        recordLog('other', false, msg);
        await saveStore(store);
        return jsonRes({ ok: false, action: 'other', msg });
      }
      if (existing.settled) {
        const msg = `الطلب #${code} مسوّى مسبقاً ولا يمكن إضافته`;
        recordLog('settled', false, msg);
        await saveStore(store);
        return jsonRes({ ok: false, action: 'settled', msg });
      }
      if (existing.cid === session.userId && existing.rc !== false) {
        const msg = 'الطلب مضاف مسبقاً';
        recordLog('duplicate', false, msg);
        await saveStore(store);
        return jsonRes({ ok: false, action: 'duplicate', msg, order: existing });
      }

      const action: 'claimed' | 'received' = !existing.cid ? 'claimed' : 'received';
      existing.cid = session.userId;
      existing.rc = true;
      existing.addedByScan = true;
      existing.scannedBy = session.name;
      existing.scannedById = session.userId;
      existing.scannedAt = now;
      existing.updatedAt = now;
      const msg =
        action === 'claimed'
          ? `تمت إضافة الطلب #${code} بنجاح إلى قائمتك`
          : `تم التحقق وإضافة الطلب #${code} إلى قائمتك`;
      recordLog(action, true, msg);
      await saveStore(store);
      return jsonRes({ ok: true, action, msg, order: existing });
    }

    // Manager scan: verify existing order without creating blank orders
    if (existing.rc === false) {
      existing.rc = true;
      existing.addedByScan = true;
      existing.scannedBy = session.name;
      existing.scannedById = session.userId;
      existing.scannedAt = now;
      existing.updatedAt = now;
      const msg = `تم التحقق من الطلب #${code} وتسجيل مسحه`;
      recordLog('received', true, msg);
      await saveStore(store);
      return jsonRes({ ok: true, action: 'received', msg, order: existing });
    }
    const msg = 'الطلب مضاف مسبقاً';
    recordLog('duplicate', false, msg);
    await saveStore(store);
    return jsonRes({ ok: false, action: 'duplicate', msg, order: existing });
  }

  if (method === 'POST' && pathname === '/api/orders/import') {
    if (session.role !== 'manager') {
      return jsonRes({ error: 'هذه الصلاحية للمدير فقط.' }, 403);
    }
    const body = await readJsonBody(req);
    const rows = Array.isArray(body.rows) ? body.rows : [];
    if (!rows.length) return jsonRes({ error: 'لا توجد صفوف للاستيراد.' }, 400);
    if (rows.length > 2000) {
      return jsonRes({ error: 'الحد الأقصى للاستيراد في الدفعة الواحدة 2000 طلب.' }, 400);
    }

    const seen = new Set(store.orders.map((o) => o.code));
    const now = Date.now();
    let added = 0;
    let skipped = 0;

    for (const rawRow of rows) {
      const r = (rawRow && typeof rawRow === 'object' ? rawRow : {}) as Record<string, unknown>;
      const code = sanitizeCode(r.code);
      if (!code) continue;
      if (seen.has(code)) {
        skipped += 1;
        continue;
      }
      seen.add(code);
      const cidRaw = cleanStr(r.cid, 64);
      const cid = cidRaw && store.couriers.some((c) => c.id === cidRaw) ? cidRaw : '';
      const piecesVal =
        r.pieces !== undefined && r.pieces !== ''
          ? Math.round(clampNum(r.pieces, 0, LIMITS.piecesMax))
          : undefined;
      const productsVal = cleanStr(r.products, LIMITS.productsMax);
      const noteVal = cleanStr(r.note, LIMITS.noteMax);
      store.orders.push({
        code,
        st: 'deliver',
        amt: clampNum(r.amt, 0, LIMITS.amtMax),
        fee: clampNum(r.fee ?? store.cfg.fee, 0, LIMITS.feeMax),
        ...(piecesVal && piecesVal > 0 ? { pieces: piecesVal } : {}),
        ...(productsVal ? { products: productsVal } : {}),
        note: noteVal,
        cust: cleanStr(r.cust, LIMITS.custMax),
        phone: cleanStr(r.phone, LIMITS.phoneMax),
        addr: cleanStr(r.addr, LIMITS.addrMax),
        cid,
        rc: false,
        xl: true,
        settled: false,
        createdAt: now,
        updatedAt: now,
      });
      added += 1;
    }

    await saveStore(store);
    return jsonRes({ added, skipped }, 201);
  }

  const orderMatch = pathname.match(/^\/api\/orders\/([^/]+)$/);
  if (orderMatch && (method === 'PATCH' || method === 'DELETE')) {
    const code = sanitizeCode(safeDecode(orderMatch[1]));
    if (method === 'DELETE') {
      if (session.role !== 'manager') {
        return jsonRes({ error: 'هذه الصلاحية للمدير فقط.' }, 403);
      }
      const idx = store.orders.findIndex((o) => o.code === code);
      if (idx < 0) return jsonRes({ error: 'الطلب غير موجود.' }, 404);
      store.orders.splice(idx, 1);
      await saveStore(store);
      return jsonRes({ ok: true });
    }

    const order = store.orders.find((o) => o.code === code);
    if (!order) return jsonRes({ error: 'الطلب غير موجود.' }, 404);
    const body = await readJsonBody(req);

    if (session.role === 'courier') {
      if (order.cid !== session.userId) {
        return jsonRes({ error: 'لا يمكنك تعديل طلب لا يخصك.' }, 403);
      }
      if (order.settled) {
        return jsonRes({ error: 'تمت تسوية هذا الطلب ولا يمكن تعديله.' }, 403);
      }
      if (typeof body.rc === 'boolean') order.rc = body.rc;
      const result = applyDeliveryStatusUpdate(order, body, session);
      if (!result.ok) {
        return jsonRes({ error: result.error }, 400);
      }
      await saveStore(store);
      return jsonRes({ order });
    }

    if (body.fee !== undefined) order.fee = clampNum(body.fee, 0, LIMITS.feeMax);
    if (typeof body.cust === 'string') order.cust = cleanStr(body.cust, LIMITS.custMax);
    if (typeof body.phone === 'string') order.phone = cleanStr(body.phone, LIMITS.phoneMax);
    if (typeof body.addr === 'string') order.addr = cleanStr(body.addr, LIMITS.addrMax);
    if (typeof body.cid === 'string') {
      const nextCid = cleanStr(body.cid, 64);
      order.cid = nextCid && store.couriers.some((c) => c.id === nextCid) ? nextCid : '';
    }
    if (typeof body.rc === 'boolean') order.rc = body.rc;
    if (typeof body.settled === 'boolean') order.settled = body.settled;
    const result = applyDeliveryStatusUpdate(order, body, session);
    if (!result.ok) {
      return jsonRes({ error: result.error }, 400);
    }
    await saveStore(store);
    return jsonRes({ order });
  }

  return jsonRes({ error: 'Not found' }, 404);
}
