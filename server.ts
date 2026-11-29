import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import dotenv from 'dotenv';
import express from 'express';
import type {NextFunction, Request, Response} from 'express';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const SESSION_SECRET =
  process.env.SESSION_SECRET && process.env.SESSION_SECRET.length >= 16
    ? process.env.SESSION_SECRET
    : crypto.randomBytes(32).toString('hex');

const DATA_DIR = path.resolve(__dirname, 'data');
const STORE_FILE = path.resolve(DATA_DIR, 'store.json');
const BACKUPS_DIR = path.resolve(DATA_DIR, 'backups');

const CATEGORIES = [
  'Refrigerator',
  'Aircon',
  'Washing Machine',
  'Smart TV',
  'Audio Video',
  'Small Appliances',
  'Gadgets',
  'Furnitures',
  'Others',
] as const;

type InventoryCategory = (typeof CATEGORIES)[number];
type CurrencyCode = 'PHP' | 'USD';
type UserRole = 'admin' | 'staff';

interface StoredAccount {
  id: string;
  username: string;
  passwordHash: string;
  role: UserRole;
  createdAt: string;
}

interface InventoryItem {
  id: string;
  brand: string;
  model: string;
  category: InventoryCategory;
  displayQty: number;
  stockQty: number;
  unitPrice: number;
  updatedAt: string;
  updatedBy: string;
}

interface SaleRecord {
  id: string;
  itemId: string;
  brand: string;
  model: string;
  category: InventoryCategory;
  qtySold: number;
  unitPrice: number;
  totalAmount: number;
  source: 'stock' | 'display' | 'direct';
  soldBy: string;
  monthKey: string;
  timestamp: string;
}

interface BackupSnapshotMeta {
  id: string;
  createdAt: string;
  createdBy: string;
  note: string;
  itemCount: number;
  saleCount: number;
  totalInventoryValue: number;
  checksum: string;
}

interface BackupPayload {
  items: InventoryItem[];
  sales: SaleRecord[];
  currency: CurrencyCode;
}

interface BackupFileBundle {
  version: 1;
  id: string;
  createdAt: string;
  createdBy: string;
  note: string;
  checksum: string;
  payload: BackupPayload;
}

interface AppStore {
  adminAccount: StoredAccount | null;
  users: StoredAccount[];
  items: InventoryItem[];
  sales: SaleRecord[];
  backups: BackupSnapshotMeta[];
  settings: {
    currency: CurrencyCode;
    autoBackup: boolean;
  };
}

interface AuthSessionPayload {
  uid: string;
  username: string;
  role: UserRole;
  exp: number;
}

interface AuthenticatedRequest extends Request {
  user?: AuthSessionPayload;
}

function ensureStorageDirs(): void {
  fs.mkdirSync(DATA_DIR, {recursive: true});
  fs.mkdirSync(BACKUPS_DIR, {recursive: true});
}

function createDefaultStore(): AppStore {
  return {
    adminAccount: null,
    users: [],
    items: [],
    sales: [],
    backups: [],
    settings: {
      currency: 'PHP',
      autoBackup: true,
    },
  };
}

function readStore(): AppStore {
  ensureStorageDirs();
  if (!fs.existsSync(STORE_FILE)) {
    const initial = createDefaultStore();
    writeStore(initial);
    return initial;
  }
  try {
    const raw = fs.readFileSync(STORE_FILE, 'utf8');
    const parsed = JSON.parse(raw) as Partial<AppStore>;
    return {
      adminAccount: parsed.adminAccount ?? null,
      users: Array.isArray(parsed.users) ? parsed.users : [],
      items: Array.isArray(parsed.items) ? parsed.items : [],
      sales: Array.isArray(parsed.sales) ? parsed.sales : [],
      backups: Array.isArray(parsed.backups) ? parsed.backups : [],
      settings: {
        currency: parsed.settings?.currency === 'USD' ? 'USD' : 'PHP',
        autoBackup: parsed.settings?.autoBackup !== false,
      },
    };
  } catch {
    const fallback = createDefaultStore();
    writeStore(fallback);
    return fallback;
  }
}

function writeStore(store: AppStore): void {
  ensureStorageDirs();
  const tempPath = path.resolve(DATA_DIR, `store.${crypto.randomUUID()}.tmp`);
  fs.writeFileSync(tempPath, JSON.stringify(store, null, 2), 'utf8');
  fs.renameSync(tempPath, STORE_FILE);
}

