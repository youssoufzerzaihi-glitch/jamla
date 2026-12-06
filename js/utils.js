// أدوات واجهة مشتركة لتطبيق جملة

export const $ = (selector, root = document) => root.querySelector(selector);
export const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));

export function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;');
}

export function normalizeArabic(value) {
  return String(value ?? '')
    .trim()
    .toLowerCase()
    .replace(/[\u064B-\u0652\u0670\u0640]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي')
    .replace(/\s+/g, ' ');
}

export function toEnglishDigits(value) {
  return String(value ?? '')
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)));
}

export function parseNumber(value, fallback = 0) {
  const clean = toEnglishDigits(value)
    .replace(/[,\u066B]/g, '.')
    .replace(/[\s\u00A0\u202F]/g, '')
    .trim();
  const number = Number.parseFloat(clean);
  return Number.isFinite(number) ? number : fallback;
}

export function roundMoney(value) {
  return Math.round((Number(value) + Number.EPSILON) * 100) / 100;
}

export function roundQty(value) {
  return Math.round((Number(value) + Number.EPSILON) * 1000) / 1000;
}

export function uid() {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

const moneyFormatter = new Intl.NumberFormat('fr-FR', {
  maximumFractionDigits: 2,
  minimumFractionDigits: 0,
});
const qtyFormatter = new Intl.NumberFormat('fr-FR', {
  maximumFractionDigits: 3,
  minimumFractionDigits: 0,
});
const intFormatter = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 0 });

export function formatNumber(value) {
  return moneyFormatter.format(Number(value) || 0);
}

export function formatInt(value) {
  return intFormatter.format(Number(value) || 0);
}

export function formatQty(value) {
  return qtyFormatter.format(Number(value) || 0);
}

export function formatMoney(value, currency = 'دج') {
  return `${moneyFormatter.format(Number(value) || 0)} ${currency}`;
}

export function formatMoneyShort(value, currency = 'دج') {
  const n = Number(value) || 0;
  if (Math.abs(n) >= 1_000_000) return `${moneyFormatter.format(n / 1_000_000)}M ${currency}`;
  if (Math.abs(n) >= 10_000) return `${moneyFormatter.format(Math.round(n / 1000))}K ${currency}`;
  return formatMoney(n, currency);
}

export function pad2(n) {
  return String(n).padStart(2, '0');
}

export function dateKey(value = Date.now()) {
  const d = new Date(value);
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

export function startOfDay(value = Date.now()) {
  const d = new Date(value);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

export function endOfDay(value = Date.now()) {
  const d = new Date(value);
  d.setHours(23, 59, 59, 999);
  return d.getTime();
}

export function addDays(value, days) {
  const d = new Date(value);
  d.setDate(d.getDate() + days);
  return d.getTime();
}

export function periodStart(period) {
  const now = Date.now();
  if (period === 'today') return startOfDay(now);
  if (period === '7d') return startOfDay(addDays(now, -6));
  if (period === '30d') return startOfDay(addDays(now, -29));
  return null;
}

export function periodLabel(period) {
  return { today: 'اليوم', '7d': 'آخر 7 أيام', '30d': 'آخر 30 يوم', all: 'كل الفترات' }[period] || 'اليوم';
}

const dateFormatter = new Intl.DateTimeFormat('ar-DZ', {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  numberingSystem: 'latn',
});
const longDateFormatter = new Intl.DateTimeFormat('ar-DZ', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  numberingSystem: 'latn',
});
const timeFormatter = new Intl.DateTimeFormat('ar-DZ', {
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
  numberingSystem: 'latn',
});
const weekdayFormatter = new Intl.DateTimeFormat('ar-DZ', {
  weekday: 'short',
  numberingSystem: 'latn',
});
const monthDayFormatter = new Intl.DateTimeFormat('ar-DZ', {
  day: 'numeric',
  month: 'short',
  numberingSystem: 'latn',
});

export function formatDate(value, withTime = false) {
  if (!value) return '—';
  const d = new Date(value);
  const base = dateFormatter.format(d);
  return withTime ? `${base} · ${timeFormatter.format(d)}` : base;
}

export function formatLongDate(value = Date.now()) {
  return longDateFormatter.format(new Date(value));
}

export function formatTime(value) {
  if (!value) return '';
  return timeFormatter.format(new Date(value));
}

export function formatWeekday(value) {
  return weekdayFormatter.format(new Date(value));
}

export function formatMonthDay(value) {
  return monthDayFormatter.format(new Date(value));
}

export function relativeDay(value) {
  const key = typeof value === 'string' ? value : dateKey(value);
  const today = dateKey();
  if (key === today) return 'اليوم';
  if (key === dateKey(addDays(Date.now(), -1))) return 'أمس';
  return longDateFormatter.format(new Date(`${key}T12:00:00`));
}

export function timeAgo(value) {
  if (!value) return '';
  const diff = Math.max(0, Date.now() - Number(value));
  const minutes = Math.floor(diff / 60000);
  if (minutes < 1) return 'الآن';
  if (minutes < 60) return `قبل ${minutes} دقيقة`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `قبل ${hours} ساعة`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `قبل ${days} يوم`;
  return formatDate(value);
}

export function initials(name) {
  const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return '؟';
  return parts.slice(0, 2).map((p) => p[0]).join('');
}

export function debounce(fn, wait = 200) {
  let timer = null;
  const wrapped = (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), wait);
  };
  wrapped.cancel = () => clearTimeout(timer);
  return wrapped;
}

