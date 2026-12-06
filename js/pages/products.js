import {
  confirmDialog,
  debounce,
  emptyState,
  escapeHtml,
  formatInt,
  formatMoney,
  formatQty,
  formDataObject,
  icon,
  openModal,
  parseNumber,
  setButtonLoading,
  toast,
} from '../utils.js';
import {
  adjustStock,
  countLowStock,
  deleteProduct,
  getAppCounts,
  listProducts,
  saveProduct,
} from '../db.js';

const PAGE_SIZE = 50;
const UNITS = ['قطعة', 'علبة', 'كيس', 'كرتونة', 'كغ', 'لتر', 'قارورة', 'بيدون', 'متر'];

export async function render(container, ctx) {
  const state = {
    query: '',
    filter: 'all',
    items: [],
    hasMore: false,
    offset: 0,
    loading: false,
    lowCount: 0,
    totalCount: 0,
  };

  const [initial, lowCount, counts] = await Promise.all([
    listProducts({ limit: PAGE_SIZE }),
    countLowStock(),
    getAppCounts(),
  ]);
  if (!ctx.isCurrent()) return;
  state.items = initial.items;
  state.hasMore = initial.hasMore;
  state.offset = initial.items.length;
  state.lowCount = lowCount;
  state.totalCount = counts.products;

  container.innerHTML = `
    <div class="page products-page">
      <div class="page-head">
        <div class="page-head-main">
          <span class="eyebrow">${icon('box', 14)} المخزون</span>
          <h2>المنتجات والمخزون</h2>
          <p>أضف منتجاتك، حدّث الأسعار، وراقب الكميات قبل ما تنفد.</p>
        </div>
        <div class="page-actions">
          <button type="button" class="btn btn-primary" id="add-product-btn">${icon('plus', 18)} منتج جديد</button>
        </div>
      </div>

      <div class="toolbar-card">
        <div class="toolbar-search input-wrap search-big">
          <span class="input-icon">${icon('search', 20)}</span>
          <input class="input" id="product-search" type="search" placeholder="ابحث باسم المنتج أو الباركود..." autocomplete="off" aria-label="بحث المنتجات">
        </div>
        <div class="filter-chips" role="group" aria-label="تصفية المنتجات">
          <button type="button" class="filter-chip is-active" data-filter="all">
            ${icon('box', 13)} الكل <span class="count" id="all-count">${formatInt(state.totalCount)}</span>
          </button>
          <button type="button" class="filter-chip" data-filter="low">
            ${icon('alert', 13)} مخزون منخفض <span class="count" id="low-count">${formatInt(state.lowCount)}</span>
          </button>
        </div>
      </div>

      <div class="list-card">
        <div class="list-head">
          <h3>قائمة المنتجات</h3>
          <span id="products-summary">${formatInt(state.items.length)} معروض</span>
        </div>
        <div class="product-list" id="product-list"></div>
        <div id="products-footer"></div>
      </div>
    </div>`;

  const listEl = container.querySelector('#product-list');
  const footerEl = container.querySelector('#products-footer');
  const summaryEl = container.querySelector('#products-summary');
  const searchInput = container.querySelector('#product-search');
  const allCountEl = container.querySelector('#all-count');
  const lowCountEl = container.querySelector('#low-count');

  function stockTone(product) {
    if (product.quantity <= 0) return 'is-out';
    if (product.quantity <= product.minQuantity) return 'is-low';
    return '';
  }

  function rowHtml(product) {
    const tone = stockTone(product);
    const lowLabel = product.quantity <= 0 ? 'نفد' : `منخفض · ${formatQty(product.quantity)} ${escapeHtml(product.unit)}`;
    return `
      <div class="product-row ${tone}" data-id="${escapeHtml(product.id)}">
        <div class="product-avatar">${icon(product.quantity <= 0 ? 'alert' : 'box', 20)}</div>
        <div class="row-main">
          <strong>${escapeHtml(product.name)}</strong>
          <small>
            ${product.barcode ? `${icon('barcode', 11)} <span class="ltr">${escapeHtml(product.barcode)}</span>` : `${icon('tag', 11)} بدون باركود`}
            <span class="dot-sep"></span>
            ${escapeHtml(product.unit)}
            ${product.quantity <= product.minQuantity ? `<span class="stock-badge ${product.quantity <= 0 ? 'is-out' : ''}" style="margin-inline-start:4px">${escapeHtml(lowLabel)}</span>` : ''}
          </small>
        </div>
        <div class="row-price">
          <strong>${escapeHtml(formatMoney(product.wholesalePrice || product.retailPrice || 0, ctx.settings.currency))}</strong>
          <small>تجزئة: ${escapeHtml(formatMoney(product.retailPrice || product.wholesalePrice || 0, ctx.settings.currency))}</small>
        </div>
        <div class="row-stock">
          <strong>${formatQty(product.quantity)}</strong>
          <small>${escapeHtml(product.unit)} متوفر</small>
        </div>
        <div class="row-actions">
          <button type="button" class="btn btn-icon btn-ghost" data-action="edit" title="تعديل المنتج" aria-label="تعديل ${escapeHtml(product.name)}">${icon('edit', 16)}</button>
          <button type="button" class="btn btn-icon btn-ghost" data-action="stock" title="تعديل المخزون" aria-label="تعديل مخزون ${escapeHtml(product.name)}">${icon('scale', 16)}</button>
          <button type="button" class="btn btn-icon btn-ghost" data-action="delete" title="حذف المنتج" aria-label="حذف ${escapeHtml(product.name)}">${icon('trash', 16)}</button>
        </div>
      </div>`;
  }

  function renderList() {
    if (!state.items.length) {
      const isFiltered = state.query || state.filter === 'low';
      listEl.innerHTML = emptyState({
        iconName: isFiltered ? 'search' : 'box',
        title: isFiltered ? 'لا توجد نتائج مطابقة' : 'ما زال المحل بلا منتجات',
        text: isFiltered
          ? 'جرّب كلمة أخرى أو بدّل التصفية.'
          : 'أضف أول منتج باش تبدأ البيع وتسيير المخزون.',
        action: isFiltered
          ? '<button type="button" class="btn btn-outline" data-clear-search>مسح البحث</button>'
          : '<button type="button" class="btn btn-primary" data-empty-add>إضافة أول منتج</button>',
      });
      listEl.querySelector('[data-clear-search]')?.addEventListener('click', () => {
        state.query = '';
        state.filter = 'all';
        searchInput.value = '';
        updateFilterButtons();
        load(true);
      });
      listEl.querySelector('[data-empty-add]')?.addEventListener('click', () => openProductForm(null, ctx, onChanged));
    } else {
      listEl.innerHTML = state.items.map(rowHtml).join('');
    }
    summaryEl.textContent = `${formatInt(state.items.length)} معروض${state.hasMore ? '+' : ''}`;
    footerEl.innerHTML = state.hasMore
      ? `<div class="list-footer"><button type="button" class="btn btn-outline" id="load-more-products">${icon('chevronDown', 16)} عرض المزيد</button></div>`
      : state.items.length
        ? `<div class="list-footer"><span class="muted" style="font-size:10px">وصلت إلى آخر النتائج</span></div>`
        : '';
    footerEl.querySelector('#load-more-products')?.addEventListener('click', () => load(false));
  }

  function updateFilterButtons() {
    container.querySelectorAll('[data-filter]').forEach((button) => {
      button.classList.toggle('is-active', button.dataset.filter === state.filter);
    });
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
      const button = footerEl.querySelector('#load-more-products');
      if (button) setButtonLoading(button, true, 'جارٍ التحميل...');
    }
    try {
      const result = await listProducts({
        query: state.query,
        lowStock: state.filter === 'low',
        offset: reset ? 0 : state.offset,
        limit: PAGE_SIZE,
      });
      if (!ctx.isCurrent()) return;
      state.items = reset ? result.items : [...state.items, ...result.items];
      state.offset = state.items.length;
      state.hasMore = result.hasMore;
      renderList();
    } catch (error) {
      if (ctx.isCurrent()) toast(error.message || 'تعذر تحميل المنتجات', 'error');
    } finally {
      state.loading = false;
    }
  }

  async function refreshCounts() {
    try {
      const [low, counts] = await Promise.all([countLowStock(), getAppCounts()]);
      if (!ctx.isCurrent()) return;
      state.lowCount = low;
      state.totalCount = counts.products;
      lowCountEl.textContent = formatInt(low);
      allCountEl.textContent = formatInt(counts.products);
    } catch {
      // تجاهل أخطاء العدّ غير الحرجة
    }
  }

  function onChanged() {
    load(true);
    refreshCounts();
  }

  async function deleteFlow(product) {
    const confirmed = await confirmDialog({
      title: 'حذف المنتج',
      message: `هل تريد حذف <strong>${escapeHtml(product.name)}</strong> نهائياً؟<br><span class="muted">إذا كان للمنتج فواتير سابقة، اتركه بكمية صفر بدلاً من الحذف.</span>`,
      confirmText: 'حذف نهائي',
      danger: true,
    });
    if (!confirmed) return;
    try {
      await deleteProduct(product.id);
      toast('تم حذف المنتج');
      onChanged();
    } catch (error) {
      toast(error.message || 'تعذر حذف المنتج', 'error');
    }
  }

  listEl.addEventListener('click', (event) => {
    const actionButton = event.target.closest('[data-action]');
    if (!actionButton) return;
    const row = actionButton.closest('.product-row');
    const product = state.items.find((item) => item.id === row?.dataset.id);
    if (!product) return;
    if (actionButton.dataset.action === 'edit') openProductForm(product, ctx, onChanged);
    if (actionButton.dataset.action === 'stock') openStockAdjust(product, ctx, onChanged);
    if (actionButton.dataset.action === 'delete') deleteFlow(product);
  });

  container.querySelector('#add-product-btn').addEventListener('click', () => openProductForm(null, ctx, onChanged));

  container.querySelectorAll('[data-filter]').forEach((button) => {
    button.addEventListener('click', () => {
      if (state.filter === button.dataset.filter) return;
      state.filter = button.dataset.filter;
      updateFilterButtons();
      load(true);
    });
  });

  const onSearch = debounce(() => {
    if (!ctx.isCurrent()) return;
    state.query = searchInput.value.trim();
    load(true);
  }, 220);
  searchInput.addEventListener('input', onSearch);

  renderList();

  if (ctx.action === 'new') {
    openProductForm(null, ctx, onChanged);
  }
}

