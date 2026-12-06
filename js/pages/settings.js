import {
  confirmDialog,
  downloadBlob,
  escapeHtml,
  formatBytes,
  formatDate,
  formatInt,
  formatMoney,
  formatQty,
  formDataObject,
  icon,
  openModal,
  setButtonLoading,
  toast,
} from '../utils.js';
import {
  APP_VERSION,
  clearAllData,
  exportBackup,
  getAppCounts,
  getFinancialOverview,
  importBackup,
  seedDemoData,
} from '../db.js';

export async function render(container, ctx) {
  let counts = await getAppCounts();
  if (!ctx.isCurrent()) return;
  const settings = ctx.settings;
  const backupDate = settings.lastBackupAt ? Number(settings.lastBackupAt) : null;
  const backupDue = !backupDate || Date.now() - backupDate > 7 * 24 * 60 * 60 * 1000;
  const canInstall = ctx.canInstall?.() || false;
  const storage = await getStorageInfo();
  if (!ctx.isCurrent()) return;

  container.innerHTML = `
    <div class="page settings-page">
      <div class="page-head">
        <div class="page-head-main">
          <span class="eyebrow">${icon('settings', 14)} الإعدادات</span>
          <h2>الإعدادات والنسخ الاحتياطي</h2>
          <p>بيانات المحل، المظهر، وحماية معطياتك — كل شيء في مكان واحد.</p>
        </div>
      </div>

      <div class="settings-layout">
        <div class="settings-col">
          <section class="settings-card">
            <div class="settings-card-head">
              <span class="icon-box">${icon('store', 20)}</span>
              <div><h3>بيانات المحل</h3><p>تظهر في الفواتير المطبوعة وعلى واجهة التطبيق.</p></div>
            </div>
            <form id="store-settings-form" class="form-stack">
              <div class="form-grid">
                <label class="field span-2">
                  <span>اسم المحل *</span>
                  <input class="input" name="storeName" value="${escapeHtml(settings.storeName || '')}" placeholder="محل جملة" required>
                </label>
                <label class="field span-2">
                  <span>اسم المسؤول</span>
                  <input class="input" name="managerName" value="${escapeHtml(settings.managerName || '')}" placeholder="مثال: محمد" maxlength="40">
                  <small class="field-hint">يظهر في رسالة الترحيب بالرئيسية.</small>
                </label>
                <label class="field">
                  <span>رقم الهاتف</span>
                  <input class="input ltr" name="storePhone" value="${escapeHtml(settings.storePhone || '')}" placeholder="05xxxxxxxx" inputmode="tel">
                </label>
                <label class="field">
                  <span>العملة</span>
                  <input class="input" value="دينار جزائري (دج)" disabled>
                </label>
                <label class="field span-2">
                  <span>العنوان</span>
                  <input class="input" name="storeAddress" value="${escapeHtml(settings.storeAddress || '')}" placeholder="مثال: جيجل، وسط المدينة">
                </label>
                <label class="field span-2">
                  <span>عبارة أسفل الوصل</span>
                  <input class="input" name="receiptFooter" value="${escapeHtml(settings.receiptFooter || '')}" placeholder="شكراً لتعاملكم معنا">
                </label>
              </div>
              <div class="settings-save-row">
                <span class="muted">تُحفظ في هذا الجهاز فقط.</span>
                <button type="submit" class="btn btn-primary" id="save-store-btn">${icon('check', 17)} حفظ البيانات</button>
              </div>
            </form>
          </section>

          <section class="settings-card">
            <div class="settings-card-head">
              <span class="icon-box success">${icon('download', 20)}</span>
              <div><h3>النسخ الاحتياطي</h3><p>خذ نسخة من كل شيء: المنتجات، الزبائن، الفواتير، والديون.</p></div>
            </div>
            <div class="backup-status ${backupDue ? 'is-warning' : ''}" id="backup-status">
              ${icon(backupDue ? 'alert' : 'checkCircle', 18)}
              <span class="backup-status-text">
                <strong id="backup-status-title">${backupDue ? 'موصى بنسخة احتياطية الآن' : 'آخر نسخة محفوظة'}</strong>
                <small id="backup-status-date">${backupDate ? escapeHtml(formatDate(backupDate, true)) : 'لم تُنشأ أي نسخة بعد'}</small>
              </span>
            </div>
            <div class="backup-actions">
              <button type="button" class="btn btn-primary" id="export-backup-btn">${icon('download', 17)} تصدير نسخة احتياطية</button>
              <button type="button" class="btn btn-outline" id="import-backup-btn">${icon('upload', 17)} استعادة نسخة</button>
            </div>
            <input type="file" id="import-file" accept="application/json,.json" hidden>
            <div class="storage-box">
              <div class="storage-box-top">
                <span>التخزين المستعمل على هذا الجهاز</span>
                <strong id="storage-label">${storage ? `${formatBytes(storage.usage)} من ${formatBytes(storage.quota)}` : 'غير متاح'}</strong>
              </div>
              <div class="storage-meter"><span id="storage-bar" style="width:${storage ? Math.min(100, Math.max(2, storage.percent)) : 2}%"></span></div>
            </div>
            <p class="small-note">${icon('lock', 12)} نصيحة: احفظ ملف النسخة في Google Drive أو USB. التطبيق يخدم بلا إنترنت، لكن مسح بيانات المتصفح يمسح المعطيات المحلية.</p>
          </section>

          <section class="settings-card">
            <div class="settings-card-head">
              <span class="icon-box">${icon('box', 20)}</span>
              <div><h3>ملخص البيانات</h3><p>ما هو موجود حالياً في قاعدة بيانات هذا الجهاز.</p></div>
            </div>
            <div class="info-list">
              <div class="info-row"><span>${icon('box', 14)} المنتجات</span><strong>${formatInt(counts.products)} منتج</strong></div>
              <div class="info-row"><span>${icon('users', 14)} الزبائن</span><strong>${formatInt(counts.customers)} زبون</strong></div>
              <div class="info-row"><span>${icon('receipt', 14)} الفواتير</span><strong>${formatInt(counts.sales)} فاتورة</strong></div>
            </div>
          </section>

          <section class="settings-card financial-card" id="financial-card">
            <div class="settings-card-head">
              <span class="icon-box success">${icon('trend', 20)}</span>
              <div><h3>الملخص المالي</h3><p>المدخول، المقبوض، التكلفة، الربح الإجمالي، الربح المتوقع، المخزون، الديون وكل شيء.</p></div>
            </div>
            <label class="field financial-period">
              <span>الفترة</span>
              <select class="select" id="fin-period">
                <option value="today">اليوم</option>
                <option value="7d">آخر 7 أيام</option>
                <option value="30d">آخر 30 يوم</option>
                <option value="all" selected>كل الفترات</option>
              </select>
            </label>
            <div class="financial-grid" id="financial-summary">
              <div class="muted">جارٍ حساب...</div>
            </div>
            <p class="small-note">
              ${icon('alert', 12)}
              الربح الإجمالي = المدخول − التكلفة. الربح المتوقع = قيمة المخزون للبيع − تكلفته (جملة أو تجزئة). الربح الكلي المتوقع = المحقق + المتوقع. المقبوض = نقداً + تسديدات. المبلغ الإجمالي يُحسب من الفواتير وبنودها.
            </p>
          </section>
        </div>

        <div class="settings-col">
          <section class="settings-card">
            <div class="settings-card-head">
              <span class="icon-box accent">${icon('moon', 20)}</span>
              <div><h3>المظهر</h3><p>اختر الوضع المريح لعينيك. الافتراضي يتبع إعدادات الجهاز.</p></div>
            </div>
            <div class="theme-grid" id="theme-grid">
              <button type="button" class="theme-choice ${settings.theme === 'system' ? 'is-active' : ''}" data-theme-choice="system">${icon('monitor', 20)} تلقائي</button>
              <button type="button" class="theme-choice ${settings.theme === 'light' ? 'is-active' : ''}" data-theme-choice="light">${icon('sun', 20)} فاتح</button>
              <button type="button" class="theme-choice ${settings.theme === 'dark' ? 'is-active' : ''}" data-theme-choice="dark">${icon('moon', 20)} داكن</button>
            </div>
          </section>

          <section class="settings-card">
            <div class="settings-card-head">
              <span class="icon-box success">${icon('install', 20)}</span>
              <div><h3>تثبيت التطبيق</h3><p>ثبّت «جملة» كتطبيق مستقل، وخدم حتى بلا إنترنت.</p></div>
            </div>
            <div class="install-panel">
              <span class="icon-box success">${icon('store', 21)}</span>
              <span class="install-panel-text">
                <strong>${canInstall ? 'التثبيت جاهز' : 'ثبّت من قائمة المتصفح'}</strong>
                <small>${canInstall ? 'اضغط الزر أدناه واتبع التعليمات.' : 'Chrome: القائمة ⋮ ← «تثبيت التطبيق». على الهاتف: «إضافة إلى الشاشة الرئيسية».'}</small>
              </span>
              ${canInstall ? `<button type="button" class="btn btn-primary" id="install-app-btn">${icon('install', 16)} تثبيت</button>` : ''}
            </div>
          </section>

          <section class="settings-card">
            <div class="settings-card-head">
              <span class="icon-box">${icon('sparkles', 20)}</span>
              <div><h3>عن التطبيق</h3><p>جملة — برنامج تسيير محلات الجملة.</p></div>
            </div>
            <div class="about-brand">
              <img src="icons/icon-192.png" alt="" width="46" height="46">
              <div><h3>جملة</h3><p>تسيير بالجملة، بلا تعقيد.</p></div>
            </div>
            <p class="about-text">تطبيق خفيف يخدم محلياً على جهازك بلا إنترنت. معطياتك ملكك، والنسخ الاحتياطي بيدك. النسخة الحالية تركز على المنتجات، المخزون، البيع، الزبائن، والكريدي.</p>
            <div class="info-list" style="margin-top:12px">
              <div class="info-row"><span>الإصدار</span><strong>${APP_VERSION}</strong></div>
              <div class="info-row"><span>وضع التشغيل</span><strong>محلي / بلا إنترنت</strong></div>
              <div class="info-row"><span>اللغة</span><strong>العربية (RTL)</strong></div>
            </div>
          </section>

          <section class="settings-card admin-card">
            <div class="settings-card-head">
              <span class="icon-box">${icon('lock', 20)}</span>
              <div><h3>حماية المسؤول</h3><p>فقط المسؤول المسجل أولاً يقدر يفتح الإعدادات ومنطقة الخطر. لا تنسى كلمة السر.</p></div>
            </div>
            <form id="admin-password-form" class="form-stack" novalidate>
              <label class="field">
                <span>كلمة السر الحالية *</span>
                <input class="input" name="currentPassword" type="password" autocomplete="current-password" required>
              </label>
              <div class="form-grid">
                <label class="field">
                  <span>كلمة سر جديدة *</span>
                  <input class="input" name="newPassword" type="password" minlength="4" maxlength="64" autocomplete="new-password" required>
                </label>
                <label class="field">
                  <span>تأكيد كلمة السر *</span>
                  <input class="input" name="confirmPassword" type="password" minlength="4" maxlength="64" autocomplete="new-password" required>
                </label>
              </div>
              <div class="settings-save-row">
                <span class="muted">البصمة محفوظة بـ SHA-256 + salt على هذا الجهاز، ماشي كلمة السر نفسها.</span>
                <button type="submit" class="btn btn-outline" id="change-admin-password-btn">${icon('lock', 16)} تغيير كلمة السر</button>
              </div>
            </form>
          </section>

          <section class="settings-card danger-card">
            <div class="settings-card-head">
              <span class="icon-box">${icon('alert', 20)}</span>
              <div><h3>منطقة الخطر</h3><p>إجراءات لا يمكن الرجوع فيها. خذ نسخة احتياطية أولاً.</p></div>
            </div>
            <div class="danger-action">
              <span class="danger-action-text">
                <strong>بيانات تجريبية</strong>
                <small>${counts.products || counts.customers ? 'متاحة فقط عندما تكون القاعدة فارغة.' : 'أضف منتجات وزبائن وفواتير للتجربة والتدريب.'}</small>
              </span>
              <button type="button" class="btn btn-sm btn-soft" id="demo-data-btn" ${counts.products || counts.customers ? 'disabled' : ''}>${icon('sparkles', 14)} إضافة</button>
            </div>
            <div class="danger-action">
              <span class="danger-action-text">
                <strong>مسح كل البيانات</strong>
                <small>يمسح المنتجات، الزبائن، الفواتير والديون. تبقى إعدادات المحل.</small>
              </span>
              <button type="button" class="btn btn-sm btn-danger-soft" id="clear-data-btn">${icon('trash', 14)} مسح</button>
            </div>
          </section>
        </div>
      </div>
    </div>`;

  // الملخص المالي
  const finPeriod = container.querySelector('#fin-period');
  const currency = settings.currency || 'دج';
  const renderFinancial = () => updateFinancialSummary(container, finPeriod?.value || 'all', currency);
  finPeriod?.addEventListener('change', renderFinancial);
  await renderFinancial();

  const storeForm = container.querySelector('#store-settings-form');
  const saveStoreBtn = container.querySelector('#save-store-btn');
  storeForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    const values = formDataObject(storeForm);
    if (!values.storeName?.trim()) {
      toast('اسم المحل مطلوب', 'error');
      return;
    }
    setButtonLoading(saveStoreBtn, true, 'جارٍ الحفظ...');
    try {
      await ctx.updateSettings({
        storeName: values.storeName.trim(),
        managerName: (values.managerName || '').trim(),
        storePhone: values.storePhone.trim(),
        storeAddress: values.storeAddress.trim(),
        receiptFooter: values.receiptFooter.trim(),
      });
      toast('تم حفظ بيانات المحل');
    } catch (error) {
      toast(error.message || 'تعذر حفظ الإعدادات', 'error');
    } finally {
      setButtonLoading(saveStoreBtn, false);
    }
  });

  const adminForm = container.querySelector('#admin-password-form');
  const changeAdminBtn = container.querySelector('#change-admin-password-btn');
  adminForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    const values = formDataObject(adminForm);
    if (!values.currentPassword) { toast('أدخل كلمة السر الحالية', 'error'); return; }
    if (String(values.newPassword || '').length < 4) { toast('كلمة السر الجديدة لازم تكون 4 خانات على الأقل', 'error'); return; }
    if (values.newPassword !== values.confirmPassword) { toast('كلمة السر الجديدة وتأكيدها ما تطابقوش', 'error'); return; }
    setButtonLoading(changeAdminBtn, true, 'جارٍ الحفظ...');
    try {
      await ctx.changeAdminPassword(values.currentPassword, values.newPassword);
      toast('تم تغيير كلمة سر المسؤول');
      adminForm.reset();
    } catch (error) {
      toast(error.message || 'تعذر تغيير كلمة السر', 'error');
    } finally {
      setButtonLoading(changeAdminBtn, false);
    }
  });

  container.querySelectorAll('[data-theme-choice]').forEach((button) => {
    button.addEventListener('click', async () => {
      const theme = button.dataset.themeChoice;
      try {
        await ctx.updateSettings({ theme });
        container.querySelectorAll('[data-theme-choice]').forEach((item) => item.classList.toggle('is-active', item === button));
      } catch (error) {
        toast(error.message || 'تعذر تغيير المظهر', 'error');
      }
    });
  });

  const exportBtn = container.querySelector('#export-backup-btn');
  exportBtn.addEventListener('click', async () => {
    setButtonLoading(exportBtn, true, 'جارٍ تجهيز النسخة...');
    try {
      const backup = await exportBackup();
      const stamp = new Date().toISOString().slice(0, 10);
      downloadBlob(JSON.stringify(backup, null, 2), `jamla-backup-${stamp}.json`);
      const now = Date.now();
      await ctx.updateSettings({ lastBackupAt: now });
      updateBackupStatus(container, now, true);
      toast('تم تنزيل النسخة الاحتياطية');
    } catch (error) {
      toast(error.message || 'تعذر إنشاء النسخة', 'error');
    } finally {
      setButtonLoading(exportBtn, false);
    }
  });

  const importBtn = container.querySelector('#import-backup-btn');
  const fileInput = container.querySelector('#import-file');
  importBtn.addEventListener('click', () => fileInput.click());
  fileInput.addEventListener('change', async () => {
    const file = fileInput.files?.[0];
    fileInput.value = '';
    if (!file) return;
    if (file.size > 50 * 1024 * 1024) {
      toast('حجم الملف كبير جداً', 'error');
      return;
    }
    let payload;
    try {
      payload = JSON.parse(await file.text());
    } catch {
      toast('الملف ليس JSON صالحاً', 'error');
      return;
    }
    const confirmed = await confirmDialog({
      title: 'استعادة نسخة احتياطية',
      message: `سيتم <strong>استبدال كل البيانات الحالية</strong> بمعطيات الملف:<br><span class="muted">${escapeHtml(file.name)}</span><br><br>هذا الإجراء لا يمكن الرجوع فيه.`,
      confirmText: 'استعادة النسخة',
      danger: true,
      requireText: 'استعادة',
    });
    if (!confirmed) return;
    if (!(await askAdminPassword(ctx, { title: 'حماية النسخ الاحتياطية', message: 'أدخل كلمة سر المسؤول باش تستعيد هذه النسخة. خذ نسخة احتياطية من البيانات الحالية أولاً.', confirmText: 'استعادة', danger: true }))) return;
    setButtonLoading(importBtn, true, 'جارٍ الاستعادة...');
    try {
      await importBackup(payload);
      toast('تمت استعادة النسخة، جارٍ إعادة التحميل...');
      setTimeout(() => window.location.reload(), 600);
    } catch (error) {
      toast(error.message || 'تعذر استعادة النسخة', 'error');
      setButtonLoading(importBtn, false);
    }
  });

  const installBtn = container.querySelector('#install-app-btn');
  installBtn?.addEventListener('click', async () => {
    const accepted = await ctx.installApp?.();
    if (accepted) toast('تم تثبيت التطبيق');
    else toast('إذا ما ظهرت النافذة، استعمل قائمة المتصفح ← تثبيت التطبيق', 'info');
  });

  const demoBtn = container.querySelector('#demo-data-btn');
  demoBtn.addEventListener('click', async () => {
    const confirmed = await confirmDialog({
      title: 'إضافة بيانات تجريبية',
      message: 'سنضيف 10 منتجات، 4 زبائن، و3 فواتير للتجربة. هذه العملية متاحة فقط إذا كانت قاعدة البيانات فارغة.',
      confirmText: 'إضافة البيانات',
    });
    if (!confirmed) return;
    if (!(await askAdminPassword(ctx, { title: 'حماية منطقة الخطر', message: 'أدخل كلمة سر المسؤول باش تضيف بيانات تجريبية.', confirmText: 'إضافة' }))) return;
    setButtonLoading(demoBtn, true, 'جارٍ الإضافة...');
    try {
      await seedDemoData();
      toast('تمت إضافة البيانات التجريبية');
      setTimeout(() => window.location.reload(), 600);
    } catch (error) {
      toast(error.message || 'تعذر إضافة البيانات التجريبية', 'error');
      setButtonLoading(demoBtn, false);
    }
  });

  const clearBtn = container.querySelector('#clear-data-btn');
  clearBtn.addEventListener('click', async () => {
    const confirmed = await confirmDialog({
      title: 'مسح كل البيانات',
      message: 'سيتم مسح المنتجات، الزبائن، الفواتير، الديون وكل الحركات.<br><strong>لا يمكن الرجوع.</strong> خذ نسخة احتياطية أولاً.',
      confirmText: 'مسح نهائي',
      danger: true,
      requireText: 'حذف',
    });
    if (!confirmed) return;
    if (!(await askAdminPassword(ctx, { title: 'حماية منطقة الخطر', message: 'أدخل كلمة سر المسؤول باش تمسح كل البيانات. خذ نسخة احتياطية أولاً.', confirmText: 'متابعة', danger: true }))) return;
    setButtonLoading(clearBtn, true, 'جارٍ المسح...');
    try {
      await clearAllData();
      toast('تم مسح كل البيانات');
      setTimeout(() => window.location.reload(), 500);
    } catch (error) {
      toast(error.message || 'تعذر مسح البيانات', 'error');
      setButtonLoading(clearBtn, false);
    }
  });

  function updateBackupStatus(root, timestamp, fresh = false) {
    const status = root.querySelector('#backup-status');
    if (!status) return;
    status.classList.remove('is-warning');
    status.querySelector('.icon')?.remove();
    status.insertAdjacentHTML('afterbegin', icon('checkCircle', 18));
    root.querySelector('#backup-status-title').textContent = fresh ? 'تم حفظ نسخة احتياطية الآن' : 'آخر نسخة محفوظة';
    root.querySelector('#backup-status-date').textContent = formatDate(timestamp, true);
  }
}

