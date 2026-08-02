import React, { useState } from 'react';
import { Plus, Edit2, X, Search, CheckCircle, Trash2, AlertTriangle, ExternalLink, ChevronDown, ChevronUp } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { VoucherItem, VoucherStatus, apiCall, formatDateForDisplay, formatDateForInput, getDaysToExpiry } from '../lib/shared';

interface VouchersProps {
  initialItems: VoucherItem[];
}

export default function Vouchers({ initialItems }: VouchersProps) {
  const [items, setItems] = useState<VoucherItem[]>(initialItems);
  const [filter, setFilter] = useState<'All' | 'Active' | 'Used'>('All');
  const [searchQuery, setSearchQuery] = useState('');
  
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<VoucherItem | null>(null);
  const [formData, setFormData] = useState<Partial<VoucherItem>>({});
  const [isSaving, setIsSaving] = useState(false);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const syncToServer = async (action: 'add' | 'edit' | 'delete', payload: VoucherItem) => {
    setIsSaving(true);
    
    // Optimistic UI update
    if (action === 'add') {
      setItems(prev => [...prev, payload]);
    } else if (action === 'delete') {
      setItems(prev => prev.filter(i => i.id !== payload.id));
    } else {
      setItems(prev => prev.map(i => i.id === payload.id ? payload : i));
    }

    try {
      const res = await apiCall({ action: 'syncVoucher', op: action, item: payload });
      if (!res.success) {
        alert('שגיאה בשמירה: ' + (res.error || 'שגיאה לא ידועה'));
        // Revert optimistic update by triggering a re-fetch (would be better, but for now just alert)
      }
    } catch (err) {
      console.error("Save error:", err);
      alert('שגיאת תקשורת בעת השמירה');
    } finally {
      setIsSaving(false);
      setIsModalOpen(false);
      setEditingItem(null);
    }
  };

  const handleAddNew = () => {
    setEditingItem(null);
    setFormData({
      expiry: formatDateForInput(new Date()),
      status: 'Active',
      balance: '',
      link: '',
      code: '',
      stores: ''
    });
    setIsModalOpen(true);
  };

  const handleEdit = (item: VoucherItem) => {
    setEditingItem(item);
    setFormData({ ...item, expiry: formatDateForInput(item.expiry) });
    setIsModalOpen(true);
  };

  const handleDelete = (item: VoucherItem) => {
    if (confirm('האם אתה בטוח שברצונך למחוק את השובר הזה?')) {
      syncToServer('delete', item);
    }
  }

  const submitForm = (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.name) return;
    
    const payload: VoucherItem = {
      id: editingItem?.id || crypto.randomUUID(),
      name: formData.name || '',
      expiry: formData.expiry || formatDateForInput(new Date()),
      balance: formData.balance || '',
      link: formData.link || '',
      status: (formData.status as VoucherStatus) || 'Active',
      code: formData.code || '',
      stores: formData.stores || '',
    };
    
    syncToServer(editingItem ? 'edit' : 'add', payload);
  };

  const toggleStatus = (item: VoucherItem) => {
    const newStatus = item.status === 'Active' ? 'Used' : 'Active';
    syncToServer('edit', { ...item, status: newStatus });
  };

  const filteredItems = items
    .filter(item => {
      const matchesFilter = filter === 'All' ? true : item.status === filter;
      const matchesSearch = item.name.toLowerCase().includes(searchQuery.toLowerCase()) || 
                            (item.stores && item.stores.toLowerCase().includes(searchQuery.toLowerCase()));
      return matchesFilter && matchesSearch;
    })
    .sort((a, b) => {
      // Sort by closest expiry first
      return new Date(a.expiry).getTime() - new Date(b.expiry).getTime();
    });

  return (
    <div>
      {/* Sticky Header Container */}
      <div className="sticky top-0 z-20 bg-slate-50 dark:bg-slate-950 pt-2 pb-2 -mt-2 mb-4 border-b border-slate-200/50 dark:border-slate-800/50 backdrop-blur-md">
        {/* Search Bar */}
        <div className="relative mb-3">
          <div className="absolute inset-y-0 right-0 pr-3 flex items-center pointer-events-none text-slate-400">
            <Search className="w-5 h-5" />
          </div>
          <input
            type="text"
            placeholder="חיפוש שם השובר או חנות..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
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

        {/* Filter Tabs */}
        <div className="flex bg-slate-200/50 dark:bg-slate-800/50 p-1 rounded-lg">
          {(['All', 'Active', 'Used'] as const).map(tab => (
            <button
              key={tab}
              onClick={() => setFilter(tab)}
              className={`flex-1 py-1.5 text-xs font-medium rounded-md transition-all duration-200 ${
                filter === tab 
                  ? 'bg-white dark:bg-slate-700 shadow text-indigo-600 dark:text-indigo-400' 
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200'
              }`}
            >
              {tab === 'All' ? 'הכל' : tab === 'Active' ? 'פעיל' : 'נוצל'}
            </button>
          ))}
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
              const isExpiringSoon = item.status === 'Active' && daysToExpiry !== null && daysToExpiry <= 60 && daysToExpiry >= 0;
              const isExpired = item.status === 'Active' && daysToExpiry !== null && daysToExpiry < 0;

              return (
                <motion.div
                  key={item.id}
                  layout
                  initial={{ opacity: 0, scale: 0.95 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.9 }}
                  className={`bg-white dark:bg-slate-900 border rounded-xl shadow-sm hover:shadow-md transition-shadow flex flex-col group ${
                    isExpiringSoon ? 'border-orange-300 dark:border-orange-500/50' : 
                    isExpired ? 'border-rose-300 dark:border-rose-500/50' : 
                    'border-slate-100 dark:border-slate-800'
                  }`}
                >
                  <div 
                    className="flex-1 p-3 cursor-pointer flex flex-col sm:flex-row justify-between gap-3"
                    onClick={() => setExpandedId(expandedId === item.id ? null : item.id)}
                  >
                    <div className="flex-1">
                      <div className="flex flex-wrap items-center gap-2 mb-1.5">
                        <h3 className="font-semibold text-base text-slate-800 dark:text-slate-100">
                          {item.name}
                        </h3>
                        <span className={`px-2 py-0.5 text-[10px] rounded-md font-medium border ${
                          item.status === 'Used'
                            ? 'border-slate-200 bg-slate-50 text-slate-500 dark:border-slate-700 dark:bg-slate-800/50 dark:text-slate-400'
                            : 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-400'
                        }`}>
                          {item.status === 'Used' ? 'נוצל' : 'פעיל'}
                        </span>
                      </div>

                      <div className="flex flex-wrap gap-x-4 gap-y-1">
                        <p className="text-xs text-slate-600 dark:text-slate-300">
                          <span className="text-slate-400 font-medium ml-1">יתרה:</span> 
                          {item.balance || 'לא צוין'}
                        </p>
                        <p className="text-xs text-slate-600 dark:text-slate-300 flex items-center gap-1">
                          <span className="text-slate-400 font-medium ml-1">תוקף:</span> 
                          {formatDateForDisplay(item.expiry)}
                          {isExpiringSoon && (
                            <span className="text-orange-600 dark:text-orange-400 font-medium flex items-center gap-1 bg-orange-50 dark:bg-orange-500/10 px-1.5 py-0.5 rounded text-[10px]">
                              <AlertTriangle className="w-3 h-3" /> תוקף קרוב! ({daysToExpiry} ימים)
                            </span>
                          )}
                          {isExpired && (
                            <span className="text-rose-600 dark:text-rose-400 font-medium flex items-center gap-1 bg-rose-50 dark:bg-rose-500/10 px-1.5 py-0.5 rounded text-[10px]">
                              פג תוקף!
                            </span>
                          )}
                        </p>
                      </div>
                    </div>
                    
                    <div className="flex items-center self-start sm:self-center text-slate-400">
                      {expandedId === item.id ? <ChevronUp className="w-5 h-5" /> : <ChevronDown className="w-5 h-5" />}
                    </div>
                  </div>

                  <AnimatePresence>
                    {expandedId === item.id && (
                      <motion.div
                        initial={{ opacity: 0, height: 0 }}
                        animate={{ opacity: 1, height: 'auto' }}
                        exit={{ opacity: 0, height: 0 }}
                        className="overflow-hidden"
                      >
                        <div className="p-3 pt-0 border-t border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/50">
                          <div className="py-2 grid gap-2">
                            {item.code && (
                              <p className="text-sm text-slate-600 dark:text-slate-300">
                                <span className="text-slate-500 font-medium ml-1">קוד קופון:</span> 
                                <span className="font-mono bg-white dark:bg-slate-800 px-2 py-1 rounded text-xs select-all inline-block border border-slate-200 dark:border-slate-700">
                                  {item.code}
                                </span>
                              </p>
                            )}
                            {item.stores && (
                              <div className="text-sm text-slate-600 dark:text-slate-300">
                                <span className="text-slate-500 font-medium ml-1 block mb-1">רשתות למימוש:</span>
                                <div className="bg-white dark:bg-slate-800 p-2 rounded border border-slate-200 dark:border-slate-700 text-xs whitespace-pre-wrap leading-relaxed">
                                  {item.stores}
                                </div>
                              </div>
                            )}
                          </div>
                          
                          <div className="flex flex-wrap items-center gap-2 mt-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                            {item.link && (
                              <a
                                href={item.link.startsWith('http') ? item.link : `https://${item.link}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="p-1.5 px-3 rounded-lg border border-indigo-200 dark:border-indigo-800 text-indigo-600 dark:text-indigo-400 bg-indigo-50 dark:bg-indigo-900/20 hover:bg-indigo-100 dark:hover:bg-indigo-900/40 transition flex items-center gap-1.5"
                                title="פתיחת קישור"
                                onClick={e => e.stopPropagation()}
                              >
                                <ExternalLink className="w-3.5 h-3.5" />
                                <span className="text-xs font-medium">קישור</span>
                              </a>
                            )}
                            
                            <button
                              onClick={(e) => { e.stopPropagation(); toggleStatus(item); }}
                              className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 transition"
                              title={item.status === 'Active' ? 'סמן כנוצל' : 'סמן כפעיל'}
                            >
                              <CheckCircle className={`w-4 h-4 ${item.status === 'Used' ? 'text-emerald-500' : ''}`} />
                            </button>
                            <button
                              onClick={(e) => { e.stopPropagation(); handleEdit(item); }}
                              className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 transition"
                              title="עריכה"
                            >
                              <Edit2 className="w-4 h-4" />
                            </button>
                            <button
                              onClick={(e) => { e.stopPropagation(); handleDelete(item); }}
                              className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-rose-500 dark:text-rose-400 bg-white dark:bg-slate-800 hover:bg-rose-50 dark:hover:bg-rose-900/20 transition"
                              title="מחיקה"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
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
                  {editingItem ? "עריכת שובר" : "הוספת שובר"}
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
                    שם השובר
                  </label>
                  <input
                    required
                    type="text"
                    value={formData.name || ''}
                    onChange={e => setFormData({ ...formData, name: e.target.value })}
                    placeholder="לדוגמה: תו הזהב"
                    className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-4 py-3 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500/50"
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
                    placeholder="לדוגמה: 500 ש״ח"
                    className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-4 py-3 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500/50"
                  />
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
                    className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-4 py-3 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500/50"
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
                    className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-4 py-3 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500/50 font-mono text-sm"
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
                    חנויות ורשתות למימוש (לחיפוש בלבד)
                  </label>
                  <textarea
                    value={formData.stores || ''}
                    onChange={e => setFormData({ ...formData, stores: e.target.value })}
                    placeholder="לדוגמה: פוקס, שילב, המשביר לצרכן..."
                    rows={2}
                    className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-4 py-3 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500/50 resize-none text-sm"
                  />
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div className="relative">
                    <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
                      תוקף
                    </label>
                    <input
                      required
                      type="date"
                      value={formData.expiry || ''}
                      onChange={e => setFormData({ ...formData, expiry: e.target.value })}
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
                      value={formData.status || 'Active'}
                      onChange={e => setFormData({ ...formData, status: e.target.value as VoucherStatus })}
                      className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-4 py-3 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500/50 appearance-none"
                    >
                      <option value="Active">פעיל</option>
                      <option value="Used">נוצל</option>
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