export function formatBytes(bytes) {
  const n = Number(bytes) || 0;
  if (n < 1024) return `${n} بايت`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} ك.ب`;
  if (n < 1024 * 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(1)} م.ب`;
  return `${(n / (1024 * 1024 * 1024)).toFixed(2)} غ.ب`;
}

export function downloadBlob(content, filename, type = 'application/json') {
  const blob = content instanceof Blob ? content : new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

const ICONS = {
  home: '<path d="m3 10.5 9-7.5 9 7.5"/><path d="M5 9.5V20a1 1 0 0 0 1 1h4v-6h4v6h4a1 1 0 0 0 1-1V9.5"/>',
  cart: '<circle cx="9" cy="20" r="1.4"/><circle cx="18" cy="20" r="1.4"/><path d="M2.5 3.5h2.2l2.5 11.2a1.6 1.6 0 0 0 1.6 1.3h9.3a1.6 1.6 0 0 0 1.6-1.3l1.4-7.2H6.1"/>',
  box: '<path d="m21 8-9-5-9 5v8l9 5 9-5Z"/><path d="m3.3 8.1 8.7 4.8 8.7-4.8"/><path d="M12 12.9V21"/><path d="m7.5 5.6 9 5"/>',
  users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
  user: '<path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>',
  receipt: '<path d="M6 2.5h12a1 1 0 0 1 1 1V22l-3-2-2 2-2-2-2 2-2-2-3 2V3.5a1 1 0 0 1 1-1Z"/><path d="M9 7h6"/><path d="M9 11h6"/><path d="M9 15h4"/>',
  settings: '<path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2Z"/><circle cx="12" cy="12" r="3"/>',
  plus: '<path d="M12 5v14"/><path d="M5 12h14"/>',
  minus: '<path d="M5 12h14"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.2-3.2"/>',
  close: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
  checkCircle: '<circle cx="12" cy="12" r="9"/><path d="m8.5 12 2.4 2.4 4.6-5"/>',
  chevronLeft: '<path d="m15 18-6-6 6-6"/>',
  chevronRight: '<path d="m9 18 6-6-6-6"/>',
  chevronDown: '<path d="m6 9 6 6 6-6"/>',
  arrowRight: '<path d="M5 12h14"/><path d="m13 6 6 6-6 6"/>',
  arrowLeft: '<path d="M19 12H5"/><path d="m11 18-6-6 6-6"/>',
  edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"/>',
  trash: '<path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M19 6l-1 15H6L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/>',
  phone: '<path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 1.9.7 2.8a2 2 0 0 1-.5 2.1L8 10a16 16 0 0 0 6 6l1.4-1.3a2 2 0 0 1 2.1-.5c.9.3 1.8.6 2.8.7a2 2 0 0 1 1.7 2Z"/>',
  wallet: '<path d="M20 7V5a2 2 0 0 0-2-2H5a2 2 0 0 0 0 4h15a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5"/><path d="M16 12h.01"/><path d="M18 14h-2"/>',
  cash: '<rect x="2.5" y="6" width="19" height="12" rx="2"/><circle cx="12" cy="12" r="2.5"/><path d="M6 12h.01"/><path d="M18 12h.01"/>',
  printer: '<path d="M6 9V3h12v6"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="8" rx="1"/>',
  download: '<path d="M12 3v12"/><path d="m7 10 5 5 5-5"/><path d="M5 21h14"/>',
  upload: '<path d="M12 16V4"/><path d="m7 9 5-5 5 5"/><path d="M5 21h14"/>',
  moon: '<path d="M20.8 14.2A8.5 8.5 0 0 1 9.8 3.2 8.5 8.5 0 1 0 20.8 14.2Z"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2"/><path d="M12 20v2"/><path d="m4.9 4.9 1.4 1.4"/><path d="m17.7 17.7 1.4 1.4"/><path d="M2 12h2"/><path d="M20 12h2"/><path d="m4.9 19.1 1.4-1.4"/><path d="m17.7 6.3 1.4-1.4"/>',
  monitor: '<rect x="2.5" y="3.5" width="19" height="13" rx="2"/><path d="M8 21h8"/><path d="M12 16.5V21"/>',
  alert: '<path d="M10.3 3.9 2.2 18a2 2 0 0 0 1.7 3h16.2a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z"/><path d="M12 9v4"/><path d="M12 17h.01"/>',
  barcode: '<path d="M3 5v14"/><path d="M7 5v14"/><path d="M11 5v14"/><path d="M15 5v14"/><path d="M19 5v14"/><path d="M21 5v14"/>',
  camera: '<path d="M3 7a2 2 0 0 1 2-2h2l1.5-2h7L19 5h2a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z"/><circle cx="12" cy="12.5" r="3.5"/>',
  trend: '<path d="m3 17 6-6 4 4 8-8"/><path d="M15 7h6v6"/>',
  store: '<path d="M3 9.5 4.5 4h15L21 9.5"/><path d="M4 9.5V21h16V9.5"/><path d="M3 9.5a3 3 0 0 0 6 0 3 3 0 0 0 6 0 3 3 0 0 0 6 0"/><path d="M9 21v-6h6v6"/>',
  cloudOff: '<path d="m2 2 20 20"/><path d="M5.8 5.8A7 7 0 0 0 6 19h11.5"/><path d="M18.5 18.5A5 5 0 0 0 18 8.5h-1.3A7 7 0 0 0 9.2 4.2"/>',
  install: '<path d="M12 3v11"/><path d="m7.5 10 4.5 4 4.5-4"/><path d="M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2"/>',
  userPlus: '<path d="M15 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="8" cy="7" r="4"/><path d="M19 8v6"/><path d="M22 11h-6"/>',
  history: '<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/><path d="M12 7v5l3 2"/>',
  sparkles: '<path d="m12 3 1.3 3.7L17 8l-3.7 1.3L12 13l-1.3-3.7L7 8l3.7-1.3Z"/><path d="m19 14 .8 2.2L22 17l-2.2.8L19 20l-.8-2.2L16 17l2.2-.8Z"/><path d="m5 14 .8 2.2L8 17l-2.2.8L5 20l-.8-2.2L2 17l2.2-.8Z"/>',
  packageCheck: '<path d="m21 8-9-5-9 5v8l9 5 9-5Z"/><path d="m3.3 8.1 8.7 4.8 8.7-4.8"/><path d="M12 12.9V21"/><path d="m8.5 15.5 2 2 4-4"/>',
  rotate: '<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/>',
  fileText: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z"/><path d="M14 2v6h6"/><path d="M8 13h8"/><path d="M8 17h5"/>',
  more: '<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>',
  lock: '<rect x="4" y="10" width="16" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/>',
  wifi: '<path d="M5 12.5a10 10 0 0 1 14 0"/><path d="M8.5 16a5.5 5.5 0 0 1 7 0"/><path d="M12 19.5h.01"/>',
  calendar: '<rect x="3" y="4.5" width="18" height="17" rx="2"/><path d="M16 2.5v4"/><path d="M8 2.5v4"/><path d="M3 10h18"/>',
  filter: '<path d="M4 5h16"/><path d="M7 12h10"/><path d="M10 19h4"/>',
  tag: '<path d="M20.6 13.4 12.4 21.6a2 2 0 0 1-2.8 0L3 15V3h12l5.6 5.6a2 2 0 0 1 0 2.8Z"/><circle cx="7.5" cy="7.5" r="1.5"/>',
  creditCard: '<rect x="2.5" y="5" width="19" height="14" rx="2"/><path d="M2.5 10h19"/><path d="M6 15h4"/>',
  scale: '<path d="m16 16 3-8 3 8a5 5 0 0 1-6 0Z"/><path d="m2 16 3-8 3 8a5 5 0 0 1-6 0Z"/><path d="M7 21h10"/><path d="M12 3v18"/><path d="M3 7h18"/>',
};

export function icon(name, size = 24, className = '') {
  const body = ICONS[name] || ICONS.box;
  return `<svg class="icon ${className}" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
}

let toastCounter = 0;
export function toast(message, type = 'success', duration = 3200) {
  const root = document.getElementById('toast-root');
  if (!root) return;
  const id = ++toastCounter;
  const el = document.createElement('div');
  el.className = `toast toast-${type}`;
  el.dataset.toastId = String(id);
  el.setAttribute('role', 'status');
  const iconName = type === 'error' ? 'alert' : type === 'info' ? 'wifi' : 'checkCircle';
  el.innerHTML = `<span class="toast-icon">${icon(iconName, 20)}</span><span class="toast-text">${escapeHtml(message)}</span>`;
  root.appendChild(el);
  requestAnimationFrame(() => el.classList.add('is-visible'));
  setTimeout(() => {
    el.classList.remove('is-visible');
    setTimeout(() => el.remove(), 220);
  }, duration);
}

let modalState = null;

export function closeModal() {
  if (!modalState) return;
  const state = modalState;
  modalState = null;
  state.wrap.classList.remove('is-open');
  state.wrap.removeEventListener('keydown', state.onKeydown);
  document.body.classList.remove('modal-open');
  const finish = () => {
    state.wrap.remove();
    if (state.previousFocus?.isConnected) state.previousFocus.focus();
    state.onClose?.();
  };
  setTimeout(finish, 140);
}

export function openModal({
  title = '',
  subtitle = '',
  content = '',
  footer = '',
  size = 'md',
  className = '',
  closable = true,
  onMount,
  onClose,
} = {}) {
  closeModal();
  const root = document.getElementById('modal-root');
  if (!root) return null;

  const previousFocus = document.activeElement;
  const wrap = document.createElement('div');
  wrap.className = 'modal-overlay';
  wrap.innerHTML = `
    <div class="modal modal-${size} ${className}" role="dialog" aria-modal="true" aria-labelledby="modal-title">
      <header class="modal-header">
        <div class="modal-heading">
          <h2 id="modal-title">${title}</h2>
          ${subtitle ? `<p>${subtitle}</p>` : ''}
        </div>
        ${closable ? `<button type="button" class="btn btn-icon btn-ghost modal-close" aria-label="إغلاق">${icon('close', 22)}</button>` : ''}
      </header>
      <div class="modal-body"></div>
      ${footer ? `<footer class="modal-footer">${footer}</footer>` : ''}
    </div>`;
  const modal = wrap.querySelector('.modal');
  const body = wrap.querySelector('.modal-body');
  const footerEl = wrap.querySelector('.modal-footer');
  if (content instanceof Node) body.appendChild(content);
  else body.innerHTML = content;

  root.replaceChildren(wrap);
  document.body.classList.add('modal-open');
  requestAnimationFrame(() => wrap.classList.add('is-open'));

  const onKeydown = (event) => {
    if (event.key === 'Escape' && closable) {
      event.preventDefault();
      closeModal();
      return;
    }
    if (event.key !== 'Tab') return;
    const focusables = Array.from(
      modal.querySelectorAll('button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'),
    ).filter((el) => el.offsetParent !== null);
    if (!focusables.length) return;
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  };
  wrap.addEventListener('keydown', onKeydown);
  wrap.querySelector('.modal-close')?.addEventListener('click', closeModal);
  wrap.addEventListener('mousedown', (event) => {
    if (event.target === wrap && closable) closeModal();
  });

  modalState = { wrap, modal, body, footer: footerEl, previousFocus, onClose, onKeydown };

  const api = { wrap, modal, body, footer: footerEl, close: closeModal };
  onMount?.(api);

  setTimeout(() => {
    const target = modal.querySelector('[autofocus]') || modal.querySelector('input:not([type="hidden"]), select, textarea, button:not(.modal-close)');
    target?.focus({ preventScroll: true });
  }, 80);

  return api;
}

export function confirmDialog({
  title = 'تأكيد العملية',
  message = '',
  confirmText = 'تأكيد',
  cancelText = 'إلغاء',
  danger = false,
  requireText = '',
  iconName = '',
} = {}) {
  return new Promise((resolve) => {
    let settled = false;
    const content = `
      <div class="confirm-content">
        <div class="confirm-icon ${danger ? 'is-danger' : ''}">${icon(iconName || (danger ? 'alert' : 'checkCircle'), 28)}</div>
        <div class="confirm-message">${message}</div>
        ${requireText ? `
          <label class="field confirm-required">
            <span>اكتب <strong>${escapeHtml(requireText)}</strong> للتأكيد</span>
            <input class="input" id="confirm-text" autocomplete="off" autofocus>
          </label>` : ''}
      </div>`;
    const api = openModal({
      title,
      content,
      size: 'sm',
      footer: `
        <button type="button" class="btn btn-ghost" data-cancel>${escapeHtml(cancelText)}</button>
        <button type="button" class="btn ${danger ? 'btn-danger' : 'btn-primary'}" data-confirm ${requireText ? 'disabled' : ''}>${escapeHtml(confirmText)}</button>`,
      onMount({ footer }) {
        const confirmBtn = footer.querySelector('[data-confirm]');
        const cancelBtn = footer.querySelector('[data-cancel]');
        const input = document.querySelector('#confirm-text');
        if (input) {
          input.addEventListener('input', () => {
            confirmBtn.disabled = input.value.trim() !== requireText;
          });
          input.addEventListener('keydown', (event) => {
            if (event.key === 'Enter' && !confirmBtn.disabled) {
              event.preventDefault();
              confirmBtn.click();
            }
          });
        }
        cancelBtn.addEventListener('click', () => {
          if (!settled) {
            settled = true;
            resolve(false);
          }
          closeModal();
        });
        confirmBtn.addEventListener('click', () => {
          if (confirmBtn.disabled) return;
          if (!settled) {
            settled = true;
            resolve(true);
          }
          closeModal();
        });
      },
      onClose() {
        if (!settled) {
          settled = true;
          resolve(false);
        }
      },
    });
    if (!api) resolve(false);
  });
}

export function setButtonLoading(button, loading, loadingLabel = 'جارٍ الحفظ...') {
  if (!button) return;
  if (loading) {
    button.dataset.previousHtml = button.innerHTML;
    button.disabled = true;
    button.innerHTML = `<span class="spinner" aria-hidden="true"></span><span>${escapeHtml(loadingLabel)}</span>`;
  } else {
    button.disabled = false;
    if (button.dataset.previousHtml) {
      button.innerHTML = button.dataset.previousHtml;
      delete button.dataset.previousHtml;
    }
  }
}

export function formDataObject(form) {
  return Object.fromEntries(new FormData(form).entries());
}

export function pageSkeleton(rows = 4) {
  return `
    <div class="page-skeleton" aria-label="جارٍ التحميل">
      <div class="skeleton skeleton-hero"></div>
      <div class="skeleton-grid">${Array.from({ length: 4 }, () => '<div class="skeleton skeleton-card"></div>').join('')}</div>
      ${Array.from({ length: rows }, () => '<div class="skeleton skeleton-row"></div>').join('')}
    </div>`;
}

export function emptyState({ iconName = 'box', title, text = '', action = '' }) {
  return `
    <div class="empty-state">
      <div class="empty-icon">${icon(iconName, 34)}</div>
      <h3>${escapeHtml(title)}</h3>
      ${text ? `<p>${escapeHtml(text)}</p>` : ''}
      ${action}
    </div>`;
}

export function statusPill(label, tone = 'neutral') {
  return `<span class="pill pill-${tone}">${escapeHtml(label)}</span>`;
}
