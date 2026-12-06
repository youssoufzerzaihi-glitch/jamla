import {
  confirmDialog,
  debounce,
  emptyState,
  escapeHtml,
  formatDate,
  formatInt,
  formatMoney,
  formatQty,
  formDataObject,
  icon,
  initials,
  openModal,
  parseNumber,
  setButtonLoading,
  timeAgo,
  toast,
} from '../utils.js';
import {
  deleteCustomer,
  getAppCounts,
  getCustomer,
  getMeta,
  getPeriodTotals,
  listCustomerPayments,
  listCustomers,
  listCustomerSales,
  recordCustomerPayment,
  saveCustomer,
} from '../db.js';

const PAGE_SIZE = 50;

export async function render(container, ctx) {
  const state = {
    query: '',
    items: [],
    hasMore: false,
    offset: 0,
    loading: false,
    totalDebt: 0,
    totalCustomers: 0,
    paymentsToday: 0,
  };

  const [initial, summary] = await Promise.all([
    listCustomers({ limit: PAGE_SIZE }),
    loadSummary(),
  ]);
  if (!ctx.isCurrent()) return;
  state.items = initial.items;
  state.hasMore = initial.hasMore;
  state.offset = initial.items.length;
  Object.assign(state, summary);

  container.innerHTML = `
    <div class="page customers-page">
      <div class="page-head">
        <div class="page-head-main">
          <span class="eyebrow">${icon('users', 14)} الزبائن</span>
          <h2>الزبائن والكريدي</h2>
          <p>كل دين واضح، وكل تسديد مسجّل. تابع زبائنك بلا دفاتر.</p>
        </div>
        <div class="page-actions">
          <button type="button" class="btn btn-primary" id="add-customer-btn">${icon('userPlus', 18)} زبون جديد</button>
        </div>
      </div>

      <div class="summary-strip">
        <div class="summary-card">
          <span class="icon-box warning">${icon('wallet', 19)}</span>
          <span class="summary-card-text"><small>إجمالي ديون الزبائن</small><strong id="total-debt">${escapeHtml(formatMoney(state.totalDebt, ctx.settings.currency))}</strong></span>
        </div>
        <div class="summary-card">
          <span class="icon-box">${icon('users', 19)}</span>
          <span class="summary-card-text"><small>عدد الزبائن</small><strong><span id="total-customers">${formatInt(state.totalCustomers)}</span> <small>زبون</small></strong></span>
        </div>
        <div class="summary-card">
          <span class="icon-box success">${icon('cash', 19)}</span>
          <span class="summary-card-text"><small>تحصيلات اليوم</small><strong id="payments-today">${escapeHtml(formatMoney(state.paymentsToday, ctx.settings.currency))}</strong></span>
        </div>
      </div>

      <div class="toolbar-card">
        <div class="toolbar-search input-wrap search-big">
          <span class="input-icon">${icon('search', 20)}</span>
          <input class="input" id="customer-search" type="search" placeholder="ابحث بالاسم أو رقم الهاتف..." autocomplete="off" aria-label="بحث الزبائن">
        </div>
      </div>

      <div class="list-card">
        <div class="list-head">
          <h3>قائمة الزبائن</h3>
          <span id="customers-summary">${formatInt(state.items.length)} معروض</span>
        </div>
        <div class="customer-list" id="customer-list"></div>
        <div id="customers-footer"></div>
      </div>
    </div>`;

  const listEl = container.querySelector('#customer-list');
  const footerEl = container.querySelector('#customers-footer');
  const summaryEl = container.querySelector('#customers-summary');
  const searchInput = container.querySelector('#customer-search');

  async function loadSummary() {
    const [debt, counts, totals] = await Promise.all([
      getMeta('totalDebt', 0),
      getAppCounts(),
      getPeriodTotals('today'),
    ]);
    return {
      totalDebt: debt || 0,
      totalCustomers: counts.customers,
      paymentsToday: totals.paymentsIn || 0,
    };
  }

  async function refreshSummary() {
    try {
      const summary = await loadSummary();
      if (!ctx.isCurrent()) return;
      Object.assign(state, summary);
      container.querySelector('#total-debt').textContent = formatMoney(state.totalDebt, ctx.settings.currency);
      container.querySelector('#total-customers').textContent = formatInt(state.totalCustomers);
      container.querySelector('#payments-today').textContent = formatMoney(state.paymentsToday, ctx.settings.currency);
    } catch {
      // تجاهل
    }
  }

  function rowHtml(customer) {
    const hasDebt = Number(customer.balance) > 0;
    return `
      <div class="customer-row" data-id="${escapeHtml(customer.id)}">
        <div class="customer-avatar">${escapeHtml(initials(customer.name))}</div>
        <div class="customer-main">
          <strong>${escapeHtml(customer.name)}</strong>
          <small>
            ${customer.phone ? `${icon('phone', 11)} <span class="ltr">${escapeHtml(customer.phone)}</span>` : `${icon('users', 11)} بدون رقم هاتف`}
            ${customer.note ? `<span class="dot-sep"></span> ${escapeHtml(customer.note)}` : ''}
          </small>
        </div>
        <div class="customer-balance">
          <span>الدين</span>
          <strong class="${hasDebt ? '' : 'is-zero'}">${escapeHtml(formatMoney(customer.balance || 0, ctx.settings.currency))}</strong>
        </div>
        <div class="customer-actions">
          <button type="button" class="btn btn-icon btn-soft" data-action="pay" title="${hasDebt ? 'تسديد دين' : 'لا يوجد دين'}" aria-label="تسديد دين ${escapeHtml(customer.name)}" ${hasDebt ? '' : 'disabled'}>${icon('cash', 16)}</button>
          <button type="button" class="btn btn-icon btn-ghost" data-action="edit" title="تعديل الزبون" aria-label="تعديل ${escapeHtml(customer.name)}">${icon('edit', 16)}</button>
        </div>
      </div>`;
  }

  function renderList() {
    if (!state.items.length) {
      listEl.innerHTML = emptyState({
        iconName: state.query ? 'search' : 'users',
        title: state.query ? 'لا يوجد زبون بهذا الاسم' : 'ما زال المحل بلا زبائن',
        text: state.query ? 'جرّب الاسم الكامل أو رقم الهاتف.' : 'أضف زبائنك باش تسجل الديون والتسديدات وتتابع كل واحد.',
        action: state.query
          ? '<button type="button" class="btn btn-outline" data-clear-search>مسح البحث</button>'
          : '<button type="button" class="btn btn-primary" data-empty-add>إضافة أول زبون</button>',
      });
      listEl.querySelector('[data-clear-search]')?.addEventListener('click', () => {
        state.query = '';
        searchInput.value = '';
        load(true);
      });
      listEl.querySelector('[data-empty-add]')?.addEventListener('click', () => openCustomerForm(null, ctx, onSaved));
    } else {
      listEl.innerHTML = state.items.map(rowHtml).join('');
    }
    summaryEl.textContent = `${formatInt(state.items.length)} معروض${state.hasMore ? '+' : ''}`;
    footerEl.innerHTML = state.hasMore
      ? `<div class="list-footer"><button type="button" class="btn btn-outline" id="load-more-customers">${icon('chevronDown', 16)} عرض المزيد</button></div>`
      : state.items.length
        ? `<div class="list-footer"><span class="muted" style="font-size:10px">وصلت إلى آخر النتائج</span></div>`
        : '';
    footerEl.querySelector('#load-more-customers')?.addEventListener('click', () => load(false));
  }

  async function load(reset = true) {
    if (state.loading) return;
    state.loading = true;
    if (reset) {
      state.items = [];
      state.offset = 0;
      listEl.innerHTML = Array.from({ length: 4 }, () => '<div class="skeleton skeleton-row" style="margin:10px 13px"></div>').join('');
      footerEl.innerHTML = '';
    } else {
      const button = footerEl.querySelector('#load-more-customers');
      if (button) setButtonLoading(button, true, 'جارٍ التحميل...');
    }
    try {
      const result = await listCustomers({
        query: state.query,
        offset: reset ? 0 : state.offset,
        limit: PAGE_SIZE,
      });
      if (!ctx.isCurrent()) return;
      state.items = reset ? result.items : [...state.items, ...result.items];
      state.offset = state.items.length;
      state.hasMore = result.hasMore;
      renderList();
    } catch (error) {
      if (ctx.isCurrent()) toast(error.message || 'تعذر تحميل الزبائن', 'error');
    } finally {
      state.loading = false;
    }
  }

  function onSaved() {
    load(true);
    refreshSummary();
  }

  function findCustomer(id) {
    return state.items.find((customer) => customer.id === id);
  }

  listEl.addEventListener('click', (event) => {
    const row = event.target.closest('.customer-row');
    if (!row) return;
    const customer = findCustomer(row.dataset.id);
    if (!customer) return;
    const action = event.target.closest('[data-action]')?.dataset.action;
    if (action === 'edit') {
      openCustomerForm(customer, ctx, onSaved);
      return;
    }
    if (action === 'pay') {
      openCustomerPayment(customer, ctx, onSaved);
      return;
    }
    openCustomerDetail(customer, ctx, onSaved);
  });

  container.querySelector('#add-customer-btn').addEventListener('click', () => openCustomerForm(null, ctx, onSaved));

  const onSearch = debounce(() => {
    if (!ctx.isCurrent()) return;
    state.query = searchInput.value.trim();
    load(true);
  }, 220);
  searchInput.addEventListener('input', onSearch);

  renderList();

  if (ctx.action === 'new') {
    openCustomerForm(null, ctx, onSaved);
  }
}

