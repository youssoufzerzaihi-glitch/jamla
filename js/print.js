// طباعة الفواتير — A4 وحراري 58/80mm
import { escapeHtml, formatDate, formatMoney, formatQty, icon, openModal, closeModal } from './utils.js';

const FONT_URL = new URL('../assets/fonts/cairo-arabic.woff2', import.meta.url).href;
const LATIN_FONT_URL = new URL('../assets/fonts/cairo-latin.woff2', import.meta.url).href;

function receiptRows(items, currency) {
  return items
    .map(
      (item, index) => `
        <tr>
          <td class="num">${index + 1}</td>
          <td>
            <strong>${escapeHtml(item.productName)}</strong>
            ${item.unit ? `<span class="unit">${escapeHtml(item.unit)}</span>` : ''}
          </td>
          <td class="num">${formatQty(item.quantity)}</td>
          <td class="num">${formatMoney(item.unitPrice, currency)}</td>
          <td class="num strong">${formatMoney(item.lineTotal, currency)}</td>
        </tr>`,
    )
    .join('');
}

function thermalRows(items, currency) {
  return items
    .map(
      (item) => `
        <div class="t-line">
          <div class="t-name">${escapeHtml(item.productName)}</div>
          <div class="t-details">
            <span>${formatQty(item.quantity)} × ${formatMoney(item.unitPrice, currency)}</span>
            <strong>${formatMoney(item.lineTotal, currency)}</strong>
          </div>
        </div>`,
    )
    .join('');
}

function baseStyles(format) {
  const isA4 = format === 'a4';
  const width = format === '58' ? '58mm' : '80mm';
  const margin = format === '58' ? '3mm' : '4mm';
  return `
    @font-face {
      font-family: 'Cairo';
      src: url('${FONT_URL}') format('woff2');
      font-weight: 400 800;
      font-display: swap;
      unicode-range: U+0600-06FF, U+0750-077F, U+0870-0891, U+0897-08E1, U+08E3-08FF, U+200C-200E, U+2010-2011, U+204F, U+2E41, U+FB50-FDFF, U+FE70-FE74, U+FE76-FEFC;
    }
    @font-face {
      font-family: 'Cairo';
      src: url('${LATIN_FONT_URL}') format('woff2');
      font-weight: 400 800;
      font-display: swap;
      unicode-range: U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD;
    }
    * { box-sizing: border-box; }
    html, body { margin: 0; padding: 0; background: #fff; color: #171321; }
    body { font-family: 'Cairo', 'Segoe UI', Tahoma, sans-serif; direction: rtl; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    @page { size: ${isA4 ? 'A4 portrait' : `${width} auto`}; margin: ${isA4 ? '12mm' : margin}; }
    .sheet { width: ${isA4 ? '100%' : width}; margin: 0 auto; }
    .num { direction: ltr; text-align: center; white-space: nowrap; }
    .strong { font-weight: 800; }
  `;
}

