import type { IUserProfile } from '../services/api';

export function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function formatReferenceAnswer(ans: unknown): string {
  if (ans === null || ans === undefined) return '';
  if (typeof ans === 'number' || typeof ans === 'boolean') return String(ans);
  if (typeof ans === 'string') return ans;
  if (Array.isArray(ans)) {
    return ans.map((item) => formatReferenceAnswer(item)).join(', ');
  }
  if (typeof ans === 'object') {
    const obj = ans as Record<string, unknown>;
    if ('min' in obj && 'max' in obj && obj.min !== undefined && obj.max !== undefined) {
      return `${obj.min} to ${obj.max}`;
    }
    if ('value' in obj && obj.value !== undefined) {
      return String(obj.value);
    }
    try {
      return JSON.stringify(obj);
    } catch (_) {
      return String(obj);
    }
  }
  return String(ans);
}

export async function copyTextSafe(text: string): Promise<boolean> {
  try {
    if (navigator?.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch (_) {}

  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch (_) {
    return false;
  }
}

export function formatVisitCount(n: number): string {
  if (n >= 1000) {
    return `${(n / 1000).toFixed(1).replace(/\.0$/, '')}k+`;
  }
  return n.toLocaleString();
}

export function isDemoAccount(user: IUserProfile | null): boolean {
  if (!user) return false;
  return Boolean(
    user.isDemo ||
      (user.googleId && (user.googleId.startsWith('demo-') || user.googleId.startsWith('demo_'))) ||
      user.email === 'student@gateforge.ai'
  );
}

export function isCurrencyPair(inner: string, full: string, endIdx: number): boolean {
  if (!/^\d+(?:\.\d+)?\s+[a-zA-Z]/.test(inner)) return false;
  return /^\d/.test(full.slice(endIdx));
}
