import {
  $,
  $$,
  closeModal,
  formDataObject,
  icon,
  pageSkeleton,
  setButtonLoading,
  toast,
} from './utils.js';
import { APP_VERSION, getSettings, initDB, saveSettings } from './db.js';
import {
  isAdminConfigured,
  makeAdminPassword,
  validateNewPassword,
  verifyAdminPassword,
} from './auth.js';
import * as dashboardPage from './pages/dashboard.js';
import * as posPage from './pages/pos.js';
import * as productsPage from './pages/products.js';
import * as customersPage from './pages/customers.js';
import * as salesPage from './pages/sales.js';
import * as settingsPage from './pages/settings.js';

const routes = {
  home: {
    title: 'الرئيسية',
    subtitle: 'نظرة سريعة على يومك',
    render: dashboardPage.render,
  },
  pos: {
    title: 'بيع جديد',
    subtitle: 'ابحث، أضف للسلة، وأتمم الفاتورة بسرعة',
    render: posPage.render,
  },
  products: {
    title: 'المنتجات والمخزون',
    subtitle: 'إدارة الأسعار والكميات والباركود',
    render: productsPage.render,
  },
  customers: {
    title: 'الزبائن والكريدي',
    subtitle: 'ديون الزبائن، التسديدات، والمتابعة',
    render: customersPage.render,
  },
  sales: {
    title: 'الفواتير',
    subtitle: 'كل عمليات البيع، المدفوع والباقي',
    render: salesPage.render,
  },
  settings: {
    title: 'الإعدادات',
    subtitle: 'بيانات المحل، المظهر، والنسخ الاحتياطي',
    render: settingsPage.render,
  },
};

let settings = {
  storeName: 'محل جملة',
  managerName: '',
  theme: 'system',
  currency: 'دج',
  setupComplete: false,
};
let deferredInstallPrompt = null;
let routeToken = 0;
let currentRoute = null;
let setupRequired = false;
let adminUnlocked = false;

const elements = {};

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', boot, { once: true });
} else {
  boot();
}

async function boot() {
  cacheElements();
  try {
    await initDB();
    settings = await getSettings();
    hydrateStaticIcons();
    applyTheme(settings.theme);
    updateShell();
    bindEvents();
    bindSetupEvents();
    updateConnectionState();
    setupServiceWorker();
    setupInstallPrompt();

    navigator.storage?.persist?.().catch(() => {});

    if (!settings.setupComplete) {
      showSetupScreen();
      return;
    }

    if (!location.hash || !location.hash.startsWith('#/')) {
      history.replaceState(null, '', '#/home');
    }

    $('#app-shell').hidden = false;
    $('#boot-screen').hidden = true;
    await handleRoute();
  } catch (error) {
    console.error(error);
    showBootError(error);
  }
}

function cacheElements() {
  elements.view = $('#view');
  elements.pageTitle = $('#page-title');
  elements.pageSubtitle = $('#page-subtitle');
  elements.themeToggle = $('#theme-toggle');
  elements.brandLink = $('#brand-link');
  elements.brandName = $('#brand-name');
  elements.mobileBrand = $('#mobile-brand');
  elements.mobileBrandName = $('#mobile-brand-name');
  elements.sidebarStoreName = $('#sidebar-store-name');
  elements.sidebarStoreAvatar = $('#sidebar-store-avatar');
  elements.sideVersion = $('#side-version');
  elements.bootTitle = $('#boot-title');
  elements.bootSubtitle = $('#boot-subtitle');
  elements.connectionPill = $('#connection-pill');
  elements.offlineChip = $('#offline-chip');
  elements.offlineBanner = $('#offline-banner');
  elements.sidebarInstall = $('#sidebar-install');
  elements.setupScreen = $('#setup-screen');
  elements.setupForm = $('#setup-form');
  elements.setupStoreName = $('#setup-store-name');
  elements.setupManagerName = $('#setup-manager-name');
  elements.setupPassword = $('#setup-password');
  elements.setupPasswordConfirm = $('#setup-password-confirm');
  elements.setupSubmit = $('#setup-submit');
  elements.setupAlert = $('#setup-alert');
  elements.setupAlertText = $('#setup-alert-text');
}