function a4Html({ sale, items, settings, currency }) {
  const brandInitial = (settings.storeName || 'ج').trim().charAt(0) || 'ج';
  return `
    <div class="sheet a4">
      <header class="head">
        <div class="brand">
          <div class="logo">${escapeHtml(brandInitial)}</div>
          <div>
            <h1>${escapeHtml(settings.storeName || 'محل جملة')}</h1>
            <p>${settings.storeAddress ? escapeHtml(settings.storeAddress) : 'بيع بالجملة والتجزئة'}</p>
            ${settings.storePhone ? `<p>الهاتف: <span dir="ltr">${escapeHtml(settings.storePhone)}</span></p>` : ''}
          </div>
        </div>
        <div class="invoice-title">
          <span>فاتورة بيع</span>
          <strong>#${escapeHtml(sale.invoiceNo)}</strong>
        </div>
      </header>
      <div class="divider"></div>
      <section class="meta">
        <div><span>التاريخ</span><strong>${escapeHtml(formatDate(sale.createdAt, true))}</strong></div>
        <div><span>الزبون</span><strong>${escapeHtml(sale.customerName || 'زبون نقدي')}</strong></div>
        <div><span>نوع السعر</span><strong>${sale.priceMode === 'retail' ? 'تجزئة' : 'جملة'}</strong></div>
        <div><span>عدد المواد</span><strong>${formatQty(sale.totalQty)}</strong></div>
      </section>
      <table>
        <thead>
          <tr><th class="num">#</th><th>المنتج</th><th class="num">الكمية</th><th class="num">السعر</th><th class="num">المجموع</th></tr>
        </thead>
        <tbody>${receiptRows(items, currency)}</tbody>
      </table>
      <section class="bottom">
        <div class="note">
          ${sale.note ? `<strong>ملاحظة:</strong> ${escapeHtml(sale.note)}` : ''}
          <p class="thanks">${escapeHtml(settings.receiptFooter || 'شكراً لتعاملكم معنا')}</p>
          <p class="small">وثيقة صادرة عن ${escapeHtml(settings.storeName || 'المحل')}</p>
        </div>
        <div class="totals">
          <div><span>المجموع</span><strong>${formatMoney(sale.total, currency)}</strong></div>
          <div><span>المدفوع</span><strong>${formatMoney(sale.paid, currency)}</strong></div>
          <div class="${sale.remaining > 0 ? 'remaining' : ''}"><span>الباقي</span><strong>${formatMoney(sale.remaining, currency)}</strong></div>
        </div>
      </section>
    </div>`;
}

function thermalHtml({ sale, items, settings, currency, format }) {
  const brandInitial = (settings.storeName || 'ج').trim().charAt(0) || 'ج';
  return `
    <div class="sheet thermal thermal-${format}">
      <div class="t-head">
        <div class="t-brand">${escapeHtml(brandInitial)}</div>
        <h1>${escapeHtml(settings.storeName || 'محل جملة')}</h1>
        ${settings.storeAddress ? `<p>${escapeHtml(settings.storeAddress)}</p>` : ''}
        ${settings.storePhone ? `<p dir="ltr">${escapeHtml(settings.storePhone)}</p>` : ''}
      </div>
      <div class="t-sep"></div>
      <div class="t-title">وصل بيع <strong>#${escapeHtml(sale.invoiceNo)}</strong></div>
      <div class="t-meta">
        <div><span>التاريخ</span><span>${escapeHtml(formatDate(sale.createdAt, true))}</span></div>
        <div><span>الزبون</span><span>${escapeHtml(sale.customerName || 'زبون نقدي')}</span></div>
      </div>
      <div class="t-sep"></div>
      <div class="t-items">${thermalRows(items, currency)}</div>
      <div class="t-sep"></div>
      <div class="t-totals">
        <div><span>المجموع</span><strong>${formatMoney(sale.total, currency)}</strong></div>
        <div><span>المدفوع</span><strong>${formatMoney(sale.paid, currency)}</strong></div>
        <div class="${sale.remaining > 0 ? 'remaining' : ''}"><span>الباقي</span><strong>${formatMoney(sale.remaining, currency)}</strong></div>
      </div>
      ${sale.note ? `<div class="t-note">ملاحظة: ${escapeHtml(sale.note)}</div>` : ''}
      <div class="t-sep"></div>
      <div class="t-foot">
        <p>${escapeHtml(settings.receiptFooter || 'شكراً لتعاملكم معنا')}</p>
        <p class="t-small">${escapeHtml(settings.storeName || 'جملة')}</p>
      </div>
    </div>`;
}

