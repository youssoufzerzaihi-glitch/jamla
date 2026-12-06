import {
  emptyState,
  escapeHtml,
  formatDate,
  formatInt,
  formatMoney,
  formatQty,
  formatTime,
  icon,
  openModal,
  toast,
} from '../utils.js';
import { getPeriodTotals, getSaleDetail, listSales } from '../db.js';
import { openPrintDialog } from '../print.js';

const PAGE_SIZE = 50;
const PERIODS = [
  { id: 'today', label: 'اليوم' },
  { id: '7d', label: '7 أيام' },
  { id: '30d', label: '30 يوم' },
  { id: 'all', label: 'الكل' },
];

export async function render(container, ctx) {
  const state = {
    period: 'today',
    items: [],
    hasMore: false,
    offset: 0,
    loading: false,
    totals: null,
  };

  container.innerHTML = `
    <div class="page sales-page">
      <div class="page-head">
        <div class="page-head-main">
          <span class="eyebrow">${icon('receipt', 14)} الفواتير</span>
          <h2>الفواتير والمداخيل</h2>
          <p>كل عملية بيع محفوظة، مع المدفوع والباقي على الزبون.</p>
        </div>
        <div class="page-actions">
          <button type="button" class="btn btn-primary" data-nav="pos">${icon('plus', 18)} فاتورة جديدة</button>
        </div>
      </div>

      <div class="period-bar">
        <div class="period-tabs" role="tablist" aria-label="تصفية الفواتير">
          ${PERIODS.map((period) => `<button type="button" role="tab" class="${period.id === 'today' ? 'is-active' : ''}" data-period="${period.id}">${period.label}</button>`).join('')}
        </div>
        <span class="muted" id="sales-count-label" style="font-size:10px">جارٍ التحميل...</span>
      </div>

      <div class="sales-summary" id="sales-summary">
        <div class="summary-card"><span class="icon-box">${icon('trend', 19)}</span><span class="summary-card-text"><small>إجمالي المبيعات</small><strong id="period-sales">—</strong></span></div>
        <div class="summary-card"><span class="icon-box success">${icon('cash', 19)}</span><span class="summary-card-text"><small>المدفوع نقداً</small><strong id="period-cash">—</strong></span></div>
        <div class="summary-card"><span class="icon-box warning">${icon('wallet', 19)}</span><span class="summary-card-text"><small>المتبقي كدين</small><strong id="period-credit">—</strong></span></div>
      </div>

      <div class="list-card">
        <div class="list-head">
          <h3>سجل الفواتير</h3>
          <span id="sales-summary-label"></span>
        </div>
        <div class="sales-list" id="sales-list"></div>
        <div id="sales-footer"></div>
      </div>
    </div>`;

  const listEl = container.querySelector('#sales-list');
  const footerEl = container.querySelector('#sales-footer');
  const countLabel = container.querySelector('#sales-count-label');

  function rowHtml(sale) {
    const hasDebt = Number(sale.remaining) > 0;
    return `
      <div class="sale-row ${hasDebt ? 'is-credit' : ''}" data-id="${escapeHtml(sale.id)}">
        <div class="sale-icon">${icon(hasDebt ? 'creditCard' : 'receipt', 19)}</div>
        <div class="sale-main">
          <strong>فاتورة #${escapeHtml(sale.invoiceNo)}</strong>
          <small>
            <span>${escapeHtml(formatDate(sale.createdAt))}</span>
            <span class="dot-sep"></span>
            <span>${escapeHtml(formatTime(sale.createdAt))}</span>
            <span class="dot-sep"></span>
            <span>${formatInt(sale.itemCount || 0)} مواد</span>
          </small>
        </div>
        <div class="sale-customer">${icon('users', 13)} ${escapeHtml(sale.customerName || 'زبون نقدي')}</div>
        <div class="sale-total">
          <strong>${escapeHtml(formatMoney(sale.total, ctx.settings.currency))}</strong>
          <small class="${hasDebt ? 'is-debt' : ''}">${hasDebt ? `باقي ${escapeHtml(formatMoney(sale.remaining, ctx.settings.currency))}` : 'مدفوعة'}</small>
        </div>
        <span class="sale-arrow">${icon('chevronLeft', 17)}</span>
      </div>`;
  }

  function renderList() {
    if (!state.items.length) {
      listEl.innerHTML = emptyState({
        iconName: 'receipt',
        title: state.period === 'today' ? 'ما زالت لا توجد فواتير اليوم' : 'لا توجد فواتير في هذه الفترة',
        text: 'ابدأ أول عملية بيع وسجّلها في ثوانٍ، وستظهر هنا مع كل التفاصيل.',
        action: '<button type="button" class="btn btn-primary" data-nav="pos">فاتورة جديدة</button>',
      });
    } else {
      listEl.innerHTML = state.items.map(rowHtml).join('');
    }
    countLabel.textContent = `${formatInt(state.items.length)} فاتورة معروضة${state.hasMore ? '+' : ''}`;
    footerEl.innerHTML = state.hasMore
      ? `<div class="list-footer"><button type="button" class="btn btn-outline" id="load-more-sales">${icon('chevronDown', 16)} عرض المزيد</button></div>`
      : state.items.length
        ? `<div class="list-footer"><span class="muted" style="font-size:10px">وصلت إلى آخر النتائج</span></div>`
        : '';
    footerEl.querySelector('#load-more-sales')?.addEventListener('click', () => load(false));
  }

  function renderTotals() {
    const totals = state.totals || { salesTotal: 0, cashIn: 0, creditGiven: 0, invoiceCount: 0 };
    container.querySelector('#period-sales').textContent = formatMoney(totals.salesTotal || 0, ctx.settings.currency);
    container.querySelector('#period-cash').textContent = formatMoney(totals.cashIn || 0, ctx.settings.currency);
    container.querySelector('#period-credit').textContent = formatMoney(totals.creditGiven || 0, ctx.settings.currency);
    container.querySelector('#sales-summary-label').textContent = `${formatInt(totals.invoiceCount || 0)} فاتورة · ${formatMoney(totals.salesTotal || 0, ctx.settings.currency)}`;
  }

  async function load(reset = true) {
    if (state.loading) return;
    state.loading = true;
    if (reset) {
      state.items = [];
      state.offset = 0;
      listEl.innerHTML = Array.from({ length: 5 }, () => '<div class="skeleton skeleton-row" style="margin:10px 13px"></div>').join('');
      footerEl.innerHTML = '';
      countLabel.textContent = 'جارٍ التحميل...';
    } else {
      const button = footerEl.querySelector('#load-more-sales');
      if (button) {
        button.disabled = true;
        button.innerHTML = '<span class="spinner"></span> جارٍ التحميل...';
      }
    }
    try {
      if (reset) {
        const [totals, result] = await Promise.all([
          getPeriodTotals(state.period),
          listSales({ period: state.period, limit: PAGE_SIZE }),
        ]);
        if (!ctx.isCurrent()) return;
        state.totals = totals;
        state.items = result.items;
        state.hasMore = result.hasMore;
        state.offset = result.items.length;
        renderTotals();
      } else {
        const result = await listSales({ period: state.period, offset: state.offset, limit: PAGE_SIZE });
        if (!ctx.isCurrent()) return;
        state.items = [...state.items, ...result.items];
        state.offset = state.items.length;
        state.hasMore = result.hasMore;
      }
      renderList();
    } catch (error) {
      if (ctx.isCurrent()) toast(error.message || 'تعذر تحميل الفواتير', 'error');
    } finally {
      state.loading = false;
    }
  }

  container.querySelectorAll('[data-period]').forEach((button) => {
    button.addEventListener('click', () => {
      if (button.dataset.period === state.period) return;
      state.period = button.dataset.period;
      container.querySelectorAll('[data-period]').forEach((item) => item.classList.toggle('is-active', item === button));
      load(true);
    });
  });

  listEl.addEventListener('click', (event) => {
    const row = event.target.closest('.sale-row');
    if (!row) return;
    openSaleDetail(row.dataset.id, ctx);
  });

  await load(true);
}