export function openCustomerForm(customer = null, ctx, onSaved) {
  const isEdit = Boolean(customer);
  const content = `
    <form id="customer-form" class="form-stack" novalidate>
      <label class="field">
        <span>اسم الزبون *</span>
        <input class="input" name="name" value="${escapeHtml(customer?.name || '')}" placeholder="مثال: محمد بن علي" autocomplete="off" required autofocus>
      </label>
      <label class="field">
        <span>رقم الهاتف</span>
        <input class="input ltr" name="phone" value="${escapeHtml(customer?.phone || '')}" placeholder="05xxxxxxxx" inputmode="tel" autocomplete="off">
        <small class="field-hint">اختياري، لكن مفيد للاتصال وتذكير الزبون بالدين.</small>
      </label>
      <label class="field">
        <span>ملاحظة</span>
        <textarea class="textarea" name="note" placeholder="مثال: يخلص نهاية الشهر، زبون جملة...">${escapeHtml(customer?.note || '')}</textarea>
      </label>
      ${isEdit && Number(customer.balance) > 0
        ? `<div class="payment-remaining is-debt"><span>الدين الحالي</span><strong>${escapeHtml(formatMoney(customer.balance, ctx.settings.currency))}</strong></div>`
        : ''}
      <div class="form-error" id="customer-form-error" hidden></div>
    </form>`;

  const modal = openModal({
    title: isEdit ? 'تعديل الزبون' : 'زبون جديد',
    subtitle: isEdit ? 'عدّل معلومات الزبون' : 'أضف الزبون وابدأ تسجيل الديون',
    content,
    size: 'sm',
    footer: `
      <button type="button" class="btn btn-ghost" data-cancel>إلغاء</button>
      <button type="submit" form="customer-form" class="btn btn-primary" id="save-customer-btn">${icon('check', 17)} ${isEdit ? 'حفظ' : 'إضافة الزبون'}</button>`,
    onMount({ body, footer, close }) {
      const form = body.querySelector('#customer-form');
      const errorEl = body.querySelector('#customer-form-error');
      const saveBtn = footer.querySelector('#save-customer-btn');
      footer.querySelector('[data-cancel]').addEventListener('click', close);

      form.addEventListener('submit', async (event) => {
        event.preventDefault();
        errorEl.hidden = true;
        const values = formDataObject(form);
        if (!values.name?.trim()) {
          errorEl.textContent = 'اسم الزبون مطلوب';
          errorEl.hidden = false;
          return;
        }
        setButtonLoading(saveBtn, true, 'جارٍ الحفظ...');
        try {
          const saved = await saveCustomer(values, customer?.id || null);
          toast(isEdit ? 'تم حفظ تعديلات الزبون' : 'تمت إضافة الزبون');
          close();
          onSaved?.(saved);
        } catch (error) {
          errorEl.textContent = error.message || 'تعذر حفظ الزبون';
          errorEl.hidden = false;
          setButtonLoading(saveBtn, false);
        }
      });
    },
  });
}