function buildDocument({ sale, items, settings, format }) {
  const currency = settings.currency || 'دج';
  const isA4 = format === 'a4';
  const content = isA4 ? a4Html({ sale, items, settings, currency }) : thermalHtml({ sale, items, settings, currency, format });
  const extra = isA4
    ? `
      .head { display: flex; justify-content: space-between; align-items: flex-start; gap: 24px; }
      .brand { display: flex; gap: 14px; align-items: center; }
      .logo { width: 64px; height: 64px; border-radius: 18px; background: linear-gradient(135deg, #7c3aed, #5b21b6); color: #fff; display: grid; place-items: center; font-weight: 800; font-size: 21px; letter-spacing: -1px; }
      h1 { margin: 0; font-size: 22px; }
      .brand p { margin: 2px 0 0; font-size: 12px; color: #6d657a; }
      .invoice-title { text-align: left; display: flex; flex-direction: column; gap: 2px; }
      .invoice-title span { font-size: 12px; color: #7c3aed; font-weight: 700; letter-spacing: .5px; }
      .invoice-title strong { font-size: 30px; color: #171321; }
      .divider { height: 1px; background: #e7e2ef; margin: 18px 0; }
      .meta { display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px; margin-bottom: 18px; }
      .meta div { background: #f7f4fb; border-radius: 10px; padding: 10px 12px; display: flex; flex-direction: column; gap: 3px; }
      .meta span { font-size: 10px; color: #7d758d; font-weight: 600; }
      .meta strong { font-size: 12px; }
      table { width: 100%; border-collapse: collapse; margin-top: 8px; }
      thead th { background: #f1ecf9; color: #4c1d95; font-size: 11px; padding: 9px 8px; text-align: right; }
      thead th:first-child { border-radius: 0 8px 8px 0; }
      thead th:last-child { border-radius: 8px 0 0 8px; }
      tbody td { padding: 10px 8px; border-bottom: 1px solid #eeeaf4; font-size: 12px; }
      tbody td:nth-child(2) { text-align: right; }
      .unit { display: inline-block; font-size: 9px; color: #8b829a; background: #f3eff9; padding: 1px 6px; border-radius: 20px; margin-inline-start: 6px; }
      .bottom { display: flex; justify-content: space-between; gap: 30px; margin-top: 20px; }
      .note { flex: 1; font-size: 11px; color: #6d657a; }
      .thanks { font-weight: 700; color: #7c3aed; margin-top: 8px; }
      .small { font-size: 9px; color: #a29aad; }
      .totals { width: 250px; display: flex; flex-direction: column; gap: 6px; }
      .totals div { display: flex; justify-content: space-between; padding: 7px 10px; background: #faf8fd; border-radius: 8px; font-size: 12px; }
      .totals strong { font-weight: 800; }
      .totals .remaining { background: #fff3e8; color: #c2410c; }
      .totals .remaining strong { font-size: 15px; }
    `
    : `
      .thermal { padding: 1mm 0; font-size: ${format === '58' ? '10px' : '11px'}; line-height: 1.55; }
      .t-head { text-align: center; }
      .t-brand { display: inline-grid; place-items: center; width: ${format === '58' ? '30px' : '36px'}; height: ${format === '58' ? '30px' : '36px'}; border-radius: 9px; background: #7c3aed; color: #fff; font-weight: 800; font-size: ${format === '58' ? '11px' : '13px'}; margin-bottom: 3px; }
      .t-head h1 { margin: 0; font-size: ${format === '58' ? '14px' : '16px'}; }
      .t-head p { margin: 1px 0; font-size: ${format === '58' ? '9px' : '10px'}; color: #555; }
      .t-sep { border-top: 1px dashed #6b6b6b; margin: 5px 0; }
      .t-title { display: flex; justify-content: space-between; font-weight: 700; font-size: ${format === '58' ? '10px' : '11px'}; margin: 4px 0; }
      .t-meta { display: flex; flex-direction: column; gap: 2px; font-size: ${format === '58' ? '9px' : '10px'}; }
      .t-meta div { display: flex; justify-content: space-between; gap: 8px; }
      .t-items { display: flex; flex-direction: column; }
      .t-line { padding: 3px 0; border-bottom: 1px dotted #ddd; }
      .t-line:last-child { border-bottom: 0; }
      .t-name { font-weight: 700; font-size: ${format === '58' ? '10px' : '11px'}; }
      .t-details { display: flex; justify-content: space-between; gap: 8px; font-size: ${format === '58' ? '9px' : '10px'}; color: #333; }
      .t-totals { display: flex; flex-direction: column; gap: 2px; }
      .t-totals div { display: flex; justify-content: space-between; font-size: ${format === '58' ? '10px' : '11px'}; }
      .t-totals div:first-child { font-weight: 700; }
      .t-totals .remaining { margin-top: 3px; padding-top: 3px; border-top: 1px dashed #6b6b6b; color: #000; font-weight: 800; }
      .t-note { margin-top: 4px; font-size: 9px; }
      .t-foot { text-align: center; font-size: ${format === '58' ? '9px' : '10px'}; }
      .t-foot p { margin: 2px 0; }
      .t-small { color: #777; font-size: 8px; }
    `;

  return `<!doctype html>
  <html lang="ar" dir="rtl">
    <head>
      <meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1">
      <title>فاتورة ${escapeHtml(sale.invoiceNo)}</title>
      <style>${baseStyles(format)}${extra}</style>
    </head>
    <body>${content}</body>
  </html>`;
}

