// طبقة التخزين المحلي (IndexedDB) — جملة
import {
  dateKey,
  formatDate,
  normalizeArabic,
  parseNumber,
  periodStart,
  roundMoney,
  roundQty,
  startOfDay,
  uid,
} from './utils.js';

const DB_NAME = 'jamla-db';
const DB_VERSION = 1;
const DATA_STORES = [
  'products',
  'customers',
  'sales',
  'sale_items',
  'payments',
  'stock_moves',
  'daily_totals',
  'settings',
  'meta',
];

export const APP_VERSION = '1.2.1';
export const SCHEMA_VERSION = 1;

export const DEFAULT_SETTINGS = {
  storeName: 'محل جملة',
  managerName: '',
  storePhone: '',
  storeAddress: '',
  receiptFooter: 'شكراً لتعاملكم معنا',
  theme: 'system',
  currency: 'دج',
  lastBackupAt: null,
  setupComplete: false,
  // حماية المسؤول: لا تُحفظ كلمة السر، فقط بصمة SHA-256 مع salt
  adminPasswordHash: null,
  adminPasswordSalt: null,
};

let dbPromise = null;

export function openDB() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      const upgradeTx = request.transaction;

      if (!db.objectStoreNames.contains('products')) {
        const store = db.createObjectStore('products', { keyPath: 'id' });
        store.createIndex('searchName', 'searchName');
        store.createIndex('barcode', 'barcode', { unique: true });
        store.createIndex('createdAt', 'createdAt');
        store.createIndex('lowStock', 'lowStock');
      }
      if (!db.objectStoreNames.contains('customers')) {
        const store = db.createObjectStore('customers', { keyPath: 'id' });
        store.createIndex('searchName', 'searchName');
        store.createIndex('phoneSearch', 'phoneSearch');
        store.createIndex('createdAt', 'createdAt');
      }
      if (!db.objectStoreNames.contains('sales')) {
        const store = db.createObjectStore('sales', { keyPath: 'id' });
        store.createIndex('createdAt', 'createdAt');
        store.createIndex('dateKey', 'dateKey');
        store.createIndex('customerId', 'customerId');
        store.createIndex('invoiceNo', 'invoiceNo', { unique: true });
        store.createIndex('customerCreatedAt', ['customerId', 'createdAt']);
      }
      if (!db.objectStoreNames.contains('sale_items')) {
        const store = db.createObjectStore('sale_items', { keyPath: 'id' });
        store.createIndex('saleId', 'saleId');
        store.createIndex('productId', 'productId');
      }
      if (!db.objectStoreNames.contains('payments')) {
        const store = db.createObjectStore('payments', { keyPath: 'id' });
        store.createIndex('customerId', 'customerId');
        store.createIndex('dateKey', 'dateKey');
        store.createIndex('createdAt', 'createdAt');
        store.createIndex('customerCreatedAt', ['customerId', 'createdAt']);
      }
      if (!db.objectStoreNames.contains('stock_moves')) {
        const store = db.createObjectStore('stock_moves', { keyPath: 'id' });
        store.createIndex('productId', 'productId');
        store.createIndex('createdAt', 'createdAt');
        store.createIndex('type', 'type');
      }
      if (!db.objectStoreNames.contains('daily_totals')) {
        db.createObjectStore('daily_totals', { keyPath: 'date' });
      }
      if (!db.objectStoreNames.contains('settings')) {
        db.createObjectStore('settings', { keyPath: 'key' });
      }
      if (!db.objectStoreNames.contains('meta')) {
        db.createObjectStore('meta', { keyPath: 'key' });
      }

      // فهارس إضافية عند ترقية مخطط قديم
      const products = upgradeTx.objectStore('products');
      if (!products.indexNames.contains('lowStock')) products.createIndex('lowStock', 'lowStock');
      if (!products.indexNames.contains('barcode')) products.createIndex('barcode', 'barcode', { unique: true });
      const sales = upgradeTx.objectStore('sales');
      if (!sales.indexNames.contains('customerCreatedAt')) {
        sales.createIndex('customerCreatedAt', ['customerId', 'createdAt']);
      }
      const customers = upgradeTx.objectStore('customers');
      if (!customers.indexNames.contains('phoneSearch')) customers.createIndex('phoneSearch', 'phoneSearch');
      const payments = upgradeTx.objectStore('payments');
      if (!payments.indexNames.contains('customerCreatedAt')) {
        payments.createIndex('customerCreatedAt', ['customerId', 'createdAt']);
      }
    };
    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => db.close();
      resolve(db);
    };
    request.onerror = () => reject(request.error || new Error('تعذر فتح قاعدة البيانات'));
    request.onblocked = () => reject(new Error('قاعدة البيانات مفتوحة في نافذة أخرى. أغلق النوافذ الأخرى ثم أعد المحاولة.'));
  });
  return dbPromise;
}

function requestToPromise(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('خطأ في قاعدة البيانات'));
  });
}

function transactionDone(tx) {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('فشلت المعاملة'));
    tx.onabort = () => reject(tx.error || new Error('تم إلغاء المعاملة'));
  });
}

async function runTransaction(storeNames, mode, callback) {
  const db = await openDB();
  const tx = db.transaction(storeNames, mode);
  const stores = Object.fromEntries(storeNames.map((name) => [name, tx.objectStore(name)]));
  try {
    const result = await callback(stores, tx);
    await transactionDone(tx);
    return result;
  } catch (error) {
    try {
      tx.abort();
    } catch {
      // المعاملة انتهت مسبقاً
    }
    throw error;
  }
}