export function openProductForm(product = null, ctx, onSaved) {
  const isEdit = Boolean(product);
  const units = UNITS.includes(product?.unit) ? UNITS : [product?.unit, ...UNITS].filter(Boolean);
  const content = `
    <form id="product-form" class="form-stack" novalidate>
      <div class="form-grid">
        <label class="field span-2">
          <span>اسم المنتج *</span>
          <input class="input" name="name" value="${escapeHtml(product?.name || '')}" placeholder="مثال: سكر أبيض 5 كغ" autocomplete="off" required autofocus>
        </label>
        <label class="field">
          <span>الباركود</span>
          <input class="input ltr" name="barcode" value="${escapeHtml(product?.barcode || '')}" placeholder="امسح أو اكتب الباركود" inputmode="numeric" autocomplete="off">
          <small class="field-hint">اختياري — لا يمكن تكراره.</small>
        </label>
        <label class="field">
          <span>وحدة البيع</span>
          <select class="select" name="unit">
            ${units.map((unit) => `<option value="${escapeHtml(unit)}" ${unit === (product?.unit || 'قطعة') ? 'selected' : ''}>${escapeHtml(unit)}</option>`).join('')}
          </select>
        </label>
        <label class="field">
          <span>سعر الشراء</span>
          <input class="input ltr" name="purchasePrice" type="number" min="0" step="0.01" value="${product?.purchasePrice ?? ''}" placeholder="0">
        </label>
        <label class="field">
          <span>حد التنبيه (الكمية)</span>
          <input class="input ltr" name="minQuantity" type="number" min="0" step="0.001" value="${product?.minQuantity ?? 5}" placeholder="5">
        </label>
        <label class="field">
          <span>سعر الجملة *</span>
          <input class="input ltr" name="wholesalePrice" type="number" min="0" step="0.01" value="${product?.wholesalePrice ?? ''}" placeholder="0" inputmode="decimal">
          <small class="field-hint">السعر الافتراضي في البيع.</small>
        </label>
        <label class="field">
          <span>سعر التجزئة</span>
          <input class="input ltr" name="retailPrice" type="number" min="0" step="0.01" value="${product?.retailPrice ?? ''}" placeholder="0" inputmode="decimal">
          <small class="field-hint">يستعمل عند تبديل وضع السعر إلى تجزئة.</small>
        </label>
        ${isEdit
          ? `<div class="field span-2">
              <div class="stock-current">
                <span>الكمية الحالية في المخزون</span>
                <strong>${formatQty(product.quantity)} ${escapeHtml(product.unit)}</strong>
              </div>
              <small class="field-hint">لتعديل الكمية استعمل زر «تعديل المخزون» من القائمة باش يبقى سجل الحركات واضح.</small>
            </div>`
          : `<label class="field span-2">
              <span>الكمية الافتتاحية</span>
              <input class="input ltr" name="quantity" type="number" min="0" step="0.001" value="0" placeholder="0">
              <small class="field-hint">الكمية الموجودة حالياً في المحل. تقدر تعدّلها لاحقاً.</small>
            </label>`}
      </div>
      <div class="product-form-note">${icon('sparkles', 15)} الأسعار بالدينار الجزائري. اترك سعر التجزئة فارغاً إذا كنت تبيع بسعر الجملة فقط.</div>
      <div class="form-error" id="product-form-error" hidden></div>
    </form>`;

  const modal = openModal({
    title: isEdit ? 'تعديل المنتج' : 'منتج جديد',
    subtitle: isEdit ? 'التعديلات تُحفظ فوراً في جهازك' : 'أضف المنتج وابدأ البيع',
    content,
    size: 'lg',
    footer: `
      <button type="button" class="btn btn-ghost" data-cancel>إلغاء</button>
      <button type="submit" form="product-form" class="btn btn-primary" id="save-product-btn">${icon('check', 17)} ${isEdit ? 'حفظ التعديلات' : 'إضافة المنتج'}</button>`,
    onMount({ body, footer, close }) {
      const form = body.querySelector('#product-form');
      const errorEl = body.querySelector('#product-form-error');
      const saveBtn = footer.querySelector('#save-product-btn');
      footer.querySelector('[data-cancel]').addEventListener('click', close);

      form.addEventListener('submit', async (event) => {
        event.preventDefault();
        errorEl.hidden = true;
        const values = formDataObject(form);
        if (!values.name?.trim()) {
          errorEl.textContent = 'اسم المنتج مطلوب';
          errorEl.hidden = false;
          return;
        }
        if (parseNumber(values.wholesalePrice, 0) <= 0 && parseNumber(values.retailPrice, 0) <= 0) {
          errorEl.textContent = 'أدخل سعر بيع للجملة أو للتجزئة على الأقل';
          errorEl.hidden = false;
          return;
        }
        setButtonLoading(saveBtn, true, 'جارٍ الحفظ...');
        try {
          const saved = await saveProduct(values, product?.id || null);
          toast(isEdit ? 'تم حفظ تعديلات المنتج' : 'تمت إضافة المنتج');
          close();
          onSaved?.(saved);
        } catch (error) {
          errorEl.textContent = error.message || 'تعذر حفظ المنتج';
          errorEl.hidden = false;
          setButtonLoading(saveBtn, false);
        }
      });
    },
  });
}