function hydrateStaticIcons() {
  $$('[data-icon]').forEach((el) => {
    const name = el.dataset.icon;
    const size = Number(el.dataset.iconSize) || 20;
    el.innerHTML = icon(name, size);
  });
}

function applyTheme(theme) {
  const value = ['light', 'dark', 'system'].includes(theme) ? theme : 'system';
  if (value === 'system') document.documentElement.removeAttribute('data-theme');
  else document.documentElement.dataset.theme = value;
  updateThemeButton();
}

function effectiveTheme() {
  if (settings.theme === 'light' || settings.theme === 'dark') return settings.theme;
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

function updateThemeButton() {
  if (!elements.themeToggle) return;
  const isDark = effectiveTheme() === 'dark';
  elements.themeToggle.innerHTML = icon(isDark ? 'sun' : 'moon', 20);
  elements.themeToggle.setAttribute('aria-label', isDark ? 'تفعيل الوضع الفاتح' : 'تفعيل الوضع الداكن');
  elements.themeToggle.title = isDark ? 'الوضع الفاتح' : 'الوضع الداكن';
}

function brandName() {
  return (settings.storeName || '').trim() || 'جملة';
}

function updateShell() {
  const brand = brandName();
  const manager = (settings.managerName || '').trim();

  if (elements.brandName) elements.brandName.textContent = brand;
  if (elements.sidebarStoreName) elements.sidebarStoreName.textContent = brand;
  if (elements.sidebarStoreAvatar) elements.sidebarStoreAvatar.textContent = brand.charAt(0) || 'ج';
  if (elements.mobileBrandName) elements.mobileBrandName.textContent = brand;
  if (elements.mobileBrand) elements.mobileBrand.setAttribute('aria-label', `${brand} — الرئيسية`);
  if (elements.brandLink) elements.brandLink.setAttribute('aria-label', `${brand} — الرئيسية`);
  if (elements.bootTitle) elements.bootTitle.textContent = brand;
  if (elements.bootSubtitle) {
    elements.bootSubtitle.textContent = manager
      ? `مسؤول المحل: ${manager}`
      : 'تسيير محلات الجملة، بلا تعقيد.';
  }
  if (elements.sideVersion) elements.sideVersion.textContent = `نسخة ${APP_VERSION}`;

  const appleTitle = document.querySelector('meta[name="apple-mobile-web-app-title"]');
  if (appleTitle) appleTitle.setAttribute('content', brand);

  document.title = currentRoute
    ? `${routes[currentRoute]?.title || 'الرئيسية'} · ${brand}`
    : `${brand} — تسيير محلات الجملة`;
}

function showSetupScreen() {
  setupRequired = true;
  $('#boot-screen').hidden = true;
  $('#app-shell').hidden = true;

  const screen = elements.setupScreen;
  if (!screen) return;
  screen.hidden = false;
  screen.classList.remove('is-leaving');

  const currentStore = (settings.storeName || '').trim();
  if (elements.setupStoreName) {
    elements.setupStoreName.value = currentStore && currentStore !== 'محل جملة' ? currentStore : '';
  }
  if (elements.setupManagerName) elements.setupManagerName.value = settings.managerName || '';
  hideSetupError();
  document.title = 'أهلاً بك · جملة';

  setTimeout(() => elements.setupStoreName?.focus({ preventScroll: true }), 140);
}

function bindSetupEvents() {
  if (!elements.setupForm) return;
  elements.setupForm.addEventListener('submit', handleSetupSubmit);
  [elements.setupStoreName, elements.setupManagerName, elements.setupPassword, elements.setupPasswordConfirm].forEach((input) => {
    input?.addEventListener('input', hideSetupError);
  });
}

function showSetupError(message, field = null) {
  if (!elements.setupAlert) return;
  elements.setupAlert.hidden = false;
  if (elements.setupAlertText) elements.setupAlertText.textContent = message;
  field?.focus({ preventScroll: false });
}

function hideSetupError() {
  if (elements.setupAlert) elements.setupAlert.hidden = true;
}

async function handleSetupSubmit(event) {
  event.preventDefault();
  if (!setupRequired) return;

  const values = formDataObject(elements.setupForm);
  const storeName = String(values.storeName || '').trim().replace(/\s+/g, ' ');
  const managerName = String(values.managerName || '').trim().replace(/\s+/g, ' ');
  const password = String(values.password || '');
  const passwordConfirm = String(values.passwordConfirm || '');

  if (storeName.length < 2) {
    showSetupError('اكتب اسم المحل (حرفين على الأقل).', elements.setupStoreName);
    return;
  }
  if (managerName.length < 2) {
    showSetupError('اكتب اسم المسؤول (حرفين على الأقل).', elements.setupManagerName);
    return;
  }
  const passwordError = validateNewPassword(password, passwordConfirm);
  if (passwordError) {
    showSetupError(passwordError, elements.setupPassword);
    return;
  }

  hideSetupError();
  setButtonLoading(elements.setupSubmit, true, 'جارٍ تجهيز المحل...');

  try {
    const { adminPasswordSalt, adminPasswordHash } = await makeAdminPassword(password);
    settings = await saveSettings({
      storeName,
      managerName,
      setupComplete: true,
      adminPasswordSalt,
      adminPasswordHash,
    });
    adminUnlocked = true;
    applyTheme(settings.theme);
    updateShell();
    await enterApp();
    toast(`مرحباً ${managerName}، تم تجهيز ${storeName}`, 'success', 3600);
  } catch (error) {
    console.error(error);
    showSetupError(error.message || 'تعذر حفظ البيانات. حاول مرة أخرى.');
    setButtonLoading(elements.setupSubmit, false);
  }
}

function enterApp() {
  return new Promise((resolve) => {
    setupRequired = false;
    const screen = elements.setupScreen;
    const finish = () => {
      if (screen) {
        screen.hidden = true;
        screen.classList.remove('is-leaving');
      }
      $('#app-shell').hidden = false;
      history.replaceState(null, '', '#/home');
      handleRoute().then(resolve);
    };

    if (!screen || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      finish();
      return;
    }
    screen.classList.add('is-leaving');
    setTimeout(finish, 240);
  });
}

async function updateSettings(patch) {
  settings = await saveSettings(patch);
  applyTheme(settings.theme);
  updateShell();
  window.dispatchEvent(new CustomEvent('jamla:settings-changed', { detail: settings }));
  return settings;
}

function verifyAdmin(password) {
  return verifyAdminPassword(password, settings);
}

async function changeAdminPassword(currentPassword, newPassword) {
  const ok = await verifyAdminPassword(currentPassword, settings);
  if (!ok) throw new Error('كلمة السر الحالية غير صحيحة.');
  const { adminPasswordSalt, adminPasswordHash } = await makeAdminPassword(newPassword);
  settings = await saveSettings({ adminPasswordSalt, adminPasswordHash });
  adminUnlocked = true;
  updateShell();
  window.dispatchEvent(new CustomEvent('jamla:settings-changed', { detail: settings }));
  return true;
}

function bindEvents() {
  document.addEventListener('click', (event) => {
    const nav = event.target.closest('[data-nav]');
    if (nav) {
      event.preventDefault();
      navigate(nav.dataset.nav);
    }
  });

  elements.themeToggle.addEventListener('click', async () => {
    const next = effectiveTheme() === 'dark' ? 'light' : 'dark';
    try {
      await updateSettings({ theme: next });
      toast(next === 'dark' ? 'تم تفعيل الوضع الداكن' : 'تم تفعيل الوضع الفاتح', 'info', 1600);
    } catch (error) {
      toast(error.message || 'تعذر تغيير المظهر', 'error');
    }
  });

  window.addEventListener('hashchange', handleRoute);
  window.addEventListener('online', () => {
    updateConnectionState();
    toast('رجع الاتصال — كل شيء محفوظ محلياً', 'success', 2200);
  });
  window.addEventListener('offline', () => {
    updateConnectionState();
    toast('أنت بلا إنترنت — التطبيق يخدم عادي', 'info', 2800);
  });

  window.matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', () => {
    if (settings.theme === 'system') updateThemeButton();
  });

  elements.sidebarInstall?.addEventListener('click', async () => {
    const accepted = await promptInstall();
    if (accepted) toast('تم تثبيت التطبيق');
  });

  document.addEventListener('keydown', (event) => {
    if (!event.altKey) return;
    const map = { 1: 'home', 2: 'pos', 3: 'products', 4: 'customers', 5: 'sales', 6: 'settings' };
    const route = map[event.key];
    if (route) {
      event.preventDefault();
      navigate(route);
    }
  });
}