function cursorCollect(index, range, direction, offset, limit, filter) {
  return new Promise((resolve, reject) => {
    const request = index.openCursor(range, direction);
    const result = [];
    let skipped = 0;
    request.onerror = () => reject(request.error || new Error('تعذر قراءة البيانات'));
    request.onsuccess = () => {
      const cursor = request.result;
      if (!cursor) {
        resolve(result);
        return;
      }
      if (skipped < offset) {
        skipped += 1;
        cursor.advance(1);
        return;
      }
      const value = cursor.value;
      if (!filter || filter(value)) result.push(value);
      if (result.length > limit) {
        resolve(result);
        return;
      }
      cursor.continue();
    };
  });
}

function dayRecord(key, existing = null) {
  return (
    existing || {
      date: key,
      salesTotal: 0,
      costTotal: 0,
      profitTotal: 0,
      invoiceCount: 0,
      cashIn: 0,
      creditGiven: 0,
      paymentsIn: 0,
      updatedAt: Date.now(),
    }
  );
}

export async function initDB() {
  const db = await openDB();
  const tx = db.transaction(['settings', 'meta'], 'readwrite');
  const settingsStore = tx.objectStore('settings');
  const metaStore = tx.objectStore('meta');

  for (const [key, value] of Object.entries(DEFAULT_SETTINGS)) {
    const existing = await requestToPromise(settingsStore.get(key));
    if (!existing) await requestToPromise(settingsStore.put({ key, value }));
  }
  const counter = await requestToPromise(metaStore.get('invoiceCounter'));
  if (!counter) await requestToPromise(metaStore.put({ key: 'invoiceCounter', value: 1000 }));
  const debt = await requestToPromise(metaStore.get('totalDebt'));
  if (!debt) await requestToPromise(metaStore.put({ key: 'totalDebt', value: 0 }));
  await transactionDone(tx);
  return db;
}

/* ------------------------------- الإعدادات ------------------------------- */

export async function getSettings() {
  const db = await openDB();
  const tx = db.transaction('settings', 'readonly');
  const rows = await requestToPromise(tx.objectStore('settings').getAll());
  await transactionDone(tx);
  const settings = { ...DEFAULT_SETTINGS };
  for (const row of rows) settings[row.key] = row.value;
  return settings;
}

export async function saveSettings(patch) {
  const db = await openDB();
  const tx = db.transaction('settings', 'readwrite');
  const store = tx.objectStore('settings');
  for (const [key, value] of Object.entries(patch)) {
    await requestToPromise(store.put({ key, value }));
  }
  await transactionDone(tx);
  return getSettings();
}

export async function getMeta(key, fallback = null) {
  const db = await openDB();
  const tx = db.transaction('meta', 'readonly');
  const row = await requestToPromise(tx.objectStore('meta').get(key));
  await transactionDone(tx);
  return row ? row.value : fallback;
}

export async function setMeta(key, value) {
  const db = await openDB();
  const tx = db.transaction('meta', 'readwrite');
  await requestToPromise(tx.objectStore('meta').put({ key, value }));
  await transactionDone(tx);
  return value;
}

export async function getAppCounts() {
  const db = await openDB();
  const tx = db.transaction(['products', 'customers', 'sales'], 'readonly');
  const [products, customers, sales] = await Promise.all([
    requestToPromise(tx.objectStore('products').count()),
    requestToPromise(tx.objectStore('customers').count()),
    requestToPromise(tx.objectStore('sales').count()),
  ]);
  await transactionDone(tx);
  return { products, customers, sales };
}

/* -------------------------------- المنتجات -------------------------------- */

export async function saveProduct(data, productId = null) {
  const name = String(data.name || '').trim();
  if (!name) throw new Error('اسم المنتج مطلوب');
  const barcode = String(data.barcode || '').trim();
  const unit = String(data.unit || 'قطعة').trim() || 'قطعة';
  const purchasePrice = roundMoney(parseNumber(data.purchasePrice, 0));
  const wholesalePrice = roundMoney(parseNumber(data.wholesalePrice, 0));
  const retailPrice = roundMoney(parseNumber(data.retailPrice, 0));
  const minQuantity = Math.max(0, roundQty(parseNumber(data.minQuantity, 5)));
  const initialQuantity = Math.max(0, roundQty(parseNumber(data.quantity, 0)));

  if (purchasePrice < 0 || wholesalePrice < 0 || retailPrice < 0) {
    throw new Error('الأسعار لا يمكن أن تكون سالبة');
  }
  if (wholesalePrice <= 0 && retailPrice <= 0) {
    throw new Error('أدخل سعر بيع للجملة أو للتجزئة على الأقل');
  }

  return runTransaction(['products', 'stock_moves'], 'readwrite', async (stores) => {
    const products = stores.products;
    let existing = null;
    if (productId) {
      existing = await requestToPromise(products.get(productId));
      if (!existing) throw new Error('المنتج غير موجود');
    }
    if (barcode) {
      const duplicate = await requestToPromise(products.index('barcode').get(barcode));
      if (duplicate && duplicate.id !== productId) {
        throw new Error('هذا الباركود مستخدم لمنتج آخر');
      }
    }

    const now = Date.now();
    const quantity = existing ? existing.quantity : initialQuantity;
    const product = {
      id: existing?.id || uid(),
      name,
      searchName: normalizeArabic(name),
      barcode: barcode || null,
      unit,
      purchasePrice,
      wholesalePrice,
      retailPrice,
      quantity,
      minQuantity,
      lowStock: quantity <= minQuantity ? 1 : 0,
      createdAt: existing?.createdAt || now,
      updatedAt: now,
    };
    await requestToPromise(products.put(product));

    if (!existing && quantity > 0) {
      await requestToPromise(
        stores.stock_moves.add({
          id: uid(),
          productId: product.id,
          productName: product.name,
          type: 'initial',
          quantity,
          balanceAfter: quantity,
          reason: 'رصيد افتتاحي',
          createdAt: now,
        }),
      );
    }
    return product;
  });
}

