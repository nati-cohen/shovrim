import React, { useMemo, useState } from 'react';
import {
  Plus,
  Edit2,
  X,
  Search,
  CheckCircle,
  Trash2,
  AlertTriangle,
  ExternalLink,
  ChevronDown,
  ChevronUp,
  Copy,
  Check,
  Sparkles,
  MinusCircle,
  RotateCcw,
  Wallet,
  Clock,
  Maximize2,
  Share2,
  Coffee,
  Utensils,
  Shirt,
  HeartPulse,
  Film,
  Ticket,
  ChevronRight,
  ChevronLeft,
  ArrowUpDown,
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import {
  VoucherItem,
  VoucherStatus,
  apiCall,
  formatDateForDisplay,
  formatDateForInput,
  getDaysToExpiry,
  parseBalanceAmount,
  parseCurrencyBalance,
  formatBalanceAmount,
  parseVoucherCodes,
  serializeVoucherCodes,
  updateUnitBalance,
} from '../lib/shared';
import { parseVoucherMessage } from '../lib/voucherParser';
import {
  getVoucherCategory,
  extractTopStores,
  buildVoucherShareText,
  VoucherCategoryKey,
} from '../lib/voucherUtils';

function CategoryIcon({ category, className }: { category: VoucherCategoryKey; className?: string }) {
  switch (category) {
    case 'coffee':
      return <Coffee className={className} />;
    case 'food':
      return <Utensils className={className} />;
    case 'fashion':
      return <Shirt className={className} />;
    case 'pharma':
      return <HeartPulse className={className} />;
    case 'entertainment':
      return <Film className={className} />;
    default:
      return <Ticket className={className} />;
  }
}

interface VouchersProps {
  items: VoucherItem[];
  onItemsChange: (items: VoucherItem[]) => void;
  onUnauthorized: () => void;
}

type ConfirmAction =
  | { type: 'markUsed'; item: VoucherItem }
  | { type: 'markCodeUsed'; item: VoucherItem; codeIndex: number; codeText: string }
  | { type: 'delete'; item: VoucherItem }
  | null;

export default function Vouchers({ items, onItemsChange, onUnauthorized }: VouchersProps) {
  const [filter, setFilter] = useState<'Active' | 'Used' | 'All'>('Active');
  const [sortBy, setSortBy] = useState<'expiry' | 'balance' | 'name'>('expiry');
  const [searchQuery, setSearchQuery] = useState('');

  // Full-screen cashier view state
  const [cashierItem, setCashierItem] = useState<VoucherItem | null>(null);
  const [cashierCodeIndex, setCashierCodeIndex] = useState(0);

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<VoucherItem | null>(null);
  const [formData, setFormData] = useState<Partial<VoucherItem>>({});
  const [isSaving, setIsSaving] = useState(false);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  // Smart paste state
  const [pasteText, setPasteText] = useState('');
  const [showPasteBox, setShowPasteBox] = useState(true);
  const [parsedFields, setParsedFields] = useState<string[]>([]);
  const [parseFeedback, setParseFeedback] = useState<'idle' | 'success' | 'empty'>('idle');

  // Copy feedback
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Confirm dialog state
  const [confirmAction, setConfirmAction] = useState<ConfirmAction>(null);

  // Partial deduction dialog state
  const [deductItem, setDeductItem] = useState<VoucherItem | null>(null);
  const [deductAmount, setDeductAmount] = useState('');

  // Toast feedback
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' } | null>(null);

  const showToast = (message: string, type: 'success' | 'error' = 'success') => {
    setToast({ message, type });
    setTimeout(() => {
      setToast(prev => (prev?.message === message ? null : prev));
    }, 3000);
  };

  const syncToServer = async (action: 'add' | 'edit' | 'delete', payload: VoucherItem) => {
    const previousItems = items;
    setIsSaving(true);

    // Optimistic UI update
    let nextItems: VoucherItem[];
    if (action === 'add') {
      nextItems = [payload, ...items];
    } else if (action === 'delete') {
      nextItems = items.filter(i => i.id !== payload.id);
    } else {
      nextItems = items.map(i => (i.id === payload.id ? payload : i));
    }
    onItemsChange(nextItems);

    try {
      const res = await apiCall({ action: 'syncVoucher', op: action, item: payload });
      if (res.unauthorized) {
        onItemsChange(previousItems);
        onUnauthorized();
        return false;
      }
      if (!res.success) {
        // Rollback on failure
        onItemsChange(previousItems);
        showToast('שגיאה בשמירה: ' + (res.error || 'נסה שוב'), 'error');
        return false;
      }
      if (action === 'add') showToast('השובר נוסף בהצלחה');
      if (action === 'delete') showToast('השובר נמחק');
      if (action === 'edit') showToast('השובר עודכן');
      return true;
    } catch {
      onItemsChange(previousItems);
      showToast('שגיאת תקשורת בעת השמירה', 'error');
      return false;
    } finally {
      setIsSaving(false);
    }
  };

  const handleCopy = async (text: string, key: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      showToast('הועתק ללוח');
      setTimeout(() => {
        setCopiedKey(prev => (prev === key ? null : prev));
      }, 1800);
    } catch {
      showToast('לא ניתן להעתיק אוטומטית', 'error');
    }
  };

  const applyParsedMessage = (textToParse: string) => {
    const { data, detectedFields } = parseVoucherMessage(textToParse);
    if (detectedFields.length === 0) {
      setParsedFields([]);
      setParseFeedback('empty');
      return;
    }
    setFormData(prev => ({
      ...prev,
      ...Object.fromEntries(Object.entries(data).filter(([, v]) => v !== undefined && v !== '')),
      status: prev.status || 'Active',
    }));
    setParsedFields(detectedFields);
    setParseFeedback('success');
  };

  const handleAddNew = () => {
    setEditingItem(null);
    setFormData({
      expiry: formatDateForInput(new Date()),
      status: 'Active',
      balance: '',
      link: '',
      code: '',
      stores: '',
      cvv: '',
      cardExpiry: '',
      notes: '',
    });
    setPasteText('');
    setParsedFields([]);
    setParseFeedback('idle');
    setShowPasteBox(true);
    setIsModalOpen(true);
  };

  const handleEdit = (item: VoucherItem) => {
    setEditingItem(item);
    setFormData({ ...item, expiry: formatDateForInput(item.expiry) });
    setPasteText('');
    setParsedFields([]);
    setParseFeedback('idle');
    setShowPasteBox(false);
    setIsModalOpen(true);
  };

  const submitForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.name?.trim()) return;

    const payload: VoucherItem = {
      id: editingItem?.id || crypto.randomUUID(),
      name: formData.name.trim(),
      expiry: formData.expiry || formatDateForInput(new Date()),
      balance: (formData.balance || '').trim(),
      link: (formData.link || '').trim(),
      status: (formData.status as VoucherStatus) || 'Active',
      code: (formData.code || '').trim(),
      stores: (formData.stores || '').trim(),
      cvv: (formData.cvv || '').trim(),
      cardExpiry: (formData.cardExpiry || '').trim(),
      notes: (formData.notes || '').trim(),
    };

    const ok = await syncToServer(editingItem ? 'edit' : 'add', payload);
    if (ok) {
      setIsModalOpen(false);
      setEditingItem(null);
    }
  };

  const handleToggleStatusClick = (item: VoucherItem) => {
    if (item.status === 'Active') {
      setConfirmAction({ type: 'markUsed', item });
    } else {
      syncToServer('edit', { ...item, status: 'Active' });
    }
  };

  const applyCodeToggle = async (item: VoucherItem, codeIndex: number, used: boolean) => {
    const entries = parseVoucherCodes(item.code);
    if (!entries[codeIndex]) return;
    entries[codeIndex] = { ...entries[codeIndex], used };
    const activeCount = entries.filter(e => !e.used).length;
    const updatedUnitBalance = updateUnitBalance(item.balance, activeCount);
    const updated: VoucherItem = {
      ...item,
      code: serializeVoucherCodes(entries),
      balance: updatedUnitBalance ?? item.balance,
      status: activeCount === 0 ? 'Used' : 'Active',
    };
    await syncToServer('edit', updated);
  };

  const handleConfirmAction = async () => {
    if (!confirmAction) return;
    const current = confirmAction;
    setConfirmAction(null);
    if (current.type === 'markUsed') {
      await syncToServer('edit', { ...current.item, status: 'Used' });
    } else if (current.type === 'markCodeUsed') {
      await applyCodeToggle(current.item, current.codeIndex, true);
      if (cashierItem?.id === current.item.id) {
        setCashierItem(null);
      }
    } else if (current.type === 'delete') {
      await syncToServer('delete', current.item);
    }
  };

  const openCashierView = (item: VoucherItem, startIndex = 0) => {
    setCashierItem(item);
    setCashierCodeIndex(startIndex);
  };

  const shareVoucherToWhatsApp = (item: VoucherItem) => {
    const text = buildVoucherShareText(item);
    window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank');
  };

  const openDeductModal = (item: VoucherItem) => {
    setDeductItem(item);
    setDeductAmount('');
  };

  const handleDeductSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!deductItem) return;
    const currentBalance = parseBalanceAmount(deductItem.balance);
    const amountToDeduct = parseFloat(deductAmount);
    if (currentBalance === null || isNaN(amountToDeduct) || amountToDeduct <= 0) return;

    const remaining = Math.max(0, Math.round((currentBalance - amountToDeduct) * 100) / 100);
    const updated: VoucherItem = {
      ...deductItem,
      balance: formatBalanceAmount(remaining),
      status: remaining === 0 ? 'Used' : deductItem.status,
    };
    setDeductItem(null);
    setDeductAmount('');
    await syncToServer('edit', updated);
  };

  const stats = useMemo(() => {
    const active = items.filter(i => i.status === 'Active');
    const used = items.filter(i => i.status === 'Used');
    const totalBalance = active.reduce((sum, item) => {
      const amount = parseCurrencyBalance(item.balance);
      return sum + (amount ?? 0);
    }, 0);
    const expiringSoon = active.filter(item => {
      const days = getDaysToExpiry(item.expiry);
      return days !== null && days >= 0 && days <= 60;
    }).length;
    const expired = active.filter(item => {
      const days = getDaysToExpiry(item.expiry);
      return days !== null && days < 0;
    }).length;
    return {
      activeCount: active.length,
      usedCount: used.length,
      allCount: items.length,
      totalBalance,
      expiringSoon,
      expired,
    };
  }, [items]);

  const topStores = useMemo(() => extractTopStores(items, 6), [items]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return items
      .filter(item => {
        const matchesFilter = filter === 'All' ? true : item.status === filter;
        const matchesSearch =
          !q ||
          item.name.toLowerCase().includes(q) ||
          (item.stores && item.stores.toLowerCase().includes(q)) ||
          (item.code && item.code.toLowerCase().includes(q));
        return matchesFilter && matchesSearch;
      })
      .sort((a, b) => {
        // Always put Active vouchers before Used vouchers
        if (a.status !== b.status) {
          return a.status === 'Active' ? -1 : 1;
        }
        if (sortBy === 'balance') {
          const aBal = parseCurrencyBalance(a.balance) ?? -1;
          const bBal = parseCurrencyBalance(b.balance) ?? -1;
          if (aBal !== bBal) return bBal - aBal;
        } else if (sortBy === 'name') {
          return a.name.localeCompare(b.name, 'he');
        }
        const aDays = getDaysToExpiry(a.expiry) ?? 999999;
        const bDays = getDaysToExpiry(b.expiry) ?? 999999;
        return aDays - bDays;
      });
  }, [items, filter, searchQuery, sortBy]);

  const deductCurrentBalance = deductItem ? parseBalanceAmount(deductItem.balance) : null;
  const deductParsed = parseFloat(deductAmount);
  const deductPreviewRemaining =
    deductCurrentBalance !== null && !isNaN(deductParsed) && deductParsed > 0
      ? Math.max(0, Math.round((deductCurrentBalance - deductParsed) * 100) / 100)
      : null;

  return (
    <div>
      {/* Toast Notification */}
      <AnimatePresence>
        {toast && (
          <motion.div
            initial={{ opacity: 0, y: -16 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -16 }}
            className={`fixed top-4 left-1/2 -translate-x-1/2 z-[60] px-4 py-2 rounded-full shadow-lg text-sm font-medium flex items-center gap-2 ${
              toast.type === 'error'
                ? 'bg-rose-600 text-white'
                : 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
            }`}
          >
            {toast.type === 'error' ? <AlertTriangle className="w-4 h-4" /> : <Check className="w-4 h-4" />}
            <span>{toast.message}</span>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Summary Cards */}
      <div className="grid grid-cols-2 gap-3 mb-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-2xl p-3.5 shadow-sm flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-indigo-50 dark:bg-indigo-900/30 text-indigo-600 dark:text-indigo-400 flex items-center justify-center flex-shrink-0">
            <Wallet className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <p className="text-[11px] text-slate-500 dark:text-slate-400 font-medium">יתרה פעילה</p>
            <p className="text-lg font-bold text-slate-900 dark:text-slate-100 truncate">
              {formatBalanceAmount(stats.totalBalance)}
            </p>
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-2xl p-3.5 shadow-sm flex items-center gap-3">
          <div
            className={`w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0 ${
              stats.expired > 0
                ? 'bg-rose-50 dark:bg-rose-900/30 text-rose-600 dark:text-rose-400'
                : stats.expiringSoon > 0
                  ? 'bg-orange-50 dark:bg-orange-900/30 text-orange-600 dark:text-orange-400'
                  : 'bg-emerald-50 dark:bg-emerald-900/30 text-emerald-600 dark:text-emerald-400'
            }`}
          >
            <Clock className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <p className="text-[11px] text-slate-500 dark:text-slate-400 font-medium">תוקף קרוב (60 יום)</p>
            <p className="text-lg font-bold text-slate-900 dark:text-slate-100 truncate">
              {stats.expiringSoon}
              {stats.expired > 0 && (
                <span className="text-xs font-medium text-rose-500 mr-1.5">({stats.expired} פג)</span>
              )}
            </p>
          </div>
        </div>
      </div>

      {/* Sticky Header Container */}
      <div className="sticky top-0 z-20 bg-slate-50/95 dark:bg-slate-950/95 pt-2 pb-2 -mt-1 mb-4 border-b border-slate-200/50 dark:border-slate-800/50 backdrop-blur-md">
        {/* Search Bar */}
        <div className="relative mb-3">
          <div className="absolute inset-y-0 right-0 pr-3 flex items-center pointer-events-none text-slate-400">
            <Search className="w-5 h-5" />
          </div>
          <input
            type="text"
            placeholder="חיפוש שם שובר, חנות או קוד..."
            value={searchQuery}
            onChange={e => setSearchQuery(e.target.value)}
            className="w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl py-2.5 pr-10 pl-10 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/50 shadow-sm transition-all text-sm"
          />
          {searchQuery && (
            <button
              onClick={() => setSearchQuery('')}
              className="absolute inset-y-0 left-0 pl-3 flex items-center text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 transition"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Quick Store Chips */}
        {topStores.length > 0 && (
          <div className="flex items-center gap-1.5 overflow-x-auto pb-2 mb-1 no-scrollbar">
            {topStores.map(store => {
              const isSelected = searchQuery.trim().toLowerCase() === store.toLowerCase();
              return (
                <button
                  key={store}
                  type="button"
                  onClick={() => setSearchQuery(isSelected ? '' : store)}
                  className={`px-2.5 py-1 rounded-full text-[11px] font-medium whitespace-nowrap border transition flex-shrink-0 ${
                    isSelected
                      ? 'bg-indigo-600 text-white border-indigo-600 shadow-sm'
                      : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-indigo-300 dark:hover:border-indigo-700'
                  }`}
                >
                  {store}
                </button>
              );
            })}
          </div>
        )}

        {/* Filter Tabs + Sort */}
        <div className="flex items-center gap-2">
          <div className="flex-1 flex bg-slate-200/50 dark:bg-slate-800/50 p-1 rounded-lg">
            {(
              [
                { key: 'Active', label: `פעיל (${stats.activeCount})` },
                { key: 'Used', label: `נוצל (${stats.usedCount})` },
                { key: 'All', label: `הכל (${stats.allCount})` },
              ] as const
            ).map(tab => (
              <button
                key={tab.key}
                onClick={() => setFilter(tab.key)}
                className={`flex-1 py-1.5 text-xs font-medium rounded-md transition-all duration-200 ${
                  filter === tab.key
                    ? 'bg-white dark:bg-slate-700 shadow text-indigo-600 dark:text-indigo-400'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="relative flex-shrink-0">
            <ArrowUpDown className="w-3.5 h-3.5 text-slate-400 absolute right-2 top-1/2 -translate-y-1/2 pointer-events-none" />
            <select
              value={sortBy}
              onChange={e => setSortBy(e.target.value as 'expiry' | 'balance' | 'name')}
              className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg py-1.5 pr-7 pl-2 text-xs font-medium text-slate-600 dark:text-slate-300 focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
              title="מיון לפי"
            >
              <option value="expiry">תוקף</option>
              <option value="balance">יתרה</option>
              <option value="name">שם</option>
            </select>
          </div>
        </div>
      </div>

      {/* Main List */}
      <div className="grid gap-3">
        <AnimatePresence mode="popLayout">
          {filteredItems.length === 0 ? (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="text-center p-12 border-2 border-dashed border-slate-200 dark:border-slate-800 rounded-2xl text-slate-400"
            >
              לא נמצאו שוברים
            </motion.div>
          ) : (
            filteredItems.map(item => {
              const daysToExpiry = getDaysToExpiry(item.expiry);
              const isUrgent = item.status === 'Active' && daysToExpiry !== null && daysToExpiry <= 14 && daysToExpiry >= 0;
              const isExpiringSoon =
                item.status === 'Active' && daysToExpiry !== null && daysToExpiry <= 60 && daysToExpiry > 14;
              const isExpired = item.status === 'Active' && daysToExpiry !== null && daysToExpiry < 0;
              const isLongExpiry = item.status === 'Active' && daysToExpiry !== null && daysToExpiry > 60;
              const currencyBalance = parseCurrencyBalance(item.balance);
              const codeEntries = parseVoucherCodes(item.code);
              const isMultiCode = codeEntries.length > 1;
              const activeCodeEntries = codeEntries.filter(c => !c.used);
              const firstActiveCode = activeCodeEntries[0]?.code || codeEntries[0]?.code || '';
              const firstActiveIdx = Math.max(
                0,
                codeEntries.findIndex(c => !c.used)
              );
              const category = getVoucherCategory(item);
              const isExpanded = expandedId === item.id;

              return (
                <motion.div
                  key={item.id}
                  layout
                  initial={{ opacity: 0, scale: 0.97 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.95 }}
                  className={`relative overflow-hidden bg-white dark:bg-slate-900 border rounded-xl shadow-sm hover:shadow-md transition-shadow flex flex-col ${
                    isExpired || isUrgent
                      ? 'border-rose-300 dark:border-rose-500/50'
                      : isExpiringSoon
                        ? 'border-orange-300 dark:border-orange-500/50'
                        : 'border-slate-100 dark:border-slate-800'
                  } ${item.status === 'Used' ? 'opacity-70' : ''}`}
                >
                  {/* Subtle Category Side Accent */}
                  <div className={`absolute top-0 right-0 bottom-0 w-1 ${category.stripClass}`} />

                  <div
                    className="flex-1 p-3.5 pr-4 cursor-pointer flex justify-between gap-3"
                    onClick={() => setExpandedId(isExpanded ? null : item.id)}
                  >
                    <div className="flex items-start gap-2.5 flex-1 min-w-0">
                      <div
                        className={`w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0 mt-0.5 ${category.iconBgClass}`}
                        title={category.label}
                      >
                        <CategoryIcon category={category.key} className="w-4 h-4" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5 mb-1">
                          <h3 className="font-semibold text-base text-slate-800 dark:text-slate-100">
                            {item.name}
                          </h3>
                          <span
                            className={`px-2 py-0.5 text-[10px] rounded-md font-medium border ${
                              item.status === 'Used'
                                ? 'border-slate-200 bg-slate-50 text-slate-500 dark:border-slate-700 dark:bg-slate-800/50 dark:text-slate-400'
                                : 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-400'
                            }`}
                          >
                            {item.status === 'Used' ? 'נוצל' : 'פעיל'}
                          </span>
                          {isMultiCode && (
                            <span className="px-2 py-0.5 text-[10px] rounded-md font-medium bg-indigo-50 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300 border border-indigo-200/70 dark:border-indigo-500/30">
                              {activeCodeEntries.length}/{codeEntries.length} זמינים
                            </span>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                          <p className="text-xs text-slate-600 dark:text-slate-300">
                            <span className="text-slate-400 font-medium ml-1">יתרה:</span>
                            <span className="font-semibold">{item.balance || 'לא צוין'}</span>
                          </p>
                          <p className="text-xs text-slate-600 dark:text-slate-300 flex items-center gap-1 flex-wrap">
                            <span className="text-slate-400 font-medium ml-0.5">תוקף:</span>
                            {formatDateForDisplay(item.expiry)}
                            {isExpired && (
                              <span className="text-rose-600 dark:text-rose-400 font-medium flex items-center gap-0.5 bg-rose-50 dark:bg-rose-500/10 px-1.5 py-0.5 rounded text-[10px]">
                                פג תוקף!
                              </span>
                            )}
                            {isUrgent && (
                              <span className="text-rose-600 dark:text-rose-400 font-medium flex items-center gap-0.5 bg-rose-50 dark:bg-rose-500/10 px-1.5 py-0.5 rounded text-[10px]">
                                <AlertTriangle className="w-3 h-3" /> {daysToExpiry === 0 ? 'היום!' : `${daysToExpiry} ימים`}
                              </span>
                            )}
                            {isExpiringSoon && (
                              <span className="text-orange-600 dark:text-orange-400 font-medium flex items-center gap-0.5 bg-orange-50 dark:bg-orange-500/10 px-1.5 py-0.5 rounded text-[10px]">
                                {daysToExpiry} ימים
                              </span>
                            )}
                            {isLongExpiry && (
                              <span className="text-emerald-700 dark:text-emerald-400 font-medium bg-emerald-50 dark:bg-emerald-500/10 px-1.5 py-0.5 rounded text-[10px]">
                                {daysToExpiry! > 365
                                  ? `${Math.floor(daysToExpiry! / 365)}+ שנים`
                                  : `${Math.round(daysToExpiry! / 30)} חוד׳`}
                              </span>
                            )}
                          </p>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 self-center text-slate-400">
                      {firstActiveCode && !isExpanded && (
                        <button
                          onClick={e => {
                            e.stopPropagation();
                            handleCopy(firstActiveCode, `${item.id}-code-quick`);
                          }}
                          className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400 hover:text-indigo-600 dark:hover:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-900/20 transition"
                          title={isMultiCode ? 'העתק את הקוד הפעיל הראשון' : 'העתק קוד'}
                        >
                          {copiedKey === `${item.id}-code-quick` ? (
                            <Check className="w-4 h-4 text-emerald-500" />
                          ) : (
                            <Copy className="w-4 h-4" />
                          )}
                        </button>
                      )}
                      {isExpanded ? <ChevronUp className="w-5 h-5" /> : <ChevronDown className="w-5 h-5" />}
                    </div>
                  </div>

                  <AnimatePresence>
                    {isExpanded && (
                      <motion.div
                        initial={{ opacity: 0, height: 0 }}
                        animate={{ opacity: 1, height: 'auto' }}
                        exit={{ opacity: 0, height: 0 }}
                        className="overflow-hidden"
                      >
                        <div className="p-3.5 pt-2 border-t border-slate-100 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/50 space-y-2.5">
                          {isMultiCode ? (
                            <div className="space-y-1.5">
                              <span className="text-[11px] text-slate-500 font-medium block">
                                קודים ({activeCodeEntries.length} מתוך {codeEntries.length} זמינים):
                              </span>
                              {codeEntries.map((entry, idx) => (
                                <div
                                  key={`${item.id}-c-${idx}`}
                                  className={`flex items-center justify-between gap-2 px-3 py-2 rounded-lg border transition ${
                                    entry.used
                                      ? 'bg-slate-100/70 dark:bg-slate-800/40 border-slate-200/70 dark:border-slate-800 opacity-65'
                                      : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700'
                                  }`}
                                >
                                  <div className="flex items-center gap-2 min-w-0">
                                    <span className="text-[10px] font-medium text-slate-400 w-4 text-center flex-shrink-0">
                                      {idx + 1}.
                                    </span>
                                    <span
                                      className={`font-mono text-sm font-medium select-all break-all ${
                                        entry.used
                                          ? 'line-through text-slate-400 dark:text-slate-500'
                                          : 'text-slate-800 dark:text-slate-100'
                                      }`}
                                      dir="ltr"
                                    >
                                      {entry.code}
                                    </span>
                                    {entry.used && (
                                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300 flex-shrink-0">
                                        נוצל
                                      </span>
                                    )}
                                  </div>
                                  <div className="flex items-center gap-1.5 flex-shrink-0">
                                    {!entry.used && (
                                      <button
                                        onClick={e => {
                                          e.stopPropagation();
                                          handleCopy(entry.code, `${item.id}-code-${idx}`);
                                        }}
                                        className="flex items-center gap-1 px-2 py-1 rounded-md bg-indigo-50 dark:bg-indigo-900/30 text-indigo-600 dark:text-indigo-400 text-[11px] font-medium hover:bg-indigo-100 dark:hover:bg-indigo-900/50 transition"
                                        title="העתק קוד"
                                      >
                                        {copiedKey === `${item.id}-code-${idx}` ? (
                                          <Check className="w-3.5 h-3.5" />
                                        ) : (
                                          <Copy className="w-3.5 h-3.5" />
                                        )}
                                        <span className="hidden sm:inline">
                                          {copiedKey === `${item.id}-code-${idx}` ? 'הועתק' : 'העתק'}
                                        </span>
                                      </button>
                                    )}
                                    <button
                                      onClick={e => {
                                        e.stopPropagation();
                                        if (entry.used) {
                                          applyCodeToggle(item, idx, false);
                                        } else {
                                          setConfirmAction({
                                            type: 'markCodeUsed',
                                            item,
                                            codeIndex: idx,
                                            codeText: entry.code,
                                          });
                                        }
                                      }}
                                      className={`flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium border transition ${
                                        entry.used
                                          ? 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700'
                                          : 'border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-900/20 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/40'
                                      }`}
                                      title={entry.used ? 'החזר קוד לפעיל' : 'סמן קוד זה כנוצל'}
                                    >
                                      {entry.used ? (
                                        <>
                                          <RotateCcw className="w-3 h-3" />
                                          <span className="hidden sm:inline">החזר</span>
                                        </>
                                      ) : (
                                        <>
                                          <CheckCircle className="w-3 h-3" />
                                          <span>נוצל</span>
                                        </>
                                      )}
                                    </button>
                                  </div>
                                </div>
                              ))}
                            </div>
                          ) : item.code ? (
                            <div className="flex items-center justify-between gap-2 bg-white dark:bg-slate-800 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700">
                              <div className="min-w-0">
                                <span className="text-[11px] text-slate-400 block">קוד שובר</span>
                                <span className="font-mono text-sm font-medium text-slate-800 dark:text-slate-100 select-all break-all" dir="ltr">
                                  {codeEntries[0]?.code || item.code}
                                </span>
                              </div>
                              <button
                                onClick={e => {
                                  e.stopPropagation();
                                  handleCopy(codeEntries[0]?.code || item.code!, `${item.id}-code`);
                                }}
                                className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-indigo-50 dark:bg-indigo-900/30 text-indigo-600 dark:text-indigo-400 text-xs font-medium hover:bg-indigo-100 dark:hover:bg-indigo-900/50 transition flex-shrink-0"
                              >
                                {copiedKey === `${item.id}-code` ? (
                                  <>
                                    <Check className="w-3.5 h-3.5" />
                                    הועתק
                                  </>
                                ) : (
                                  <>
                                    <Copy className="w-3.5 h-3.5" />
                                    העתק
                                  </>
                                )}
                              </button>
                            </div>
                          ) : null}

                          {(item.cvv || item.cardExpiry) && (
                            <div className="grid grid-cols-2 gap-2">
                              {item.cardExpiry && (
                                <button
                                  type="button"
                                  onClick={e => {
                                    e.stopPropagation();
                                    handleCopy(item.cardExpiry!, `${item.id}-exp`);
                                  }}
                                  className="text-right bg-white dark:bg-slate-800 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 flex items-center justify-between hover:border-indigo-300 transition"
                                >
                                  <div>
                                    <span className="text-[11px] text-slate-400 block">תוקף כרטיס</span>
                                    <span className="font-mono text-sm font-medium text-slate-800 dark:text-slate-100" dir="ltr">
                                      {item.cardExpiry}
                                    </span>
                                  </div>
                                  {copiedKey === `${item.id}-exp` ? (
                                    <Check className="w-3.5 h-3.5 text-emerald-500" />
                                  ) : (
                                    <Copy className="w-3.5 h-3.5 text-slate-400" />
                                  )}
                                </button>
                              )}
                              {item.cvv && (
                                <button
                                  type="button"
                                  onClick={e => {
                                    e.stopPropagation();
                                    handleCopy(item.cvv!, `${item.id}-cvv`);
                                  }}
                                  className="text-right bg-white dark:bg-slate-800 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 flex items-center justify-between hover:border-indigo-300 transition"
                                >
                                  <div>
                                    <span className="text-[11px] text-slate-400 block">קוד אימות (CVV)</span>
                                    <span className="font-mono text-sm font-medium text-slate-800 dark:text-slate-100" dir="ltr">
                                      {item.cvv}
                                    </span>
                                  </div>
                                  {copiedKey === `${item.id}-cvv` ? (
                                    <Check className="w-3.5 h-3.5 text-emerald-500" />
                                  ) : (
                                    <Copy className="w-3.5 h-3.5 text-slate-400" />
                                  )}
                                </button>
                              )}
                            </div>
                          )}

                          {item.stores && (
                            <div className="text-xs text-slate-600 dark:text-slate-300">
                              <span className="text-slate-500 font-medium block mb-1">רשתות למימוש:</span>
                              <div className="bg-white dark:bg-slate-800 p-2 rounded-lg border border-slate-200 dark:border-slate-700 whitespace-pre-wrap leading-relaxed">
                                {item.stores}
                              </div>
                            </div>
                          )}

                          {item.notes && (
                            <div className="text-xs text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-900/20 border border-amber-200/70 dark:border-amber-700/40 p-2 rounded-lg whitespace-pre-wrap">
                              {item.notes}
                            </div>
                          )}

                          {/* Actions */}
                          <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                            {firstActiveCode && (
                              <button
                                onClick={e => {
                                  e.stopPropagation();
                                  openCashierView(item, firstActiveIdx);
                                }}
                                className="py-1.5 px-3 rounded-lg border border-indigo-200 dark:border-indigo-800 text-indigo-700 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-900/20 hover:bg-indigo-100 dark:hover:bg-indigo-900/40 transition flex items-center gap-1.5 text-xs font-medium"
                              >
                                <Maximize2 className="w-3.5 h-3.5" />
                                הצג לקופאי
                              </button>
                            )}

                            <button
                              onClick={e => {
                                e.stopPropagation();
                                shareVoucherToWhatsApp(item);
                              }}
                              className="py-1.5 px-3 rounded-lg border border-green-200 dark:border-green-800 text-green-700 dark:text-green-300 bg-green-50 dark:bg-green-900/20 hover:bg-green-100 dark:hover:bg-green-900/40 transition flex items-center gap-1.5 text-xs font-medium"
                              title="שתף שובר בוואטסאפ"
                            >
                              <Share2 className="w-3.5 h-3.5" />
                              שתף
                            </button>

                            {item.link && (
                              <a
                                href={item.link.startsWith('http') ? item.link : `https://${item.link}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="py-1.5 px-3 rounded-lg border border-indigo-200 dark:border-indigo-800 text-indigo-600 dark:text-indigo-400 bg-indigo-50 dark:bg-indigo-900/20 hover:bg-indigo-100 dark:hover:bg-indigo-900/40 transition flex items-center gap-1.5 text-xs font-medium"
                                onClick={e => e.stopPropagation()}
                              >
                                <ExternalLink className="w-3.5 h-3.5" />
                                קישור למימוש
                              </a>
                            )}

                            {item.status === 'Active' && currencyBalance !== null && currencyBalance > 0 && (
                              <button
                                onClick={e => {
                                  e.stopPropagation();
                                  openDeductModal(item);
                                }}
                                className="py-1.5 px-3 rounded-lg border border-amber-200 dark:border-amber-800 text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-900/20 hover:bg-amber-100 dark:hover:bg-amber-900/40 transition flex items-center gap-1.5 text-xs font-medium"
                              >
                                <MinusCircle className="w-3.5 h-3.5" />
                                ניצול חלקי
                              </button>
                            )}

                            <button
                              onClick={e => {
                                e.stopPropagation();
                                handleToggleStatusClick(item);
                              }}
                              className={`py-1.5 px-3 rounded-lg border transition flex items-center gap-1.5 text-xs font-medium ${
                                item.status === 'Active'
                                  ? 'border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-900/20 hover:bg-emerald-100 dark:hover:bg-emerald-900/40'
                                  : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700'
                              }`}
                            >
                              {item.status === 'Active' ? (
                                <>
                                  <CheckCircle className="w-3.5 h-3.5" />
                                  סמן כנוצל
                                </>
                              ) : (
                                <>
                                  <RotateCcw className="w-3.5 h-3.5" />
                                  החזר לפעיל
                                </>
                              )}
                            </button>

                            <div className="flex items-center gap-1.5 mr-auto">
                              <button
                                onClick={e => {
                                  e.stopPropagation();
                                  handleEdit(item);
                                }}
                                className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 transition"
                                title="עריכה"
                              >
                                <Edit2 className="w-4 h-4" />
                              </button>
                              <button
                                onClick={e => {
                                  e.stopPropagation();
                                  setConfirmAction({ type: 'delete', item });
                                }}
                                className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-rose-500 dark:text-rose-400 bg-white dark:bg-slate-800 hover:bg-rose-50 dark:hover:bg-rose-900/20 transition"
                                title="מחיקה"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          </div>
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </motion.div>
              );
            })
          )}
        </AnimatePresence>
      </div>

      {/* Floating Action Button */}
      <button
        onClick={handleAddNew}
        className="fixed bottom-24 left-6 md:bottom-28 md:left-10 bg-indigo-600 hover:bg-indigo-700 text-white p-4 rounded-full shadow-xl hover:shadow-2xl hover:-translate-y-1 transition-all z-10"
        title="הוסף שובר"
      >
        <Plus className="w-6 h-6" />
      </button>

      {/* Full-screen Cashier View Modal */}
      <AnimatePresence>
        {cashierItem && (() => {
          const entries = parseVoucherCodes(cashierItem.code);
          const safeIndex = Math.min(Math.max(0, cashierCodeIndex), Math.max(0, entries.length - 1));
          const currentEntry = entries[safeIndex];
          const displayCode = currentEntry?.code || cashierItem.code || '';
          const hasMultiple = entries.length > 1;
          return (
            <div className="fixed inset-0 z-[70] flex items-center justify-center p-4">
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                onClick={() => setCashierItem(null)}
                className="absolute inset-0 bg-slate-950/90 backdrop-blur-md"
              />
              <motion.div
                initial={{ opacity: 0, scale: 0.94, y: 16 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.94, y: 16 }}
                className="relative w-full max-w-md bg-white text-slate-900 rounded-3xl shadow-2xl p-6 sm:p-8 text-center"
              >
                <button
                  onClick={() => setCashierItem(null)}
                  className="absolute top-4 left-4 p-2 rounded-full bg-slate-100 text-slate-500 hover:bg-slate-200 transition"
                  title="סגור"
                >
                  <X className="w-5 h-5" />
                </button>

                <p className="text-xs font-medium text-indigo-600 mb-1">תצוגה לקופאי</p>
                <h2 className="text-xl font-bold text-slate-900 mb-1">{cashierItem.name}</h2>
                {cashierItem.balance && (
                  <p className="text-sm text-slate-500 mb-5">יתרה: {cashierItem.balance}</p>
                )}

                {hasMultiple && (
                  <div className="flex items-center justify-center gap-3 mb-3">
                    <button
                      onClick={() => setCashierCodeIndex(prev => (prev > 0 ? prev - 1 : entries.length - 1))}
                      className="p-1.5 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-700"
                    >
                      <ChevronRight className="w-4 h-4" />
                    </button>
                    <span className="text-xs font-medium text-slate-600">
                      קוד {safeIndex + 1} מתוך {entries.length}
                      {currentEntry?.used ? ' (נוצל)' : ''}
                    </span>
                    <button
                      onClick={() => setCashierCodeIndex(prev => (prev + 1) % entries.length)}
                      className="p-1.5 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-700"
                    >
                      <ChevronLeft className="w-4 h-4" />
                    </button>
                  </div>
                )}

                <div className="bg-slate-100 border-2 border-dashed border-slate-300 rounded-2xl p-5 mb-4">
                  <p
                    className={`font-mono text-2xl sm:text-3xl font-bold tracking-wider break-all select-all ${
                      currentEntry?.used ? 'line-through text-slate-400' : 'text-slate-900'
                    }`}
                    dir="ltr"
                  >
                    {displayCode}
                  </p>
                </div>

                {(cashierItem.cardExpiry || cashierItem.cvv) && (
                  <div className="grid grid-cols-2 gap-3 mb-4">
                    {cashierItem.cardExpiry && (
                      <div className="bg-slate-100 rounded-xl p-3">
                        <span className="text-[11px] text-slate-500 block">תוקף כרטיס</span>
                        <span className="font-mono text-xl font-bold text-slate-900" dir="ltr">
                          {cashierItem.cardExpiry}
                        </span>
                      </div>
                    )}
                    {cashierItem.cvv && (
                      <div className="bg-slate-100 rounded-xl p-3">
                        <span className="text-[11px] text-slate-500 block">CVV / אימות</span>
                        <span className="font-mono text-xl font-bold text-slate-900" dir="ltr">
                          {cashierItem.cvv}
                        </span>
                      </div>
                    )}
                  </div>
                )}

                <p className="text-xs text-slate-500 mb-5">
                  תוקף למימוש: {formatDateForDisplay(cashierItem.expiry)}
                </p>

                <div className="flex gap-2.5">
                  <button
                    onClick={() => handleCopy(displayCode, `cashier-${cashierItem.id}`)}
                    className="flex-1 py-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-medium text-sm flex items-center justify-center gap-2 shadow transition"
                  >
                    {copiedKey === `cashier-${cashierItem.id}` ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                    {copiedKey === `cashier-${cashierItem.id}` ? 'הועתק!' : 'העתק קוד'}
                  </button>
                  {hasMultiple && currentEntry && !currentEntry.used && (
                    <button
                      onClick={() =>
                        setConfirmAction({
                          type: 'markCodeUsed',
                          item: cashierItem,
                          codeIndex: safeIndex,
                          codeText: currentEntry.code,
                        })
                      }
                      className="py-3 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-medium text-sm flex items-center justify-center gap-1.5 shadow transition"
                    >
                      <CheckCircle className="w-4 h-4" />
                      נוצל
                    </button>
                  )}
                </div>
              </motion.div>
            </div>
          );
        })()}
      </AnimatePresence>

      {/* Confirm Modal (Mark as Used / Delete) */}
      <AnimatePresence>
        {confirmAction && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setConfirmAction(null)}
              className="absolute inset-0 bg-slate-900/40 backdrop-blur-sm"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 12 }}
              className="relative w-full max-w-sm bg-white dark:bg-slate-900 rounded-2xl shadow-2xl p-6 border border-slate-100 dark:border-slate-800 text-center"
            >
              <div
                className={`w-12 h-12 rounded-2xl mx-auto mb-3 flex items-center justify-center ${
                  confirmAction.type === 'delete'
                    ? 'bg-rose-100 dark:bg-rose-900/30 text-rose-600 dark:text-rose-400'
                    : 'bg-emerald-100 dark:bg-emerald-900/30 text-emerald-600 dark:text-emerald-400'
                }`}
              >
                {confirmAction.type === 'delete' ? (
                  <Trash2 className="w-6 h-6" />
                ) : (
                  <CheckCircle className="w-6 h-6" />
                )}
              </div>
              <h3 className="text-lg font-bold text-slate-900 dark:text-slate-100 mb-1.5">
                {confirmAction.type === 'delete'
                  ? 'למחוק את השובר?'
                  : confirmAction.type === 'markCodeUsed'
                    ? 'לסמן קוד זה כנוצל?'
                    : 'לסמן את השובר כנוצל?'}
              </h3>
              <p className="text-sm text-slate-500 dark:text-slate-400 mb-5">
                {confirmAction.type === 'markCodeUsed' ? (
                  <>
                    הקוד <strong className="font-mono text-slate-800 dark:text-slate-100" dir="ltr">{confirmAction.codeText}</strong> מתוך{' '}
                    <strong className="text-slate-700 dark:text-slate-200">{confirmAction.item.name}</strong> יסומן כנוצל, ושאר הקודים יישארו פעילים.
                  </>
                ) : (
                  <>
                    <strong className="text-slate-700 dark:text-slate-200">{confirmAction.item.name}</strong>
                    {confirmAction.item.balance ? ` (${confirmAction.item.balance})` : ''}
                    {confirmAction.type === 'delete'
                      ? ' יימחק לצמיתות.'
                      : ' יועבר לרשימת השוברים שנוצלו. (תוכל תמיד להחזיר אותו לפעיל.)'}
                  </>
                )}
              </p>
              <div className="flex gap-2.5">
                <button
                  onClick={() => setConfirmAction(null)}
                  className="flex-1 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-medium text-sm hover:bg-slate-200 dark:hover:bg-slate-700 transition"
                >
                  ביטול
                </button>
                <button
                  onClick={handleConfirmAction}
                  className={`flex-1 py-2.5 rounded-xl text-white font-medium text-sm shadow transition ${
                    confirmAction.type === 'delete'
                      ? 'bg-rose-600 hover:bg-rose-700'
                      : 'bg-emerald-600 hover:bg-emerald-700'
                  }`}
                >
                  {confirmAction.type === 'delete' ? 'כן, מחק' : 'כן, סמן כנוצל'}
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Partial Balance Deduction Modal */}
      <AnimatePresence>
        {deductItem && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setDeductItem(null)}
              className="absolute inset-0 bg-slate-900/40 backdrop-blur-sm"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 12 }}
              className="relative w-full max-w-sm bg-white dark:bg-slate-900 rounded-2xl shadow-2xl p-6 border border-slate-100 dark:border-slate-800"
            >
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-lg font-bold text-slate-900 dark:text-slate-100">ניצול חלקי</h3>
                <button
                  onClick={() => setDeductItem(null)}
                  className="p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-full"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <p className="text-sm text-slate-500 dark:text-slate-400 mb-3">
                {deductItem.name} • יתרה נוכחית:{' '}
                <strong className="text-slate-800 dark:text-slate-100">{deductItem.balance}</strong>
              </p>
              <form onSubmit={handleDeductSubmit} className="space-y-4">
                <div>
                  <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
                    כמה שילמת עכשיו (₪)?
                  </label>
                  <input
                    required
                    autoFocus
                    type="number"
                    min="0.01"
                    step="0.01"
                    value={deductAmount}
                    onChange={e => setDeductAmount(e.target.value)}
                    placeholder="לדוגמה: 20"
                    className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-4 py-3 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500/50"
                  />
                </div>
                {deductPreviewRemaining !== null && (
                  <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 text-sm flex items-center justify-between">
                    <span className="text-slate-500 dark:text-slate-400">יתרה חדשה:</span>
                    <span className="font-bold text-indigo-600 dark:text-indigo-400">
                      {formatBalanceAmount(deductPreviewRemaining)}
                      {deductPreviewRemaining === 0 && ' (יועבר לנוצל)'}
                    </span>
                  </div>
                )}
                <div className="flex gap-2.5">
                  <button
                    type="button"
                    onClick={() => setDeductItem(null)}
                    className="flex-1 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-medium text-sm"
                  >
                    ביטול
                  </button>
                  <button
                    type="submit"
                    disabled={isSaving || deductPreviewRemaining === null}
                    className="flex-1 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white font-medium text-sm shadow"
                  >
                    עדכן יתרה
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Add / Edit Form Modal */}
      <AnimatePresence>
        {isModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setIsModalOpen(false)}
              className="absolute inset-0 bg-slate-900/40 backdrop-blur-sm"
            />

            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 20 }}
              className="relative w-full max-w-md bg-white dark:bg-slate-900 rounded-3xl shadow-2xl p-6 border border-slate-100 dark:border-slate-800 overflow-hidden max-h-[90vh] overflow-y-auto"
            >
              <div className="flex items-center justify-between mb-5">
                <h2 className="text-xl font-bold text-slate-800 dark:text-slate-100">
                  {editingItem ? 'עריכת שובר' : 'הוספת שובר'}
                </h2>
                <button
                  onClick={() => setIsModalOpen(false)}
                  className="p-2 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-full transition"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Smart Message Paste Box */}
              <div className="mb-5">
                <button
                  type="button"
                  onClick={() => setShowPasteBox(prev => !prev)}
                  className="w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl bg-indigo-50 dark:bg-indigo-900/20 text-indigo-700 dark:text-indigo-300 border border-indigo-200/70 dark:border-indigo-800/60 text-sm font-medium hover:bg-indigo-100/70 dark:hover:bg-indigo-900/30 transition"
                >
                  <span className="flex items-center gap-2">
                    <Sparkles className="w-4 h-4" />
                    הדבק הודעת שובר למילוי אוטומטי
                  </span>
                  {showPasteBox ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                </button>

                <AnimatePresence>
                  {showPasteBox && (
                    <motion.div
                      initial={{ opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: 'auto' }}
                      exit={{ opacity: 0, height: 0 }}
                      className="overflow-hidden"
                    >
                      <div className="pt-2.5 space-y-2">
                        <textarea
                          value={pasteText}
                          onChange={e => {
                            setPasteText(e.target.value);
                            setParseFeedback('idle');
                          }}
                          onPaste={e => {
                            const pasted = e.clipboardData.getData('text');
                            if (pasted) {
                              setTimeout(() => applyParsedMessage(pasted), 0);
                            }
                          }}
                          placeholder="הדבק כאן את הודעת ה-SMS / מייל שקיבלת (לדוגמה מלאומי בונוס)..."
                          rows={3}
                          className="w-full bg-slate-50 dark:bg-slate-950 border border-indigo-200 dark:border-indigo-800/60 rounded-xl px-3.5 py-2.5 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500/50 resize-none"
                        />
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => applyParsedMessage(pasteText)}
                            disabled={!pasteText.trim()}
                            className="flex-1 py-2 px-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-medium flex items-center justify-center gap-1.5 transition"
                          >
                            <Sparkles className="w-3.5 h-3.5" />
                            פרק ומלא שדות
                          </button>
                          {pasteText && (
                            <button
                              type="button"
                              onClick={() => {
                                setPasteText('');
                                setParsedFields([]);
                                setParseFeedback('idle');
                              }}
                              className="py-2 px-3 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 text-xs font-medium hover:bg-slate-200 dark:hover:bg-slate-700 transition"
                            >
                              נקה
                            </button>
                          )}
                        </div>
                        {parseFeedback === 'success' && parsedFields.length > 0 && (
                          <div className="p-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-900/20 border border-emerald-200/70 dark:border-emerald-800/50 text-emerald-700 dark:text-emerald-300 text-xs">
                            <span className="font-semibold">זוהו ומולאו אוטומטית: </span>
                            {parsedFields.join(', ')}. בדוק לפני השמירה!
                          </div>
                        )}
                        {parseFeedback === 'empty' && (
                          <div className="p-2.5 rounded-xl bg-amber-50 dark:bg-amber-900/20 border border-amber-200/70 dark:border-amber-800/50 text-amber-700 dark:text-amber-300 text-xs">
                            לא הצלחתי לזהות שדות אוטומטית מהטקסט — אפשר להזין ידנית למטה.
                          </div>
                        )}
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>

              <form onSubmit={submitForm} className="space-y-4">
                <div>
                  <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
                    שם השובר
                  </label>
                  <input
                    required
                    type="text"
                    value={formData.name || ''}
                    onChange={e => setFormData({ ...formData, name: e.target.value })}
                    placeholder="לדוגמה: תו הזהב"
                    className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-4 py-2.5 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500/50"
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
                    יתרה
                  </label>
                  <input
                    type="text"
                    value={formData.balance || ''}
                    onChange={e => setFormData({ ...formData, balance: e.target.value })}
                    placeholder="לדוגמה: 50 ₪"
                    className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-4 py-2.5 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500/50"
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
                    קוד שובר (אופציונלי)
                  </label>
                  <input
                    type="text"
                    dir="ltr"
                    value={formData.code || ''}
                    onChange={e => setFormData({ ...formData, code: e.target.value })}
                    placeholder="ABCD-1234-EFGH"
                    className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-4 py-2.5 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500/50 font-mono text-sm"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
                      קוד אימות (CVV)
                    </label>
                    <input
                      type="text"
                      dir="ltr"
                      value={formData.cvv || ''}
                      onChange={e => setFormData({ ...formData, cvv: e.target.value })}
                      placeholder="953"
                      className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-4 py-2.5 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500/50 font-mono text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
                      תוקף כרטיס
                    </label>
                    <input
                      type="text"
                      dir="ltr"
                      value={formData.cardExpiry || ''}
                      onChange={e => setFormData({ ...formData, cardExpiry: e.target.value })}
                      placeholder="11/31"
                      className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-4 py-2.5 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500/50 font-mono text-sm"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
                    קישור (אופציונלי)
                  </label>
                  <input
                    type="url"
                    dir="ltr"
                    value={formData.link || ''}
                    onChange={e => setFormData({ ...formData, link: e.target.value })}
                    placeholder="https://..."
                    className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-4 py-2.5 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500/50 text-sm"
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
                    חנויות ורשתות למימוש
                  </label>
                  <textarea
                    value={formData.stores || ''}
                    onChange={e => setFormData({ ...formData, stores: e.target.value })}
                    placeholder="לדוגמה: פוקס, שילב, המשביר לצרכן..."
                    rows={2}
                    className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-4 py-2.5 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500/50 resize-none text-sm"
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
                    הערות / תנאי מימוש (אופציונלי)
                  </label>
                  <textarea
                    value={formData.notes || ''}
                    onChange={e => setFormData({ ...formData, notes: e.target.value })}
                    placeholder="לדוגמה: יש לממש את מלוא הסכום ברכישה אחת"
                    rows={2}
                    className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-4 py-2.5 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500/50 resize-none text-sm"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="relative">
                    <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
                      תוקף למימוש
                    </label>
                    <input
                      required
                      type="date"
                      value={formData.expiry || ''}
                      onChange={e => setFormData({ ...formData, expiry: e.target.value })}
                      onClick={e => {
                        if ('showPicker' in HTMLInputElement.prototype) {
                          try {
                            (e.target as HTMLInputElement).showPicker();
                          } catch {}
                        }
                      }}
                      className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-4 py-2.5 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500/50 [&::-webkit-calendar-picker-indicator]:w-full [&::-webkit-calendar-picker-indicator]:h-full [&::-webkit-calendar-picker-indicator]:absolute [&::-webkit-calendar-picker-indicator]:opacity-0 [&::-webkit-calendar-picker-indicator]:cursor-pointer [&::-webkit-calendar-picker-indicator]:inset-0 relative"
                    />
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
                      סטטוס
                    </label>
                    <select
                      value={formData.status || 'Active'}
                      onChange={e => setFormData({ ...formData, status: e.target.value as VoucherStatus })}
                      className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-4 py-2.5 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500/50 appearance-none"
                    >
                      <option value="Active">פעיל</option>
                      <option value="Used">נוצל</option>
                    </select>
                  </div>
                </div>

                <div className="pt-3 flex gap-3">
                  <button
                    type="button"
                    onClick={() => setIsModalOpen(false)}
                    className="px-4 py-3 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl font-medium transition"
                  >
                    ביטול
                  </button>
                  <button
                    type="submit"
                    disabled={isSaving}
                    className="flex-1 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-70 text-white font-medium py-3 px-4 rounded-xl shadow transition"
                  >
                    {isSaving ? 'שומר...' : 'שמור'}
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
