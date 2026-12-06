// حماية وصول المسؤول (كلمة سر محلية مُجزّأة) — جملة
// ملاحظة: هذه طبقة حماية واجهة على جهاز واحد، وليست تشفيراً لقاعدة البيانات.

const encoder = new TextEncoder();

export const MIN_PASSWORD_LENGTH = 4;

function bytesToHex(buffer) {
  return Array.from(new Uint8Array(buffer))
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');
}

export function randomSalt(length = 16) {
  const bytes = new Uint8Array(length);
  globalThis.crypto.getRandomValues(bytes);
  return bytesToHex(bytes);
}

export async function hashPassword(password, salt) {
  if (!globalThis.crypto?.subtle) {
    throw new Error('المتصفح لا يدعم التشفير الآمن. افتح التطبيق عبر HTTPS أو localhost.');
  }
  const data = encoder.encode(`${salt}\u0000${String(password)}`);
  const digest = await globalThis.crypto.subtle.digest('SHA-256', data);
  return `sha256$${bytesToHex(digest)}`;
}

export async function makeAdminPassword(password) {
  const adminPasswordSalt = randomSalt();
  const adminPasswordHash = await hashPassword(password, adminPasswordSalt);
  return { adminPasswordSalt, adminPasswordHash };
}

export function isAdminConfigured(settings) {
  return Boolean(settings?.adminPasswordHash && settings?.adminPasswordSalt);
}

function timingSafeEqual(a, b) {
  const left = String(a);
  const right = String(b);
  if (left.length !== right.length) return false;
  let diff = 0;
  for (let index = 0; index < left.length; index += 1) {
    diff |= left.charCodeAt(index) ^ right.charCodeAt(index);
  }
  return diff === 0;
}

export async function verifyAdminPassword(password, settings) {
  if (!isAdminConfigured(settings)) return false;
  const candidate = await hashPassword(String(password || ''), settings.adminPasswordSalt);
  return timingSafeEqual(candidate, settings.adminPasswordHash);
}

export function validateNewPassword(password, confirmPassword) {
  const value = String(password || '');
  if (value.length < MIN_PASSWORD_LENGTH) {
    return `كلمة السر لازم تكون ${MIN_PASSWORD_LENGTH} خانات على الأقل.`;
  }
  if (value !== String(confirmPassword || '')) {
    return 'كلمة السر وتأكيدها ما تطابقوش.';
  }
  return null;
}
