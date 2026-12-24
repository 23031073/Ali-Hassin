import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import dotenv from 'dotenv';
import express, { type Request, type Response, type NextFunction } from 'express';

dotenv.config();

const PORT = Number(process.env.PORT || 3000);
const isProduction =
  process.env.NODE_ENV === 'production' ||
  (Boolean(process.env.K_SERVICE) && fs.existsSync(path.resolve(process.cwd(), 'dist', 'index.html')));

// Persistent JSON store confined strictly inside ./data/
const DATA_DIR = path.resolve(process.cwd(), 'data');
const STORE_FILE = path.resolve(DATA_DIR, 'store.json');
if (!STORE_FILE.startsWith(DATA_DIR + path.sep)) {
  throw new Error('Invalid store path');
}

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
  cfg: StoredCfg;
  couriers: StoredCourier[];
  orders: StoredOrder[];
  companies: StoredCompany[];
  scanLogs: StoredScanLog[];
}

interface SessionRecord {
  token: string;
  role: 'manager' | 'courier';
  userId: string;
  name: string;
  username: string;
  expiresAt: number;
}

interface AuthRequest extends Request {
  session?: SessionRecord;
}

// Ephemeral in-memory session signing & storage (no client storage needed)
const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');
const SESSION_TTL_MS = 24 * 60 * 60 * 1000;
const sessions = new Map<string, SessionRecord>();

// Simple in-memory rate limiter for auth endpoints
const authAttempts = new Map<string, { count: number; resetAt: number }>();
const AUTH_RATE_MAX = 20;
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

function defaultStore(): StoreData {
  return {
    managerPasscodeHash: '',
    cfg: { fee: 3000, ret: 0, updatedAt: Date.now() },
    couriers: [],
    orders: [],
    companies: [],
    scanLogs: [],
  };
}

function ensureDataDir(): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

function loadStore(): StoreData {
  ensureDataDir();
  if (!fs.existsSync(STORE_FILE)) {
    return defaultStore();
  }
  try {
    const raw = fs.readFileSync(STORE_FILE, 'utf8');
    const parsed = JSON.parse(raw) as Partial<StoreData>;
    return {
      managerPasscodeHash:
        typeof parsed.managerPasscodeHash === 'string' ? parsed.managerPasscodeHash : '',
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
      couriers: Array.isArray(parsed.couriers) ? parsed.couriers : [],
      orders: Array.isArray(parsed.orders) ? parsed.orders : [],
      companies: Array.isArray(parsed.companies) ? parsed.companies : [],
      scanLogs: Array.isArray(parsed.scanLogs) ? parsed.scanLogs : [],
    };
  } catch {
    return defaultStore();
  }
}

let store: StoreData = loadStore();