export async function getProduct(productId) {
  const db = await openDB();
  const tx = db.transaction('products', 'readonly');
  const product = await requestToPromise(tx.objectStore('products').get(productId));
  await transactionDone(tx);
  return product || null;
}

export async function findProductByBarcode(barcode) {
  const clean = String(barcode || '').trim();
  if (!clean) return null;
  const db = await openDB();
  const tx = db.transaction('products', 'readonly');
  const product = await requestToPromise(tx.objectStore('products').index('barcode').get(clean));
  await transactionDone(tx);
  return product || null;
}

export async function listProducts({ query = '', lowStock = false, offset = 0, limit = 50 } = {}) {
  const q = normalizeArabic(query);
  const db = await openDB();
  const tx = db.transaction('products', 'readonly');
  const store = tx.objectStore('products');
  let index;
  let range = null;
  let filter = null;

  if (q) {
    if (/^\d{3,}$/.test(q)) {
      const byBarcode = await requestToPromise(store.index('barcode').get(q));
      if (byBarcode) {
        await transactionDone(tx);
        return { items: [byBarcode], hasMore: false };
      }
    }
    index = store.index('searchName');
    range = IDBKeyRange.bound(q, `${q}\uffff`);
    if (lowStock) filter = (item) => item.lowStock === 1;
  } else if (lowStock) {
    index = store.index('lowStock');
    range = IDBKeyRange.only(1);
  } else {
    index = store.index('searchName');
  }

  const rows = await cursorCollect(index, range, 'next', Math.max(0, offset), Math.max(1, limit), filter);
  await transactionDone(tx);
  return { items: rows.slice(0, limit), hasMore: rows.length > limit };
}

export async function countLowStock() {
  const db = await openDB();
  const tx = db.transaction('products', 'readonly');
  const count = await requestToPromise(tx.objectStore('products').index('lowStock').count(IDBKeyRange.only(1)));
  await transactionDone(tx);
  return count;
}

export async function adjustStock({ productId, delta, reason = '', type = 'adjustment' }) {
  const change = roundQty(parseNumber(delta, 0));
  if (!change) throw new Error('أدخل كمية صحيحة');
  const db = await openDB();
  const tx = db.transaction(['products', 'stock_moves'], 'readwrite');
  const products = tx.objectStore('products');
  const product = await requestToPromise(products.get(productId));
  if (!product) {
    tx.abort();
    throw new Error('المنتج غير موجود');
  }
  const newQuantity = roundQty(product.quantity + change);
  if (newQuantity < 0) {
    tx.abort();
    throw new Error(`الكمية المتوفرة ${product.quantity} ${product.unit} فقط`);
  }
  const now = Date.now();
  product.quantity = newQuantity;
  product.lowStock = newQuantity <= product.minQuantity ? 1 : 0;
  product.updatedAt = now;
  await requestToPromise(products.put(product));
  await requestToPromise(
    tx.objectStore('stock_moves').add({
      id: uid(),
      productId: product.id,
      productName: product.name,
      type: change > 0 ? 'in' : type,
      quantity: change,
      balanceAfter: newQuantity,
      reason: String(reason || '').trim() || (change > 0 ? 'إضافة مخزون' : 'خصم مخزون'),
      createdAt: now,
    }),
  );
  await transactionDone(tx);
  return product;
}

export async function deleteProduct(productId) {
  return runTransaction(['products', 'sale_items'], 'readwrite', async (stores) => {
    const used = await requestToPromise(stores.sale_items.index('productId').count(IDBKeyRange.only(productId)));
    if (used > 0) {
      throw new Error('لا يمكن حذف منتج مرتبط بفواتير سابقة. يمكنك إبقاؤه بكمية صفر.');
    }
    await requestToPromise(stores.products.delete(productId));
    return true;
  });
}

/* -------------------------------- الزبائن -------------------------------- */

export async function saveCustomer(data, customerId = null) {
  const name = String(data.name || '').trim();
  if (!name) throw new Error('اسم الزبون مطلوب');
  const phone = String(data.phone || '').trim();
  const phoneSearch = phone.replace(/[^\d]/g, '');
  const note = String(data.note || '').trim();

  return runTransaction(['customers'], 'readwrite', async (stores) => {
    let existing = null;
    if (customerId) {
      existing = await requestToPromise(stores.customers.get(customerId));
      if (!existing) throw new Error('الزبون غير موجود');
    }
    const now = Date.now();
    const customer = {
      id: existing?.id || uid(),
      name,
      searchName: normalizeArabic(name),
      phone,
      phoneSearch,
      note,
      balance: existing?.balance || 0,
      createdAt: existing?.createdAt || now,
      updatedAt: now,
    };
    await requestToPromise(stores.customers.put(customer));
    return customer;
  });
}

