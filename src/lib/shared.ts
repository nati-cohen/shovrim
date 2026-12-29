export const API_URL = "https://script.google.com/macros/s/AKfycbxfp6UGPuMXxHI5nz8Z65Fpq2n6bIXZU5JQyr3s3G9WJ-kVNbMrFLFGCPCQ4wi9C4l_/exec";

export const AUTH_EXPIRY_KEY = 'auth_expiry';
export const AUTH_TOKEN_KEY = 'auth_token';
export const DATA_CACHE_KEY = 'vouchers_lending_cache_v1';
export const THEME_KEY = 'app_theme_dark';

export type LendingStatus = 'Lent' | 'Returned';
export type VoucherStatus = 'Active' | 'Used';

export interface LoanItem {
  id: string;
  itemName: string;
  person: string;
  phone?: string;
  date: string;
  status: LendingStatus;
  dueDate?: string;
}

export interface VoucherItem {
  id: string;
  name: string;
  expiry: string;
  balance: string;
  link: string;
  status: VoucherStatus;
  code?: string;
  stores?: string;
  cvv?: string;
  cardExpiry?: string;
  notes?: string;
}

export interface AppCache {
  lending: LoanItem[];
  vouchers: VoucherItem[];
  updatedAt: number;
}

export const getAuthToken = (): string => {
  try {
    return localStorage.getItem(AUTH_TOKEN_KEY) || '';
  } catch {
    return '';
  }
};

export const setAuthSession = (token: string, days = 60) => {
  const expiry = Date.now() + days * 24 * 60 * 60 * 1000;
  localStorage.setItem(AUTH_EXPIRY_KEY, expiry.toString());
  if (token) {
    localStorage.setItem(AUTH_TOKEN_KEY, token);
  }
};

export const clearAuthSession = () => {
  localStorage.removeItem(AUTH_EXPIRY_KEY);
  localStorage.removeItem(AUTH_TOKEN_KEY);
};

export const loadCache = (): AppCache | null => {
  try {
    const raw = localStorage.getItem(DATA_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && Array.isArray(parsed.lending) && Array.isArray(parsed.vouchers)) {
      return parsed as AppCache;
    }
    return null;
  } catch {
    return null;
  }
};

export const saveCache = (lending: LoanItem[], vouchers: VoucherItem[]) => {
  try {
    const payload: AppCache = {
      lending,
      vouchers,
      updatedAt: Date.now()
    };
    localStorage.setItem(DATA_CACHE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage quota errors
  }
};

export const apiCall = async (payload: any) => {
  try {
    const needsToken = payload?.action !== 'requestOTP' && payload?.action !== 'verifyOTP';
    const token = needsToken ? getAuthToken() : '';
    const body = needsToken && token ? { ...payload, token } : payload;

    const res = await fetch(API_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'text/plain;charset=utf-8'
      },
      body: JSON.stringify(body)
    });

    const text = await res.text();

    try {
      return JSON.parse(text);
    } catch (e) {
      console.error("Failed to parse JSON response:", text);
      return { success: false, error: 'השרת החזיר תשובה לא תקינה (ייתכן שגיאת הרשאות או חיבור).' };
    }
  } catch (error: any) {
    console.error("Network or fetch error:", error);
    return { success: false, error: 'שגיאת תקשורת מול השרת' };
  }
};

export const parseGoogleDate = (dateString: string | Date | undefined) => {
  if (!dateString) return null;
  if (dateString instanceof Date) {
    return isNaN(dateString.getTime()) ? null : dateString;
  }
  const cleaned = String(dateString).trim().replace(/\s*\(.*\)\s*$/, '');
  if (!cleaned) return null;

  // Handle DD-MM-YYYY / DD/MM/YYYY / DD.MM.YYYY
  const ilMatch = cleaned.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/);
  if (ilMatch) {
    const day = parseInt(ilMatch[1], 10);
    const month = parseInt(ilMatch[2], 10) - 1;
    const year = parseInt(ilMatch[3], 10);
    const d = new Date(year, month, day);
    return isNaN(d.getTime()) ? null : d;
  }

  // Handle YYYY-MM-DD as local date (avoid UTC timezone shift)
  const isoDateMatch = cleaned.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (isoDateMatch) {
    const year = parseInt(isoDateMatch[1], 10);
    const month = parseInt(isoDateMatch[2], 10) - 1;
    const day = parseInt(isoDateMatch[3], 10);
    const d = new Date(year, month, day);
    return isNaN(d.getTime()) ? null : d;
  }

  const d = new Date(cleaned);
  return isNaN(d.getTime()) ? null : d;
};

