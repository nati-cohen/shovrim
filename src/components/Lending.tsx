import React, { useState } from 'react';
import { Plus, Edit2, RotateCcw, X, Search, AlertCircle } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { LoanItem, LendingStatus, apiCall, formatDateForDisplay, formatDateForInput, getTimeAgo } from '../lib/shared';

interface LendingProps {
  initialItems: LoanItem[];
}

export default function Lending({ initialItems }: LendingProps) {
  const [items, setItems] = useState<LoanItem[]>(initialItems);
  const [filter, setFilter] = useState<'All' | 'Lent' | 'Returned'>('All');
  const [searchQuery, setSearchQuery] = useState('');
  
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<LoanItem | null>(null);
  const [formData, setFormData] = useState<Partial<LoanItem>>({});
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const whatsappIcon = 'https://upload.wikimedia.org/wikipedia/commons/6/6b/WhatsApp.svg';

  const syncToServer = async (action: 'add' | 'edit' | 'updateStatus', payload: LoanItem) => {
    setIsSaving(true);
    
    // Optimistic UI update
    if (action === 'add') {
      setItems(prev => [payload, ...prev]);
    } else {
      setItems(prev => prev.map(i => i.id === payload.id ? payload : i));
    }

    try {
      await apiCall({ action: 'syncLending', op: action, item: payload });
    } catch (err) {
      console.error("Save error:", err);
      // Optional: rollback on error
    } finally {
      setIsSaving(false);
      setIsModalOpen(false);
      setEditingItem(null);
    }
  };

  const handleAddNew = () => {
    setEditingItem(null);
    setFormData({
      date: formatDateForInput(new Date()),
      status: 'Lent'
    });
    setIsModalOpen(true);
  };

  const handleEdit = (item: LoanItem) => {
    setEditingItem(item);
    setFormData({ ...item, date: formatDateForInput(item.date) });
    setIsModalOpen(true);
  };

  const submitForm = (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.itemName || !formData.person) return;
    
    const payload: LoanItem = {
      id: editingItem?.id || crypto.randomUUID(),
      itemName: formData.itemName || '',
      person: formData.person || '',
      phone: formData.phone || '',
      date: formData.date || formatDateForInput(new Date()),
      status: (formData.status as LendingStatus) || 'Lent',
    };
    
    syncToServer(editingItem ? 'edit' : 'add', payload);
  };

  const toggleStatus = (item: LoanItem) => {
    const newStatus = item.status === 'Lent' ? 'Returned' : 'Lent';
    syncToServer('updateStatus', { ...item, status: newStatus });
  };

  const sendWhatsAppReminder = (item: LoanItem) => {
    if (!item.phone) {
      alert('לא הוזן מספר טלפון עבור איש קשר זה.');
      return;
    }
    const cleanPhone = item.phone.replace(/\D/g, '');
    const message = encodeURIComponent(`היי ${item.person}, מה קורה?\nרק רציתי להזכיר שה-${item.itemName} עדיין אצלך, אשמח אם תוכל להחזיר לי אותו כשתוכל.\nתודה!`);
    window.open(`https://wa.me/${cleanPhone}?text=${message}`, '_blank');
  };

  const filteredItems = items.filter(item => {
    const matchesFilter = filter === 'All' ? true : item.status === filter;
    const matchesSearch = 
      item.itemName.toLowerCase().includes(searchQuery.toLowerCase()) || 
      item.person.toLowerCase().includes(searchQuery.toLowerCase());
    return matchesFilter && matchesSearch;
  });

  return (
    <div>
      {/* Search Bar */}
      <div className="relative mb-6">
        <div className="absolute inset-y-0 right-0 pr-3 flex items-center pointer-events-none text-slate-400">
          <Search className="w-5 h-5" />
        </div>
        <input
          type="text"
          placeholder="חיפוש פריט או אדם..."
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          className="w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl py-3 pr-10 pl-10 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/50 shadow-sm transition-all"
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
      <div className="flex bg-slate-200/50 dark:bg-slate-800/50 p-1 rounded-xl mb-6 shadow-sm border border-slate-200 dark:border-slate-800 backdrop-blur-sm">
        {(['All', 'Lent', 'Returned'] as const).map(tab => (
          <button
            key={tab}
            onClick={() => setFilter(tab)}
            className={`flex-1 py-2 text-sm font-medium rounded-lg transition-all duration-200 ${
              filter === tab 
                ? 'bg-white dark:bg-slate-700 shadow text-indigo-600 dark:text-indigo-400' 
                : 'text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200'
            }`}
          >
            {tab === 'All' ? 'הכל' : tab === 'Lent' ? 'הושאל (פעיל)' : 'הוחזר'}
          </button>
        ))}
      </div>

      {/* Main List */}
      <div className="grid gap-4">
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
            filteredItems.map(item => (
              <motion.div
                key={item.id}
                layout
                initial={{ opacity: 0, scale: 0.95 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.9 }}
                className="bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-2xl p-5 shadow-sm hover:shadow-md transition-shadow flex flex-col sm:flex-row gap-4 sm:items-center justify-between group"
              >
                <div className="flex-1">
                  <div className="flex items-center gap-3 mb-1">
                    <h3 className="font-semibold text-lg text-slate-800 dark:text-slate-100">
                      {item.itemName}
                    </h3>
                    <span className={`px-2.5 py-0.5 text-xs rounded-full font-medium border ${
                      item.status === 'Lent'
                        ? 'border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-400'
                        : 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-400'
                    }`}>
                      {item.status === 'Lent' ? 'הושאל' : 'הוחזר'}
                    </span>
                  </div>
                  <p className="text-sm text-slate-500 dark:text-slate-400">
                    <span className="font-medium text-slate-700 dark:text-slate-300">{item.person}</span> • {formatDateForDisplay(item.date)}
                    {item.status === 'Lent' && (
                      <span className="text-xs mr-2 opacity-70">
                        ({getTimeAgo(item.date)})
                      </span>
                    )}
                  </p>
                </div>

                <div className="flex items-center gap-2 border-t border-slate-100 dark:border-slate-800 pt-3 sm:pt-0 sm:border-0">
                  {item.status === 'Lent' && item.phone && (
                    <button
                      onClick={() => sendWhatsAppReminder(item)}
                      className="p-2 px-3 rounded-xl border border-green-200 dark:border-green-800 text-green-600 dark:text-green-400 bg-green-50 dark:bg-green-900/20 hover:bg-green-100 dark:hover:bg-green-900/40 transition flex items-center gap-1.5"
                      title="שלח תזכורת בוואטסאפ"
                    >
                      <img src={whatsappIcon} alt="WA" className="w-4 h-4" />
                      <span className="text-sm font-medium">תזכורת</span>
                    </button>
                  )}
                  <button
                    onClick={() => toggleStatus(item)}
                    className="flex-1 sm:flex-none flex items-center justify-center gap-2 p-2 px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 transition"
                    title="סמן כהוחזר"
                  >
                    <RotateCcw className={`w-4 h-4 ${item.status === 'Lent' ? 'text-emerald-500' : 'text-rose-500'}`} />
                    <span className="text-sm font-medium sm:hidden">שינוי סטטוס</span>
                  </button>
                  <button
                    onClick={() => handleEdit(item)}
                    className="p-2 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 transition"
                    title="עריכה"
                  >
                    <Edit2 className="w-4 h-4" />
                  </button>
                </div>
              </motion.div>
            ))
          )}
        </AnimatePresence>
      </div>

      {/* Floating Action Button */}
      <button
        onClick={handleAddNew}
        className="fixed bottom-24 left-6 md:bottom-28 md:left-10 bg-indigo-600 hover:bg-indigo-700 text-white p-4 rounded-full shadow-xl hover:shadow-2xl hover:-translate-y-1 transition-all z-10"
        title="הוסף חדש"
      >
        <Plus className="w-6 h-6" />
      </button>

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
                  {editingItem ? "עריכת השאלה" : "הוספת השאלה"}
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
                    value={formData.person || ''}
                    onChange={e => setFormData({ ...formData, person: e.target.value })}
                    placeholder="לדוגמה: יוסי כהן"
                    className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-4 py-3 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500/50"
                  />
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

                <div className="grid grid-cols-2 gap-4">
                  <div className="relative">
                    <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
                      תאריך
                    </label>
                    <input
                      required
                      type="date"
                      value={formData.date || ''}
                      onChange={e => setFormData({ ...formData, date: e.target.value })}
                      onClick={(e) => {
                        if ('showPicker' in HTMLInputElement.prototype) {
                          (e.target as HTMLInputElement).showPicker();
                        }
                      }}
                      className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-4 py-3 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500/50 [&::-webkit-calendar-picker-indicator]:w-full [&::-webkit-calendar-picker-indicator]:h-full [&::-webkit-calendar-picker-indicator]:absolute [&::-webkit-calendar-picker-indicator]:opacity-0 [&::-webkit-calendar-picker-indicator]:cursor-pointer [&::-webkit-calendar-picker-indicator]:inset-0 relative"
                    />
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
                </div>

                <div className="pt-4 flex gap-3">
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
