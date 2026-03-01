import { useState, useEffect, useRef } from 'react';
import { supabase } from '../../lib/supabase';
import { useI18n } from '../../i18n/context';
import { useLandscape } from '../../hooks/useLandscape';
import type { Service, ServiceCategory } from '../../types/database';
import { Clock, DollarSign, Pen, MoreVertical, Pencil, Trash2, Plus, X, Check } from 'lucide-react';

interface ServiceGridProps {
  onAddToCart: (service: Service, customPrice?: number) => void;
}

export default function ServiceGrid({ onAddToCart }: ServiceGridProps) {
  const { t } = useI18n();
  const { isLandscape } = useLandscape();
  const [categories, setCategories] = useState<ServiceCategory[]>([]);
  const [services, setServices] = useState<Service[]>([]);
  const [activeCategory, setActiveCategory] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [priceModal, setPriceModal] = useState<Service | null>(null);
  const [priceInput, setPriceInput] = useState('');
  const priceInputRef = useRef<HTMLInputElement>(null);
  const [editingCategory, setEditingCategory] = useState<string | null>(null);
  const [editCategoryName, setEditCategoryName] = useState('');
  const [categoryMenuOpen, setCategoryMenuOpen] = useState<string | null>(null);
  const [addingCategory, setAddingCategory] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState('');
  const menuRef = useRef<HTMLDivElement>(null);
  const editInputRef = useRef<HTMLInputElement>(null);
  const addInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    loadData();
  }, []);

  useEffect(() => {
    if (priceModal && priceInputRef.current) {
      priceInputRef.current.focus();
    }
  }, [priceModal]);

  useEffect(() => {
    if (editingCategory && editInputRef.current) {
      editInputRef.current.focus();
      editInputRef.current.select();
    }
  }, [editingCategory]);

  useEffect(() => {
    if (addingCategory && addInputRef.current) {
      addInputRef.current.focus();
    }
  }, [addingCategory]);

  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setCategoryMenuOpen(null);
      }
    }
    if (categoryMenuOpen) {
      document.addEventListener('mousedown', handleClickOutside);
      return () => document.removeEventListener('mousedown', handleClickOutside);
    }
  }, [categoryMenuOpen]);

  async function loadData() {
    setLoading(true);
    const [catRes, svcRes] = await Promise.all([
      supabase.from('service_categories').select('*').order('sort_order'),
      supabase.from('services').select('*').eq('is_active', true).order('price'),
    ]);
    if (catRes.data) {
      setCategories(catRes.data);
      if (catRes.data.length > 0 && !activeCategory) {
        setActiveCategory(catRes.data[0].id);
      }
    }
    if (svcRes.data) setServices(svcRes.data);
    setLoading(false);
  }

  function handleServiceClick(service: Service) {
    if (service.supports_custom_price) {
      setPriceModal(service);
      setPriceInput('');
    } else {
      onAddToCart(service);
    }
  }

  function handlePriceConfirm() {
    const price = Number(priceInput);
    if (priceModal && price > 0) {
      onAddToCart(priceModal, price);
      setPriceModal(null);
      setPriceInput('');
    }
  }

  function startEditCategory(cat: ServiceCategory) {
    setEditingCategory(cat.id);
    setEditCategoryName(cat.name);
    setCategoryMenuOpen(null);
  }

  async function saveEditCategory() {
    if (!editingCategory || !editCategoryName.trim()) return;
    await supabase
      .from('service_categories')
      .update({ name: editCategoryName.trim() })
      .eq('id', editingCategory);
    setCategories((prev) =>
      prev.map((c) => (c.id === editingCategory ? { ...c, name: editCategoryName.trim() } : c))
    );
    setEditingCategory(null);
  }

  async function deleteCategory(catId: string) {
    if (!confirm(t.cashier.confirmDeleteCategory)) return;
    await supabase.from('services').update({ category_id: null }).eq('category_id', catId);
    await supabase.from('service_categories').delete().eq('id', catId);
    setCategoryMenuOpen(null);
    if (activeCategory === catId) {
      const remaining = categories.filter((c) => c.id !== catId);
      setActiveCategory(remaining.length > 0 ? remaining[0].id : null);
    }
    setCategories((prev) => prev.filter((c) => c.id !== catId));
    setServices((prev) =>
      prev.map((s) => (s.category_id === catId ? { ...s, category_id: null } : s))
    );
  }

  async function handleAddCategory() {
    if (!newCategoryName.trim()) return;
    const maxSort = categories.reduce((max, c) => Math.max(max, c.sort_order), 0);
    const { data } = await supabase
      .from('service_categories')
      .insert({ name: newCategoryName.trim(), sort_order: maxSort + 1 })
      .select()
      .maybeSingle();
    if (data) {
      setCategories((prev) => [...prev, data]);
      setActiveCategory(data.id);
    }
    setNewCategoryName('');
    setAddingCategory(false);
  }

  const filtered = activeCategory
    ? services.filter((s) => s.category_id === activeCategory)
    : services;

  if (loading) {
    return (
      <div className="flex-1 flex items-center justify-center">
        <div className="w-8 h-8 border-3 border-rose-200 border-t-rose-500 rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <div className="flex-1 flex flex-col min-h-0">
      <div className={`${isLandscape ? 'ls-cat-scroll' : 'grid grid-cols-2 gap-x-2 gap-y-1.5'} px-1 pb-4 flex-shrink-0`}>
        {categories.map((cat) => {
          const isActive = activeCategory === cat.id;
          const isEditing = editingCategory === cat.id;

          if (isEditing) {
            return (
              <div key={cat.id} className="flex items-center gap-1">
                <input
                  ref={editInputRef}
                  type="text"
                  value={editCategoryName}
                  onChange={(e) => setEditCategoryName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') saveEditCategory();
                    if (e.key === 'Escape') setEditingCategory(null);
                  }}
                  className="flex-1 min-w-0 px-3 py-2 text-sm border-2 border-rose-300 rounded-xl focus:outline-none focus:border-rose-500 bg-white"
                />
                <button
                  onClick={saveEditCategory}
                  className="p-2 rounded-lg bg-rose-500 text-white hover:bg-rose-600 transition-colors flex-shrink-0"
                >
                  <Check className="w-3.5 h-3.5" />
                </button>
                <button
                  onClick={() => setEditingCategory(null)}
                  className="p-2 rounded-lg bg-gray-100 text-gray-500 hover:bg-gray-200 transition-colors flex-shrink-0"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            );
          }

          return (
            <div key={cat.id} className="relative group">
              <button
                onClick={() => setActiveCategory(cat.id)}
                className={`w-full px-3 py-2 rounded-xl text-sm font-medium transition-all duration-200 text-left truncate pr-8
                  ${isActive
                    ? 'bg-rose-500 text-white shadow-md shadow-rose-200'
                    : 'bg-white text-gray-600 hover:bg-gray-50 border border-gray-200'
                  }`}
              >
                {cat.name}
              </button>
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  setCategoryMenuOpen(categoryMenuOpen === cat.id ? null : cat.id);
                }}
                className={`absolute right-1 top-1/2 -translate-y-1/2 p-1 rounded-lg transition-all
                  ${isActive
                    ? 'text-white/70 hover:text-white hover:bg-white/20'
                    : 'text-gray-300 hover:text-gray-500 hover:bg-gray-100 opacity-0 group-hover:opacity-100'
                  }`}
              >
                <MoreVertical className="w-3.5 h-3.5" />
              </button>
              {categoryMenuOpen === cat.id && (
                <div
                  ref={menuRef}
                  className="absolute right-0 top-full mt-1 bg-white rounded-xl shadow-lg border border-gray-100 py-1 z-20 min-w-[120px]"
                >
                  <button
                    onClick={() => startEditCategory(cat)}
                    className="w-full flex items-center gap-2 px-3 py-2 text-sm text-gray-700 hover:bg-gray-50 transition-colors"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                    {t.cashier.editCategory}
                  </button>
                  <button
                    onClick={() => deleteCategory(cat.id)}
                    className="w-full flex items-center gap-2 px-3 py-2 text-sm text-red-500 hover:bg-red-50 transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    {t.cashier.deleteCategory}
                  </button>
                </div>
              )}
            </div>
          );
        })}

        {addingCategory ? (
          <div className="flex items-center gap-1">
            <input
              ref={addInputRef}
              type="text"
              value={newCategoryName}
              onChange={(e) => setNewCategoryName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleAddCategory();
                if (e.key === 'Escape') { setAddingCategory(false); setNewCategoryName(''); }
              }}
              placeholder={t.cashier.categoryName}
              className="flex-1 min-w-0 px-3 py-2 text-sm border-2 border-emerald-300 rounded-xl focus:outline-none focus:border-emerald-500 bg-white"
            />
            <button
              onClick={handleAddCategory}
              disabled={!newCategoryName.trim()}
              className="p-2 rounded-lg bg-emerald-500 text-white hover:bg-emerald-600 transition-colors flex-shrink-0 disabled:opacity-40"
            >
              <Check className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={() => { setAddingCategory(false); setNewCategoryName(''); }}
              className="p-2 rounded-lg bg-gray-100 text-gray-500 hover:bg-gray-200 transition-colors flex-shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        ) : (
          <button
            onClick={() => setAddingCategory(true)}
            className="px-3 py-2 rounded-xl text-sm font-medium border border-dashed border-gray-300 text-gray-400 hover:border-gray-400 hover:text-gray-500 transition-all flex items-center justify-center gap-1.5"
          >
            <Plus className="w-3.5 h-3.5" />
            {t.cashier.addCategory}
          </button>
        )}
      </div>

      <div className={`flex-1 overflow-y-auto grid content-start pb-4 ${
        isLandscape ? 'grid-cols-3 gap-2' : 'grid-cols-2 xl:grid-cols-3 gap-3'
      }`} style={isLandscape ? { WebkitOverflowScrolling: 'touch' } : undefined}>
        {filtered.map((service) => (
          <button
            key={service.id}
            onClick={() => handleServiceClick(service)}
            className={`bg-white text-left border border-gray-100 hover:border-rose-200 hover:shadow-lg hover:shadow-rose-50 transition-all duration-200 group active:scale-[0.97] ${
              isLandscape ? 'rounded-xl p-2.5' : 'rounded-2xl p-4'
            }`}
          >
            <h3 className={`font-semibold text-gray-800 group-hover:text-rose-600 transition-colors ${
              isLandscape ? 'text-xs' : 'text-sm'
            }`}>
              {service.name}
            </h3>
            {!isLandscape && (
              <div className="flex items-center gap-1 mt-1.5 text-xs text-gray-400">
                <Clock className="w-3.5 h-3.5" />
                <span>{service.duration_minutes}{t.cashier.minutes}</span>
              </div>
            )}
            {service.supports_custom_price ? (
              <div className={`flex items-center gap-1 font-medium text-amber-600 ${
                isLandscape ? 'mt-1 text-xs' : 'mt-3 text-sm gap-1.5'
              }`}>
                <Pen className="w-3 h-3" />
                {t.cashier.enterPrice}
              </div>
            ) : (
              <div className={`font-bold text-rose-500 ${
                isLandscape ? 'mt-1 text-sm' : 'mt-3 text-lg'
              }`}>
                ${service.price}
              </div>
            )}
          </button>
        ))}
        {filtered.length === 0 && (
          <div className="col-span-full text-center py-12 text-gray-400">
            {t.cashier.noServices}
          </div>
        )}
      </div>

      {priceModal && (
        <div className="fixed inset-0 bg-black/40 backdrop-blur-sm flex items-center justify-center z-50">
          <div className="bg-white rounded-2xl p-6 w-full max-w-sm shadow-xl mx-4">
            <h3 className="text-lg font-bold text-gray-900 mb-1">{priceModal.name}</h3>
            <p className="text-sm text-gray-400 mb-5">{t.cashier.customPrice}</p>
            <div className="relative mb-5">
              <DollarSign className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-300" />
              <input
                ref={priceInputRef}
                type="number"
                min="0"
                step="0.01"
                value={priceInput}
                onChange={(e) => setPriceInput(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handlePriceConfirm()}
                placeholder="0.00"
                className="w-full pl-10 pr-4 py-3 text-2xl font-bold text-gray-900 border border-gray-200 rounded-xl focus:outline-none focus:border-rose-400 text-center"
              />
            </div>
            <div className="flex gap-2">
              <button
                onClick={() => setPriceModal(null)}
                className="flex-1 py-2.5 border border-gray-200 rounded-xl text-sm font-medium text-gray-600 hover:bg-gray-50 transition-colors"
              >
                {t.cashier.cancel}
              </button>
              <button
                onClick={handlePriceConfirm}
                disabled={!priceInput || Number(priceInput) <= 0}
                className="flex-1 py-2.5 bg-rose-500 text-white rounded-xl text-sm font-medium hover:bg-rose-600 transition-colors disabled:opacity-40"
              >
                {t.cashier.confirm}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