function saveStore(): void {
  ensureDataDir();
  const tmpFile = path.resolve(DATA_DIR, `store.${crypto.randomBytes(6).toString('hex')}.tmp`);
  if (!tmpFile.startsWith(DATA_DIR + path.sep)) {
    throw new Error('Invalid temp store path');
  }
  fs.writeFileSync(tmpFile, JSON.stringify(store, null, 2), 'utf8');
  fs.renameSync(tmpFile, STORE_FILE);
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

function verifyManagerPasscode(input: string): boolean {
  const envPass = getEnvManagerPasscode();
  if (envPass) {
    const a = crypto.createHmac('sha256', SESSION_SECRET).update(input).digest();
    const b = crypto.createHmac('sha256', SESSION_SECRET).update(envPass).digest();
    return crypto.timingSafeEqual(a, b);
  }
  if (store.managerPasscodeHash) {
    return verifyPasscodeHash(input, store.managerPasscodeHash);
  }
  return false;
}

function needsManagerSetup(): boolean {
  return !getEnvManagerPasscode() && !store.managerPasscodeHash;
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

function createSession(
  role: 'manager' | 'courier',
  userId: string,
  name: string,
  username: string
): SessionRecord {
  const token = crypto.randomBytes(32).toString('hex');
  const rec: SessionRecord = {
    token,
    role,
    userId,
    name,
    username,
    expiresAt: Date.now() + SESSION_TTL_MS,
  };
  sessions.set(token, rec);
  return rec;
}

function revokeUserSessions(userId: string): void {
  for (const [token, rec] of sessions.entries()) {
    if (rec.userId === userId) {
      sessions.delete(token);
    }
  }
}

function getBearerToken(req: Request): string {
  const header = req.headers.authorization;
  if (!header || typeof header !== 'string') return '';
  const match = header.match(/^Bearer\s+([a-f0-9]{32,128})$/i);
  return match ? match[1] : '';
}

function requireAuth(req: AuthRequest, res: Response, next: NextFunction): void {
  const token = getBearerToken(req);
  if (!token) {
    res.status(401).json({ error: 'يرجى تسجيل الدخول أولاً.' });
    return;
  }
  const rec = sessions.get(token);
  if (!rec || Date.now() > rec.expiresAt) {
    if (rec) sessions.delete(token);
    res.status(401).json({ error: 'انتهت الجلسة. يرجى تسجيل الدخول مجدداً.' });
    return;
  }
  if (rec.role === 'courier') {
    const courier = store.couriers.find((c) => c.id === rec.userId);
    if (!courier || !courier.active) {
      sessions.delete(token);
      res.status(403).json({ error: 'تم إيقاف حساب المندوب من قبل المدير.' });
      return;
    }
    rec.name = courier.name;
  }
  req.session = rec;
  next();
}

function requireManager(req: AuthRequest, res: Response, next: NextFunction): void {
  if (!req.session || req.session.role !== 'manager') {
    res.status(403).json({ error: 'هذه الصلاحية للمدير فقط.' });
    return;
  }
  next();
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
  session: SessionRecord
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

const app = express();
app.set('trust proxy', 1);
app.disable('x-powered-by');
app.use(express.json({ limit: '2mb' }));

// Security headers (no wildcard CORS)
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  next();
});

// ---------------------------------------------------------
// Authentication Routes (Passcode-Based, No Google Needed)
// ---------------------------------------------------------
app.get('/api/auth/status', (_req, res) => {
  res.json({
    needsManagerSetup: needsManagerSetup(),
    managerPasscodeManagedByEnv: Boolean(getEnvManagerPasscode()),
  });
});

app.post('/api/auth/setup-manager', (req, res) => {
  const ip = req.ip || 'unknown';
  if (!checkAuthRate(ip)) {
    res.status(429).json({ error: 'محاولات كثيرة. انتظر قليلاً ثم أعد المحاولة.' });
    return;
  }
  if (!needsManagerSetup()) {
    res.status(409).json({ error: 'تم تعيين رمز المدير مسبقاً.' });
    return;
  }
  const passcode = cleanStr(req.body?.passcode, LIMITS.passcodeMax);
  if (passcode.length < LIMITS.passcodeMin) {
    res.status(400).json({ error: 'يجب أن يتكون الرمز من 4 أحرف أو أرقام على الأقل.' });
    return;
  }

  store.managerPasscodeHash = hashPasscode(passcode);
  saveStore();

  const session = createSession('manager', 'manager', 'المدير', 'manager');
  res.status(201).json({
    token: session.token,
    user: { role: session.role, id: session.userId, name: session.name, username: session.username },
  });
});

app.post('/api/auth/manager-login', (req, res) => {
  const ip = req.ip || 'unknown';
  if (!checkAuthRate(ip)) {
    res.status(429).json({ error: 'محاولات كثيرة. انتظر قليلاً ثم أعد المحاولة.' });
    return;
  }
  if (needsManagerSetup()) {
    res.status(409).json({ error: 'لم يتم تعيين رمز المدير بعد.', needsManagerSetup: true });
    return;
  }
  const passcode = cleanStr(req.body?.passcode, LIMITS.passcodeMax);
  if (!verifyManagerPasscode(passcode)) {
    res.status(401).json({ error: 'رمز المدير غير صحيح.' });
    return;
  }

  const session = createSession('manager', 'manager', 'المدير', 'manager');
  res.json({
    token: session.token,
    user: { role: session.role, id: session.userId, name: session.name, username: session.username },
  });
});

app.post('/api/auth/courier-login', (req, res) => {
  const ip = req.ip || 'unknown';
  if (!checkAuthRate(ip)) {
    res.status(429).json({ error: 'محاولات كثيرة. انتظر قليلاً ثم أعد المحاولة.' });
    return;
  }
  const username = sanitizeUsername(req.body?.username);
  const passcode = cleanStr(req.body?.passcode, LIMITS.passcodeMax);
  if (!username || !passcode) {
    res.status(400).json({ error: 'يرجى إدخال اسم الدخول والرمز السري.' });
    return;
  }

  const courier = store.couriers.find((c) => c.username === username);
  if (!courier || !verifyPasscodeHash(passcode, courier.passcodeHash)) {
    res.status(401).json({ error: 'بيانات الدخول غير صحيحة.' });
    return;
  }
  if (!courier.active) {
    res.status(403).json({ error: 'تم إيقاف حسابك مؤقتاً من قبل المدير.' });
    return;
  }

  const session = createSession('courier', courier.id, courier.name, courier.username);
  res.json({
    token: session.token,
    user: { role: session.role, id: session.userId, name: session.name, username: session.username },
  });
});

app.get('/api/auth/me', requireAuth, (req: AuthRequest, res) => {
  const s = req.session!;
  res.json({
    user: { role: s.role, id: s.userId, name: s.name, username: s.username },
    managerPasscodeManagedByEnv: Boolean(getEnvManagerPasscode()),
  });
});

app.post('/api/auth/logout', (req, res) => {
  const token = getBearerToken(req);
  if (token) sessions.delete(token);
  res.json({ ok: true });
});

app.put('/api/auth/manager-passcode', requireAuth, requireManager, (req, res) => {
  if (getEnvManagerPasscode()) {
    res.status(400).json({
      error: 'رمز المدير يُدار عبر متغير البيئة MANAGER_PASSCODE في الإعدادات.',
    });
    return;
  }
  const currentPasscode = cleanStr(req.body?.currentPasscode, LIMITS.passcodeMax);
  const newPasscode = cleanStr(req.body?.newPasscode, LIMITS.passcodeMax);
  if (!verifyManagerPasscode(currentPasscode)) {
    res.status(401).json({ error: 'الرمز الحالي غير صحيح.' });
    return;
  }
  if (newPasscode.length < LIMITS.passcodeMin) {
    res.status(400).json({ error: 'الرمز الجديد يجب أن يكون 4 أحرف أو أرقام على الأقل.' });
    return;
  }
  store.managerPasscodeHash = hashPasscode(newPasscode);
  saveStore();
  res.json({ ok: true });
});

// ---------------------------------------------------------
// Scoped Data & Settings Routes
// ---------------------------------------------------------
app.get('/api/data', requireAuth, (req: AuthRequest, res) => {
  const s = req.session!;
  if (s.role === 'manager') {
    const orders = [...store.orders].sort((a, b) => b.updatedAt - a.updatedAt);
    const companies = [...store.companies].sort((a, b) => b.updatedAt - a.updatedAt);
    const scanLogs = [...store.scanLogs].sort((a, b) => b.createdAt - a.createdAt).slice(0, 500);
    res.json({
      cfg: store.cfg,
      orders,
      couriers: store.couriers.map(sanitizeCourier),
      companies,
      scanLogs,
      managerPasscodeManagedByEnv: Boolean(getEnvManagerPasscode()),
    });
    return;
  }

  const orders = store.orders
    .filter((o) => o.cid === s.userId)
    .sort((a, b) => b.updatedAt - a.updatedAt);
  res.json({
    cfg: store.cfg,
    orders,
    couriers: [],
    companies: [],
    scanLogs: [],
    managerPasscodeManagedByEnv: false,
  });
});

// ---------------------------------------------------------
// Companies Routes (Manager Only)
// ---------------------------------------------------------
app.post('/api/companies', requireAuth, requireManager, (req, res) => {
  const name = cleanStr(req.body?.name, 120);
  if (!name) {
    res.status(400).json({ error: 'يرجى إدخال اسم الشركة.' });
    return;
  }
  const now = Date.now();
  const company: StoredCompany = {
    id: `co_${crypto.randomBytes(6).toString('hex')}`,
    name,
    ordersCount: clampNum(req.body?.ordersCount, 0, 1000000),
    amount: clampNum(req.body?.amount, 0, 1000000000),
    note: cleanStr(req.body?.note, 300),
    createdAt: now,
    updatedAt: now,
  };
  store.companies.push(company);
  saveStore();
  res.status(201).json({ company });
});

app.patch('/api/companies/:id', requireAuth, requireManager, (req, res) => {
  const company = store.companies.find((c) => c.id === req.params.id);
  if (!company) {
    res.status(404).json({ error: 'الشركة غير موجودة.' });
    return;
  }
  if (typeof req.body?.name === 'string') {
    const cleanName = cleanStr(req.body.name, 120);
    if (!cleanName) {
      res.status(400).json({ error: 'يرجى إدخال اسم الشركة.' });
      return;
    }
    company.name = cleanName;
  }
  if (req.body?.ordersCount !== undefined) {
    company.ordersCount = clampNum(req.body.ordersCount, 0, 1000000);
  }
  if (req.body?.amount !== undefined) {
    company.amount = clampNum(req.body.amount, 0, 1000000000);
  }
  if (typeof req.body?.note === 'string') {
    company.note = cleanStr(req.body.note, 300);
  }
  company.updatedAt = Date.now();
  saveStore();
  res.json({ company });
});

app.delete('/api/companies/:id', requireAuth, requireManager, (req, res) => {
  const idx = store.companies.findIndex((c) => c.id === req.params.id);
  if (idx < 0) {
    res.status(404).json({ error: 'الشركة غير موجودة.' });
    return;
  }
  store.companies.splice(idx, 1);
  saveStore();
  res.json({ ok: true });
});

app.put('/api/cfg', requireAuth, requireManager, (req, res) => {
  const fee = clampNum(req.body?.fee, 0, LIMITS.feeMax);
  const ret = clampNum(req.body?.ret, 0, LIMITS.feeMax);
  store.cfg = { fee, ret, updatedAt: Date.now() };
  saveStore();
  res.json({ cfg: store.cfg });
});

// ---------------------------------------------------------
// Courier Account Management (Manager Only)
// ---------------------------------------------------------
app.post('/api/couriers', requireAuth, requireManager, (req, res) => {
  const name = cleanStr(req.body?.name, LIMITS.nameMax);
  const phone = cleanStr(req.body?.phone, LIMITS.phoneMax);
  const username = sanitizeUsername(req.body?.username);
  const passcode = cleanStr(req.body?.passcode, LIMITS.passcodeMax);

  if (!name) {
    res.status(400).json({ error: 'يرجى إدخال اسم المندوب.' });
    return;
  }
  if (!username || username.length < 2) {
    res.status(400).json({ error: 'اسم الدخول يجب أن يحتوي على حرفين/رقمين إنجليزيين على الأقل.' });
    return;
  }
  if (passcode.length < LIMITS.passcodeMin) {
    res.status(400).json({ error: 'الرمز السري يجب أن يتكون من 4 أحرف أو أرقام على الأقل.' });
    return;
  }
  if (store.couriers.some((c) => c.username === username)) {
    res.status(409).json({ error: 'اسم الدخول مستخدم بالفعل لمندوب آخر.' });
    return;
  }

  const now = Date.now();
  const courier: StoredCourier = {
    id: `c_${crypto.randomBytes(6).toString('hex')}`,
    name,
    phone,
    username,
    passcodeHash: hashPasscode(passcode),
    active: true,
    createdAt: now,
    updatedAt: now,
  };
  store.couriers.push(courier);
  saveStore();
  res.status(201).json({ courier: sanitizeCourier(courier) });
});

app.patch('/api/couriers/:id', requireAuth, requireManager, (req, res) => {
  const courier = store.couriers.find((c) => c.id === req.params.id);
  if (!courier) {
    res.status(404).json({ error: 'المندوب غير موجود.' });
    return;
  }

  if (typeof req.body?.name === 'string') {
    const cleanName = cleanStr(req.body.name, LIMITS.nameMax);
    if (cleanName) courier.name = cleanName;
  }
  if (typeof req.body?.phone === 'string') {
    courier.phone = cleanStr(req.body.phone, LIMITS.phoneMax);
  }
  if (typeof req.body?.active === 'boolean') {
    courier.active = req.body.active;
    if (!courier.active) revokeUserSessions(courier.id);
  }
  if (typeof req.body?.passcode === 'string' && req.body.passcode.trim().length > 0) {
    const nextPass = cleanStr(req.body.passcode, LIMITS.passcodeMax);
    if (nextPass.length < LIMITS.passcodeMin) {
      res.status(400).json({ error: 'الرمز الجديد يجب أن يكون 4 أحرف أو أرقام على الأقل.' });
      return;
    }
    courier.passcodeHash = hashPasscode(nextPass);
    revokeUserSessions(courier.id);
  }

  courier.updatedAt = Date.now();
  saveStore();
  res.json({ courier: sanitizeCourier(courier) });
});

app.delete('/api/couriers/:id', requireAuth, requireManager, (req, res) => {
  const idx = store.couriers.findIndex((c) => c.id === req.params.id);
  if (idx < 0) {
    res.status(404).json({ error: 'المندوب غير موجود.' });
    return;
  }
  const [removed] = store.couriers.splice(idx, 1);
  revokeUserSessions(removed.id);
  // Unassign their unsettled orders cleanly
  for (const o of store.orders) {
    if (o.cid === removed.id && !o.settled) {
      o.cid = '';
      o.updatedAt = Date.now();
    }
  }
  saveStore();
  res.json({ ok: true });
});

app.post('/api/couriers/:id/settle', requireAuth, requireManager, (req, res) => {
  const courier = store.couriers.find((c) => c.id === req.params.id);
  if (!courier) {
    res.status(404).json({ error: 'المندوب غير موجود.' });
    return;
  }
  let count = 0;
  const now = Date.now();
  for (const o of store.orders) {
    if (o.cid === courier.id && !o.settled && (dueOfOrder(o, store.cfg) > 0 || o.st === 'delivered')) {
      o.settled = true;
      o.updatedAt = now;
      count += 1;
    }
  }
  saveStore();
  res.json({ settledCount: count });
});

// ---------------------------------------------------------
// Orders Routes (Strictly Scoped by Role)
// ---------------------------------------------------------
app.post('/api/orders/scan', requireAuth, (req: AuthRequest, res) => {
  const s = req.session!;
  const code = sanitizeCode(req.body?.code);
  const rawSource = req.body?.source;
  const source: 'camera' | 'scanner' | 'manual' =
    rawSource === 'camera' || rawSource === 'scanner' ? rawSource : 'manual';

  if (!code) {
    res.status(400).json({ error: 'رقم الباركود غير صالح.' });
    return;
  }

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
      actorId: s.userId,
      actorName: s.name,
      actorRole: s.role,
      source,
      createdAt: now,
    };
    store.scanLogs = [entry, ...store.scanLogs].slice(0, 500);
  };

  const existing = store.orders.find((o) => o.code === code);
  if (!existing) {
    const msg = 'الطلب غير موجود';
    recordLog('not_found', false, msg);
    saveStore();
    res.json({ ok: false, action: 'not_found', msg });
    return;
  }

  if (s.role === 'courier') {
    if (existing.cid && existing.cid !== s.userId) {
      const msg = `الطلب #${code} مسجل لدى مندوب آخر ولا يمكن نقله تلقائياً`;
      recordLog('other', false, msg);
      saveStore();
      res.json({ ok: false, action: 'other', msg });
      return;
    }
    if (existing.settled) {
      const msg = `الطلب #${code} مسوّى مسبقاً ولا يمكن إضافته`;
      recordLog('settled', false, msg);
      saveStore();
      res.json({ ok: false, action: 'settled', msg });
      return;
    }
    if (existing.cid === s.userId && existing.rc !== false) {
      const msg = 'الطلب مضاف مسبقاً';
      recordLog('duplicate', false, msg);
      saveStore();
      res.json({ ok: false, action: 'duplicate', msg, order: existing });
      return;
    }

    const action: 'claimed' | 'received' = !existing.cid ? 'claimed' : 'received';
    existing.cid = s.userId;
    existing.rc = true;
    existing.addedByScan = true;
    existing.scannedBy = s.name;
    existing.scannedById = s.userId;
    existing.scannedAt = now;
    existing.updatedAt = now;
    const msg =
      action === 'claimed'
        ? `تمت إضافة الطلب #${code} بنجاح إلى قائمتك`
        : `تم التحقق وإضافة الطلب #${code} إلى قائمتك`;
    recordLog(action, true, msg);
    saveStore();
    res.json({ ok: true, action, msg, order: existing });
    return;
  }

  // Manager scan: verify existing order without creating a blank order
  if (existing.rc === false) {
    existing.rc = true;
    existing.addedByScan = true;
    existing.scannedBy = s.name;
    existing.scannedById = s.userId;
    existing.scannedAt = now;
    existing.updatedAt = now;
    const msg = `تم التحقق من الطلب #${code} وتسجيل مسحه`;
    recordLog('received', true, msg);
    saveStore();
    res.json({ ok: true, action: 'received', msg, order: existing });
    return;
  }
  const msg = 'الطلب مضاف مسبقاً';
  recordLog('duplicate', false, msg);
  saveStore();
  res.json({ ok: false, action: 'duplicate', msg, order: existing });
});