export async function getCustomer(customerId) {
  const db = await openDB();
  const tx = db.transaction('customers', 'readonly');
  const customer = await requestToPromise(tx.objectStore('customers').get(customerId));
  await transactionDone(tx);
  return customer || null;
}

export async function listCustomers({ query = '', offset = 0, limit = 50 } = {}) {
  const raw = String(query || '').trim();
  const q = normalizeArabic(raw);
  const db = await openDB();
  const tx = db.transaction('customers', 'readonly');
  const store = tx.objectStore('customers');
  let index;
  let range = null;

  if (q && /^[+\d\s-]+$/.test(raw) && raw.replace(/[^\d]/g, '').length >= 3) {
    const digits = raw.replace(/[^\d]/g, '');
    index = store.index('phoneSearch');
    range = IDBKeyRange.bound(digits, `${digits}\uffff`);
  } else if (q) {
    index = store.index('searchName');
    range = IDBKeyRange.bound(q, `${q}\uffff`);
  } else {
    index = store.index('searchName');
  }

  const rows = await cursorCollect(index, range, 'next', Math.max(0, offset), Math.max(1, limit));
  await transactionDone(tx);
  return { items: rows.slice(0, limit), hasMore: rows.length > limit };
}

export async function deleteCustomer(customerId) {
  return runTransaction(['customers', 'sales', 'payments'], 'readwrite', async (stores) => {
    const [salesCount, paymentsCount] = await Promise.all([
      requestToPromise(stores.sales.index('customerId').count(IDBKeyRange.only(customerId))),
      requestToPromise(stores.payments.index('customerId').count(IDBKeyRange.only(customerId))),
    ]);
    if (salesCount > 0 || paymentsCount > 0) {
      throw new Error('لا يمكن حذف زبون له فواتير أو تسديدات');
    }
    await requestToPromise(stores.customers.delete(customerId));
    return true;
  });
}

export async function recordCustomerPayment({ customerId, amount, note = '' }) {
  const value = roundMoney(parseNumber(amount, 0));
  if (value <= 0) throw new Error('أدخل مبلغاً أكبر من صفر');
  const now = Date.now();
  const key = dateKey(now);

  return runTransaction(['customers', 'payments', 'daily_totals', 'meta'], 'readwrite', async (stores) => {
    const customer = await requestToPromise(stores.customers.get(customerId));
    if (!customer) throw new Error('الزبون غير موجود');
    if (value > roundMoney(customer.balance) + 0.001) {
      throw new Error('المبلغ أكبر من الدين المستحق');
    }
    customer.balance = roundMoney(customer.balance - value);
    customer.updatedAt = now;
    await requestToPromise(stores.customers.put(customer));

    const payment = {
      id: uid(),
      customerId: customer.id,
      customerName: customer.name,
      amount: value,
      note: String(note || '').trim(),
      createdAt: now,
      dateKey: key,
    };
    await requestToPromise(stores.payments.add(payment));

    const existingDay = await requestToPromise(stores.daily_totals.get(key));
    const day = dayRecord(key, existingDay);
    day.paymentsIn = roundMoney((day.paymentsIn || 0) + value);
    day.updatedAt = now;
    await requestToPromise(stores.daily_totals.put(day));

    const debtRow = await requestToPromise(stores.meta.get('totalDebt'));
    const nextDebt = Math.max(0, roundMoney((debtRow?.value || 0) - value));
    await requestToPromise(stores.meta.put({ key: 'totalDebt', value: nextDebt }));

    return { payment, customer };
  });
}

/* --------------------------------- البيع --------------------------------- */