function parseHash() {
  const raw = location.hash.replace(/^#\/?/, '');
  const [pathPart, queryPart] = raw.split('?');
  const name = pathPart.split('/')[0] || 'home';
  const params = new URLSearchParams(queryPart || '');
  return {
    route: routes[name] ? name : 'home',
    action: params.get('action'),
  };
}

function navigate(route, { action = null } = {}) {
  if (setupRequired) return;
  const target = routes[route] ? route : 'home';
  const query = action ? `?action=${encodeURIComponent(action)}` : '';
  const hash = `#/${target}${query}`;
  if (location.hash === hash) {
    handleRoute();
    return;
  }
  location.hash = hash;
}

async function handleRoute() {
  if (setupRequired) return;
  const { route, action } = parseHash();
  const routeDef = routes[route];
  if (!routeDef) {
    history.replaceState(null, '', '#/home');
    return handleRoute();
  }

  // الإعدادات ومنطقة الخطر للمسؤول المسجل أولاً فقط؛ لازم كلمة السر.
  if (route !== 'settings') adminUnlocked = false;

  closeModal();
  document.body.classList.remove('cart-open');
  currentRoute = route;
  const token = ++routeToken;

  elements.pageTitle.textContent = routeDef.title;
  elements.pageSubtitle.textContent = routeDef.subtitle;
  document.title = `${routeDef.title} · ${brandName()}`;
  updateNav(route);

  const container = document.createElement('div');
  container.className = 'route-container';
  container.innerHTML = pageSkeleton(route === 'pos' ? 2 : 3);
  elements.view.replaceChildren(container);
  window.scrollTo({ top: 0, behavior: 'instant' });

  const ctx = {
    settings,
    action,
    navigate,
    updateSettings,
    installApp: promptInstall,
    canInstall: () => Boolean(deferredInstallPrompt),
    refreshShell: updateShell,
    isCurrent: () => token === routeToken,
    isAdmin: () => adminUnlocked,
    isAdminConfigured: () => isAdminConfigured(settings),
    verifyAdmin,
    changeAdminPassword,
  };

  const render = route === 'settings' ? renderSettingsRoute : routeDef.render;

  try {
    await render(container, ctx);
    if (token !== routeToken) return;
    if (action) history.replaceState(null, '', `#/${route}`);
    elements.view.focus({ preventScroll: true });
  } catch (error) {
    console.error(error);
    if (token !== routeToken) return;
    container.innerHTML = `
      <div class="page">
        <div class="card" style="max-width:560px;margin:40px auto;text-align:center">
          <div class="empty-icon" style="margin:0 auto 14px;background:var(--danger-soft);color:var(--danger)">${icon('alert', 32)}</div>
          <h2 style="font-size:19px;margin-bottom:6px">وقع خطأ غير متوقع</h2>
          <p class="muted" style="font-size:12px;line-height:1.8">${escapeMessage(error.message)}</p>
          <button type="button" class="btn btn-primary" id="route-retry" style="margin-top:12px">${icon('rotate', 16)} إعادة المحاولة</button>
        </div>
      </div>`;
    container.querySelector('#route-retry')?.addEventListener('click', handleRoute);
  }
}

async function renderSettingsRoute(container, ctx) {
  // المسؤول المسجل أولاً فقط يقدر يفتح الإعدادات ومنطقة الخطر
  if (!isAdminConfigured(settings)) {
    renderAdminSetup(container, ctx);
    return;
  }
  if (!adminUnlocked) {
    renderAdminLock(container, ctx);
    return;
  }
  await settingsPage.render(container, ctx);
}

function renderAdminLock(container, ctx) {
  container.innerHTML = `
    <div class="page">
      <section class="card admin-lock">
        <div class="admin-lock-icon">${icon('lock', 30)}</div>
        <h2>الإعدادات محمية</h2>
        <p class="muted">فقط المسؤول المسجل أولاً يقدر يفتح الإعدادات ومنطقة الخطر. أدخل كلمة سر المسؤول.</p>
        <form id="admin-lock-form" class="form-stack" novalidate>
          <label class="field">
            <span>كلمة سر المسؤول</span>
            <input class="input" id="admin-lock-password" type="password" autocomplete="current-password" autofocus required>
          </label>
          <p class="field-error" id="admin-lock-error" hidden></p>
          <button type="submit" class="btn btn-primary btn-block" id="admin-lock-submit">${icon('lock', 17)} دخول</button>
        </form>
      </section>
    </div>`;

  const form = container.querySelector('#admin-lock-form');
  const input = container.querySelector('#admin-lock-password');
  const errorEl = container.querySelector('#admin-lock-error');
  const submitBtn = container.querySelector('#admin-lock-submit');

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const password = input.value;
    if (!password) return;
    errorEl.hidden = true;
    setButtonLoading(submitBtn, true, 'جارٍ التحقق...');
    try {
      const ok = await verifyAdminPassword(password, settings);
      if (!ok) {
        errorEl.textContent = 'كلمة السر غير صحيحة.';
        errorEl.hidden = false;
        input.select();
        setButtonLoading(submitBtn, false);
        return;
      }
      adminUnlocked = true;
      await handleRoute();
    } catch (error) {
      errorEl.textContent = error.message || 'تعذر التحقق.';
      errorEl.hidden = false;
      setButtonLoading(submitBtn, false);
    }
  });

  setTimeout(() => input.focus({ preventScroll: true }), 80);
}