// طلب كلمة سر المسؤول من جديد قبل أي إجراء في منطقة الخطر أو النسخ الاحتياطي
function askAdminPassword(ctx, { title = 'حماية منطقة الخطر', message = '', confirmText = 'تأكيد', danger = false } = {}) {
  return new Promise((resolve) => {
    let settled = false;
    const api = openModal({
      title,
      size: 'sm',
      content: `
        <div class="confirm-content">
          <div class="confirm-icon ${danger ? 'is-danger' : ''}">${icon(danger ? 'alert' : 'lock', 28)}</div>
          <div class="confirm-message">${message}</div>
          <label class="field confirm-required">
            <span>كلمة سر المسؤول</span>
            <input class="input" id="admin-password" type="password" autocomplete="current-password" autofocus>
          </label>
          <p class="field-error" id="admin-password-error" hidden></p>
        </div>`,
      footer: `
        <button type="button" class="btn btn-ghost" data-cancel>إلغاء</button>
        <button type="button" class="btn ${danger ? 'btn-danger' : 'btn-primary'}" data-confirm>${escapeHtml(confirmText)}</button>`,
      onMount({ body, footer, close }) {
        const input = body.querySelector('#admin-password');
        const errorEl = body.querySelector('#admin-password-error');
        const confirmBtn = footer.querySelector('[data-confirm]');
        const cancelBtn = footer.querySelector('[data-cancel]');

        const attempt = async () => {
          errorEl.hidden = true;
          if (!input.value) { errorEl.textContent = 'أدخل كلمة السر.'; errorEl.hidden = false; return; }
          confirmBtn.disabled = true;
          try {
            const ok = await ctx.verifyAdmin(input.value);
            if (!ok) { errorEl.textContent = 'كلمة السر غير صحيحة.'; errorEl.hidden = false; input.select(); return; }
            if (!settled) { settled = true; resolve(true); }
            close();
          } catch (error) {
            errorEl.textContent = error.message || 'تعذر التحقق.'; errorEl.hidden = false;
          } finally {
            confirmBtn.disabled = false;
          }
        };

        confirmBtn.addEventListener('click', attempt);
        cancelBtn.addEventListener('click', () => { if (!settled) { settled = true; resolve(false); } close(); });
        input.addEventListener('keydown', (event) => { if (event.key === 'Enter') { event.preventDefault(); attempt(); } });
      },
      onClose() { if (!settled) { settled = true; resolve(false); } },
    });
    if (!api) resolve(false);
  });
}