export async function completeSale({ items, customerId = null, paid = 0, priceMode = 'wholesale', note = '' }) {
  if (!Array.isArray(items) || items.length === 0) throw new Error('السلة فارغة');
  const merged = new Map();
  for (const item of items) {
    const quantity = roundQty(parseNumber(item.quantity, 0));
    if (!item.productId || quantity <= 0) throw new Error('بيانات السلة غير صحيحة');
    merged.set(item.productId, roundQty((merged.get(item.productId) || 0) + quantity));
  }
  const paidValue = roundMoney(parseNumber(paid, 0));
  if (paidValue < 0) throw new Error('المبلغ المدفوع غير صحيح');
  const now = Date.now();
  const key = dateKey(now);

  return runTransaction(
    ['products', 'customers', 'sales', 'sale_items', 'stock_moves', 'daily_totals', 'meta'],
    'readwrite',
    async (stores) => {
      const saleItems = [];
      const stockMoves = [];
      let total = 0;
      let costTotal = 0;
      let totalQty = 0;

      for (const [productId, quantity] of merged.entries()) {
        const product = await requestToPromise(stores.products.get(productId));
        if (!product) throw new Error('أحد المنتجات لم يعد موجوداً');
        if (product.quantity + 0.0005 < quantity) {
          throw new Error(`الكمية غير كافية في «${product.name}». المتوفر: ${product.quantity} ${product.unit}`);
        }

        const unitPrice = roundMoney(
          itemPriceForMode(product, priceMode),
        );
        if (unitPrice <= 0) throw new Error(`سعر البيع غير محدد للمنتج «${product.name}»`);
        const lineTotal = roundMoney(unitPrice * quantity);
        const lineCost = roundMoney((product.purchasePrice || 0) * quantity);

        saleItems.push({
          id: uid(),
          saleId: '',
          productId: product.id,
          productName: product.name,
          barcode: product.barcode || '',
          unit: product.unit,
          quantity,
          unitPrice,
          purchasePrice: product.purchasePrice || 0,
          lineTotal,
          priceMode,
        });
        total = roundMoney(total + lineTotal);
        costTotal = roundMoney(costTotal + lineCost);
        totalQty = roundQty(totalQty + quantity);

        const newQuantity = roundQty(product.quantity - quantity);
        product.quantity = newQuantity;
        product.lowStock = newQuantity <= product.minQuantity ? 1 : 0;
        product.updatedAt = now;
        await requestToPromise(stores.products.put(product));

        stockMoves.push({
          id: uid(),
          productId: product.id,
          productName: product.name,
          type: 'sale',
          quantity: -quantity,
          balanceAfter: newQuantity,
          reason: 'بيع',
          createdAt: now,
        });
      }

      if (total <= 0) throw new Error('مجموع الفاتورة يجب أن يكون أكبر من صفر');
      if (paidValue > total + 0.001) throw new Error('المبلغ المدفوع أكبر من مجموع الفاتورة');
      const remaining = roundMoney(Math.max(0, total - paidValue));

      let customer = null;
      if (customerId) {
        customer = await requestToPromise(stores.customers.get(customerId));
        if (!customer) throw new Error('الزبون غير موجود');
      }
      if (remaining > 0.005 && !customer) {
        throw new Error('اختر زبوناً لتسجيل المبلغ المتبقي كدين');
      }

      const counterRow = await requestToPromise(stores.meta.get('invoiceCounter'));
      const invoiceNo = Number(counterRow?.value || 1000) + 1;
      const saleId = uid();
      const sale = {
        id: saleId,
        invoiceNo,
        customerId: customer?.id || null,
        customerName: customer?.name || 'زبون نقدي',
        total,
        paid: paidValue,
        remaining,
        costTotal,
        profit: roundMoney(total - costTotal),
        itemCount: saleItems.length,
        totalQty,
        priceMode,
        note: String(note || '').trim(),
        createdAt: now,
        dateKey: key,
      };
      await requestToPromise(stores.sales.add(sale));

      for (const item of saleItems) {
        item.saleId = saleId;
        await requestToPromise(stores.sale_items.add(item));
      }
      for (const move of stockMoves) {
        move.refId = saleId;
        move.invoiceNo = invoiceNo;
        await requestToPromise(stores.stock_moves.add(move));
      }

      if (customer && remaining > 0) {
        customer.balance = roundMoney((customer.balance || 0) + remaining);
        customer.updatedAt = now;
        await requestToPromise(stores.customers.put(customer));
      }

      const existingDay = await requestToPromise(stores.daily_totals.get(key));
      const day = dayRecord(key, existingDay);
      day.salesTotal = roundMoney((day.salesTotal || 0) + total);
      day.costTotal = roundMoney((day.costTotal || 0) + costTotal);
      day.profitTotal = roundMoney((day.profitTotal || 0) + (total - costTotal));
      day.invoiceCount = (day.invoiceCount || 0) + 1;
      day.cashIn = roundMoney((day.cashIn || 0) + paidValue);
      day.creditGiven = roundMoney((day.creditGiven || 0) + remaining);
      day.updatedAt = now;
      await requestToPromise(stores.daily_totals.put(day));

      await requestToPromise(stores.meta.put({ key: 'invoiceCounter', value: invoiceNo }));
      if (remaining > 0) {
        const debtRow = await requestToPromise(stores.meta.get('totalDebt'));
        await requestToPromise(
          stores.meta.put({ key: 'totalDebt', value: roundMoney((debtRow?.value || 0) + remaining) }),
        );
      }

      return { sale, items: saleItems, customer };
    },
  );
}

function itemPriceForMode(product, mode) {
  if (mode === 'retail') return product.retailPrice || product.wholesalePrice || 0;
  return product.wholesalePrice || product.retailPrice || 0;
}

export async function listSales({ period = 'today', offset = 0, limit = 50 } = {}) {
  const from = periodStart(period);
  const range = from === null ? null : IDBKeyRange.bound(from, Date.now() + 1000);
  const db = await openDB();
  const tx = db.transaction('sales', 'readonly');
  const rows = await cursorCollect(
    tx.objectStore('sales').index('createdAt'),
    range,
    'prev',
    Math.max(0, offset),
    Math.max(1, limit),
  );
  await transactionDone(tx);
  return { items: rows.slice(0, limit), hasMore: rows.length > limit };
}

export async function getSaleDetail(saleId) {
  const db = await openDB();
  const tx = db.transaction(['sales', 'sale_items', 'customers'], 'readonly');
  const sale = await requestToPromise(tx.objectStore('sales').get(saleId));
  if (!sale) {
    await transactionDone(tx);
    return null;
  }
  const items = await requestToPromise(tx.objectStore('sale_items').index('saleId').getAll(IDBKeyRange.only(saleId)));
  const customer = sale.customerId
    ? await requestToPromise(tx.objectStore('customers').get(sale.customerId))
    : null;
  await transactionDone(tx);
  return { sale, items, customer };
}

