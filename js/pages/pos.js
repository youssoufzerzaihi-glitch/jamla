import {
  closeModal,
  debounce,
  emptyState,
  escapeHtml,
  formatMoney,
  formatQty,
  icon,
  initials,
  openModal,
  parseNumber,
  roundMoney,
  roundQty,
  setButtonLoading,
  toast,
} from '../utils.js';
import {
  completeSale,
  findProductByBarcode,
  getCustomer,
  getProduct,
  listCustomers,
  listProducts,
} from '../db.js';
import { openCustomerForm } from './customers.js';
import { openPrintDialog } from '../print.js';
import { isBarcodeScannerSupported, openBarcodeScanner } from '../scanner.js';

const POS_STORAGE_KEY = 'jamla:pos-state';
const PAGE_SIZE = 50;

const posState = restoreState();

function restoreState() {
  const fallback = { cart: new Map(), customer: null, priceMode: 'wholesale' };
  try {
    const raw = sessionStorage.getItem(POS_STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    const cart = new Map();
    if (Array.isArray(parsed.cart)) {
      for (const item of parsed.cart) {
        if (!item?.id || !(Number(item.qty) > 0)) continue;
        cart.set(item.id, {
          id: item.id,
          name: String(item.name || ''),
          unit: String(item.unit || 'قطعة'),
          barcode: item.barcode || '',
          wholesalePrice: Number(item.wholesalePrice) || 0,
          retailPrice: Number(item.retailPrice) || 0,
          stock: Number(item.stock) || 0,
          minQuantity: Number(item.minQuantity) || 0,
          qty: roundQty(Number(item.qty) || 0),
        });
      }
    }
    return {
      cart,
      customer: parsed.customer?.id ? parsed.customer : null,
      priceMode: parsed.priceMode === 'retail' ? 'retail' : 'wholesale',
    };
  } catch {
    return fallback;
  }
}

function persistState() {
  try {
    sessionStorage.setItem(
      POS_STORAGE_KEY,
      JSON.stringify({
        cart: Array.from(posState.cart.values()),
        customer: posState.customer,
        priceMode: posState.priceMode,
      }),
    );
  } catch {
    // التخزين المؤقت غير متاح
  }
}

function priceFor(item, mode = posState.priceMode) {
  if (mode === 'retail') return Number(item.retailPrice) || Number(item.wholesalePrice) || 0;
  return Number(item.wholesalePrice) || Number(item.retailPrice) || 0;
}

function cartTotal() {
  return roundMoney(
    Array.from(posState.cart.values()).reduce((sum, item) => sum + priceFor(item) * item.qty, 0),
  );
}

function cartQty() {
  return roundQty(Array.from(posState.cart.values()).reduce((sum, item) => sum + item.qty, 0));
}

export async function render(container, ctx) {
  if (posState.customer?.id) {
    const fresh = await getCustomer(posState.customer.id);
    if (!ctx.isCurrent()) return;
    posState.customer = fresh || null;
    persistState();
  }
  await syncCartWithDB();

  const searchState = {
    query: '',
    items: [],
    hasMore: false,
    offset: 0,
    loading: false,
  };

  container.innerHTML = `
    <div class="page pos-page">
      <div class="pos-layout">
        <section class="pos-catalog">
          <div class="pos-search-row">
            <div class="input-wrap search-big">
              <span class="input-icon">${icon('search', 21)}</span>
              <input class="input" id="pos-search" type="search" placeholder="ابحث بالاسم أو امسح الباركود ثم Enter..." autocomplete="off" aria-label="بحث المنتجات">
            </div>
            <button type="button" class="btn btn-outline pos-scan-btn" id="pos-camera-scan" aria-label="مسح بالكاميرا" title="مسح بالكاميرا">
              ${icon('camera', 18)}<span class="pos-scan-label">كاميرا</span>
            </button>
          </div>
          <div class="pos-scan-hint">${icon('barcode', 14)} قارئ الباركود يخدم مباشرة · امسح الرمز ثم <kbd>Enter</kbd> · أو ${icon('camera', 12)} كاميرا التلفون</div>

          <div class="pos-toolbar">
            <div class="segmented" role="group" aria-label="نوع السعر">
              <button type="button" data-price-mode="wholesale" class="${posState.priceMode === 'wholesale' ? 'is-active' : ''}">أسعار الجملة</button>
              <button type="button" data-price-mode="retail" class="${posState.priceMode === 'retail' ? 'is-active' : ''}">أسعار التجزئة</button>
            </div>
            <span class="pos-count" id="pos-count">—</span>
          </div>

          <div class="product-grid" id="pos-products"></div>
          <div class="load-more-wrap" id="pos-more"></div>
        </section>

        <aside class="cart-panel" id="cart-panel" aria-label="سلة الفاتورة">
          <div class="cart-sheet-handle"></div>
          <div class="cart-head">
            <h3>الفاتورة</h3>
            <span class="cart-count" id="cart-count">0</span>
            <div class="cart-head-actions">
              <button type="button" class="cart-clear" id="cart-clear">مسح</button>
              <button type="button" class="cart-close" id="cart-close" aria-label="إغلاق السلة">${icon('close', 17)}</button>
            </div>
          </div>
          <div class="cart-customer">
            <button type="button" class="customer-button" id="cart-customer-btn">
              <span class="customer-button-icon">${icon('users', 16)}</span>
              <span class="customer-button-text" id="cart-customer-text">
                <strong>زبون نقدي</strong>
                <small>اضغط لاختيار زبون أو تسجيل دين</small>
              </span>
              ${icon('chevronDown', 15)}
            </button>
          </div>
          <div class="cart-lines" id="cart-lines"></div>
          <div class="cart-foot">
            <div class="cart-total-row"><span>عدد القطع</span><strong id="cart-qty">0</strong></div>
            <div class="cart-total-row"><span>نوع السعر</span><strong id="cart-mode-label">جملة</strong></div>
            <div class="cart-grand"><span>المجموع</span><strong id="cart-total">0 دج</strong></div>
            <button type="button" class="cart-checkout" id="cart-checkout" disabled>
              ${icon('checkCircle', 18)} إتمام البيع
            </button>
          </div>
        </aside>
      </div>

      <div class="cart-overlay" id="cart-overlay"></div>

      <button type="button" class="mobile-cart-bar is-empty" id="mobile-cart-bar" aria-label="عرض السلة">
        <span class="mobile-cart-icon">${icon('cart', 19)}<span class="mobile-cart-count" id="mobile-cart-count">0</span></span>
        <span class="mobile-cart-text"><strong id="mobile-cart-title">السلة فارغة</strong><small>اضغط لإضافة منتجات</small></span>
        <span class="mobile-cart-total" id="mobile-cart-total">0 دج</span>
        <span class="mobile-cart-arrow">${icon('chevronDown', 15)}</span>
      </button>
    </div>`;

  const productsEl = container.querySelector('#pos-products');
  const moreEl = container.querySelector('#pos-more');
  const searchInput = container.querySelector('#pos-search');
  const countEl = container.querySelector('#pos-count');
  const cartLines = container.querySelector('#cart-lines');
  const cartPanel = container.querySelector('#cart-panel');
  const cartOverlay = container.querySelector('#cart-overlay');
  const mobileBar = container.querySelector('#mobile-cart-bar');
  const checkoutBtn = container.querySelector('#cart-checkout');

  function setCartOpen(open) {
    cartPanel.classList.toggle('is-open', open);
    cartOverlay.classList.toggle('is-open', open);
    document.body.classList.toggle('cart-open', open);
  }

  function updateMobileBar() {
    const qty = cartQty();
    const total = cartTotal();
    mobileBar.classList.toggle('is-empty', qty <= 0);
    container.querySelector('#mobile-cart-count').textContent = formatQty(qty);
    container.querySelector('#mobile-cart-title').textContent = qty > 0 ? `${formatQty(qty)} قطعة في السلة` : 'السلة فارغة';
    container.querySelector('#mobile-cart-total').textContent = formatMoney(total, ctx.settings.currency);
  }

  function updateCustomerButton() {
    const customer = posState.customer;
    const text = container.querySelector('#cart-customer-text');
    if (customer) {
      text.innerHTML = `<strong>${escapeHtml(customer.name)}</strong><small>${customer.balance > 0 ? `عليه دين ${escapeHtml(formatMoney(customer.balance, ctx.settings.currency))}` : 'زبون بدون دين'}${customer.phone ? ` · ${escapeHtml(customer.phone)}` : ''}</small>`;
    } else {
      text.innerHTML = '<strong>زبون نقدي</strong><small>اضغط لاختيار زبون أو تسجيل دين</small>';
    }
  }

  function renderCart() {
    const items = Array.from(posState.cart.values());
    container.querySelector('#cart-count').textContent = formatQty(cartQty());
    container.querySelector('#cart-qty').textContent = formatQty(cartQty());
    container.querySelector('#cart-mode-label').textContent = posState.priceMode === 'retail' ? 'تجزئة' : 'جملة';
    container.querySelector('#cart-total').textContent = formatMoney(cartTotal(), ctx.settings.currency);
    checkoutBtn.disabled = items.length === 0;
    updateMobileBar();
    updateCustomerButton();

    if (!items.length) {
      cartLines.innerHTML = `
        <div class="cart-empty">
          ${icon('cart', 34)}
          <strong>السلة فارغة</strong>
          <span>اضغط على منتج من القائمة باش يزيد للفاتورة.</span>
        </div>`;
      return;
    }

    cartLines.innerHTML = items
      .map(
        (item) => `
        <div class="cart-line" data-id="${escapeHtml(item.id)}">
          <div class="cart-line-top">
            <span class="cart-line-name">${escapeHtml(item.name)}</span>
            <button type="button" class="cart-line-remove" data-action="remove" aria-label="حذف ${escapeHtml(item.name)} من السلة">${icon('close', 13)}</button>
          </div>
          <div class="cart-line-bottom">
            <div class="qty-control">
              <button type="button" data-action="step" data-step="-1" aria-label="تقليل الكمية">${icon('minus', 13)}</button>
              <input class="cart-qty" data-action="qty" type="number" min="0" step="0.001" value="${item.qty}" inputmode="decimal" aria-label="كمية ${escapeHtml(item.name)}">
              <button type="button" data-action="step" data-step="1" aria-label="زيادة الكمية">${icon('plus', 13)}</button>
            </div>
            <span class="cart-line-total">${escapeHtml(formatMoney(roundMoney(priceFor(item) * item.qty), ctx.settings.currency))}</span>
          </div>
          <div class="cart-line-unit">${formatQty(item.qty)} ${escapeHtml(item.unit)} × ${escapeHtml(formatMoney(priceFor(item), ctx.settings.currency))}</div>
        </div>`,
      )
      .join('');
  }

  function productCard(product) {
    const price = priceFor(product);
    const out = Number(product.quantity) <= 0;
    const low = !out && Number(product.quantity) <= Number(product.minQuantity);
    return `
      <button type="button" class="product-card ${out ? 'is-out' : ''}" data-product-id="${escapeHtml(product.id)}" ${out ? 'disabled' : ''}>
        <span class="product-top">
          <span class="product-unit">${icon('box', 10)} ${escapeHtml(product.unit || 'قطعة')}</span>
          ${out ? '<span class="product-low is-out">نفد</span>' : low ? '<span class="product-low">مخزون قليل</span>' : ''}
        </span>
        <span class="product-name">${escapeHtml(product.name)}</span>
        <span class="product-foot">
          <span class="product-price">${escapeHtml(formatMoney(price, ctx.settings.currency))}</span>
          <span class="product-stock">${formatQty(product.quantity)} ${escapeHtml(product.unit)}</span>
        </span>
        <span class="product-add">${icon('plus', 15)}</span>
      </button>`;
  }

  function renderProducts() {
    if (!searchState.items.length) {
      const filtered = Boolean(searchState.query);
      productsEl.innerHTML = `<div class="pos-empty">${emptyState({
        iconName: filtered ? 'search' : 'box',
        title: filtered ? 'لا يوجد منتج بهذا الاسم' : 'ما زال المحل بلا منتجات',
        text: filtered ? 'جرّب اسم آخر أو امسح الباركود مباشرة.' : 'أضف منتجاتك من صفحة المنتجات باش تبدأ البيع.',
        action: filtered
          ? '<button type="button" class="btn btn-outline" id="pos-clear-search">مسح البحث</button>'
          : '<button type="button" class="btn btn-primary" id="pos-add-product">إضافة منتج</button>',
      })}</div>`;
      productsEl.querySelector('#pos-clear-search')?.addEventListener('click', () => {
        searchInput.value = '';
        searchState.query = '';
        loadProducts(true);
      });
      productsEl.querySelector('#pos-add-product')?.addEventListener('click', () => ctx.navigate('products', { action: 'new' }));
    } else {
      productsEl.innerHTML = searchState.items.map(productCard).join('');
    }
    countEl.textContent = `${formatQty(searchState.items.length)}${searchState.hasMore ? '+' : ''} منتج معروض`;
    moreEl.innerHTML = searchState.hasMore
      ? `<button type="button" class="btn btn-outline btn-sm" id="pos-load-more">${icon('chevronDown', 15)} عرض المزيد</button>`
      : '';
    moreEl.querySelector('#pos-load-more')?.addEventListener('click', () => loadProducts(false));
  }

  async function loadProducts(reset = true) {
    if (searchState.loading) return;
    searchState.loading = true;
    if (reset) {
      searchState.items = [];
      searchState.offset = 0;
      productsEl.innerHTML = Array.from({ length: 8 }, () => '<div class="skeleton" style="height:135px"></div>').join('');
      moreEl.innerHTML = '';
    } else {
      const button = moreEl.querySelector('#pos-load-more');
      if (button) setButtonLoading(button, true, 'جارٍ التحميل...');
    }
    try {
      const result = await listProducts({
        query: searchState.query,
        offset: reset ? 0 : searchState.offset,
        limit: PAGE_SIZE,
      });
      if (!ctx.isCurrent()) return;
      searchState.items = reset ? result.items : [...searchState.items, ...result.items];
      searchState.offset = searchState.items.length;
      searchState.hasMore = result.hasMore;
      renderProducts();
    } catch (error) {
      if (ctx.isCurrent()) toast(error.message || 'تعذر تحميل المنتجات', 'error');
    } finally {
      searchState.loading = false;
    }
  }

  async function syncCartWithDB() {
    if (!posState.cart.size) return;
    let changed = false;
    for (const [id, item] of Array.from(posState.cart.entries())) {
      const fresh = await getProduct(id);
      if (!fresh) {
        posState.cart.delete(id);
        changed = true;
        continue;
      }
      const next = {
        ...item,
        name: fresh.name,
        unit: fresh.unit,
        barcode: fresh.barcode || '',
        wholesalePrice: fresh.wholesalePrice,
        retailPrice: fresh.retailPrice,
        stock: fresh.quantity,
        minQuantity: fresh.minQuantity,
      };
      if (Number(fresh.quantity) <= 0) {
        posState.cart.delete(id);
        changed = true;
      } else if (next.qty > Number(fresh.quantity)) {
        next.qty = Number(fresh.quantity);
        posState.cart.set(id, next);
        changed = true;
      } else {
        posState.cart.set(id, next);
      }
    }
    if (changed) persistState();
  }

  function addToCart(product) {
    if (Number(product.quantity) <= 0) {
      toast('هذا المنتج نفد من المخزون', 'error');
      return;
    }
    const existing = posState.cart.get(product.id);
    const nextQty = roundQty((existing?.qty || 0) + 1);
    if (nextQty > Number(product.quantity) + 0.0005) {
      toast(`المتوفر من «${product.name}» هو ${formatQty(product.quantity)} ${product.unit} فقط`, 'error');
      return;
    }
    posState.cart.set(product.id, {
      id: product.id,
      name: product.name,
      unit: product.unit || 'قطعة',
      barcode: product.barcode || '',
      wholesalePrice: product.wholesalePrice,
      retailPrice: product.retailPrice,
      stock: product.quantity,
      minQuantity: product.minQuantity,
      qty: nextQty,
    });
    persistState();
    renderCart();
  }

  function updateCartQty(id, value) {
    const item = posState.cart.get(id);
    if (!item) return;
    const qty = roundQty(parseNumber(value, 0));
    if (qty <= 0) {
      posState.cart.delete(id);
      persistState();
      renderCart();
      return;
    }
    if (qty > item.stock + 0.0005) {
      toast(`المتوفر ${formatQty(item.stock)} ${item.unit} فقط`, 'error');
      renderCart();
      return;
    }
    item.qty = qty;
    persistState();
    renderCart();
  }

  async function openCustomerPicker({ onSelected } = {}) {
    let query = '';
    let results = [];
    let loading = false;
    let pickerBody = null;

    async function loadCustomers() {
      loading = true;
      const response = await listCustomers({ query, limit: 25 });
      loading = false;
      results = response.items;
      if (!pickerBody?.isConnected) return;
      renderChoices();
    }

    function renderChoices() {
      const list = pickerBody?.querySelector('#picker-list');
      if (!list) return;
      if (!results.length) {
        list.innerHTML = `
          <div class="mini-empty" style="padding:22px 10px">
            ${query ? 'لا يوجد زبون مطابق. جرّب اسماً آخر.' : 'ما زال ما عندكش زبائن مسجلين.'}
          </div>`;
        return;
      }
      list.innerHTML = results
        .map((customer) => {
          const selected = posState.customer?.id === customer.id;
          return `
            <button type="button" class="customer-choice ${selected ? 'is-selected' : ''}" data-customer-id="${escapeHtml(customer.id)}">
              <span class="customer-choice-avatar">${escapeHtml(initials(customer.name))}</span>
              <span class="customer-choice-main">
                <strong>${escapeHtml(customer.name)}</strong>
                <small>${customer.phone ? `<span class="ltr">${escapeHtml(customer.phone)}</span>` : 'بدون رقم هاتف'}</small>
              </span>
              <span class="customer-choice-balance ${Number(customer.balance) > 0 ? '' : 'is-zero'}">${Number(customer.balance) > 0 ? `دين ${escapeHtml(formatMoney(customer.balance, ctx.settings.currency))}` : 'بلا دين'}</span>
              ${selected ? `<span class="customer-choice-check">${icon('check', 15)}</span>` : ''}
            </button>`;
        })
        .join('');
    }

    const content = `
      <div class="picker-actions">
        <button type="button" class="btn btn-outline" id="picker-cash">${icon('cash', 16)} زبون نقدي</button>
        <button type="button" class="btn btn-soft" id="picker-new">${icon('userPlus', 16)} زبون جديد</button>
      </div>
      <div class="input-wrap customer-picker-search">
        <span class="input-icon">${icon('search', 18)}</span>
        <input class="input" id="picker-search" type="search" placeholder="ابحث بالاسم أو الهاتف..." autocomplete="off" autofocus>
      </div>
      <div class="customer-picker-list" id="picker-list">
        <div class="mini-empty">جارٍ تحميل الزبائن...</div>
      </div>`;

    const modal = openModal({
      title: 'اختيار الزبون',
      subtitle: 'اختر زبوناً لتسجيل الدين أو متابعة رصيده',
      content,
      size: 'md',
      footer: '<button type="button" class="btn btn-ghost" data-cancel>إلغاء</button>',
      onMount({ body, footer, close }) {
        pickerBody = body;
        footer.querySelector('[data-cancel]').addEventListener('click', close);
        body.querySelector('#picker-cash').addEventListener('click', () => {
          posState.customer = null;
          persistState();
          renderCart();
          close();
          onSelected?.(null);
        });
        body.querySelector('#picker-new').addEventListener('click', () => {
          close();
          openCustomerForm(null, ctx, (saved) => {
            posState.customer = saved;
            persistState();
            renderCart();
            onSelected?.(saved);
          });
        });
        body.querySelector('#picker-list').addEventListener('click', (event) => {
          const choice = event.target.closest('[data-customer-id]');
          if (!choice) return;
          const customer = results.find((item) => item.id === choice.dataset.customerId);
          if (!customer) return;
          posState.customer = customer;
          persistState();
          renderCart();
          close();
          onSelected?.(customer);
        });

        const search = body.querySelector('#picker-search');
        const onSearch = debounce(() => {
          query = search.value.trim();
          loadCustomers();
        }, 200);
        search.addEventListener('input', onSearch);
        loadCustomers();
      },
    });
  }

  function openCheckout() {
    if (!posState.cart.size) return;
    const total = cartTotal();
    const customer = posState.customer;
    const content = `
      <div class="payment-summary">
        <div class="payment-summary-row"><span>الزبون</span><strong>${escapeHtml(customer?.name || 'زبون نقدي')}</strong></div>
        <div class="payment-summary-row"><span>نوع السعر</span><strong>${posState.priceMode === 'retail' ? 'تجزئة' : 'جملة'}</strong></div>
        <div class="payment-summary-row"><span>عدد القطع</span><strong>${formatQty(cartQty())}</strong></div>
        <div class="payment-summary-total"><span>المجموع المطلوب</span><strong>${escapeHtml(formatMoney(total, ctx.settings.currency))}</strong></div>
      </div>

      <div class="payment-paid-row">
        <label class="field">
          <span>المبلغ المدفوع</span>
          <input class="input ltr" id="checkout-paid" type="number" min="0" max="${total}" step="0.01" value="${total}" inputmode="decimal" autofocus>
        </label>
      </div>
      <div class="quick-amounts">
        <button type="button" data-paid="${total}">دفع كامل</button>
        <button type="button" data-paid="${roundMoney(total / 2)}">النصف</button>
        <button type="button" data-paid="0">بدون دفع</button>
      </div>
      <div class="payment-remaining is-paid" id="checkout-remaining">
        <span>الباقي</span>
        <strong>${escapeHtml(formatMoney(0, ctx.settings.currency))}</strong>
      </div>
      <div class="payment-customer-note" id="checkout-customer-note">
        ${icon(customer ? 'users' : 'alert', 13)}
        <span>${customer ? `الزبون الحالي: ${escapeHtml(customer.name)}` : 'زبون نقدي — لتسجيل دين يجب اختيار زبون.'}</span>
        <button type="button" class="btn-link" id="checkout-change-customer" style="margin-inline-start:auto">تغيير</button>
      </div>
      <label class="field" style="margin-top:12px">
        <span>ملاحظة على الفاتورة</span>
        <input class="input" id="checkout-note" type="text" placeholder="اختياري" autocomplete="off">
      </label>
      <div class="form-error" id="checkout-error" hidden></div>`;

    const modal = openModal({
      title: 'إتمام البيع',
      subtitle: 'راجع المبلغ ثم أكّد الفاتورة',
      content,
      size: 'sm',
      footer: `
        <button type="button" class="btn btn-ghost" data-cancel>إلغاء</button>
        <button type="button" class="btn btn-accent" id="confirm-sale-btn">${icon('checkCircle', 18)} تسجيل الفاتورة</button>`,
      onMount({ body, footer, close }) {
        const paidInput = body.querySelector('#checkout-paid');
        const remainingEl = body.querySelector('#checkout-remaining');
        const noteInput = body.querySelector('#checkout-note');
        const errorEl = body.querySelector('#checkout-error');
        const confirmBtn = footer.querySelector('#confirm-sale-btn');
        const customerNote = body.querySelector('#checkout-customer-note');
        let submitting = false;

        function remainingValue() {
          const paid = Math.max(0, parseNumber(paidInput.value, 0));
          return { paid, remaining: roundMoney(Math.max(0, total - paid)) };
        }

        function updateRemaining() {
          const { paid, remaining } = remainingValue();
          remainingEl.querySelector('strong').textContent = formatMoney(remaining, ctx.settings.currency);
          remainingEl.classList.toggle('is-debt', remaining > 0);
          remainingEl.classList.toggle('is-paid', remaining <= 0);
          const needsCustomer = remaining > 0.005 && !posState.customer;
          confirmBtn.disabled = needsCustomer || paid > total + 0.001 || submitting;
          customerNote.classList.toggle('is-warning', needsCustomer);
          customerNote.querySelector('span').innerHTML = needsCustomer
            ? 'الباقي سيُسجل كدين — اختر زبوناً أولاً.'
            : posState.customer
              ? `الزبون الحالي: ${escapeHtml(posState.customer.name)}`
              : 'زبون نقدي — الفاتورة مدفوعة بالكامل.';
        }

        paidInput.addEventListener('input', updateRemaining);
        body.querySelectorAll('[data-paid]').forEach((button) => {
          button.addEventListener('click', () => {
            paidInput.value = button.dataset.paid;
            updateRemaining();
          });
        });
        footer.querySelector('[data-cancel]').addEventListener('click', close);
        body.querySelector('#checkout-change-customer').addEventListener('click', () => {
          close();
          openCustomerPicker({
            onSelected: () => {
              openCheckout();
            },
          });
        });

        confirmBtn.addEventListener('click', async () => {
          if (submitting) return;
          errorEl.hidden = true;
          const { paid, remaining } = remainingValue();
          if (paid > total + 0.001) {
            errorEl.textContent = 'المبلغ المدفوع أكبر من مجموع الفاتورة';
            errorEl.hidden = false;
            return;
          }
          if (remaining > 0.005 && !posState.customer) {
            errorEl.textContent = 'اختر زبوناً باش نسجلو الباقي كدين';
            errorEl.hidden = false;
            return;
          }
          submitting = true;
          setButtonLoading(confirmBtn, true, 'جارٍ تسجيل البيع...');
          try {
            const result = await completeSale({
              items: Array.from(posState.cart.values()).map((item) => ({ productId: item.id, quantity: item.qty })),
              customerId: posState.customer?.id || null,
              paid,
              priceMode: posState.priceMode,
              note: noteInput.value,
            });
            posState.cart.clear();
            posState.customer = null;
            persistState();
            close();
            setCartOpen(false);
            renderCart();
            await loadProducts(true);
            showSaleSuccess(result, ctx);
          } catch (error) {
            errorEl.textContent = error.message || 'تعذر تسجيل البيع';
            errorEl.hidden = false;
            submitting = false;
            setButtonLoading(confirmBtn, false);
            updateRemaining();
            if (/الكمية غير كافية|لم يعد موجوداً/.test(error.message || '')) loadProducts(true);
          }
        });

        updateRemaining();
      },
    });
  }

  // أحداث البحث
  const onSearch = debounce(() => {
    if (!ctx.isCurrent()) return;
    searchState.query = searchInput.value.trim();
    loadProducts(true);
  }, 200);
  searchInput.addEventListener('input', onSearch);
  searchInput.addEventListener('keydown', async (event) => {
    if (event.key !== 'Enter') return;
    event.preventDefault();
    const term = searchInput.value.trim();
    if (!term) return;
    try {
      let product = await findProductByBarcode(term);
      if (!product && searchState.items.length) product = searchState.items[0];
      if (!product) {
        toast('ما لقيناش منتج بهذا الباركود أو الاسم', 'error');
        return;
      }
      addToCart(product);
      searchInput.value = '';
      searchState.query = '';
      await loadProducts(true);
    } catch (error) {
      toast(error.message || 'تعذر البحث', 'error');
    }
  });

  // مسح الباركود بكاميرا التلفون (BarcodeDetector أصلي بلا مكتبات خارجية)
  const cameraScanBtn = container.querySelector('#pos-camera-scan');
  cameraScanBtn?.addEventListener('click', async () => {
    if (!isBarcodeScannerSupported()) {
      toast('متصفحك ما يدعم مسح الباركود بالكاميرا. استعمل قارئ باركود أو اكتب الرقم يدوياً.', 'info', 3600);
      return;
    }
    cameraScanBtn.disabled = true;
    try {
      const code = await openBarcodeScanner();
      if (!code) return;
      const product = await findProductByBarcode(code);
      if (!product) {
        toast('ما لقيناش منتج بهذا الباركود', 'error');
        return;
      }
      addToCart(product);
      searchInput.value = '';
      searchState.query = '';
      await loadProducts(true);
      toast(`تمت إضافة «${product.name}»`, 'success', 1600);
    } catch (error) {
      toast(error.message || 'تعذر مسح الباركود', 'error');
    } finally {
      cameraScanBtn.disabled = false;
    }
  });

  productsEl.addEventListener('click', (event) => {
    const card = event.target.closest('[data-product-id]');
    if (!card) return;
    const product = searchState.items.find((item) => item.id === card.dataset.productId);
    if (product) addToCart(product);
  });

  container.querySelectorAll('[data-price-mode]').forEach((button) => {
    button.addEventListener('click', () => {
      if (posState.priceMode === button.dataset.priceMode) return;
      posState.priceMode = button.dataset.priceMode;
      persistState();
      container.querySelectorAll('[data-price-mode]').forEach((item) => item.classList.toggle('is-active', item === button));
      renderProducts();
      renderCart();
    });
  });

  cartLines.addEventListener('click', (event) => {
    const line = event.target.closest('.cart-line');
    if (!line) return;
    const item = posState.cart.get(line.dataset.id);
    if (!item) return;
    const action = event.target.closest('[data-action]')?.dataset.action;
    if (action === 'remove') {
      posState.cart.delete(item.id);
      persistState();
      renderCart();
    }
    if (action === 'step') {
      const step = Number(event.target.closest('[data-step]').dataset.step);
      updateCartQty(item.id, item.qty + step);
    }
  });
  cartLines.addEventListener('change', (event) => {
    const input = event.target.closest('.cart-qty');
    if (!input) return;
    const line = input.closest('.cart-line');
    updateCartQty(line.dataset.id, input.value);
  });

  container.querySelector('#cart-clear').addEventListener('click', () => {
    if (!posState.cart.size) return;
    posState.cart.clear();
    persistState();
    renderCart();
    toast('تم مسح السلة', 'info');
  });
  container.querySelector('#cart-customer-btn').addEventListener('click', () => openCustomerPicker());
  checkoutBtn.addEventListener('click', openCheckout);
  container.querySelector('#cart-close').addEventListener('click', () => setCartOpen(false));
  cartOverlay.addEventListener('click', () => setCartOpen(false));
  mobileBar.addEventListener('click', () => setCartOpen(true));

  document.addEventListener(
    'keydown',
    (event) => {
      if (event.key === 'Escape' && cartPanel.classList.contains('is-open')) setCartOpen(false);
    },
    { once: false },
  );

  renderCart();
  await loadProducts(true);
}

async function showSaleSuccess(result, ctx) {
  const { sale, items, customer } = result;
  const hasDebt = Number(sale.remaining) > 0;
  const content = `
    <div class="sale-success">
      <div class="success-check">${icon('checkCircle', 36)}</div>
      <h3>تم تسجيل الفاتورة بنجاح</h3>
      <p>فاتورة #${escapeHtml(sale.invoiceNo)} · ${escapeHtml(sale.customerName || 'زبون نقدي')}</p>
      <div class="success-total">${escapeHtml(formatMoney(sale.total, ctx.settings.currency))}</div>
      <div class="success-meta">
        <span class="pill pill-success">${icon('cash', 12)} مدفوع ${escapeHtml(formatMoney(sale.paid, ctx.settings.currency))}</span>
        ${hasDebt ? `<span class="pill pill-warning">${icon('wallet', 12)} باقي ${escapeHtml(formatMoney(sale.remaining, ctx.settings.currency))}</span>` : ''}
        <span class="pill pill-neutral">${formatQty(sale.totalQty)} قطعة</span>
      </div>
      ${hasDebt && customer ? `<p class="small-note" style="margin-top:12px">الدين الجديد للزبون <strong>${escapeHtml(customer.name)}</strong>: ${escapeHtml(formatMoney(customer.balance, ctx.settings.currency))}</p>` : ''}
      <div class="success-actions">
        <button type="button" class="btn btn-primary" id="success-print">${icon('printer', 17)} طباعة الوصل</button>
        <button type="button" class="btn btn-outline" id="success-new">${icon('plus', 17)} فاتورة جديدة</button>
      </div>
    </div>`;

  const modal = openModal({
    title: 'تم البيع',
    content,
    size: 'sm',
    onMount({ modal: modalEl, close }) {
      modalEl.querySelector('#success-print').addEventListener('click', () => {
        openPrintDialog({ sale, items, settings: ctx.settings });
      });
      modalEl.querySelector('#success-new').addEventListener('click', () => close());
    },
  });
}