export function openCustomerPayment(customer, ctx, onDone) {
  const balance = Number(customer.balance) || 0;
  if (balance <= 0) {
    toast('هذا الزبون ما عليه حتى دين', 'info');
    return;
  }
  const content = `
    <div class="payment-customer-chip">
      <span class="customer-avatar">${escapeHtml(initials(customer.name))}</span>
      <div>
        <strong>${escapeHtml(customer.name)}</strong>
        <small>${customer.phone ? `<span class="ltr">${escapeHtml(customer.phone)}</span>` : 'بدون رقم هاتف'}</small>
      </div>
    </div>
    <div class="payment-amount-big">
      <span>الدين الحالي</span>
      <strong>${escapeHtml(formatMoney(balance, ctx.settings.currency))}</strong>
    </div>
    <div class="form-stack">
      <label class="field">
        <span>المبلغ المسدّد *</span>
        <input class="input ltr" id="payment-amount" type="number" min="0.01" max="${balance}" step="0.01" value="${balance}" inputmode="decimal" autofocus>
      </label>
      <div class="quick-amounts" id="payment-quick">
        <button type="button" data-amount="${balance}">كامل الدين</button>
        <button type="button" data-amount="${Math.max(0, Math.round(balance / 2))}">النصف</button>
        <button type="button" data-amount="${Math.min(balance, 1000)}">1000 دج</button>
      </div>
      <label class="field">
        <span>ملاحظة</span>
        <input class="input" id="payment-note" type="text" placeholder="مثال: تسديد جزئي" autocomplete="off">
      </label>
      <div class="payment-remaining is-paid" id="payment-preview">
        <span>الدين بعد التسديد</span>
        <strong>${escapeHtml(formatMoney(0, ctx.settings.currency))}</strong>
      </div>
      <div class="form-error" id="payment-error" hidden></div>
    </div>`;

  const modal = openModal({
    title: 'تسديد دين',
    subtitle: 'التسديد ينقص رصيد الزبون ويُسجّل في التحصيلات',
    content,
    size: 'sm',
    footer: `
      <button type="button" class="btn btn-ghost" data-cancel>إلغاء</button>
      <button type="button" class="btn btn-accent" id="save-payment-btn">${icon('cash', 17)} تسجيل التسديد</button>`,
    onMount({ body, footer, close }) {
      const amountInput = body.querySelector('#payment-amount');
      const noteInput = body.querySelector('#payment-note');
      const preview = body.querySelector('#payment-preview');
      const errorEl = body.querySelector('#payment-error');
      const saveBtn = footer.querySelector('#save-payment-btn');

      function updatePreview() {
        const amount = Math.max(0, parseNumber(amountInput.value, 0));
        const next = Math.max(0, balance - amount);
        preview.querySelector('strong').textContent = formatMoney(next, ctx.settings.currency);
        preview.classList.toggle('is-debt', next > 0);
        preview.classList.toggle('is-paid', next <= 0);
      }

      body.querySelectorAll('[data-amount]').forEach((button) => {
        button.addEventListener('click', () => {
          amountInput.value = button.dataset.amount;
          updatePreview();
        });
      });
      amountInput.addEventListener('input', updatePreview);
      footer.querySelector('[data-cancel]').addEventListener('click', close);

      saveBtn.addEventListener('click', async () => {
        errorEl.hidden = true;
        const amount = parseNumber(amountInput.value, 0);
        if (amount <= 0) {
          errorEl.textContent = 'أدخل مبلغاً أكبر من صفر';
          errorEl.hidden = false;
          return;
        }
        if (amount > balance + 0.001) {
          errorEl.textContent = 'المبلغ أكبر من الدين المستحق';
          errorEl.hidden = false;
          return;
        }
        setButtonLoading(saveBtn, true, 'جارٍ التسجيل...');
        try {
          await recordCustomerPayment({
            customerId: customer.id,
            amount,
            note: noteInput.value,
          });
          toast(`تم تسجيل تسديد ${formatMoney(amount, ctx.settings.currency)}`);
          close();
          onDone?.();
        } catch (error) {
          errorEl.textContent = error.message || 'تعذر تسجيل التسديد';
          errorEl.hidden = false;
          setButtonLoading(saveBtn, false);
        }
      });
    },
  });
}