export async function getPeriodTotals(period = 'today') {
  const from = periodStart(period);
  const fromKey = from === null ? null : dateKey(from);
  const toKey = dateKey();
  const range = fromKey ? IDBKeyRange.bound(fromKey, toKey) : null;
  const db = await openDB();
  const tx = db.transaction('daily_totals', 'readonly');
  const rows = await requestToPromise(tx.objectStore('daily_totals').getAll(range));
  await transactionDone(tx);
  const totals = {
    salesTotal: 0,
    costTotal: 0,
    profitTotal: 0,
    invoiceCount: 0,
    cashIn: 0,
    creditGiven: 0,
    paymentsIn: 0,
  };
  for (const row of rows) {
    for (const key of Object.keys(totals)) {
      totals[key] = key === 'invoiceCount' ? totals[key] + (row[key] || 0) : roundMoney(totals[key] + (row[key] || 0));
    }
  }
  return totals;
}

/* ملخص مالي شامل: المدخول، المقبوض، التكلفة، الربح الإجمالي، الربح المتوقع، المخزون، الديون، الفواتير */
export async function getFinancialOverview(period = 'all') {
  const totals = await getPeriodTotals(period);

  const db = await openDB();
  const tx = db.transaction(['products', 'meta'], 'readonly');
  const [products, debtRow] = await Promise.all([
    requestToPromise(tx.objectStore('products').getAll()),
    requestToPromise(tx.objectStore('meta').get('totalDebt')),
  ]);
  await transactionDone(tx);

  let inventoryQty = 0;
  let inventoryCost = 0;
  let inventoryWholesaleValue = 0;
  let inventoryRetailValue = 0;
  let lowStockCount = 0;

  for (const product of products) {
    const quantity = Number(product.quantity) || 0;
    const purchasePrice = Number(product.purchasePrice) || 0;
    const wholesalePrice = Number(product.wholesalePrice) || Number(product.retailPrice) || 0;
    const retailPrice = Number(product.retailPrice) || Number(product.wholesalePrice) || 0;
    const minQuantity = Number(product.minQuantity) || 0;

    inventoryQty = roundQty(inventoryQty + quantity);
    inventoryCost = roundMoney(inventoryCost + purchasePrice * quantity);
    inventoryWholesaleValue = roundMoney(inventoryWholesaleValue + wholesalePrice * quantity);
    inventoryRetailValue = roundMoney(inventoryRetailValue + retailPrice * quantity);
    if (quantity <= minQuantity) lowStockCount += 1;
  }

  const salesTotal = roundMoney(totals.salesTotal || 0);
  const costTotal = roundMoney(totals.costTotal || 0);
  const grossProfit = roundMoney(totals.profitTotal || 0);
  const invoiceCount = totals.invoiceCount || 0;
  const cashIn = roundMoney(totals.cashIn || 0);
  const paymentsIn = roundMoney(totals.paymentsIn || 0);
  const totalCollected = roundMoney(cashIn + paymentsIn);
  const totalDebt = roundMoney(debtRow?.value || 0);
  const expectedProfitWholesale = roundMoney(inventoryWholesaleValue - inventoryCost);
  const expectedProfitRetail = roundMoney(inventoryRetailValue - inventoryCost);

  return {
    period,
    // المدخول والمبيعات
    salesTotal, // المبلغ الإجمالي للفواتير
    totalBilled: salesTotal,
    totalCollected, // المقبوض فعلاً: نقداً عند البيع + تسديدات
    cashIn,
    paymentsIn,
    creditGiven: roundMoney(totals.creditGiven || 0), // آجل في الفترة
    totalDebt, // ديون مستحقة حالياً
    // التكلفة والربح
    costTotal,
    grossProfit, // الربح الإجمالي
    profitMargin: salesTotal ? roundMoney((grossProfit / salesTotal) * 100) : 0, // هامش الربح %
    // الربح المتوقع من المخزون الحالي
    inventoryCost,
    inventoryWholesaleValue,
    inventoryRetailValue,
    expectedProfitWholesale, // لو باع المخزون بسعر الجملة
    expectedProfitRetail, // لو باع المخزون بسعر التجزئة
    projectedProfitWholesale: roundMoney(grossProfit + expectedProfitWholesale), // الربح المحقق + المتوقع جملة
    projectedProfitRetail: roundMoney(grossProfit + expectedProfitRetail),
    // المخزون
    inventoryQty,
    lowStockCount,
    productCount: products.length,
    // الفواتير
    invoiceCount,
    averageInvoice: invoiceCount ? roundMoney(salesTotal / invoiceCount) : 0,
  };
}

export async function listCustomerSales(customerId, limit = 8) {
  const db = await openDB();
  const tx = db.transaction('sales', 'readonly');
  const range = IDBKeyRange.bound([customerId, 0], [customerId, Number.MAX_SAFE_INTEGER]);
  const rows = await cursorCollect(
    tx.objectStore('sales').index('customerCreatedAt'),
    range,
    'prev',
    0,
    limit,
  );
  await transactionDone(tx);
  return rows.slice(0, limit);
}

export async function listCustomerPayments(customerId, limit = 8) {
  const db = await openDB();
  const tx = db.transaction('payments', 'readonly');
  const range = IDBKeyRange.bound([customerId, 0], [customerId, Number.MAX_SAFE_INTEGER]);
  const rows = await cursorCollect(
    tx.objectStore('payments').index('customerCreatedAt'),
    range,
    'prev',
    0,
    limit,
  );
  await transactionDone(tx);
  return rows.slice(0, limit);
}

/* -------------------------------- الرئيسية -------------------------------- */

