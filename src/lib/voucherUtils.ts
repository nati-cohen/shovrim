import { LoanItem, VoucherItem, formatDateForDisplay, parseVoucherCodes } from './shared';

export type VoucherCategoryKey = 'coffee' | 'food' | 'fashion' | 'pharma' | 'entertainment' | 'default';

export interface VoucherCategoryMeta {
  key: VoucherCategoryKey;
  label: string;
  stripClass: string;
  iconBgClass: string;
}

export function getVoucherCategory(item: Pick<VoucherItem, 'name' | 'stores'>): VoucherCategoryMeta {
  const haystack = `${item.name || ''} ${item.stores || ''}`.toLowerCase();

  if (/קפה|אייס|נאמן|מאפה|ארומה|ארקפה|לנדוור|רולדין|מאפיה|בית\s*קפה/.test(haystack)) {
    return {
      key: 'coffee',
      label: 'קפה ומאפה',
      stripClass: 'bg-amber-400 dark:bg-amber-500',
      iconBgClass: 'bg-amber-50 text-amber-600 dark:bg-amber-900/30 dark:text-amber-400',
    };
  }
  if (/גליד|קצפת|פיצה|בורגר|סושי|מסעדה|אוכל|מזון|שוקולד|סופר|שופרסל|רמי\s*לוי|ויקטורי|מכולת|קנייה|וולט|wolt/.test(haystack)) {
    return {
      key: 'food',
      label: 'אוכל וגלידה',
      stripClass: 'bg-orange-400 dark:bg-orange-500',
      iconBgClass: 'bg-orange-50 text-orange-600 dark:bg-orange-900/30 dark:text-orange-400',
    };
  }
  if (/פוקס|קסטרו|זארה|שילב|ביגוד|בגדים|אופנה|נעליים|משביר|עזריאלי|גולף|דלתא|טרמינל|terminal/.test(haystack)) {
    return {
      key: 'fashion',
      label: 'אופנה',
      stripClass: 'bg-pink-400 dark:bg-pink-500',
      iconBgClass: 'bg-pink-50 text-pink-600 dark:bg-pink-900/30 dark:text-pink-400',
    };
  }
  if (/פארם|סופר\s*פארם|קוסמטיקה|בשמים|בריאות|בית\s*מרקחת|be\b/.test(haystack)) {
    return {
      key: 'pharma',
      label: 'פארם',
      stripClass: 'bg-emerald-400 dark:bg-emerald-500',
      iconBgClass: 'bg-emerald-50 text-emerald-600 dark:bg-emerald-900/30 dark:text-emerald-400',
    };
  }
  if (/סרט|סינמה|פלנט|קולנוע|באולינג|ספא|מלון|חופשה|בילוי|הצגה|הופעה|אטרקצי/.test(haystack)) {
    return {
      key: 'entertainment',
      label: 'בילוי',
      stripClass: 'bg-purple-400 dark:bg-purple-500',
      iconBgClass: 'bg-purple-50 text-purple-600 dark:bg-purple-900/30 dark:text-purple-400',
    };
  }
  return {
    key: 'default',
    label: 'כללי',
    stripClass: 'bg-indigo-400 dark:bg-indigo-500',
    iconBgClass: 'bg-indigo-50 text-indigo-600 dark:bg-indigo-900/30 dark:text-indigo-400',
  };
}

export function extractTopStores(vouchers: VoucherItem[], limit = 6): string[] {
  const counts = new Map<string, number>();
  for (const v of vouchers) {
    if (v.status !== 'Active' || !v.stores) continue;
    const parts = v.stores
      .split(/[,;\n]+/)
      .map(s => s.trim())
      .filter(s => s.length >= 2 && s.length <= 28);
    for (const store of parts) {
      counts.set(store, (counts.get(store) || 0) + 1);
    }
  }
  return Array.from(counts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([store]) => store);
}

export function buildVoucherShareText(item: VoucherItem): string {
  const lines: string[] = [`🎟️ *${item.name}*`];
  if (item.balance) lines.push(`יתרה: ${item.balance}`);

  const codes = parseVoucherCodes(item.code);
  const activeCodes = codes.filter(c => !c.used);
  if (activeCodes.length === 1) {
    lines.push(`קוד למימוש: ${activeCodes[0].code}`);
  } else if (activeCodes.length > 1) {
    lines.push(`קודים זמינים (${activeCodes.length}):`);
    activeCodes.forEach((c, i) => lines.push(`${i + 1}. ${c.code}`));
  }

  if (item.cardExpiry) lines.push(`תוקף כרטיס: ${item.cardExpiry}`);
  if (item.cvv) lines.push(`קוד אימות (CVV): ${item.cvv}`);
  if (item.expiry) lines.push(`תוקף למימוש: ${formatDateForDisplay(item.expiry)}`);
  if (item.stores) lines.push(`רשתות: ${item.stores}`);
  if (item.notes) lines.push(`הערות: ${item.notes}`);
  if (item.link) lines.push(`קישור: ${item.link.startsWith('http') ? item.link : `https://${item.link}`}`);

  return lines.join('\n');
}

function triggerDownload(content: string, filename: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function escapeCsvCell(value: unknown): string {
  const str = String(value ?? '');
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function getDateStamp(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function exportBackupJSON(lending: LoanItem[], vouchers: VoucherItem[]) {
  const payload = {
    exportedAt: new Date().toISOString(),
    vouchers,
    lending,
  };
  triggerDownload(
    JSON.stringify(payload, null, 2),
    `vouchers-lending-backup-${getDateStamp()}.json`,
    'application/json;charset=utf-8'
  );
}

export function exportVouchersCSV(vouchers: VoucherItem[]) {
  const headers = ['id', 'name', 'status', 'balance', 'expiry', 'code', 'cvv', 'cardExpiry', 'stores', 'notes', 'link'];
  const rows = vouchers.map(v => headers.map(h => escapeCsvCell((v as any)[h])).join(','));
  const csv = '\uFEFF' + [headers.join(','), ...rows].join('\r\n');
  triggerDownload(csv, `vouchers-${getDateStamp()}.csv`, 'text/csv;charset=utf-8');
}

export function exportLendingCSV(lending: LoanItem[]) {
  const headers = ['id', 'itemName', 'person', 'phone', 'date', 'dueDate', 'status'];
  const rows = lending.map(l => headers.map(h => escapeCsvCell((l as any)[h])).join(','));
  const csv = '\uFEFF' + [headers.join(','), ...rows].join('\r\n');
  triggerDownload(csv, `lending-${getDateStamp()}.csv`, 'text/csv;charset=utf-8');
}
