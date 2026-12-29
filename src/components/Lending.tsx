import React, { useMemo, useState } from 'react';
import {
  Plus,
  Edit2,
  RotateCcw,
  X,
  Search,
  Trash2,
  Phone,
  AlertTriangle,
  Check,
  CalendarClock,
  CheckCircle,
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import {
  LoanItem,
  LendingStatus,
  apiCall,
  formatDateForDisplay,
  formatDateForInput,
  getTimeAgo,
  getDaysToExpiry,
  formatIsraeliPhoneForWhatsApp,
  formatPhoneDisplay,
} from '../lib/shared';

interface LendingProps {
  items: LoanItem[];
  onItemsChange: (items: LoanItem[]) => void;
  onUnauthorized: () => void;
}

export default function Lending({ items, onItemsChange, onUnauthorized }: LendingProps) {
  const [filter, setFilter] = useState<'Lent' | 'Returned' | 'All'>('Lent');
  const [searchQuery, setSearchQuery] = useState('');

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<LoanItem | null>(null);
  const [formData, setFormData] = useState<Partial<LoanItem>>({});
  const [isSaving, setIsSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<LoanItem | null>(null);
  const [waModalItem, setWaModalItem] = useState<LoanItem | null>(null);
  const [waMessageText, setWaMessageText] = useState('');
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' } | null>(null);

  const whatsappIcon = 'https://upload.wikimedia.org/wikipedia/commons/6/6b/WhatsApp.svg';

  const showToast = (message: string, type: 'success' | 'error' = 'success') => {
    setToast({ message, type });
    setTimeout(() => {
      setToast(prev => (prev?.message === message ? null : prev));
    }, 3000);
  };

  // Build unique known contacts map for autocomplete
  const knownContacts = useMemo(() => {
    const map = new Map<string, string>();
    for (const item of items) {
      const name = item.person?.trim();
      const phone = formatPhoneDisplay(item.phone);
      if (name && (!map.has(name) || (!map.get(name) && phone))) {
        map.set(name, phone);
      }
    }
    return map;
  }, [items]);

  const syncToServer = async (action: 'add' | 'edit' | 'updateStatus' | 'delete', payload: LoanItem) => {
    const previousItems = items;
    setIsSaving(true);

    let nextItems: LoanItem[];
    if (action === 'add') {
      nextItems = [payload, ...items];
    } else if (action === 'delete') {
      nextItems = items.filter(i => i.id !== payload.id);
    } else {
      nextItems = items.map(i => (i.id === payload.id ? payload : i));
    }
    onItemsChange(nextItems);

    try {
      const res = await apiCall({ action: 'syncLending', op: action, item: payload });
      if (res.unauthorized) {
        onItemsChange(previousItems);
        onUnauthorized();
        return false;
      }
      if (!res.success) {
        onItemsChange(previousItems);
        showToast('שגיאה בשמירה: ' + (res.error || 'נסה שוב'), 'error');
        return false;
      }
      if (action === 'add') showToast('ההשאלה נוספה');
      if (action === 'delete') showToast('ההשאלה נמחקה');
      if (action === 'edit' || action === 'updateStatus') showToast('ההשאלה עודכנה');
      return true;
    } catch {
      onItemsChange(previousItems);
      showToast('שגיאת תקשורת בעת השמירה', 'error');
      return false;
    } finally {
      setIsSaving(false);
    }
  };

  const handleAddNew = () => {
    setEditingItem(null);
    setFormData({
      date: formatDateForInput(new Date()),
      dueDate: '',
      status: 'Lent',
      phone: '',
    });
    setIsModalOpen(true);
  };

  const handleEdit = (item: LoanItem) => {
    setEditingItem(item);
    setFormData({
      ...item,
      phone: formatPhoneDisplay(item.phone),
      date: formatDateForInput(item.date),
      dueDate: item.dueDate ? formatDateForInput(item.dueDate) : '',
    });
    setIsModalOpen(true);
  };

  const handlePersonChange = (value: string) => {
    const matchedPhone = knownContacts.get(value.trim());
    setFormData(prev => ({
      ...prev,
      person: value,
      phone: !prev.phone && matchedPhone ? matchedPhone : prev.phone,
    }));
  };

  const submitForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.itemName?.trim() || !formData.person?.trim()) return;

    const payload: LoanItem = {
      id: editingItem?.id || crypto.randomUUID(),
      itemName: formData.itemName.trim(),
      person: formData.person.trim(),
      phone: formatPhoneDisplay(formData.phone),
      date: formData.date || formatDateForInput(new Date()),
      dueDate: formData.dueDate || '',
      status: (formData.status as LendingStatus) || 'Lent',
    };

    const ok = await syncToServer(editingItem ? 'edit' : 'add', payload);
    if (ok) {
      setIsModalOpen(false);
      setEditingItem(null);
    }
  };

  const toggleStatus = (item: LoanItem) => {
    const newStatus = item.status === 'Lent' ? 'Returned' : 'Lent';
    syncToServer('updateStatus', { ...item, status: newStatus });
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    const target = deleteTarget;
    setDeleteTarget(null);
    await syncToServer('delete', target);
  };

  const buildLoanReminderMessage = (item: LoanItem, style: 'friendly' | 'direct') => {
    const timeAgo = getTimeAgo(item.date);
    if (style === 'direct') {
      return `היי ${item.person}, עבר כבר זמן (${timeAgo || ''}) מאז שהשאלתי לך את ה-${item.itemName}. אשמח שנתאם החזרה בהקדם, תודה!`;
    }
    return `היי ${item.person}, מה קורה?\nרק רציתי להזכיר שה-${item.itemName} עדיין אצלך, אשמח אם תוכל להחזיר לי אותו כשתוכל.\nתודה!`;
  };

  const openWhatsAppReminder = (item: LoanItem) => {
    const phone = formatPhoneDisplay(item.phone);
    if (!phone) {
      showToast('לא הוזן מספר טלפון עבור איש קשר זה', 'error');
      return;
    }
    const loanDays = -(getDaysToExpiry(item.date) ?? 0);
    const dueDays = item.dueDate ? getDaysToExpiry(item.dueDate) : null;
    const isOverdue = dueDays !== null && dueDays < 0;
    const defaultStyle: 'friendly' | 'direct' = isOverdue || loanDays >= 30 ? 'direct' : 'friendly';
    setWaModalItem(item);
    setWaMessageText(buildLoanReminderMessage(item, defaultStyle));
  };

  const confirmSendWhatsApp = () => {
    if (!waModalItem) return;
    const phone = formatPhoneDisplay(waModalItem.phone);
    const waPhone = formatIsraeliPhoneForWhatsApp(phone);
    if (!waPhone) {
      showToast('מספר הטלפון אינו תקין', 'error');
      return;
    }
    window.open(`https://wa.me/${waPhone}?text=${encodeURIComponent(waMessageText.trim())}`, '_blank');
    setWaModalItem(null);
  };

  const counts = useMemo(() => {
    const lent = items.filter(i => i.status === 'Lent').length;
    const returned = items.filter(i => i.status === 'Returned').length;
    const overdue = items.filter(i => {
      if (i.status !== 'Lent' || !i.dueDate) return false;
      const days = getDaysToExpiry(i.dueDate);
      return days !== null && days < 0;
    }).length;
    return { lent, returned, all: items.length, overdue };
  }, [items]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return items
      .filter(item => {
        const matchesFilter = filter === 'All' ? true : item.status === filter;
        const matchesSearch =
          !q ||
          item.itemName.toLowerCase().includes(q) ||
          item.person.toLowerCase().includes(q);
        return matchesFilter && matchesSearch;
      })
      .sort((a, b) => {
        if (a.status !== b.status) {
          return a.status === 'Lent' ? -1 : 1;
        }
        if (a.status === 'Lent') {
          const aDue = a.dueDate ? getDaysToExpiry(a.dueDate) : null;
          const bDue = b.dueDate ? getDaysToExpiry(b.dueDate) : null;
          const aOverdue = aDue !== null && aDue < 0;
          const bOverdue = bDue !== null && bDue < 0;
          if (aOverdue !== bOverdue) return aOverdue ? -1 : 1;
        }
        return (getDaysToExpiry(a.date) ?? 0) - (getDaysToExpiry(b.date) ?? 0);
      });
  }, [items, filter, searchQuery]);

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

      {/* Overdue Notice */}
      {counts.overdue > 0 && (
        <div className="mb-4 p-3 rounded-2xl bg-rose-50 dark:bg-rose-900/20 border border-rose-200 dark:border-rose-800/50 text-rose-700 dark:text-rose-300 text-sm flex items-center gap-2">
          <CalendarClock className="w-4 h-4 flex-shrink-0" />
          <span>
            יש <strong>{counts.overdue}</strong> השאלות שעבר תאריך ההחזרה הצפוי שלהן.
          </span>
        </div>
      )}

      {/* Search Bar */}
      <div className="relative mb-4">
        <div className="absolute inset-y-0 right-0 pr-3 flex items-center pointer-events-none text-slate-400">
          <Search className="w-5 h-5" />
        </div>
        <input
          type="text"
          placeholder="חיפוש פריט או אדם..."
          value={searchQuery}
          onChange={e => setSearchQuery(e.target.value)}
          className="w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl py-2.5 pr-10 pl-10 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/50 shadow-sm transition-all text-sm"
        />
        {searchQuery && (
          <button
            onClick={() => setSearchQuery('')}
            className="absolute inset-y-0 left-0 pl-3 flex items-center text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 transition"
          >
            <X className="w-5 h-5" />
          </button>
        )}
      </div>

      {/* Filter Tabs */}
      <div className="flex bg-slate-200/50 dark:bg-slate-800/50 p-1 rounded-xl mb-5 shadow-sm border border-slate-200 dark:border-slate-800 backdrop-blur-sm">
        {(
          [
            { key: 'Lent', label: `הושאל (${counts.lent})` },
            { key: 'Returned', label: `הוחזר (${counts.returned})` },
            { key: 'All', label: `הכל (${counts.all})` },
          ] as const
        ).map(tab => (
          <button
            key={tab.key}
            onClick={() => setFilter(tab.key)}
            className={`flex-1 py-2 text-xs sm:text-sm font-medium rounded-lg transition-all duration-200 ${
              filter === tab.key
                ? 'bg-white dark:bg-slate-700 shadow text-indigo-600 dark:text-indigo-400'
                : 'text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Main List */}
      <div className="grid gap-3.5">
        <AnimatePresence mode="popLayout">
          {filteredItems.length === 0 ? (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="text-center p-12 border-2 border-dashed border-slate-200 dark:border-slate-800 rounded-2xl text-slate-400"
            >
              לא נמצאו פריטים
            </motion.div>
          ) : (
            filteredItems.map(item => {
              const displayPhone = formatPhoneDisplay(item.phone);
              const dueDays = item.dueDate ? getDaysToExpiry(item.dueDate) : null;
              const isOverdue = item.status === 'Lent' && dueDays !== null && dueDays < 0;

              return (
                <motion.div
                  key={item.id}
                  layout
                  initial={{ opacity: 0, scale: 0.97 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.95 }}
                  className={`bg-white dark:bg-slate-900 border rounded-2xl p-4 shadow-sm hover:shadow-md transition-shadow flex flex-col sm:flex-row gap-3 sm:items-center justify-between ${
                    isOverdue
                      ? 'border-rose-300 dark:border-rose-500/50'
                      : 'border-slate-100 dark:border-slate-800'
                  } ${item.status === 'Returned' ? 'opacity-75' : ''}`}
                >
                  <div className="flex-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2 mb-1">
                      <h3 className="font-semibold text-base sm:text-lg text-slate-800 dark:text-slate-100">
                        {item.itemName}
                      </h3>
                      <span
                        className={`px-2 py-0.5 text-[11px] rounded-full font-medium border ${
                          item.status === 'Lent'
                            ? 'border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-400'
                            : 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-400'
                        }`}
                      >
                        {item.status === 'Lent' ? 'הושאל' : 'הוחזר'}
                      </span>
                      {isOverdue && (
                        <span className="px-2 py-0.5 text-[10px] rounded-full font-medium bg-rose-100 text-rose-700 dark:bg-rose-500/20 dark:text-rose-300">
                          איחור של {Math.abs(dueDays!)} ימים
                        </span>
                      )}
                    </div>
                    <p className="text-sm text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      <span className="font-medium text-slate-700 dark:text-slate-300">{item.person}</span>
                      <span>• {formatDateForDisplay(item.date)}</span>
                      {item.status === 'Lent' && (
                        <span className="text-xs opacity-75">({getTimeAgo(item.date)})</span>
                      )}
                      {item.dueDate && item.status === 'Lent' && !isOverdue && (
                        <span className="text-xs text-indigo-600 dark:text-indigo-400">
                          • החזרה עד {formatDateForDisplay(item.dueDate)}
                        </span>
                      )}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 dark:border-slate-800 pt-3 sm:pt-0 sm:border-0">
                    {item.status === 'Lent' && displayPhone && (
                      <>
                        <button
                          onClick={() => openWhatsAppReminder(item)}
                          className="p-2 px-3 rounded-xl border border-green-200 dark:border-green-800 text-green-600 dark:text-green-400 bg-green-50 dark:bg-green-900/20 hover:bg-green-100 dark:hover:bg-green-900/40 transition flex items-center gap-1.5"
                          title="שלח תזכורת בוואטסאפ"
                        >
                          <img src={whatsappIcon} alt="WA" className="w-4 h-4" />
                          <span className="text-xs sm:text-sm font-medium">תזכורת</span>
                        </button>
                        <a
                          href={`tel:${displayPhone}`}
                          className="p-2 rounded-xl border border-sky-200 dark:border-sky-800 text-sky-600 dark:text-sky-400 bg-sky-50 dark:bg-sky-900/20 hover:bg-sky-100 dark:hover:bg-sky-900/40 transition"
                          title={`חייג אל ${displayPhone}`}
                        >
                          <Phone className="w-4 h-4" />
                        </a>
                      </>
                    )}
                    <button
                      onClick={() => toggleStatus(item)}
                      className="flex-1 sm:flex-none flex items-center justify-center gap-1.5 p-2 px-3 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 transition"
                      title={item.status === 'Lent' ? 'סמן כהוחזר' : 'סמן כהושאל'}
                    >
                      {item.status === 'Lent' ? (
                        <CheckCircle className="w-4 h-4 text-emerald-500" />
                      ) : (
                        <RotateCcw className="w-4 h-4 text-rose-500" />
                      )}
                      <span className="text-xs sm:text-sm font-medium sm:hidden">
                        {item.status === 'Lent' ? 'הוחזר' : 'החזר להושאל'}
                      </span>
                    </button>
                    <button
                      onClick={() => handleEdit(item)}
                      className="p-2 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 transition"
                      title="עריכה"
                    >
                      <Edit2 className="w-4 h-4" />
                    </button>
                    <button
                      onClick={() => setDeleteTarget(item)}
                      className="p-2 rounded-xl border border-slate-200 dark:border-slate-700 text-rose-500 dark:text-rose-400 bg-slate-50 dark:bg-slate-800 hover:bg-rose-50 dark:hover:bg-rose-900/20 transition"
                      title="מחיקה"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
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
        title="הוסף השאלה"
      >
        <Plus className="w-6 h-6" />
      </button>

      {/* Editable WhatsApp Reminder Modal */}
      <AnimatePresence>
        {waModalItem && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setWaModalItem(null)}
              className="absolute inset-0 bg-slate-900/40 backdrop-blur-sm"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 12 }}
              className="relative w-full max-w-md bg-white dark:bg-slate-900 rounded-2xl shadow-2xl p-6 border border-slate-100 dark:border-slate-800"
            >
              <div className="flex items-center justify-between mb-3">
                <div className="flex items-center gap-2">
                  <img src={whatsappIcon} alt="WA" className="w-5 h-5" />
                  <h3 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                    תזכורת ל{waModalItem.person}
                  </h3>
                </div>
                <button
                  onClick={() => setWaModalItem(null)}
                  className="p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-full"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="flex gap-2 mb-3">
                <button
                  type="button"
                  onClick={() => setWaMessageText(buildLoanReminderMessage(waModalItem, 'friendly'))}
                  className="flex-1 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
                >
                  ניסוח עדין
                </button>
                <button
                  type="button"
                  onClick={() => setWaMessageText(buildLoanReminderMessage(waModalItem, 'direct'))}
                  className="flex-1 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
                >
                  ניסוח ישיר
                </button>
              </div>

              <textarea
                value={waMessageText}
                onChange={e => setWaMessageText(e.target.value)}
                rows={4}
                className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl p-3 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-green-500/40 resize-none mb-4"
              />

              <div className="flex gap-2.5">
                <button
                  onClick={() => setWaModalItem(null)}
                  className="px-4 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-medium text-sm"
                >
                  ביטול
                </button>
                <button
                  onClick={confirmSendWhatsApp}
                  disabled={!waMessageText.trim()}
                  className="flex-1 py-2.5 rounded-xl bg-green-600 hover:bg-green-700 disabled:opacity-60 text-white font-medium text-sm shadow flex items-center justify-center gap-2 transition"
                >
                  <img src={whatsappIcon} alt="WA" className="w-4 h-4 brightness-200" />
                  שלח בוואטסאפ
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Delete Confirmation Modal */}
      <AnimatePresence>
        {deleteTarget && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setDeleteTarget(null)}
              className="absolute inset-0 bg-slate-900/40 backdrop-blur-sm"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 12 }}
              className="relative w-full max-w-sm bg-white dark:bg-slate-900 rounded-2xl shadow-2xl p-6 border border-slate-100 dark:border-slate-800 text-center"
            >
              <div className="w-12 h-12 rounded-2xl mx-auto mb-3 bg-rose-100 dark:bg-rose-900/30 text-rose-600 dark:text-rose-400 flex items-center justify-center">
                <Trash2 className="w-6 h-6" />
              </div>
              <h3 className="text-lg font-bold text-slate-900 dark:text-slate-100 mb-1.5">למחוק את ההשאלה?</h3>
              <p className="text-sm text-slate-500 dark:text-slate-400 mb-5">
                <strong className="text-slate-700 dark:text-slate-200">{deleteTarget.itemName}</strong> (
                {deleteTarget.person}) יימחק לצמיתות.
              </p>
              <div className="flex gap-2.5">
                <button
                  onClick={() => setDeleteTarget(null)}
                  className="flex-1 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-medium text-sm"
                >
                  ביטול
                </button>
                <button
                  onClick={handleConfirmDelete}
                  className="flex-1 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-medium text-sm shadow"
                >
                  כן, מחק
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Form Modal */}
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
              <div className="flex items-center justify-between mb-6">
                <h2 className="text-xl font-bold text-slate-800 dark:text-slate-100">
                  {editingItem ? 'עריכת השאלה' : 'הוספת השאלה'}
                </h2>
                <button
                  onClick={() => setIsModalOpen(false)}
                  className="p-2 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-full transition"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <form onSubmit={submitForm} className="space-y-4">
                <div>
                  <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
                    שם הפריט
                  </label>
                  <input
                    required
                    type="text"
                    value={formData.itemName || ''}
                    onChange={e => setFormData({ ...formData, itemName: e.target.value })}
                    placeholder="לדוגמה: מקדחה נטענת"
                    className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-4 py-3 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500/50"
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
                    למי השאלתי?
                  </label>
                  <input
                    required
                    type="text"
                    list="known-lending-contacts"
                    value={formData.person || ''}
                    onChange={e => handlePersonChange(e.target.value)}
                    placeholder="לדוגמה: יוסי כהן"
                    className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-4 py-3 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500/50"
                  />
                  <datalist id="known-lending-contacts">
                    {Array.from(knownContacts.keys()).map(name => (
                      <option key={name} value={name} />
                    ))}
                  </datalist>
                </div>

                <div>
                  <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
                    טלפון לתזכורת (אופציונלי)
                  </label>
                  <input
                    type="tel"
                    dir="ltr"
                    value={formData.phone || ''}
                    onChange={e => setFormData({ ...formData, phone: e.target.value })}
                    placeholder="0501234567"
                    className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-4 py-3 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500/50"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="relative">
                    <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
                      תאריך השאלה
                    </label>
                    <input
                      required
                      type="date"
                      value={formData.date || ''}
                      onChange={e => setFormData({ ...formData, date: e.target.value })}
                      onClick={e => {
                        if ('showPicker' in HTMLInputElement.prototype) {
                          try {
                            (e.target as HTMLInputElement).showPicker();
                          } catch {}
                        }
                      }}
                      className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-3 py-2.5 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500/50 [&::-webkit-calendar-picker-indicator]:w-full [&::-webkit-calendar-picker-indicator]:h-full [&::-webkit-calendar-picker-indicator]:absolute [&::-webkit-calendar-picker-indicator]:opacity-0 [&::-webkit-calendar-picker-indicator]:cursor-pointer [&::-webkit-calendar-picker-indicator]:inset-0 relative"
                    />
                  </div>

                  <div className="relative">
                    <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
                      החזרה צפויה (אופציונלי)
                    </label>
                    <input
                      type="date"
                      value={formData.dueDate || ''}
                      onChange={e => setFormData({ ...formData, dueDate: e.target.value })}
                      onClick={e => {
                        if ('showPicker' in HTMLInputElement.prototype) {
                          try {
                            (e.target as HTMLInputElement).showPicker();
                          } catch {}
                        }
                      }}
                      className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-3 py-2.5 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500/50 [&::-webkit-calendar-picker-indicator]:w-full [&::-webkit-calendar-picker-indicator]:h-full [&::-webkit-calendar-picker-indicator]:absolute [&::-webkit-calendar-picker-indicator]:opacity-0 [&::-webkit-calendar-picker-indicator]:cursor-pointer [&::-webkit-calendar-picker-indicator]:inset-0 relative"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
                    סטטוס
                  </label>
                  <select
                    value={formData.status || 'Lent'}
                    onChange={e => setFormData({ ...formData, status: e.target.value as LendingStatus })}
                    className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-4 py-3 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500/50 appearance-none"
                  >
                    <option value="Lent">הושאל</option>
                    <option value="Returned">הוחזר</option>
                  </select>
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