export async function getDashboardData() {
  const today = dateKey();
  const weekStart = dateKey(startOfDay(Date.now() - 6 * 24 * 60 * 60 * 1000));
  const db = await openDB();

  const readTx = db.transaction(['daily_totals', 'meta', 'products', 'sales'], 'readonly');
  const [todayTotals, debtRow, lowStockCount, recentRows, weekRows] = await Promise.all([
    requestToPromise(readTx.objectStore('daily_totals').get(today)),
    requestToPromise(readTx.objectStore('meta').get('totalDebt')),
    requestToPromise(readTx.objectStore('products').index('lowStock').count(IDBKeyRange.only(1))),
    cursorCollect(readTx.objectStore('sales').index('createdAt'), null, 'prev', 0, 5),
    requestToPromise(
      readTx.objectStore('daily_totals').getAll(IDBKeyRange.bound(weekStart, today)),
    ),
  ]);
  await transactionDone(readTx);

  const lowTx = db.transaction('products', 'readonly');
  const lowStockProducts = await cursorCollect(
    lowTx.objectStore('products').index('lowStock'),
    IDBKeyRange.only(1),
    'next',
    0,
    5,
  );
  await transactionDone(lowTx);

  const dayMap = new Map(weekRows.map((row) => [row.date, row]));
  const week = [];
  for (let i = 6; i >= 0; i -= 1) {
    const key = dateKey(startOfDay(Date.now() - i * 24 * 60 * 60 * 1000));
    week.push(dayMap.get(key) || { date: key, salesTotal: 0, invoiceCount: 0 });
  }

  return {
    today: todayTotals || {
      date: today,
      salesTotal: 0,
      costTotal: 0,
      profitTotal: 0,
      invoiceCount: 0,
      cashIn: 0,
      creditGiven: 0,
      paymentsIn: 0,
    },
    totalDebt: debtRow?.value || 0,
    lowStockCount,
    lowStockProducts: lowStockProducts.slice(0, 5),
    recentSales: recentRows.slice(0, 5),
    week,
  };
}

/* ------------------------------- النسخ الاحتياطي ------------------------------- */

export async function exportBackup() {
  const db = await openDB();
  const tx = db.transaction(DATA_STORES, 'readonly');
  const data = {};
  for (const storeName of DATA_STORES) {
    data[storeName] = await requestToPromise(tx.objectStore(storeName).getAll());
  }
  await transactionDone(tx);
  return {
    app: 'jamla',
    schemaVersion: SCHEMA_VERSION,
    appVersion: APP_VERSION,
    exportedAt: new Date().toISOString(),
    data,
  };
}

export async function importBackup(payload) {
  if (!payload || payload.app !== 'jamla' || !payload.data || typeof payload.data !== 'object') {
    throw new Error('الملف ليس نسخة احتياطية صالحة لتطبيق جملة');
  }
  const db = await openDB();
  const tx = db.transaction(DATA_STORES, 'readwrite');
  const stores = Object.fromEntries(DATA_STORES.map((name) => [name, tx.objectStore(name)]));
  try {
    // نحتفظ ببصمة كلمة سر المسؤول الحالية باش لا يضيع الوصول بعد الاستعادة
    const currentSettingsRows = await requestToPromise(stores.settings.getAll());
    const currentSettings = Object.fromEntries(currentSettingsRows.map((row) => [row.key, row.value]));

    for (const storeName of DATA_STORES) {
      await requestToPromise(stores[storeName].clear());
    }
    const counts = {};
    for (const storeName of DATA_STORES) {
      const rows = Array.isArray(payload.data[storeName]) ? payload.data[storeName] : [];
      counts[storeName] = rows.length;
      for (const row of rows) {
        await requestToPromise(stores[storeName].put(row));
      }
    }

    // ضمان الإعدادات الأساسية
    for (const [key, value] of Object.entries(DEFAULT_SETTINGS)) {
      const existing = await requestToPromise(stores.settings.get(key));
      if (!existing) await requestToPromise(stores.settings.put({ key, value }));
    }
    // النسخة المستوردة تعني أن المحل مستعمل مسبقاً، لا نعيد شاشة التسجيل
    await requestToPromise(stores.settings.put({ key: 'setupComplete', value: true }));

    // حماية المسؤول: لا نترك الاستعادة تلغي أو تسرق حماية المسؤول
    if (currentSettings.adminPasswordHash && currentSettings.adminPasswordSalt) {
      await requestToPromise(stores.settings.put({ key: 'adminPasswordHash', value: currentSettings.adminPasswordHash }));
      await requestToPromise(stores.settings.put({ key: 'adminPasswordSalt', value: currentSettings.adminPasswordSalt }));
    }

    // إعادة بناء الإجماليات الحرجة
    const customers = await requestToPromise(stores.customers.getAll());
    const totalDebt = roundMoney(
      customers.reduce((sum, customer) => sum + Math.max(0, Number(customer.balance) || 0), 0),
    );
    const sales = await requestToPromise(stores.sales.getAll());
    const invoiceCounter = sales.reduce(
      (max, sale) => Math.max(max, Number(sale.invoiceNo) || 0),
      1000,
    );
    await requestToPromise(stores.meta.put({ key: 'totalDebt', value: totalDebt }));
    await requestToPromise(stores.meta.put({ key: 'invoiceCounter', value: invoiceCounter }));
    await transactionDone(tx);
    return counts;
  } catch (error) {
    try {
      tx.abort();
    } catch {
      // انتهت المعاملة
    }
    throw error;
  }
}