function renderAdminSetup(container, ctx) {
  container.innerHTML = `
    <div class="page">
      <section class="card admin-lock">
        <div class="admin-lock-icon">${icon('lock', 30)}</div>
        <h2>حط كلمة سر المسؤول</h2>
        <p class="muted">هذا التثبيت لسه ما فيه كلمة سر. حط كلمة سر باش تحمي الإعدادات ومنطقة الخطر والنسخ الاحتياطية.</p>
        <form id="admin-setup-form" class="form-stack" novalidate>
          <label class="field">
            <span>كلمة السر *</span>
            <input class="input" id="admin-setup-password" type="password" minlength="4" autocomplete="new-password" required>
          </label>
          <label class="field">
            <span>تأكيد كلمة السر *</span>
            <input class="input" id="admin-setup-confirm" type="password" minlength="4" autocomplete="new-password" required>
          </label>
          <p class="field-error" id="admin-setup-error" hidden></p>
          <button type="submit" class="btn btn-primary btn-block" id="admin-setup-submit">${icon('check', 17)} حفظ كلمة السر</button>
        </form>
      </section>
    </div>`;

  const form = container.querySelector('#admin-setup-form');
  const passwordInput = container.querySelector('#admin-setup-password');
  const confirmInput = container.querySelector('#admin-setup-confirm');
  const errorEl = container.querySelector('#admin-setup-error');
  const submitBtn = container.querySelector('#admin-setup-submit');

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const passwordError = validateNewPassword(passwordInput.value, confirmInput.value);
    errorEl.hidden = true;
    if (passwordError) {
      errorEl.textContent = passwordError;
      errorEl.hidden = false;
      return;
    }
    setButtonLoading(submitBtn, true, 'جارٍ الحفظ...');
    try {
      const { adminPasswordSalt, adminPasswordHash } = await makeAdminPassword(passwordInput.value);
      settings = await saveSettings({ adminPasswordSalt, adminPasswordHash });
      adminUnlocked = true;
      await handleRoute();
    } catch (error) {
      errorEl.textContent = error.message || 'تعذر الحفظ.';
      errorEl.hidden = false;
      setButtonLoading(submitBtn, false);
    }
  });

  setTimeout(() => passwordInput.focus({ preventScroll: true }), 80);
}

