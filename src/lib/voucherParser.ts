import type { VoucherItem } from './shared';

export interface ParsedVoucherResult {
  data: Partial<VoucherItem>;
  detectedFields: string[];
}

const normalizeDigits = (val: string) => val.trim().replace(/\s+/g, ' ');

const toIsoDate = (day: number, month: number, year: number): string => {
  if (month < 1 || month > 12 || day < 1 || day > 31) return '';
  const fullYear = year < 100 ? 2000 + year : year;
  const check = new Date(fullYear, month - 1, day);
  if (isNaN(check.getTime())) return '';
  return `${fullYear}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
};

const monthYearToEndIsoDate = (month: number, year: number): string => {
  if (month < 1 || month > 12) return '';
  const fullYear = year < 100 ? 2000 + year : year;
  // Last day of that month
  const d = new Date(fullYear, month, 0);
  if (isNaN(d.getTime())) return '';
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

export function parseVoucherMessage(rawText: string): ParsedVoucherResult {
  const text = rawText.replace(/\u200f|\u200e|\u202a|\u202c/g, '').trim();
  const data: Partial<VoucherItem> = {};
  const detectedFields: string[] = [];

  if (!text) {
    return { data, detectedFields };
  }

  // 1. Link
  const linkMatch = text.match(/https?:\/\/[^\s,<>"]+/i);
  if (linkMatch) {
    data.link = linkMatch[0].replace(/[.)]+$/, '');
    detectedFields.push('קישור');
  }

  // 2. Balance / Value (e.g. "בשווי 50 ₪", "סך 100 ש"ח", "50 ש״ח")
  const balancePatterns = [
    /(?:בשווי|על\s*סך|בסך|סכום|יתרה|ערך)\s*[:\-]?\s*₪?\s*(\d{1,6}(?:[.,]\d{1,2})?)\s*(?:₪|ש["״']?ח|שקל)?/i,
    /₪\s*(\d{1,6}(?:[.,]\d{1,2})?)/,
    /(\d{1,6}(?:[.,]\d{1,2})?)\s*(?:₪|ש["״']?ח|שקלים)/i,
  ];
  for (const regex of balancePatterns) {
    const match = text.match(regex);
    if (match) {
      const numStr = match[1].replace(',', '.');
      const num = parseFloat(numStr);
      if (!isNaN(num) && num > 0) {
        data.balance = `${Number.isInteger(num) ? num : num} ₪`;
        detectedFields.push('יתרה');
        break;
      }
    }
  }

  // 3. CVV / Verification code (e.g. "קוד אימות: 953", "CVV: 123", "קוד סודי: 1234")
  const cvvMatch = text.match(/(?:קוד\s*אימות|קוד\s*סודי|cvv|pin)\s*[:\-]?\s*(\d{3,6})/i);
  if (cvvMatch) {
    data.cvv = cvvMatch[1].trim();
    detectedFields.push('קוד אימות (CVV)');
  }

  // 4. Card expiry MM/YY or MM/YYYY (e.g. "תוקף: 11/31")
  const cardExpiryMatch = text.match(/(?:^|[\s,])תוקף\s*(?:כרטיס)?\s*[:\-]\s*(\d{1,2})\/(\d{2,4})(?![\/\-.\d])/m);
  if (cardExpiryMatch) {
    const mm = String(parseInt(cardExpiryMatch[1], 10)).padStart(2, '0');
    const yyRaw = cardExpiryMatch[2];
    const yy = yyRaw.length === 4 ? yyRaw.slice(-2) : yyRaw;
    data.cardExpiry = `${mm}/${yy}`;
    detectedFields.push('תוקף כרטיס');
  }

  // 5. Full redemption expiry date (e.g. "תוקף למימוש ההטבה: 29-11-2031.")
  const fullExpiryPatterns = [
    /(?:תוקף\s*למימוש(?:\s*ההטבה)?|למימוש\s*עד|תקף\s*עד|תוקף\s*השובר|בתוקף\s*עד)\s*[:\-]?\s*(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})/i,
    /(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})/,
  ];
  for (const regex of fullExpiryPatterns) {
    const match = text.match(regex);
    if (match) {
      const iso = toIsoDate(parseInt(match[1], 10), parseInt(match[2], 10), parseInt(match[3], 10));
      if (iso) {
        data.expiry = iso;
        detectedFields.push('תוקף למימוש');
        break;
      }
    }
  }
  // Fallback: YYYY-MM-DD
  if (!data.expiry) {
    const isoMatch = text.match(/\b(\d{4})-(\d{1,2})-(\d{1,2})\b/);
    if (isoMatch) {
      const iso = toIsoDate(parseInt(isoMatch[3], 10), parseInt(isoMatch[2], 10), parseInt(isoMatch[1], 10));
      if (iso) {
        data.expiry = iso;
        detectedFields.push('תוקף למימוש');
      }
    }
  }
  // Fallback: derive redemption expiry from cardExpiry MM/YY
  if (!data.expiry && data.cardExpiry) {
    const [mm, yy] = data.cardExpiry.split('/');
    const iso = monthYearToEndIsoDate(parseInt(mm, 10), parseInt(yy, 10));
    if (iso) {
      data.expiry = iso;
      detectedFields.push('תוקף למימוש');
    }
  }

  // 6. Voucher Code(s)
  // First check for multiple comma-separated codes (e.g. "קודים: 510244674, 511934213, 501948548")
  const multiCodeListMatch = text.match(
    /(?:קודים(?:\s*למימוש)?|קוד(?:\s*שובר|\s*קופון|\s*הטבה|\s*למימוש)?|הינו|הינם)\s*[:\-]?\s*([A-Za-z0-9\-]{5,24}(?:\s*[,;]\s*[A-Za-z0-9\-]{5,24})+)/i
  );
  if (multiCodeListMatch) {
    const splitCodes = multiCodeListMatch[1]
      .split(/[,;]+/)
      .map(c => c.trim().replace(/[,.;]+$/, ''))
      .filter(c => c.length >= 5 && c !== data.cvv && !/^\d{1,2}[-/.]\d{1,2}[-/.]\d{2,4}$/.test(c));
    if (splitCodes.length >= 2) {
      data.code = splitCodes.join(', ');
      detectedFields.push(`קודי שובר (${splitCodes.length})`);
    }
  }

  // Fallback: single code (prefer explicit card-like hyphenated code first)
  if (!data.code) {
    const codePatterns = [
      /קוד\s*[:\-]\s*(\d{4}(?:[-\s]\d{4}){2,4})/i,
      /(?:הקוד\s*למימוש[^:\n]{0,80}?הינו|קוד\s*שובר|קוד\s*קופון|קוד\s*הטבה|מספר\s*שובר|קוד\s*למימוש)\s*[:\-]?\s*([A-Za-z0-9][A-Za-z0-9\-]{4,28})/,
      /קוד\s*[:\-]\s*([A-Za-z0-9][A-Za-z0-9\-]{4,28})/i,
      /\b(\d{4}-\d{4}-\d{4}-\d{4})\b/,
      /הינו\s*[:\-]\s*([A-Za-z0-9][A-Za-z0-9\-]{4,28})/,
    ];
    for (const regex of codePatterns) {
      const match = text.match(regex);
      if (match) {
        const candidate = match[1].trim().replace(/[,.;]+$/, '');
        // Avoid matching the CVV or a year/date as the main code
        if (candidate && candidate !== data.cvv && candidate.length >= 5) {
          data.code = candidate;
          detectedFields.push('קוד שובר');
          break;
        }
      }
    }
  }

  // 7. Store / Chain & Name
  let store = '';
  const storePatterns = [
    /לרשת\s+([^\n,:.]+?)(?=\s+(?:הינו|היא|קוד|בתוקף|תוקף|בסניפי|למימוש)|[,.\n:]|$)/i,
    /ב(?:רשת|חנות|סניפי|מסעדת)\s+([^\n,:.]+?)(?=\s+(?:הינו|היא|קוד|בתוקף|תוקף|למימוש)|[,.\n:]|$)/i,
  ];
  for (const regex of storePatterns) {
    const match = text.match(regex);
    if (match) {
      store = normalizeDigits(match[1]);
      break;
    }
  }

  if (store) {
    data.stores = store;
    detectedFields.push('רשת/חנות');
  }

  // Name: prefer clean store/brand name, or extract benefit title
  if (store) {
    const typeMatch = text.match(/(תו\s*קנייה|גיפט\s*קארד|שובר\s*מתנה|כרטיס\s*מתנה|שובר)/i);
    data.name = typeMatch ? `${typeMatch[1]} - ${store}` : store;
    detectedFields.push('שם השובר');
  } else {
    const titleMatch = text.match(/הקוד\s*למימוש\s*ההטבה\s+(.+?)\s+הינו/i);
    if (titleMatch) {
      data.name = normalizeDigits(titleMatch[1]);
      detectedFields.push('שם השובר');
    }
  }

  // 8. Notes (helpful usage instructions like single-purchase rule or POS instructions)
  const noteLines: string[] = [];
  if (/יש\s*לממש\s*את\s*מלוא\s*הסכום\s*ברכישה\s*אחת/.test(text)) {
    noteLines.push('יש לממש את מלוא הסכום ברכישה אחת.');
  }
  if (/מסופון\s*האשראי/.test(text)) {
    noteLines.push('למימוש: הקלדה במסופון האשראי (קוד, תוקף ו-CVV).');
  }
  if (noteLines.length > 0) {
    data.notes = noteLines.join('\n');
    detectedFields.push('הערות');
  }

  return { data, detectedFields };
}