export async function clearAllData() {
  const db = await openDB();
  const storesToClear = DATA_STORES.filter((name) => name !== 'settings' && name !== 'meta');
  const tx = db.transaction([...storesToClear, 'meta'], 'readwrite');
  try {
    for (const storeName of storesToClear) {
      await requestToPromise(tx.objectStore(storeName).clear());
    }
    await requestToPromise(tx.objectStore('meta').clear());
    await requestToPromise(tx.objectStore('meta').put({ key: 'invoiceCounter', value: 1000 }));
    await requestToPromise(tx.objectStore('meta').put({ key: 'totalDebt', value: 0 }));
    await transactionDone(tx);
  } catch (error) {
    try {
      tx.abort();
    } catch {
      // انتهت المعاملة
    }
    throw error;
  }
}

export async function seedDemoData() {
  const db = await openDB();
  const tx = db.transaction(['products', 'customers'], 'readonly');
  const [productCount, customerCount] = await Promise.all([
    requestToPromise(tx.objectStore('products').count()),
    requestToPromise(tx.objectStore('customers').count()),
  ]);
  await transactionDone(tx);
  if (productCount > 0 || customerCount > 0) {
    throw new Error('البيانات التجريبية تُضاف فقط إلى قاعدة فارغة');
  }

  const productsData = [
    { name: 'حليب مجفف 500غ', barcode: '6130000000011', unit: 'علبة', purchasePrice: 480, wholesalePrice: 540, retailPrice: 580, quantity: 24, minQuantity: 6 },
    { name: 'سكر أبيض 5 كغ', barcode: '6130000000028', unit: 'كيس', purchasePrice: 520, wholesalePrice: 570, retailPrice: 600, quantity: 15, minQuantity: 5 },
    { name: 'زيت المائدة 5 لتر', barcode: '6130000000035', unit: 'بيدون', purchasePrice: 720, wholesalePrice: 780, retailPrice: 820, quantity: 18, minQuantity: 4 },
    { name: 'سميد ممتاز 10 كغ', barcode: '6130000000042', unit: 'كيس', purchasePrice: 950, wholesalePrice: 1020, retailPrice: 1080, quantity: 12, minQuantity: 3 },
    { name: 'قهوة مطحونة 250غ', barcode: '6130000000059', unit: 'علبة', purchasePrice: 350, wholesalePrice: 420, retailPrice: 460, quantity: 30, minQuantity: 8 },
    { name: 'شاي أخضر 500غ', barcode: '6130000000066', unit: 'علبة', purchasePrice: 280, wholesalePrice: 330, retailPrice: 360, quantity: 20, minQuantity: 6 },
    { name: 'ماء معدني 1.5 لتر', barcode: '6130000000073', unit: 'قارورة', purchasePrice: 25, wholesalePrice: 35, retailPrice: 40, quantity: 120, minQuantity: 24 },
    { name: 'عصير برتقال 1 لتر', barcode: '6130000000080', unit: 'علبة', purchasePrice: 90, wholesalePrice: 110, retailPrice: 120, quantity: 36, minQuantity: 12 },
    { name: 'مناديل ورقية', barcode: '6130000000097', unit: 'علبة', purchasePrice: 60, wholesalePrice: 80, retailPrice: 90, quantity: 50, minQuantity: 10 },
    { name: 'أرز 1 كغ', barcode: '6130000000103', unit: 'كيس', purchasePrice: 120, wholesalePrice: 145, retailPrice: 160, quantity: 25, minQuantity: 8 },
  ];
  const products = [];
  for (const data of productsData) products.push(await saveProduct(data));

  const customers = [];
  for (const data of [
    { name: 'محمد بن علي', phone: '0550123456', note: 'زبون جملة' },
    { name: 'سوبر ماركت النور', phone: '0770987654', note: 'يتسوق كل أسبوع' },
    { name: 'فاطمة الزهراء', phone: '0661234567', note: '' },
    { name: 'مقهى الأصدقاء', phone: '0555667788', note: 'تجزئة' },
  ]) {
    customers.push(await saveCustomer(data));
  }

  const byName = (name) => products.find((p) => p.name === name);
  const cashItems = [
    { productId: byName('حليب مجفف 500غ').id, quantity: 2 },
    { productId: byName('سكر أبيض 5 كغ').id, quantity: 1 },
    { productId: byName('ماء معدني 1.5 لتر').id, quantity: 6 },
  ];
  const cashTotal = 2 * 540 + 570 + 6 * 35;
  await completeSale({ items: cashItems, paid: cashTotal, priceMode: 'wholesale' });

  const creditItems = [
    { productId: byName('زيت المائدة 5 لتر').id, quantity: 3 },
    { productId: byName('سميد ممتاز 10 كغ').id, quantity: 2 },
  ];
  await completeSale({
    items: creditItems,
    customerId: customers[0].id,
    paid: 3000,
    priceMode: 'wholesale',
    note: 'باقي الدين نهاية الأسبوع',
  });

  const retailItems = [
    { productId: byName('قهوة مطحونة 250غ').id, quantity: 4 },
    { productId: byName('شاي أخضر 500غ').id, quantity: 3 },
    { productId: byName('عصير برتقال 1 لتر').id, quantity: 2 },
  ];
  const retailTotal = 4 * 460 + 3 * 360 + 2 * 120;
  await completeSale({
    items: retailItems,
    customerId: customers[1].id,
    paid: retailTotal,
    priceMode: 'retail',
  });

  await recordCustomerPayment({
    customerId: customers[0].id,
    amount: 500,
    note: 'دفعة أولى من الدين',
  });

  return { products: products.length, customers: customers.length, sales: 3 };
}

export { DATA_STORES };