async function openCustomerDetail(customer, ctx, onChanged) {
  const [freshCustomer, sales, payments] = await Promise.all([
    getCustomer(customer.id),
    listCustomerSales(customer.id, 8),
    listCustomerPayments(customer.id, 8),
  ]);
  if (!freshCustomer) {
    toast('الزبون غير موجود', 'error');
    return;
  }
  if (!ctx.isCurrent()) return;
  const hasDebt = Number(freshCustomer.balance) > 0;
  const lastSale = sales[0];
  const lastPayment = payments[0];
  const timeline = [
    ...sales.map((sale) => ({ type: 'sale', ts: sale.createdAt, data: sale })),
    ...payments.map((payment) => ({ type: 'payment', ts: payment.createdAt, data: payment })),
  ]
    .sort((a, b) => b.ts - a.ts)
    .slice(0, 12);

  const timelineHtml = timeline.length
    ? timeline
        .map((entry) => {
          if (entry.type === 'sale') {
            const sale = entry.data;
            return `
              <div class="timeline-item">
                <span class="timeline-dot sale">${icon('receipt', 15)}</span>
                <span class="timeline-main">
                  <strong>فاتورة #${escapeHtml(sale.invoiceNo)} · ${formatQty(sale.totalQty)} مواد</strong>
                  <small>${escapeHtml(formatDate(sale.createdAt, true))}${sale.remaining > 0 ? ` · باقي ${escapeHtml(formatMoney(sale.remaining, ctx.settings.currency))}` : ' · مدفوعة'}</small>
                </span>
                <span class="timeline-amount">${escapeHtml(formatMoney(sale.total, ctx.settings.currency))}</span>
              </div>`;
          }
          const payment = entry.data;
          return `
            <div class="timeline-item">
              <span class="timeline-dot payment">${icon('cash', 15)}</span>
              <span class="timeline-main">
                <strong>تسديد دين</strong>
                <small>${escapeHtml(formatDate(payment.createdAt, true))}${payment.note ? ` · ${escapeHtml(payment.note)}` : ''}</small>
              </span>
              <span class="timeline-amount">${escapeHtml(formatMoney(payment.amount, ctx.settings.currency))}</span>
            </div>`;
        })
        .join('')
    : '<div class="mini-empty">لا توجد عمليات بعد.</div>';

  const content = `
    <div class="customer-detail-head">
      <div class="customer-detail-avatar">${escapeHtml(initials(freshCustomer.name))}</div>
      <div class="customer-detail-info">
        <h3>${escapeHtml(freshCustomer.name)}</h3>
        <p>
          ${freshCustomer.phone ? `<span class="ltr">${escapeHtml(freshCustomer.phone)}</span>` : 'بدون رقم هاتف'}
          ${freshCustomer.note ? ` · ${escapeHtml(freshCustomer.note)}` : ''}
        </p>
      </div>
      <div class="customer-detail-actions">
        <button type="button" class="btn btn-sm btn-soft" data-detail-edit>${icon('edit', 14)} تعديل</button>
        <button type="button" class="btn btn-sm btn-ghost" data-detail-delete>${icon('trash', 14)} حذف</button>
      </div>
    </div>

    <div class="detail-balance-box">
      <div>
        <span>الدين الحالي</span>
        <strong class="${hasDebt ? '' : 'is-zero'}">${escapeHtml(formatMoney(freshCustomer.balance || 0, ctx.settings.currency))}</strong>
      </div>
      ${hasDebt ? `<button type="button" class="btn btn-accent" data-detail-pay>${icon('cash', 17)} تسديد</button>` : `<span class="pill pill-success">${icon('checkCircle', 13)} مسدد</span>`}
    </div>

    <div class="detail-stats">
      <div class="detail-stat"><strong>${lastSale ? escapeHtml(formatDate(lastSale.createdAt)) : '—'}</strong><span>آخر فاتورة</span></div>
      <div class="detail-stat"><strong>${lastPayment ? escapeHtml(formatDate(lastPayment.createdAt)) : '—'}</strong><span>آخر تسديد</span></div>
      <div class="detail-stat"><strong>${formatInt(sales.length + payments.length)}</strong><span>عمليات حديثة</span></div>
    </div>

    <div class="section-head" style="margin-top:4px">
      <div><h3>سجل العمليات</h3><p>آخر الفواتير والتسديدات</p></div>
    </div>
    <div class="timeline">${timelineHtml}</div>`;

  const modal = openModal({
    title: 'بطاقة الزبون',
    subtitle: 'كل العمليات المرتبطة بهذا الزبون',
    content,
    size: 'md',
    footer: `
      <button type="button" class="btn btn-ghost" data-cancel>إغلاق</button>
      ${hasDebt ? `<button type="button" class="btn btn-accent" data-footer-pay>${icon('cash', 17)} تسديد دين</button>` : ''}`,
    onMount({ body, footer, close }) {
      footer.querySelector('[data-cancel]').addEventListener('click', close);
      const pay = () => {
        openCustomerPayment(freshCustomer, ctx, () => {
          close();
          onChanged?.();
        });
      };
      footer.querySelector('[data-footer-pay]')?.addEventListener('click', pay);
      body.querySelector('[data-detail-pay]')?.addEventListener('click', pay);
      body.querySelector('[data-detail-edit]')?.addEventListener('click', () => {
        openCustomerForm(freshCustomer, ctx, () => {
          close();
          onChanged?.();
        });
      });
      body.querySelector('[data-detail-delete]')?.addEventListener('click', async () => {
        const confirmed = await confirmDialog({
          title: 'حذف الزبون',
          message: `هل تريد حذف <strong>${escapeHtml(freshCustomer.name)}</strong>؟<br><span class="muted">لا يمكن حذف زبون له فواتير أو تسديدات سابقة.</span>`,
          confirmText: 'حذف',
          danger: true,
        });
        if (!confirmed) return;
        try {
          await deleteCustomer(freshCustomer.id);
          toast('تم حذف الزبون');
          close();
          onChanged?.();
        } catch (error) {
          toast(error.message || 'تعذر حذف الزبون', 'error');
        }
      });
    },
  });
}