export function printSale({ sale, items, settings, format = '80' }) {
  const html = buildDocument({ sale, items, settings, format });
  const iframe = document.createElement('iframe');
  iframe.title = 'طباعة الفاتورة';
  iframe.setAttribute('aria-hidden', 'true');
  iframe.style.cssText = 'position:fixed;right:0;bottom:0;width:1px;height:1px;border:0;opacity:0;pointer-events:none;';
  document.body.appendChild(iframe);

  let removed = false;
  const remove = () => {
    if (removed) return;
    removed = true;
    setTimeout(() => iframe.remove(), 800);
  };

  const doc = iframe.contentDocument;
  doc.open();
  doc.write(html);
  doc.close();

  const trigger = () => {
    setTimeout(() => {
      try {
        iframe.contentWindow.focus();
        iframe.contentWindow.print();
      } catch (error) {
        console.error('Print failed', error);
      }
      setTimeout(remove, 1500);
    }, 180);
  };

  try {
    if (doc.fonts?.ready) {
      doc.fonts.ready.then(trigger).catch(trigger);
    } else {
      setTimeout(trigger, 350);
    }
  } catch {
    setTimeout(trigger, 350);
  }
}

export function openPrintDialog({ sale, items, settings }) {
  const last = localStorage.getItem('jamla:printFormat') || '80';
  const options = [
    { id: '80', title: 'وصل حراري 80mm', text: 'الأنسب لطابعات الكاشير الحرارية', icon: 'printer' },
    { id: '58', title: 'وصل حراري 58mm', text: 'طابعات صغيرة ومحمولة', icon: 'receipt' },
    { id: 'a4', title: 'فاتورة A4', text: 'ورق عادي للزبائن والمحاسبة', icon: 'fileText' },
  ];

  openModal({
    title: 'طباعة الفاتورة',
    subtitle: `فاتورة #${sale.invoiceNo} — اختر مقاس الطباعة`,
    size: 'sm',
    content: `
      <div class="print-options">
        ${options
          .map(
            (option) => `
            <button type="button" class="print-option ${option.id === last ? 'is-selected' : ''}" data-format="${option.id}">
              <span class="print-option-icon">${icon(option.icon, 24)}</span>
              <span class="print-option-text"><strong>${option.title}</strong><small>${option.text}</small></span>
              <span class="print-option-check">${icon('check', 18)}</span>
            </button>`,
          )
          .join('')}
      </div>
      <p class="muted small-note">إن لم تظهر نافذة الطباعة، اسمح للنوافذ المنبثقة أو جرّب متصفح Chrome.</p>`,
    onMount({ modal }) {
      modal.querySelectorAll('[data-format]').forEach((button) => {
        button.addEventListener('click', () => {
          const format = button.dataset.format;
          localStorage.setItem('jamla:printFormat', format);
          closeModal();
          setTimeout(() => printSale({ sale, items, settings, format }), 120);
        });
      });
    },
  });
}