function isValidId(id: string): boolean {
  return /^[a-zA-Z0-9_\-]{1,128}$/.test(id);
}

function isValidCategory(cat: unknown): cat is InventoryCategory {
  return typeof cat === 'string' && (CATEGORIES as readonly string[]).includes(cat);
}

function sanitizeText(val: unknown, maxLen: number): string {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, maxLen);
}

function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPasswordHash(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  if (!salt || !keyHex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const storedBuf = Buffer.from(keyHex, 'hex');
  if (derived.length !== storedBuf.length) return false;
  return crypto.timingSafeEqual(derived, storedBuf);
}

function safeEqualStrings(a: string, b: string): boolean {
  const hashA = crypto.createHash('sha256').update(a).digest();
  const hashB = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

function hasEnvAdmin(): boolean {
  const user = process.env.ADMIN_USERNAME?.trim() || '';
  const pass = process.env.ADMIN_PASSWORD || '';
  return user.length > 0 && pass.length > 0;
}

function signSessionToken(payload: AuthSessionPayload): string {
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

function verifySessionToken(token: string): AuthSessionPayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  if (!encoded || !sig) return null;
  const expectedSig = crypto.createHmac('sha256', SESSION_SECRET).update(encoded).digest('base64url');
  if (!safeEqualStrings(sig, expectedSig)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as AuthSessionPayload;
    if (!parsed || typeof parsed.exp !== 'number' || Date.now() > parsed.exp) {
      return null;
    }
    if (!parsed.uid || !parsed.username || (parsed.role !== 'admin' && parsed.role !== 'staff')) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function computePayloadChecksum(payload: BackupPayload): string {
  return crypto.createHash('sha256').update(JSON.stringify(payload)).digest('hex');
}

function computeTotalInventoryValue(items: InventoryItem[]): number {
  return items.reduce((sum, item) => sum + (item.displayQty + item.stockQty) * item.unitPrice, 0);
}

function createBackupSnapshot(store: AppStore, createdBy: string, note: string): BackupSnapshotMeta {
  ensureStorageDirs();
  const id = `bkp_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
  const createdAt = new Date().toISOString();
  const payload: BackupPayload = {
    items: store.items,
    sales: store.sales,
    currency: store.settings.currency,
  };
  const checksum = computePayloadChecksum(payload);
  const bundle: BackupFileBundle = {
    version: 1,
    id,
    createdAt,
    createdBy,
    note: note.slice(0, 120),
    checksum,
    payload,
  };

  const targetPath = path.resolve(BACKUPS_DIR, `${id}.json`);
  if (!targetPath.startsWith(BACKUPS_DIR + path.sep)) {
    throw new Error('Invalid backup path');
  }
  const tmpPath = path.resolve(BACKUPS_DIR, `${id}.${crypto.randomUUID()}.tmp`);
  fs.writeFileSync(tmpPath, JSON.stringify(bundle, null, 2), 'utf8');
  fs.renameSync(tmpPath, targetPath);

  const meta: BackupSnapshotMeta = {
    id,
    createdAt,
    createdBy,
    note: bundle.note,
    itemCount: store.items.length,
    saleCount: store.sales.length,
    totalInventoryValue: computeTotalInventoryValue(store.items),
    checksum,
  };

  store.backups.unshift(meta);
  if (store.backups.length > 30) {
    const removed = store.backups.splice(30);
    for (const old of removed) {
      if (isValidId(old.id)) {
        const oldPath = path.resolve(BACKUPS_DIR, `${old.id}.json`);
        if (oldPath.startsWith(BACKUPS_DIR + path.sep) && fs.existsSync(oldPath)) {
          fs.unlinkSync(oldPath);
        }
      }
    }
  }
  return meta;
}

function currentMonthKey(date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  return `${year}-${month}`;
}

function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({error: 'Authentication required.'});
    return;
  }
  const token = authHeader.slice(7).trim();
  const session = verifySessionToken(token);
  if (!session) {
    res.status(401).json({error: 'Session expired or invalid. Please sign in again.'});
    return;
  }
  req.user = session;
  next();
}

function requireAdmin(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  if (!req.user || req.user.role !== 'admin') {
    res.status(403).json({error: 'Administrator privileges required for this action.'});
    return;
  }
  next();
}

function validateUsername(username: string): boolean {
  return /^[a-zA-Z0-9_.-]{3,32}$/.test(username);
}

function isValidImportedItem(raw: unknown): raw is InventoryItem {
  if (!raw || typeof raw !== 'object') return false;
  const item = raw as Record<string, unknown>;
  return (
    typeof item.id === 'string' &&
    isValidId(item.id) &&
    typeof item.brand === 'string' &&
    item.brand.trim().length > 0 &&
    item.brand.length <= 80 &&
    typeof item.model === 'string' &&
    item.model.trim().length > 0 &&
    item.model.length <= 100 &&
    isValidCategory(item.category) &&
    typeof item.displayQty === 'number' &&
    Number.isInteger(item.displayQty) &&
    item.displayQty >= 0 &&
    typeof item.stockQty === 'number' &&
    Number.isInteger(item.stockQty) &&
    item.stockQty >= 0 &&
    typeof item.unitPrice === 'number' &&
    Number.isFinite(item.unitPrice) &&
    item.unitPrice >= 0 &&
    typeof item.updatedAt === 'string' &&
    typeof item.updatedBy === 'string'
  );
}

function isValidImportedSale(raw: unknown): raw is SaleRecord {
  if (!raw || typeof raw !== 'object') return false;
  const sale = raw as Record<string, unknown>;
  return (
    typeof sale.id === 'string' &&
    isValidId(sale.id) &&
    typeof sale.itemId === 'string' &&
    typeof sale.brand === 'string' &&
    typeof sale.model === 'string' &&
    isValidCategory(sale.category) &&
    typeof sale.qtySold === 'number' &&
    Number.isInteger(sale.qtySold) &&
    sale.qtySold > 0 &&
    typeof sale.unitPrice === 'number' &&
    Number.isFinite(sale.unitPrice) &&
    sale.unitPrice >= 0 &&
    typeof sale.totalAmount === 'number' &&
    Number.isFinite(sale.totalAmount) &&
    sale.totalAmount >= 0 &&
    (sale.source === 'stock' || sale.source === 'display' || sale.source === 'direct') &&
    typeof sale.soldBy === 'string' &&
    typeof sale.monthKey === 'string' &&
    /^\d{4}-\d{2}$/.test(sale.monthKey) &&
    typeof sale.timestamp === 'string'
  );
}

async function startServer(): Promise<void> {
  ensureStorageDirs();
  const app = express();
  app.use(express.json({limit: '5mb'}));

  app.get('/api/auth/status', (_req: Request, res: Response) => {
    const store = readStore();
    const envAdminConfigured = hasEnvAdmin();
    res.json({
      envAdminConfigured,
      needsAdminSetup: !envAdminConfigured && store.adminAccount === null,
    });
  });

  app.post('/api/auth/setup-admin', (req: Request, res: Response) => {
    const store = readStore();
    if (hasEnvAdmin() || store.adminAccount !== null) {
      res.status(409).json({error: 'Administrator account is already configured.'});
      return;
    }

    const username = sanitizeText(req.body?.username, 32);
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    if (!validateUsername(username)) {
      res.status(400).json({error: 'Username must be 3-32 characters (letters, numbers, _, ., -).'});
      return;
    }
    if (password.length < 6 || password.length > 128) {
      res.status(400).json({error: 'Password must be between 6 and 128 characters.'});
      return;
    }
    if (store.users.some((u) => u.username.toLowerCase() === username.toLowerCase())) {
      res.status(409).json({error: 'Username is already in use by an employee account.'});
      return;
    }

    const adminAccount: StoredAccount = {
      id: `usr_admin_${crypto.randomBytes(6).toString('hex')}`,
      username,
      passwordHash: hashPassword(password),
      role: 'admin',
      createdAt: new Date().toISOString(),
    };

    store.adminAccount = adminAccount;
    writeStore(store);

    const token = signSessionToken({
      uid: adminAccount.id,
      username: adminAccount.username,
      role: 'admin',
      exp: Date.now() + 1000 * 60 * 60 * 12,
    });

    res.status(201).json({
      token,
      user: {
        id: adminAccount.id,
        username: adminAccount.username,
        role: 'admin',
      },
    });
  });

  app.post('/api/auth/register', (req: Request, res: Response) => {
    const username = sanitizeText(req.body?.username, 32);
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    if (!validateUsername(username)) {
      res.status(400).json({error: 'Username must be 3-32 characters (letters, numbers, _, ., -).'});
      return;
    }
    if (password.length < 6 || password.length > 128) {
      res.status(400).json({error: 'Password must be between 6 and 128 characters.'});
      return;
    }

    const store = readStore();
    const envAdminUsername = process.env.ADMIN_USERNAME?.trim() || '';
    if (
      (envAdminUsername && envAdminUsername.toLowerCase() === username.toLowerCase()) ||
      (store.adminAccount && store.adminAccount.username.toLowerCase() === username.toLowerCase()) ||
      store.users.some((u) => u.username.toLowerCase() === username.toLowerCase())
    ) {
      res.status(409).json({error: 'That username is already registered.'});
      return;
    }

    const newUser: StoredAccount = {
      id: `usr_${crypto.randomBytes(8).toString('hex')}`,
      username,
      passwordHash: hashPassword(password),
      role: 'staff',
      createdAt: new Date().toISOString(),
    };

    store.users.push(newUser);
    writeStore(store);

    const token = signSessionToken({
      uid: newUser.id,
      username: newUser.username,
      role: 'staff',
      exp: Date.now() + 1000 * 60 * 60 * 12,
    });

    res.status(201).json({
      token,
      user: {
        id: newUser.id,
        username: newUser.username,
        role: 'staff',
      },
    });
  });

  app.post('/api/auth/login', (req: Request, res: Response) => {
    const username = sanitizeText(req.body?.username, 32);
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    if (!username || !password) {
      res.status(400).json({error: 'Username and password are required.'});
      return;
    }

    const store = readStore();

    if (hasEnvAdmin()) {
      const envAdminUser = process.env.ADMIN_USERNAME!.trim();
      const envAdminPass = process.env.ADMIN_PASSWORD!;
      if (safeEqualStrings(username, envAdminUser) && safeEqualStrings(password, envAdminPass)) {
        const token = signSessionToken({
          uid: 'usr_env_admin',
          username: envAdminUser,
          role: 'admin',
          exp: Date.now() + 1000 * 60 * 60 * 12,
        });
        res.json({
          token,
          user: {id: 'usr_env_admin', username: envAdminUser, role: 'admin'},
        });
        return;
      }
    } else if (store.adminAccount) {
      if (
        safeEqualStrings(username, store.adminAccount.username) &&
        verifyPasswordHash(password, store.adminAccount.passwordHash)
      ) {
        const token = signSessionToken({
          uid: store.adminAccount.id,
          username: store.adminAccount.username,
          role: 'admin',
          exp: Date.now() + 1000 * 60 * 60 * 12,
        });
        res.json({
          token,
          user: {
            id: store.adminAccount.id,
            username: store.adminAccount.username,
            role: 'admin',
          },
        });
        return;
      }
    }

    const matchedUser = store.users.find((u) => u.username.toLowerCase() === username.toLowerCase());
    if (matchedUser && verifyPasswordHash(password, matchedUser.passwordHash)) {
      const token = signSessionToken({
        uid: matchedUser.id,
        username: matchedUser.username,
        role: matchedUser.role,
        exp: Date.now() + 1000 * 60 * 60 * 12,
      });
      res.json({
        token,
        user: {
          id: matchedUser.id,
          username: matchedUser.username,
          role: matchedUser.role,
        },
      });
      return;
    }

    res.status(401).json({error: 'Invalid username or password.'});
  });

  app.get('/api/auth/me', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    res.json({
      user: {
        id: req.user!.uid,
        username: req.user!.username,
        role: req.user!.role,
      },
    });
  });

  app.get('/api/inventory', requireAuth, (_req: AuthenticatedRequest, res: Response) => {
    const store = readStore();
    const month = currentMonthKey();
    const currentMonthSales = store.sales
      .filter((s) => s.monthKey === month)
      .reduce((sum, s) => sum + s.totalAmount, 0);
    const currentMonthUnits = store.sales
      .filter((s) => s.monthKey === month)
      .reduce((sum, s) => sum + s.qtySold, 0);

    res.json({
      items: store.items,
      settings: store.settings,
      currentMonthSummary: {
        monthKey: month,
        revenue: currentMonthSales,
        unitsSold: currentMonthUnits,
      },
    });
  });

  app.post('/api/inventory', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const brand = sanitizeText(req.body?.brand, 80);
    const model = sanitizeText(req.body?.model, 100);
    const category = req.body?.category;
    const displayQty = Number(req.body?.displayQty);
    const stockQty = Number(req.body?.stockQty);
    const unitPrice = Number(req.body?.unitPrice);

    if (!brand || !model) {
      res.status(400).json({error: 'Brand name and model name are required.'});
      return;
    }
    if (!isValidCategory(category)) {
      res.status(400).json({error: 'Invalid appliance/product category.'});
      return;
    }
    if (!Number.isInteger(displayQty) || displayQty < 0 || displayQty > 100000) {
      res.status(400).json({error: 'Display quantity must be a whole number (0 or higher).'});
      return;
    }
    if (!Number.isInteger(stockQty) || stockQty < 0 || stockQty > 100000) {
      res.status(400).json({error: 'Stock quantity must be a whole number (0 or higher).'});
      return;
    }
    if (!Number.isFinite(unitPrice) || unitPrice < 0 || unitPrice > 100000000) {
      res.status(400).json({error: 'Unit price must be a valid non-negative number.'});
      return;
    }

    const store = readStore();
    const newItem: InventoryItem = {
      id: `itm_${crypto.randomBytes(6).toString('hex')}`,
      brand,
      model,
      category,
      displayQty,
      stockQty,
      unitPrice: Math.round(unitPrice * 100) / 100,
      updatedAt: new Date().toISOString(),
      updatedBy: req.user!.username,
    };

    store.items.unshift(newItem);
    if (store.settings.autoBackup) {
      createBackupSnapshot(store, req.user!.username, `Auto-snapshot: Added ${brand} ${model}`);
    }
    writeStore(store);

    res.status(201).json({item: newItem});
  });

  app.patch('/api/inventory/:id', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const itemId = req.params.id;
    if (!isValidId(itemId)) {
      res.status(400).json({error: 'Invalid item identifier.'});
      return;
    }

    const store = readStore();
    const idx = store.items.findIndex((i) => i.id === itemId);
    if (idx === -1) {
      res.status(404).json({error: 'Inventory item not found.'});
      return;
    }

    const brand = sanitizeText(req.body?.brand, 80);
    const model = sanitizeText(req.body?.model, 100);
    const category = req.body?.category;
    const unitPrice = Number(req.body?.unitPrice);

    if (!brand || !model) {
      res.status(400).json({error: 'Brand name and model name are required.'});
      return;
    }
    if (!isValidCategory(category)) {
      res.status(400).json({error: 'Invalid category.'});
      return;
    }
    if (!Number.isFinite(unitPrice) || unitPrice < 0 || unitPrice > 100000000) {
      res.status(400).json({error: 'Unit price must be a valid non-negative number.'});
      return;
    }

    const updated: InventoryItem = {
      ...store.items[idx],
      brand,
      model,
      category,
      unitPrice: Math.round(unitPrice * 100) / 100,
      updatedAt: new Date().toISOString(),
      updatedBy: req.user!.username,
    };
    store.items[idx] = updated;
    writeStore(store);

    res.json({item: updated});
  });

  app.post('/api/inventory/:id/adjust', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const itemId = req.params.id;
    if (!isValidId(itemId)) {
      res.status(400).json({error: 'Invalid item identifier.'});
      return;
    }

    const target = req.body?.target;
    const delta = req.body?.delta;
    const logSale = req.body?.logSale !== false;

    if (target !== 'display' && target !== 'stock') {
      res.status(400).json({error: 'Target must be "display" or "stock".'});
      return;
    }
    if (delta !== 1 && delta !== -1) {
      res.status(400).json({error: 'Stepper adjustment delta must be +1 or -1.'});
      return;
    }

    const store = readStore();
    const idx = store.items.findIndex((i) => i.id === itemId);
    if (idx === -1) {
      res.status(404).json({error: 'Inventory item not found.'});
      return;
    }

    const item = store.items[idx];
    const currentQty = target === 'display' ? item.displayQty : item.stockQty;
    const nextQty = currentQty + delta;
    if (nextQty < 0) {
      res.status(400).json({error: `${target === 'display' ? 'Display' : 'Stock'} quantity cannot go below zero.`});
      return;
    }

    const updated: InventoryItem = {
      ...item,
      displayQty: target === 'display' ? nextQty : item.displayQty,
      stockQty: target === 'stock' ? nextQty : item.stockQty,
      updatedAt: new Date().toISOString(),
      updatedBy: req.user!.username,
    };
    store.items[idx] = updated;

    let saleRecord: SaleRecord | null = null;
    if (delta === -1 && logSale) {
      const now = new Date();
      saleRecord = {
        id: `sal_${crypto.randomBytes(6).toString('hex')}`,
        itemId: item.id,
        brand: item.brand,
        model: item.model,
        category: item.category,
        qtySold: 1,
        unitPrice: item.unitPrice,
        totalAmount: Math.round(item.unitPrice * 100) / 100,
        source: target,
        soldBy: req.user!.username,
        monthKey: currentMonthKey(now),
        timestamp: now.toISOString(),
      };
      store.sales.unshift(saleRecord);
    }

    writeStore(store);
    res.json({item: updated, saleRecord});
  });

  app.delete('/api/inventory/:id', requireAuth, requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const itemId = req.params.id;
    if (!isValidId(itemId)) {
      res.status(400).json({error: 'Invalid item identifier.'});
      return;
    }

    const store = readStore();
    const exists = store.items.some((i) => i.id === itemId);
    if (!exists) {
      res.status(404).json({error: 'Inventory item not found.'});
      return;
    }

    if (store.settings.autoBackup) {
      createBackupSnapshot(store, req.user!.username, 'Auto-snapshot: Pre-delete safeguard');
    }
    store.items = store.items.filter((i) => i.id !== itemId);
    writeStore(store);
    res.json({deletedId: itemId});
  });

  app.post('/api/sales', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const itemId = sanitizeText(req.body?.itemId, 128);
    const source = req.body?.source;
    const qtySold = Number(req.body?.qtySold);

    if (!isValidId(itemId)) {
      res.status(400).json({error: 'Valid inventory item is required.'});
      return;
    }
    if (source !== 'stock' && source !== 'display') {
      res.status(400).json({error: 'Sale source must be "stock" or "display".'});
      return;
    }
    if (!Number.isInteger(qtySold) || qtySold < 1 || qtySold > 10000) {
      res.status(400).json({error: 'Quantity sold must be a positive whole number.'});
      return;
    }

    const store = readStore();
    const idx = store.items.findIndex((i) => i.id === itemId);
    if (idx === -1) {
      res.status(404).json({error: 'Inventory item not found.'});
      return;
    }

    const item = store.items[idx];
    const available = source === 'display' ? item.displayQty : item.stockQty;
    if (qtySold > available) {
      res.status(400).json({
        error: `Insufficient ${source} quantity (${available} available).`,
      });
      return;
    }

    const updated: InventoryItem = {
      ...item,
      displayQty: source === 'display' ? item.displayQty - qtySold : item.displayQty,
      stockQty: source === 'stock' ? item.stockQty - qtySold : item.stockQty,
      updatedAt: new Date().toISOString(),
      updatedBy: req.user!.username,
    };
    store.items[idx] = updated;

    const now = new Date();
    const saleRecord: SaleRecord = {
      id: `sal_${crypto.randomBytes(6).toString('hex')}`,
      itemId: item.id,
      brand: item.brand,
      model: item.model,
      category: item.category,
      qtySold,
      unitPrice: item.unitPrice,
      totalAmount: Math.round(item.unitPrice * qtySold * 100) / 100,
      source,
      soldBy: req.user!.username,
      monthKey: currentMonthKey(now),
      timestamp: now.toISOString(),
    };
    store.sales.unshift(saleRecord);
    writeStore(store);

    res.status(201).json({item: updated, saleRecord});
  });

  app.delete('/api/sales/:id', requireAuth, requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const saleId = req.params.id;
    if (!isValidId(saleId)) {
      res.status(400).json({error: 'Invalid sale identifier.'});
      return;
    }

    const store = readStore();
    const exists = store.sales.some((s) => s.id === saleId);
    if (!exists) {
      res.status(404).json({error: 'Sale record not found.'});
      return;
    }

    store.sales = store.sales.filter((s) => s.id !== saleId);
    writeStore(store);
    res.json({deletedId: saleId});
  });

  app.get('/api/reports/monthly', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const store = readStore();
    const requestedMonth =
      typeof req.query.month === 'string' && /^\d{4}-\d{2}$/.test(req.query.month)
        ? req.query.month
        : currentMonthKey();

    const monthSet = new Set<string>([currentMonthKey()]);
    for (const s of store.sales) {
      monthSet.add(s.monthKey);
    }
    const availableMonths = Array.from(monthSet).sort((a, b) => b.localeCompare(a));

    const monthSales = store.sales.filter((s) => s.monthKey === requestedMonth);
    const totalUnitsSold = monthSales.reduce((sum, s) => sum + s.qtySold, 0);
    const totalRevenue = Math.round(monthSales.reduce((sum, s) => sum + s.totalAmount, 0) * 100) / 100;

    const categoryMap = new Map<InventoryCategory, {unitsSold: number; revenue: number}>();
    const brandMap = new Map<string, {unitsSold: number; revenue: number}>();
    for (const s of monthSales) {
      const catEntry = categoryMap.get(s.category) ?? {unitsSold: 0, revenue: 0};
      catEntry.unitsSold += s.qtySold;
      catEntry.revenue = Math.round((catEntry.revenue + s.totalAmount) * 100) / 100;
      categoryMap.set(s.category, catEntry);

      const brandEntry = brandMap.get(s.brand) ?? {unitsSold: 0, revenue: 0};
      brandEntry.unitsSold += s.qtySold;
      brandEntry.revenue = Math.round((brandEntry.revenue + s.totalAmount) * 100) / 100;
      brandMap.set(s.brand, brandEntry);
    }

    const trendMap = new Map<string, {unitsSold: number; revenue: number}>();
    for (const m of availableMonths) {
      trendMap.set(m, {unitsSold: 0, revenue: 0});
    }
    for (const s of store.sales) {
      const entry = trendMap.get(s.monthKey) ?? {unitsSold: 0, revenue: 0};
      entry.unitsSold += s.qtySold;
      entry.revenue = Math.round((entry.revenue + s.totalAmount) * 100) / 100;
      trendMap.set(s.monthKey, entry);
    }

    const monthlyTrend = Array.from(trendMap.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .slice(-6)
      .map(([monthKey, stats]) => ({monthKey, ...stats}));

    res.json({
      monthKey: requestedMonth,
      availableMonths,
      totalUnitsSold,
      totalRevenue,
      transactionCount: monthSales.length,
      categoryBreakdown: Array.from(categoryMap.entries())
        .map(([category, stats]) => ({category, ...stats}))
        .sort((a, b) => b.revenue - a.revenue),
      brandBreakdown: Array.from(brandMap.entries())
        .map(([brand, stats]) => ({brand, ...stats}))
        .sort((a, b) => b.revenue - a.revenue),
      monthlyTrend,
      transactions: monthSales,
    });
  });

  app.get('/api/backups', requireAuth, (_req: AuthenticatedRequest, res: Response) => {
    const store = readStore();
    res.json({
      backups: store.backups,
      autoBackup: store.settings.autoBackup,
      currency: store.settings.currency,
    });
  });

  app.post('/api/backups', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const note = sanitizeText(req.body?.note, 120) || 'Manual cloud backup snapshot';
    const store = readStore();
    const meta = createBackupSnapshot(store, req.user!.username, note);
    writeStore(store);
    res.status(201).json({backup: meta});
  });

  app.get('/api/backups/:id/download', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const backupId = req.params.id;
    if (!isValidId(backupId)) {
      res.status(400).json({error: 'Invalid backup identifier.'});
      return;
    }

    const targetPath = path.resolve(BACKUPS_DIR, `${backupId}.json`);
    if (!targetPath.startsWith(BACKUPS_DIR + path.sep) || !fs.existsSync(targetPath)) {
      res.status(404).json({error: 'Backup snapshot file not found.'});
      return;
    }

    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Content-Disposition', `attachment; filename="fc-home-center-${backupId}.json"`);
    res.send(fs.readFileSync(targetPath, 'utf8'));
  });

  app.post(
    '/api/backups/:id/restore',
    requireAuth,
    requireAdmin,
    (req: AuthenticatedRequest, res: Response) => {
      const backupId = req.params.id;
      if (!isValidId(backupId)) {
        res.status(400).json({error: 'Invalid backup identifier.'});
        return;
      }

      const targetPath = path.resolve(BACKUPS_DIR, `${backupId}.json`);
      if (!targetPath.startsWith(BACKUPS_DIR + path.sep) || !fs.existsSync(targetPath)) {
        res.status(404).json({error: 'Backup snapshot file not found.'});
        return;
      }

      try {
        const bundle = JSON.parse(fs.readFileSync(targetPath, 'utf8')) as BackupFileBundle;
        if (!bundle || bundle.version !== 1 || !bundle.payload) {
          res.status(400).json({error: 'Corrupted backup bundle.'});
          return;
        }
        const computed = computePayloadChecksum(bundle.payload);
        if (!safeEqualStrings(computed, bundle.checksum)) {
          res.status(400).json({error: 'Backup integrity check failed (checksum mismatch).'});
          return;
        }

        const store = readStore();
        createBackupSnapshot(store, req.user!.username, `Pre-restore safety point before ${backupId}`);
        store.items = Array.isArray(bundle.payload.items) ? bundle.payload.items : [];
        store.sales = Array.isArray(bundle.payload.sales) ? bundle.payload.sales : [];
        store.settings.currency = bundle.payload.currency === 'USD' ? 'USD' : 'PHP';
        writeStore(store);

        res.json({restoredFrom: backupId, itemCount: store.items.length, saleCount: store.sales.length});
      } catch {
        res.status(400).json({error: 'Unable to parse backup snapshot.'});
      }
    },
  );

  app.post('/api/backups/import', requireAuth, requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const bundle = req.body as Partial<BackupFileBundle>;
    if (!bundle || bundle.version !== 1 || typeof bundle.checksum !== 'string' || !bundle.payload) {
      res.status(400).json({error: 'Invalid backup archive format.'});
      return;
    }
    const {items, sales, currency} = bundle.payload;
    if (!Array.isArray(items) || !Array.isArray(sales) || (currency !== 'PHP' && currency !== 'USD')) {
      res.status(400).json({error: 'Backup payload is missing required inventory or sales arrays.'});
      return;
    }
    if (!items.every(isValidImportedItem) || !sales.every(isValidImportedSale)) {
      res.status(400).json({error: 'One or more records in the backup failed schema validation.'});
      return;
    }

    const normalizedPayload: BackupPayload = {items, sales, currency};
    const computed = computePayloadChecksum(normalizedPayload);
    if (!safeEqualStrings(computed, bundle.checksum)) {
      res.status(400).json({error: 'Backup checksum verification failed. File may have been altered.'});
      return;
    }

    const store = readStore();
    createBackupSnapshot(store, req.user!.username, 'Pre-import safety snapshot');
    store.items = items;
    store.sales = sales;
    store.settings.currency = currency;
    createBackupSnapshot(store, req.user!.username, 'Imported verified backup');
    writeStore(store);

    res.json({itemCount: items.length, saleCount: sales.length});
  });

  app.patch('/api/settings', requireAuth, requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const store = readStore();
    if (req.body?.currency === 'PHP' || req.body?.currency === 'USD') {
      store.settings.currency = req.body.currency;
    }
    if (typeof req.body?.autoBackup === 'boolean') {
      store.settings.autoBackup = req.body.autoBackup;
    }
    writeStore(store);
    res.json({settings: store.settings});
  });

  app.get('/api/admin/users', requireAuth, requireAdmin, (_req: AuthenticatedRequest, res: Response) => {
    const store = readStore();
    const list: UserSummary[] = [];
    if (hasEnvAdmin()) {
      list.push({
        id: 'usr_env_admin',
        username: process.env.ADMIN_USERNAME!.trim(),
        role: 'admin',
        createdAt: 'Configured via Environment Secrets',
      });
    } else if (store.adminAccount) {
      list.push({
        id: store.adminAccount.id,
        username: store.adminAccount.username,
        role: 'admin',
        createdAt: store.adminAccount.createdAt,
      });
    }
    for (const u of store.users) {
      list.push({
        id: u.id,
        username: u.username,
        role: u.role,
        createdAt: u.createdAt,
      });
    }
    res.json({users: list});
  });

  app.delete('/api/admin/users/:id', requireAuth, requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const userId = req.params.id;
    if (!isValidId(userId)) {
      res.status(400).json({error: 'Invalid user identifier.'});
      return;
    }
    const store = readStore();
    const target = store.users.find((u) => u.id === userId);
    if (!target) {
      res.status(404).json({error: 'Employee account not found.'});
      return;
    }
    store.users = store.users.filter((u) => u.id !== userId);
    writeStore(store);
    res.json({deletedId: userId});
  });

  app.all('/api/*', (_req: Request, res: Response) => {
    res.status(404).json({error: 'API endpoint not found.'});
  });

  if (process.env.NODE_ENV !== 'production') {
    const viteReady = import('vite').then(({createServer: createViteServer}) =>
      createViteServer({
        server: {middlewareMode: true},
        appType: 'spa',
      }),
    );

    app.use(async (req: Request, res: Response, next: NextFunction) => {
      try {
        const vite = await viteReady;
        vite.middlewares(req, res, next);
      } catch (err) {
        next(err);
      }
    });
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`FC Home Center server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});

interface UserSummary {
  id: string;
  username: string;
  role: UserRole;
  createdAt: string;
}