app.post('/api/orders/import', requireAuth, requireManager, (req, res) => {
  const rows = Array.isArray(req.body?.rows) ? req.body.rows : [];
  if (!rows.length) {
    res.status(400).json({ error: 'لا توجد صفوف للاستيراد.' });
    return;
  }
  if (rows.length > 2000) {
    res.status(400).json({ error: 'الحد الأقصى للاستيراد في الدفعة الواحدة 2000 طلب.' });
    return;
  }

  const seen = new Set(store.orders.map((o) => o.code));
  const now = Date.now();
  let added = 0;
  let skipped = 0;

  for (const r of rows) {
    const code = sanitizeCode(r?.code);
    if (!code) continue;
    if (seen.has(code)) {
      skipped += 1;
      continue;
    }
    seen.add(code);
    const cidRaw = cleanStr(r?.cid, 64);
    const cid =
      cidRaw && store.couriers.some((c) => c.id === cidRaw) ? cidRaw : '';
    const piecesVal =
      r?.pieces !== undefined && r?.pieces !== ''
        ? Math.round(clampNum(r.pieces, 0, LIMITS.piecesMax))
        : undefined;
    const productsVal = cleanStr(r?.products, LIMITS.productsMax);
    const noteVal = cleanStr(r?.note, LIMITS.noteMax);
    store.orders.push({
      code,
      st: 'deliver',
      amt: clampNum(r?.amt, 0, LIMITS.amtMax),
      fee: clampNum(r?.fee ?? store.cfg.fee, 0, LIMITS.feeMax),
      ...(piecesVal && piecesVal > 0 ? { pieces: piecesVal } : {}),
      ...(productsVal ? { products: productsVal } : {}),
      note: noteVal,
      cust: cleanStr(r?.cust, LIMITS.custMax),
      phone: cleanStr(r?.phone, LIMITS.phoneMax),
      addr: cleanStr(r?.addr, LIMITS.addrMax),
      cid,
      rc: false,
      xl: true,
      settled: false,
      createdAt: now,
      updatedAt: now,
    });
    added += 1;
  }

  saveStore();
  res.status(201).json({ added, skipped });
});