function escapeMessage(message) {
  return String(message || 'تعذر تحميل الصفحة')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;');
}

function updateNav(route) {
  $$('.side-link[data-nav], .bottom-link[data-nav], .bottom-pos[data-nav]').forEach((link) => {
    link.classList.toggle('is-active', link.dataset.nav === route);
  });
}

function updateConnectionState() {
  const online = navigator.onLine;
  if (elements.connectionPill) {
    elements.connectionPill.classList.toggle('is-offline', !online);
    elements.connectionPill.innerHTML = `<span class="status-dot"></span><span>${online ? 'متصل' : 'بلا إنترنت'}</span>`;
  }
  if (elements.offlineChip) elements.offlineChip.hidden = online;
  if (elements.offlineBanner) elements.offlineBanner.hidden = online;
}

function setupInstallPrompt() {
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    deferredInstallPrompt = event;
    if (elements.sidebarInstall) elements.sidebarInstall.hidden = false;
    window.dispatchEvent(new CustomEvent('jamla:install-available'));
  });
  window.addEventListener('appinstalled', () => {
    deferredInstallPrompt = null;
    if (elements.sidebarInstall) elements.sidebarInstall.hidden = true;
    toast('تم تثبيت التطبيق على الجهاز');
  });
}

async function promptInstall() {
  if (!deferredInstallPrompt) return false;
  const prompt = deferredInstallPrompt;
  deferredInstallPrompt = null;
  if (elements.sidebarInstall) elements.sidebarInstall.hidden = true;
  prompt.prompt();
  const choice = await prompt.userChoice;
  return choice.outcome === 'accepted';
}

function setupServiceWorker() {
  if (!('serviceWorker' in navigator) || !/^https?:$/.test(location.protocol)) return;
  const register = () => {
    navigator.serviceWorker.register('sw.js', { scope: './' }).catch((error) => {
      console.warn('Service worker registration failed', error);
    });
  };
  if (document.readyState === 'complete') register();
  else window.addEventListener('load', register, { once: true });
}

function showBootError(error) {
  const boot = $('#boot-screen');
  if (!boot) return;
  boot.innerHTML = `
    <div class="boot-logo"><img src="icons/icon-192.png" alt="" width="82" height="82"></div>
    <h1>${escapeMessage(brandName())}</h1>
    <p>تعذر فتح قاعدة البيانات المحلية.</p>
    <div class="card" style="max-width:420px;background:rgba(255,255,255,.08);border-color:rgba(255,255,255,.15);color:#fff">
      <p style="margin:0 0 10px;font-size:12px;color:rgba(255,255,255,.7)">${escapeMessage(error.message)}</p>
      <button type="button" class="btn btn-primary" onclick="location.reload()">إعادة المحاولة</button>
    </div>
  `;
}