export async function openSaleDetail(saleId, ctx) {
  const detail = await getSaleDetail(saleId);
  if (!detail) {
    toast('الفاتورة غير موجودة', 'error');
    return;
  }
  if (!ctx.isCurrent()) return;
  const { sale, items } = detail;
  const hasDebt = Number(sale.remaining) > 0;
  const currency = ctx.settings.currency;

  const content = `
    <div class="sale-detail-toolbar">
      <span>${icon('calendar', 13)} ${escapeHtml(formatDate(sale.createdAt, true))}</span>
      <span class="pill ${hasDebt ? 'pill-warning' : 'pill-success'}">${hasDebt ? `باقي ${escapeHtml(formatMoney(sale.remaining, currency))}` : 'مدفوعة بالكامل'}</span>
    </div>
    <div class="invoice-detail">
      <div class="invoice-detail-head">
        <div>
          <h3>فاتورة #${escapeHtml(sale.invoiceNo)}</h3>
          <p>${escapeHtml(sale.customerName || 'زبون نقدي')} · ${sale.priceMode === 'retail' ? 'أسعار التجزئة' : 'أسعار الجملة'}</p>
        </div>
        <span class="invoice-no-badge">${icon('receipt', 13)} ${escapeHtml(formatDate(sale.createdAt))}</span>
      </div>
      <div class="invoice-meta-grid">
        <div><span>الزبون</span><strong>${escapeHtml(sale.customerName || 'زبون نقدي')}</strong></div>
        <div><span>عدد المواد</span><strong>${formatQty(sale.totalQty || 0)}</strong></div>
        <div><span>عدد السطور</span><strong>${formatInt(sale.itemCount || items.length)}</strong></div>
      </div>
      <div class="invoice-lines">
        ${items
          .map(
            (item) => `
            <div class="invoice-line">
              <span class="invoice-line-qty">${formatQty(item.quantity)}</span>
              <span class="invoice-line-main">
                <strong>${escapeHtml(item.productName)}</strong>
                <small>${escapeHtml(item.unit || 'قطعة')} × ${escapeHtml(formatMoney(item.unitPrice, currency))}</small>
              </span>
              <span class="invoice-line-total">${escapeHtml(formatMoney(item.lineTotal, currency))}</span>
            </div>`,
          )
          .join('')}
      </div>
      <div class="invoice-totals">
        <div class="invoice-total-row"><span>المجموع</span><strong>${escapeHtml(formatMoney(sale.total, currency))}</strong></div>
        <div class="invoice-total-row"><span>المدفوع</span><strong>${escapeHtml(formatMoney(sale.paid, currency))}</strong></div>
        <div class="invoice-total-row ${hasDebt ? 'debt' : ''}"><span>الباقي</span><strong>${escapeHtml(formatMoney(sale.remaining, currency))}</strong></div>
        <div class="invoice-total-row grand"><span>الإجمالي</span><strong>${escapeHtml(formatMoney(sale.total, currency))}</strong></div>
      </div>
      ${sale.note ? `<div class="invoice-note">${icon('fileText', 13)} ${escapeHtml(sale.note)}</div>` : ''}
    </div>
    <div class="detail-actions">
      <button type="button" class="btn btn-primary" id="print-sale-btn">${icon('printer', 17)} طباعة الفاتورة</button>
      <button type="button" class="btn btn-outline" data-nav="pos">${icon('plus', 17)} فاتورة جديدة</button>
    </div>`;

  const modal = openModal({
    title: 'تفاصيل الفاتورة',
    subtitle: `فاتورة #${sale.invoiceNo} · ${formatMoney(sale.total, currency)}`,
    content,
    size: 'md',
    footer: `<button type="button" class="btn btn-ghost" data-close>إغلاق</button>`,
    onMount({ body, footer, close }) {
      footer.querySelector('[data-close]').addEventListener('click', close);
      body.querySelector('#print-sale-btn').addEventListener('click', () => {
        openPrintDialog({ sale, items, settings: ctx.settings });
      });
    },
  });
}
