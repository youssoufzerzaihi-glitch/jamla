// مسح الباركود بالكاميرا (بلا مكتبات خارجية) — جملة
// يعتمد على واجهة المتصفح الأصلية BarcodeDetector + getUserMedia، مع رجوع لصورة/تصوير.

import { icon, openModal } from './utils.js';

const SUPPORTED_FORMATS = [
  'qr_code',
  'ean_13',
  'ean_8',
  'upc_a',
  'upc_e',
  'code_128',
  'code_39',
  'code_93',
  'itf',
  'codabar',
  'data_matrix',
  'pdf417',
  'aztec',
];

export function isBarcodeScannerSupported() {
  return typeof window !== 'undefined' && 'BarcodeDetector' in window;
}

export function isCameraSupported() {
  return Boolean(globalThis.navigator?.mediaDevices?.getUserMedia);
}

export function isSecureContext() {
  return Boolean(globalThis.isSecureContext);
}

function createDetector() {
  const BarcodeDetector = globalThis.BarcodeDetector;
  if (!BarcodeDetector) return null;
  try {
    return new BarcodeDetector({ formats: SUPPORTED_FORMATS });
  } catch {
    try {
      return new BarcodeDetector();
    } catch {
      return null;
    }
  }
}

// يفتح نافذة كاميرا، يرجع نص الباركود (rawValue) أو null عند الإلغاء.
export async function openBarcodeScanner({ title = 'مسح الباركود بالكاميرا' } = {}) {
  return new Promise((resolve) => {
    let settled = false;
    let stream = null;
    let frame = null;
    let detector = null;
    let scanning = false;

    const supported = isBarcodeScannerSupported();
    const camera = isCameraSupported();

    const content = `
      <div class="scanner" id="scanner-root">
        <p class="scanner-status" id="scanner-status" role="status">${supported ? 'جارٍ تشغيل الكاميرا...' : 'متصفحك ما يدعم تمييز الباركود آلياً.'}</p>
        <div class="scanner-video-wrap" id="scanner-video-wrap" ${supported ? '' : 'hidden'}>
          <video id="scanner-video" autoplay playsinline muted></video>
          <span class="scanner-frame" aria-hidden="true"></span>
        </div>
        <div class="scanner-fallback" id="scanner-fallback" hidden>
          <p class="muted">يمكنك التقاط صورة واضحة للباركود أو اختيارها من الجهاز.</p>
          <label class="btn btn-outline btn-block">
            ${icon('camera', 17)} تصوير / اختيار صورة
            <input type="file" id="scanner-file" accept="image/*" capture="environment" hidden>
          </label>
        </div>
        <p class="field-hint">لو الكاميرا ما تخدمش، استعمل قارئ باركود USB أو اكتب الرقم يدوياً.</p>
      </div>`;

    function cleanup() {
      scanning = false;
      if (frame) cancelAnimationFrame(frame);
      frame = null;
      if (stream) {
        for (const track of stream.getTracks()) track.stop();
        stream = null;
      }
    }

    function handle(rawValue, close) {
      const code = String(rawValue || '').trim();
      if (settled || !code) return;
      settled = true;
      cleanup();
      close();
      resolve(code);
    }

    const api = openModal({
      title,
      content,
      size: 'md',
      className: 'scanner-modal',
      closable: true,
      onMount({ body, close }) {
        const video = body.querySelector('#scanner-video');
        const status = body.querySelector('#scanner-status');
        const wrap = body.querySelector('#scanner-video-wrap');
        const fallback = body.querySelector('#scanner-fallback');
        const fileInput = body.querySelector('#scanner-file');

        detector = createDetector();

        if (!supported || !detector) {
          status.textContent = 'متصفحك ما يدعم تمييز الباركود آلياً.';
          wrap.hidden = true;
          fallback.hidden = false;
        } else if (!camera) {
          status.textContent = 'الكاميرا غير متاحة. جرّب تصوير صورة.';
          wrap.hidden = true;
          fallback.hidden = false;
        } else {
          startCamera(video, status, wrap, fallback, close);
        }

        fileInput.addEventListener('change', async () => {
          const file = fileInput.files?.[0];
          fileInput.value = '';
          if (!file) return;
          if (!detector) { status.textContent = 'متصفحك ما يدعم تمييز الباركود آلياً.'; return; }
          status.textContent = 'جارٍ قراءة الصورة...';
          try {
            const image = await createImageBitmap(file);
            const codes = await detector.detect(image);
            image.close?.();
            if (codes.length) {
              handle(codes[0].rawValue, close);
            } else {
              status.textContent = 'ما لقيناش باركود في الصورة. صوّر أوضح أو اقترب.';
            }
          } catch {
            status.textContent = 'تعذر قراءة الصورة. جرّب صورة أوضح.';
          }
        });

        async function startCamera(video, status, wrap, fallback, close) {
          try {
            if (!globalThis.isSecureContext && location.hostname !== 'localhost' && location.hostname !== '127.0.0.1') {
              status.textContent = 'مسح الكاميرا يحتاج اتصال HTTPS.';
              wrap.hidden = true;
              fallback.hidden = false;
              return;
            }
            stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
            video.srcObject = stream;
            await video.play().catch(() => {});
            status.textContent = 'وجّه الكاميرا للباركود.';
            scanning = true;
            fallback.hidden = false;

            const tick = async () => {
              if (!scanning) return;
              try {
                if (video.readyState >= 2) {
                  const codes = await detector.detect(video);
                  if (codes.length) { handle(codes[0].rawValue, close); return; }
                }
              } catch {
                // تجاهل إطار مشوه وانتظر التالي
              }
              frame = requestAnimationFrame(tick);
            };
            frame = requestAnimationFrame(tick);
          } catch {
            status.textContent = 'تعذر فتح الكاميرا. تحقق من الإذن أو جرّب تصوير صورة.';
            wrap.hidden = true;
            fallback.hidden = false;
          }
        }
      },
      onClose() {
        cleanup();
        if (!settled) { settled = true; resolve(null); }
      },
    });

    if (!api) { settled = true; resolve(null); }
  });
}