export const formatDateForDisplay = (dateString: string) => {
  const d = parseGoogleDate(dateString);
  if (!d) return dateString || '';
  const day = String(d.getDate()).padStart(2, '0');
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const year = String(d.getFullYear()).slice(-2);
  return `${day}.${month}.${year}`;
};

export const formatDateForInput = (dateString: string | Date | undefined) => {
  const d = parseGoogleDate(dateString);
  if (!d) return '';
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

export const getTimeAgo = (dateString: string) => {
  const d = parseGoogleDate(dateString);
  if (!d) return null;

  const today = new Date();
  today.setHours(0, 0, 0, 0);
  d.setHours(0, 0, 0, 0);

  const diffTime = today.getTime() - d.getTime();
  const diffDays = Math.round(diffTime / (1000 * 60 * 60 * 24));

  if (diffDays <= 0) return 'היום';
  if (diffDays === 1) return 'אתמול';
  return `לפני ${diffDays} ימים`;
};

export const getDaysToExpiry = (dateString: string) => {
  const d = parseGoogleDate(dateString);
  if (!d) return null;

  const today = new Date();
  today.setHours(0, 0, 0, 0);
  d.setHours(0, 0, 0, 0);

  const diffTime = d.getTime() - today.getTime();
  return Math.round(diffTime / (1000 * 60 * 60 * 24));
};

export const formatPhoneDisplay = (phone: string | undefined): string => {
  if (!phone) return '';
  const trimmed = String(phone).trim();
  const digits = trimmed.replace(/\D/g, '');
  // Recover stripped leading zero for Israeli mobile numbers (e.g. 501234567 -> 0501234567)
  if (/^5\d{8}$/.test(digits)) {
    return `0${digits}`;
  }
  return trimmed;
};

export const formatIsraeliPhoneForWhatsApp = (phone: string): string => {
  let digits = phone.replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('00')) {
    digits = digits.slice(2);
  }
  if (digits.startsWith('0')) {
    return `972${digits.slice(1)}`;
  }
  if (/^5\d{8}$/.test(digits)) {
    return `972${digits}`;
  }
  return digits;
};

export const parseBalanceAmount = (balance: string | undefined): number | null => {
  if (!balance) return null;
  const cleaned = String(balance).replace(/,/g, '');
  const match = cleaned.match(/\d+(?:\.\d{1,2})?/);
  if (!match) return null;
  const num = parseFloat(match[0]);
  return isNaN(num) ? null : num;
};

export const parseCurrencyBalance = (balance: string | undefined): number | null => {
  if (!balance) return null;
  const trimmed = String(balance).trim();
  if (!trimmed) return null;
  const hasCurrency = /₪|ש["״']?ח|שקל/.test(trimmed);
  const isPlainNumber = /^\d{1,6}(?:[.,]\d{1,2})?$/.test(trimmed.replace(/,/g, ''));
  if (!hasCurrency && !isPlainNumber) return null;
  return parseBalanceAmount(trimmed);
};

export const formatBalanceAmount = (amount: number): string => {
  const rounded = Math.round(amount * 100) / 100;
  const numStr = Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(2).replace(/\.?0+$/, '');
  return `${numStr} ₪`;
};

export interface ParsedCodeEntry {
  raw: string;
  code: string;
  used: boolean;
}

export const parseVoucherCodes = (codeField: string | undefined): ParsedCodeEntry[] => {
  if (!codeField) return [];
  return String(codeField)
    .split(/[,;\n]+/)
    .map(part => part.trim())
    .filter(Boolean)
    .map(raw => {
      const usedMatch = raw.match(/^(.*?)\s*[\(\[]\s*נוצל\s*[\)\]]\s*$/);
      if (usedMatch) {
        return {
          raw,
          code: usedMatch[1].trim(),
          used: true,
        };
      }
      return {
        raw,
        code: raw,
        used: false,
      };
    })
    .filter(entry => entry.code.length > 0);
};

export const serializeVoucherCodes = (entries: ParsedCodeEntry[]): string => {
  return entries
    .map(entry => (entry.used ? `${entry.code} (נוצל)` : entry.code))
    .join(', ');
};

export const updateUnitBalance = (balance: string | undefined, activeCount: number): string | null => {
  if (!balance) return null;
  const trimmed = String(balance).trim();
  // Do not alter currency balances
  if (/₪|ש["״']?ח|שקל/.test(trimmed)) return null;
  const match = trimmed.match(/^(\d+)\s+(.+)$/);
  if (!match) return null;
  const unitLabel = match[2].trim();
  return `${activeCount} ${unitLabel}`;
};