function openStockAdjust(product, ctx, onSaved) {
  let mode = 'add';
  const content = `
    <div class="stock-adjust-summary">
      <span class="icon-box">${icon('box', 22)}</span>
      <div>
        <h4>${escapeHtml(product.name)}</h4>
        <p>${escapeHtml(product.unit)} · سعر الجملة ${escapeHtml(formatMoney(product.wholesalePrice || 0, ctx.settings.currency))}</p>
      </div>
    </div>
    <div class="stock-current">
      <span>الكمية الحالية</span>
      <strong>${formatQty(product.quantity)} ${escapeHtml(product.unit)}</strong>
    </div>
    <div class="mode-toggle" id="stock-mode">
      <button type="button" class="is-active" data-mode="add">${icon('plus', 14)} إضافة كمية</button>
      <button type="button" data-mode="remove">${icon('minus', 14)} خصم كمية</button>
    </div>
    <div class="form-stack" style="margin-top:14px">
      <label class="field">
        <span>الكمية</span>
        <input class="input ltr" id="stock-qty" type="number" min="0.001" step="0.001" value="" placeholder="0" inputmode="decimal" autofocus>
      </label>
      <label class="field">
        <span>السبب / ملاحظة</span>
        <input class="input" id="stock-reason" type="text" placeholder="${mode === 'add' ? 'مثال: شراء من المورد' : 'مثال: تالف أو مرتجع'}" autocomplete="off">
      </label>
      <div class="payment-remaining is-paid" id="stock-preview">
        <span>الكمية بعد التعديل</span>
        <strong>${formatQty(product.quantity)} ${escapeHtml(product.unit)}</strong>
      </div>
      <div class="form-error" id="stock-error" hidden></div>
    </div>`;

  const modal = openModal({
    title: 'تعديل المخزون',
    subtitle: 'كل حركة تُسجّل في سجل المخزون',
    content,
    size: 'sm',
    footer: `
      <button type="button" class="btn btn-ghost" data-cancel>إلغاء</button>
      <button type="button" class="btn btn-primary" id="save-stock-btn">${icon('check', 17)} حفظ الحركة</button>`,
    onMount({ body, footer, close }) {
      const qtyInput = body.querySelector('#stock-qty');
      const reasonInput = body.querySelector('#stock-reason');
      const preview = body.querySelector('#stock-preview strong');
      const errorEl = body.querySelector('#stock-error');
      const modeButtons = body.querySelectorAll('[data-mode]');
      const saveBtn = footer.querySelector('#save-stock-btn');

      function updatePreview() {
        const qty = parseNumber(qtyInput.value, 0);
        const next = mode === 'add' ? product.quantity + qty : product.quantity - qty;
        preview.textContent = `${formatQty(Math.max(0, next))} ${product.unit}`;
        preview.style.color = next < 0 ? 'var(--danger)' : '';
        reasonInput.placeholder = mode === 'add' ? 'مثال: شراء من المورد' : 'مثال: تالف أو مرتجع';
      }

      modeButtons.forEach((button) => {
        button.addEventListener('click', () => {
          mode = button.dataset.mode;
          modeButtons.forEach((item) => item.classList.toggle('is-active', item === button));
          updatePreview();
        });
      });
      qtyInput.addEventListener('input', updatePreview);
      footer.querySelector('[data-cancel]').addEventListener('click', close);

      saveBtn.addEventListener('click', async () => {
        errorEl.hidden = true;
        const qty = parseNumber(qtyInput.value, 0);
        if (qty <= 0) {
          errorEl.textContent = 'أدخل كمية أكبر من صفر';
          errorEl.hidden = false;
          return;
        }
        const delta = mode === 'add' ? qty : -qty;
        setButtonLoading(saveBtn, true, 'جارٍ الحفظ...');
        try {
          await adjustStock({
            productId: product.id,
            delta,
            reason: reasonInput.value,
            type: 'adjustment',
          });
          toast('تم تحديث المخزون');
          close();
          onSaved?.();
        } catch (error) {
          errorEl.textContent = error.message || 'تعذر تعديل المخزون';
          errorEl.hidden = false;
          setButtonLoading(saveBtn, false);
        }
      });
    },
  });
}