async function updateFinancialSummary(root, period, currency) {
  const el = root.querySelector('#financial-summary');
  if (!el) return;
  el.innerHTML = `<div class="muted">جارٍ حساب...</div>`;
  try {
    const f = await getFinancialOverview(period);
    el.innerHTML = financialGrid(f, currency);
  } catch (error) {
    el.innerHTML = `<div class="field-error">تعذر حساب الملخص المالي: ${escapeHtml(error.message || '')}</div>`;
  }
}

function financialGrid(f, currency) {
  const money = (value) => formatMoney(value, currency);
  const rows = [
    { label: 'المدخول (المبلغ الإجمالي)', value: money(f.salesTotal), sub: 'مجموع الفواتير', icon: 'trend', key: f.salesTotal },
    { label: 'السعر الإجمالي للفواتير', value: money(f.totalBilled), sub: `${formatInt(f.invoiceCount)} فاتورة`, icon: 'receipt', key: f.totalBilled },
    { label: 'المقبوض فعلاً', value: money(f.totalCollected), sub: `نقداً ${money(f.cashIn)} + تسديدات ${money(f.paymentsIn)}`, icon: 'cash', key: f.totalCollected },
    { label: 'آجل في الفترة', value: money(f.creditGiven), sub: 'باقي على الزبائن', icon: 'wallet', key: f.creditGiven },
    { label: 'الديون المستحقة', value: money(f.totalDebt), sub: 'كريدي حالي', icon: 'alert', key: f.totalDebt },
    { label: 'التكلفة', value: money(f.costTotal), sub: 'تكلفة المبيعات', icon: 'box', key: f.costTotal },
    { label: 'الربح الإجمالي', value: money(f.grossProfit), sub: `هامش ${formatQty(f.profitMargin)}%`, icon: 'trend', key: f.grossProfit },
    { label: 'الربح المتوقع (جملة)', value: money(f.expectedProfitWholesale), sub: 'لو باع المخزون بسعر الجملة', icon: 'sparkles', key: f.expectedProfitWholesale },
    { label: 'الربح المتوقع (تجزئة)', value: money(f.expectedProfitRetail), sub: 'لو باع المخزون بسعر التجزئة', icon: 'sparkles', key: f.expectedProfitRetail },
    { label: 'الربح الكلي المتوقع (جملة)', value: money(f.projectedProfitWholesale), sub: 'المحقق + المتوقع', icon: 'trend', key: f.projectedProfitWholesale },
    { label: 'الربح الكلي المتوقع (تجزئة)', value: money(f.projectedProfitRetail), sub: 'المحقق + المتوقع', icon: 'trend', key: f.projectedProfitRetail },
    { label: 'قيمة المخزون (تكلفة)', value: money(f.inventoryCost), sub: `${formatQty(f.inventoryQty)} قطعة`, icon: 'box', key: f.inventoryCost },
    { label: 'قيمة المخزون (جملة)', value: money(f.inventoryWholesaleValue), sub: 'لو باع الكل بالجملة', icon: 'box', key: f.inventoryWholesaleValue },
    { label: 'قيمة المخزون (تجزئة)', value: money(f.inventoryRetailValue), sub: 'لو باع الكل بالتجزئة', icon: 'box', key: f.inventoryRetailValue },
    { label: 'عدد المنتجات', value: formatInt(f.productCount), sub: `${formatInt(f.lowStockCount)} تحت الحد`, icon: 'box', key: f.productCount },
    { label: 'عدد الفواتير', value: formatInt(f.invoiceCount), sub: 'في الفترة', icon: 'receipt', key: f.invoiceCount },
    { label: 'متوسط الفاتورة', value: money(f.averageInvoice), sub: 'الإجمالي ÷ الفواتير', icon: 'scale', key: f.averageInvoice },
  ];

  return rows
    .map(
      (row) => `
        <div class="financial-item ${Number(row.key) < 0 ? 'is-negative' : ''}">
          <span class="financial-label">${icon(row.icon, 14)} ${escapeHtml(row.label)}</span>
          <strong class="financial-value">${escapeHtml(row.value)}</strong>
          <small class="financial-sub">${escapeHtml(row.sub)}</small>
        </div>`,
    )
    .join('');
}

async function getStorageInfo() {
  try {
    if (!navigator.storage?.estimate) return null;
    const { usage = 0, quota = 0 } = await navigator.storage.estimate();
    return {
      usage,
      quota,
      percent: quota ? (usage / quota) * 100 : 0,
    };
  } catch {
    return null;
  }
}