app.patch('/api/orders/:code', requireAuth, (req: AuthRequest, res) => {
  const s = req.session!;
  const code = sanitizeCode(req.params.code);
  const order = store.orders.find((o) => o.code === code);
  if (!order) {
    res.status(404).json({ error: 'الطلب غير موجود.' });
    return;
  }

  if (s.role === 'courier') {
    if (order.cid !== s.userId) {
      res.status(403).json({ error: 'لا يمكنك تعديل طلب لا يخصك.' });
      return;
    }
    if (order.settled) {
      res.status(403).json({ error: 'تمت تسوية هذا الطلب ولا يمكن تعديله.' });
      return;
    }
    if (typeof req.body?.rc === 'boolean') {
      order.rc = req.body.rc;
    }
    const result = applyDeliveryStatusUpdate(
      order,
      (req.body || {}) as Record<string, unknown>,
      s
    );
    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }
    saveStore();
    res.json({ order });
    return;
  }

  // Manager can update all mutable fields while preserving originalAmt & history
  if (req.body?.fee !== undefined) {
    order.fee = clampNum(req.body.fee, 0, LIMITS.feeMax);
  }
  if (typeof req.body?.cust === 'string') {
    order.cust = cleanStr(req.body.cust, LIMITS.custMax);
  }
  if (typeof req.body?.phone === 'string') {
    order.phone = cleanStr(req.body.phone, LIMITS.phoneMax);
  }
  if (typeof req.body?.addr === 'string') {
    order.addr = cleanStr(req.body.addr, LIMITS.addrMax);
  }
  if (typeof req.body?.cid === 'string') {
    const nextCid = cleanStr(req.body.cid, 64);
    order.cid =
      nextCid && store.couriers.some((c) => c.id === nextCid) ? nextCid : '';
  }
  if (typeof req.body?.rc === 'boolean') {
    order.rc = req.body.rc;
  }
  if (typeof req.body?.settled === 'boolean') {
    order.settled = req.body.settled;
  }
  const result = applyDeliveryStatusUpdate(
    order,
    (req.body || {}) as Record<string, unknown>,
    s
  );
  if (!result.ok) {
    res.status(400).json({ error: result.error });
    return;
  }
  saveStore();
  res.json({ order });
});

app.delete('/api/orders/:code', requireAuth, requireManager, (req, res) => {
  const code = sanitizeCode(req.params.code);
  const idx = store.orders.findIndex((o) => o.code === code);
  if (idx < 0) {
    res.status(404).json({ error: 'الطلب غير موجود.' });
    return;
  }
  store.orders.splice(idx, 1);
  saveStore();
  res.json({ ok: true });
});

// Unknown API route returns JSON 404
app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'Not found' });
});

async function startServer(): Promise<void> {
  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.use((_req, res) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Zaman Orders server running on http://0.0.0.0:${PORT}`);
  });
}

void startServer();
