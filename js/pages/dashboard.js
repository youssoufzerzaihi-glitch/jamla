import {
  emptyState,
  escapeHtml,
  formatDate,
  formatInt,
  formatLongDate,
  formatMoney,
  formatMoneyShort,
  formatTime,
  formatWeekday,
  icon,
  initials,
  timeAgo,
} from '../utils.js';
import { getAppCounts, getDashboardData } from '../db.js';
import { openSaleDetail } from './sales.js';

function percentChange(current, previous) {
  if (!previous) return current > 0 ? { label: 'أول مبيعات اليوم', tone: 'up' } : null;
  const change = ((current - previous) / previous) * 100;
  if (Math.abs(change) < 1) return { label: 'نفس مستوى أمس', tone: 'flat' };
  return {
    label: `${change > 0 ? 'أعلى' : 'أقل'} من أمس بـ ${Math.abs(change).toFixed(0)}%`,
    tone: change > 0 ? 'up' : 'down',
  };
}

export async function render(container, ctx) {
  const { settings } = ctx;
  const [data, counts] = await Promise.all([getDashboardData(), getAppCounts()]);
  if (!ctx.isCurrent()) return;

  const today = data.today;
  const yesterday = data.week[data.week.length - 2] || { salesTotal: 0 };
  const trend = percentChange(today.salesTotal || 0, yesterday.salesTotal || 0);
  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'صباح الخير' : hour < 17 ? 'نهارك سعيد' : 'مساء الخير';
  const displayName = (settings.managerName || '').trim() || settings.storeName || 'صاحب المحل';
  const avgInvoice = today.invoiceCount ? today.salesTotal / today.invoiceCount : 0;
  const weekTotal = data.week.reduce((sum, day) => sum + (day.salesTotal || 0), 0);
  const maxDay = Math.max(...data.week.map((day) => day.salesTotal || 0), 1);

  const backupDate = settings.lastBackupAt ? new Date(settings.lastBackupAt).getTime() : null;
  const backupDue = (counts.sales > 0 || counts.products > 0) && (!backupDate || Date.now() - backupDate > 7 * 24 * 60 * 60 * 1000);
  const backupLabel = backupDate ? formatDate(backupDate, true) : 'لم تُنشأ أي نسخة بعد';

  const chart = data.week
    .map((day, index) => {
      const value = day.salesTotal || 0;
      const height = value > 0 ? Math.max(7, Math.round((value / maxDay) * 100)) : 3;
      const isToday = index === data.week.length - 1;
      const dayLabel = isToday ? 'اليوم' : formatWeekday(`${day.date}T12:00:00`);
      return `
        <div class="chart-col ${isToday ? 'is-today' : ''}" title="${escapeHtml(formatMoney(value, settings.currency))}">
          <span class="chart-value">${escapeHtml(formatMoneyShort(value, settings.currency))}</span>
          <div class="chart-bar-wrap"><span class="chart-bar" style="height:${height}%"></span></div>
          <span class="chart-label">${escapeHtml(dayLabel)}</span>
        </div>`;
    })
    .join('');

  const lowStockList = data.lowStockProducts.length
    ? data.lowStockProducts
        .map(
          (product) => `
          <button type="button" class="low-item low-item-btn" data-go-products>
            <span class="low-avatar">${icon('box', 17)}</span>
            <span class="low-main">
              <strong>${escapeHtml(product.name)}</strong>
              <small>${escapeHtml(product.unit || 'قطعة')} · حد التنبيه ${escapeHtml(String(product.minQuantity))}</small>
            </span>
            <span class="stock-badge ${product.quantity <= 0 ? 'is-out' : ''}">${product.quantity <= 0 ? 'نفد' : `${formatInt(product.quantity)} فقط`}</span>
          </button>`,
        )
        .join('')
    : `<div class="mini-empty">كل المنتجات في مستوى مخزون جيد 👌</div>`;

  const recentList = data.recentSales.length
    ? data.recentSales
        .map(
          (sale) => `
          <button type="button" class="recent-item" data-open-sale="${escapeHtml(sale.id)}">
            <span class="recent-icon">${icon(sale.remaining > 0 ? 'creditCard' : 'receipt', 17)}</span>
            <span class="recent-main">
              <span class="recent-name">فاتورة #${escapeHtml(sale.invoiceNo)} · ${escapeHtml(sale.customerName)}</span>
              <span class="recent-sub">${escapeHtml(formatDate(sale.createdAt, true))} · ${sale.itemCount || 0} مواد</span>
            </span>
            <span class="recent-side">
              <span class="recent-amount">${escapeHtml(formatMoney(sale.total, settings.currency))}</span>
              <span class="recent-time">${sale.remaining > 0 ? `باقي ${escapeHtml(formatMoney(sale.remaining, settings.currency))}` : 'مدفوعة'}</span>
            </span>
          </button>`,
        )
        .join('')
    : `<div class="mini-empty">ما زالت لا توجد فواتير. ابدأ أول عملية بيع من زر «بيع جديد».</div>`;

  const statTrend = trend
    ? `<span class="stat-foot ${trend.tone === 'up' ? 'up' : trend.tone === 'down' ? 'down' : ''}">${icon(trend.tone === 'up' ? 'trend' : 'history', 12)} ${escapeHtml(trend.label)}</span>`
    : `<span class="stat-foot">${icon('calendar', 12)} ${escapeHtml(formatLongDate())}</span>`;

  container.innerHTML = `
    <div class="page dashboard-page">
      ${backupDue ? `
        <div class="backup-notice">
          <span class="backup-notice-icon">${icon('shieldAlert', 20)}</span>
          <div class="backup-notice-text">
            <strong>معطياتك تستحق نسخة احتياطية</strong>
            <span>آخر نسخة: ${escapeHtml(backupLabel)}. خذ نسخة الآن في دقيقة واحدة.</span>
          </div>
          <button type="button" class="btn btn-sm btn-warning-soft" data-go-backup>نسخ الآن</button>
        </div>` : ''}

      <section class="hero">
        <div class="hero-main">
          <span class="hero-kicker">${icon('sparkles', 13)} ${escapeHtml(formatLongDate())}</span>
          <h2>${escapeHtml(greeting)}، <span>${escapeHtml(displayName)}</span></h2>
          <p class="hero-sub">هذا ملخص يومك في ${escapeHtml(settings.storeName || 'محلك')}. كل شيء محفوظ محلياً ويخدم بلا إنترنت.</p>
          <div class="hero-amount-row">
            <span class="hero-amount">${escapeHtml(formatMoney(today.salesTotal || 0, settings.currency))}</span>
            <span class="hero-amount-label">مبيعات اليوم</span>
          </div>
          <div class="hero-actions">
            <button type="button" class="hero-btn" data-nav="pos">${icon('plus', 17)} فاتورة جديدة</button>
            <button type="button" class="hero-btn hero-btn-glass" data-nav="products">${icon('box', 17)} المنتجات</button>
          </div>
        </div>
        <div class="hero-side">
          <div class="hero-date">${icon('calendar', 15)} ${escapeHtml(formatLongDate())}</div>
          <div class="hero-side-stats">
            <div class="hero-mini">
              <span>المدفوع اليوم</span>
              <strong>${escapeHtml(formatMoneyShort(today.cashIn || 0, settings.currency))}</strong>
            </div>
            <div class="hero-mini">
              <span>دين اليوم</span>
              <strong>${escapeHtml(formatMoneyShort(today.creditGiven || 0, settings.currency))}</strong>
            </div>
          </div>
          <button type="button" class="hero-side-link" data-nav="sales">
            <span>${icon('receipt', 15)} ${formatInt(today.invoiceCount || 0)} فاتورة اليوم</span>
            ${icon('arrowLeft', 15)}
          </button>
        </div>
      </section>

      <section class="stat-grid" aria-label="مؤشرات اليوم">
        <div class="stat-card">
          <div class="stat-top"><span class="stat-label">مبيعات اليوم</span><span class="stat-icon accent">${icon('trend', 18)}</span></div>
          <p class="stat-value">${escapeHtml(formatMoney(today.salesTotal || 0, settings.currency))}</p>
          ${statTrend}
        </div>
        <div class="stat-card">
          <div class="stat-top"><span class="stat-label">فواتير اليوم</span><span class="stat-icon">${icon('receipt', 18)}</span></div>
          <p class="stat-value">${formatInt(today.invoiceCount || 0)} <small>فاتورة</small></p>
          <span class="stat-foot">${icon('cash', 12)} متوسط الفاتورة ${escapeHtml(formatMoney(avgInvoice, settings.currency))}</span>
        </div>
        <div class="stat-card">
          <div class="stat-top"><span class="stat-label">ديون الزبائن</span><span class="stat-icon warning">${icon('wallet', 18)}</span></div>
          <p class="stat-value">${escapeHtml(formatMoney(data.totalDebt || 0, settings.currency))}</p>
          <span class="stat-foot">${icon('users', 12)} من أصل ${formatInt(counts.customers)} زبون</span>
        </div>
        <div class="stat-card">
          <div class="stat-top"><span class="stat-label">مخزون منخفض</span><span class="stat-icon ${data.lowStockCount > 0 ? 'warning' : 'success'}">${icon('alert', 18)}</span></div>
          <p class="stat-value">${formatInt(data.lowStockCount || 0)} <small>منتج</small></p>
          <span class="stat-foot">${data.lowStockCount > 0 ? `${icon('box', 12)} تحتاج إعادة تعبئة` : `${icon('packageCheck', 12)} المخزون في حالة جيدة`}</span>
        </div>
      </section>

      <section class="quick-grid" aria-label="إجراءات سريعة">
        <button type="button" class="quick-action" data-nav="pos">
          <span class="icon-box accent">${icon('cart', 19)}</span>
          <span class="quick-action-text"><strong>بيع جديد</strong><small>فاتورة في ثوانٍ</small></span>
        </button>
        <button type="button" class="quick-action" data-go-add-product>
          <span class="icon-box">${icon('plus', 19)}</span>
          <span class="quick-action-text"><strong>إضافة منتج</strong><small>سعر ومخزون</small></span>
        </button>
        <button type="button" class="quick-action" data-go-add-customer>
          <span class="icon-box success">${icon('userPlus', 19)}</span>
          <span class="quick-action-text"><strong>زبون جديد</strong><small>وإدارة الكريدي</small></span>
        </button>
        <button type="button" class="quick-action" data-go-backup>
          <span class="icon-box warning">${icon('download', 19)}</span>
          <span class="quick-action-text"><strong>نسخة احتياطية</strong><small>احفظ معطياتك</small></span>
        </button>
      </section>

      <div class="dashboard-grid">
        <section class="card chart-card">
          <div class="card-header">
            <div>
              <h3 class="card-title">مبيعات آخر 7 أيام</h3>
              <p class="card-subtitle">إجمالي الفترة: ${escapeHtml(formatMoney(weekTotal, settings.currency))}</p>
            </div>
            <button type="button" class="btn btn-sm btn-soft" data-nav="sales">كل الفواتير ${icon('arrowLeft', 14)}</button>
          </div>
          <div class="chart-bars">${chart}</div>
          ${weekTotal === 0 ? `<p class="chart-empty-note">ما زالت البداية — أول فاتورة ستظهر هنا.</p>` : ''}
        </section>

        <section class="card">
          <div class="card-header">
            <div>
              <h3 class="card-title">تنبيه المخزون</h3>
              <p class="card-subtitle">${data.lowStockCount > 0 ? `${formatInt(data.lowStockCount)} منتج يحتاج متابعة` : 'لا توجد تنبيهات'}</p>
            </div>
            <button type="button" class="btn btn-sm btn-ghost" data-nav="products">الكل ${icon('arrowLeft', 14)}</button>
          </div>
          <div class="low-list">${lowStockList}</div>
        </section>
      </div>

      <div class="dashboard-bottom">
        <section class="card">
          <div class="card-header">
            <div>
              <h3 class="card-title">آخر الفواتير</h3>
              <p class="card-subtitle">آخر 5 عمليات بيع</p>
            </div>
            <button type="button" class="btn btn-sm btn-ghost" data-nav="sales">عرض الكل ${icon('arrowLeft', 14)}</button>
          </div>
          <div class="recent-list">${recentList}</div>
        </section>

        <section class="card">
          <div class="card-header">
            <div>
              <h3 class="card-title">نبض المحل</h3>
              <p class="card-subtitle">نظرة سريعة على قاعدة معطياتك</p>
            </div>
            <span class="pill pill-primary">${icon('store', 12)} محلي</span>
          </div>
          <div class="status-list">
            <div class="status-row"><span>${icon('box', 15)} المنتجات</span><strong>${formatInt(counts.products)}</strong></div>
            <div class="status-row"><span>${icon('users', 15)} الزبائن</span><strong>${formatInt(counts.customers)}</strong></div>
            <div class="status-row"><span>${icon('receipt', 15)} الفواتير</span><strong>${formatInt(counts.sales)}</strong></div>
            <div class="status-row"><span>${icon('history', 15)} آخر نسخة احتياطية</span><strong class="${backupDue ? 'is-warning' : ''}">${escapeHtml(backupLabel)}</strong></div>
          </div>
          <button type="button" class="btn btn-outline btn-block" data-go-backup style="margin-top:14px">
            ${icon('download', 17)} حفظ نسخة احتياطية
          </button>
        </section>
      </div>
    </div>`;

  container.querySelectorAll('[data-open-sale]').forEach((button) => {
    button.addEventListener('click', () => openSaleDetail(button.dataset.openSale, ctx));
  });
  container.querySelectorAll('[data-go-products]').forEach((button) => {
    button.addEventListener('click', () => ctx.navigate('products'));
  });
  container.querySelectorAll('[data-go-backup]').forEach((button) => {
    button.addEventListener('click', () => ctx.navigate('settings'));
  });
  container.querySelectorAll('[data-go-add-product]').forEach((button) => {
    button.addEventListener('click', () => ctx.navigate('products', { action: 'new' }));
  });
  container.querySelectorAll('[data-go-add-customer]').forEach((button) => {
    button.addEventListener('click', () => ctx.navigate('customers', { action: 'new' }));
  });
}
