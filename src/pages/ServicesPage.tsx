import { useState, useEffect } from 'react';
import { supabase } from '../lib/supabase';
import { useI18n } from '../i18n/context';
import type { Service, ServiceCategory } from '../types/database';
import { Plus, Pencil, Power, X, FolderPlus } from 'lucide-react';

export default function ServicesPage() {
  const { t } = useI18n();
  const [categories, setCategories] = useState<ServiceCategory[]>([]);
  const [services, setServices] = useState<Service[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [showCategoryForm, setShowCategoryForm] = useState(false);
  const [editingService, setEditingService] = useState<Service | null>(null);
  const [form, setForm] = useState({
    name: '',
    price: '',
    duration_minutes: '30',
    category_id: '',
  });
  const [newCategoryName, setNewCategoryName] = useState('');

  useEffect(() => {
    loadData();
  }, []);

  async function loadData() {
    setLoading(true);
    const [catRes, svcRes] = await Promise.all([
      supabase.from('service_categories').select('*').order('sort_order'),
      supabase.from('services').select('*').order('name'),
    ]);
    if (catRes.data) setCategories(catRes.data);
    if (svcRes.data) setServices(svcRes.data);
    setLoading(false);
  }

  function openAddForm() {
    setEditingService(null);
    setForm({ name: '', price: '', duration_minutes: '30', category_id: categories[0]?.id || '' });
    setShowForm(true);
  }

  function openEditForm(service: Service) {
    setEditingService(service);
    setForm({
      name: service.name,
      price: String(service.price),
      duration_minutes: String(service.duration_minutes),
      category_id: service.category_id || '',
    });
    setShowForm(true);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const payload = {
      name: form.name,
      price: Number(form.price),
      duration_minutes: Number(form.duration_minutes),
      category_id: form.category_id || null,
    };

    if (editingService) {
      await supabase.from('services').update(payload).eq('id', editingService.id);
    } else {
      await supabase.from('services').insert(payload);
    }

    setShowForm(false);
    loadData();
  }

  async function toggleActive(service: Service) {
    await supabase.from('services').update({ is_active: !service.is_active }).eq('id', service.id);
    loadData();
  }

  async function addCategory(e: React.FormEvent) {
    e.preventDefault();
    if (!newCategoryName.trim()) return;
    await supabase.from('service_categories').insert({
      name: newCategoryName.trim(),
      sort_order: categories.length,
    });
    setNewCategoryName('');
    setShowCategoryForm(false);
    loadData();
  }

  const grouped = categories.map((cat) => ({
    ...cat,
    services: services.filter((s) => s.category_id === cat.id),
  }));

  if (loading) {
    return (
      <div className="h-full flex items-center justify-center">
        <div className="w-8 h-8 border-3 border-rose-200 border-t-rose-500 rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <div className="p-6 h-full overflow-y-auto">
      <div className="flex items-center justify-between mb-5">
        <h2 className="text-xl font-bold text-gray-900">{t.services.title}</h2>
        <div className="flex gap-2">
          <button
            onClick={() => setShowCategoryForm(true)}
            className="flex items-center gap-1.5 px-4 py-2 bg-white border border-gray-200 rounded-xl text-sm font-medium text-gray-700 hover:bg-gray-50 transition-colors"
          >
            <FolderPlus className="w-4 h-4" />
            {t.services.addCategory}
          </button>
          <button
            onClick={openAddForm}
            className="flex items-center gap-1.5 px-4 py-2 bg-rose-500 text-white rounded-xl text-sm font-medium hover:bg-rose-600 transition-colors shadow-md shadow-rose-200"
          >
            <Plus className="w-4 h-4" />
            {t.services.addService}
          </button>
        </div>
      </div>

      <div className="space-y-6">
        {grouped.map((cat) => (
          <div key={cat.id}>
            <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider mb-3">
              {cat.name}
            </h3>
            <div className="bg-white rounded-2xl border border-gray-100 overflow-hidden">
              {cat.services.length === 0 ? (
                <p className="text-sm text-gray-400 px-5 py-4">{t.services.noServices}</p>
              ) : (
                <table className="w-full">
                  <thead>
                    <tr className="text-xs text-gray-500 border-b border-gray-100">
                      <th className="text-left px-5 py-3 font-medium">{t.services.name}</th>
                      <th className="text-right px-5 py-3 font-medium">{t.services.price}</th>
                      <th className="text-right px-5 py-3 font-medium">{t.services.duration}</th>
                      <th className="text-center px-5 py-3 font-medium">{t.services.statusLabel}</th>
                      <th className="text-right px-5 py-3 font-medium">{t.services.actions}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {cat.services.map((service) => (
                      <tr
                        key={service.id}
                        className="border-b border-gray-50 last:border-0 hover:bg-gray-50 transition-colors"
                      >
                        <td className="px-5 py-3 text-sm font-medium text-gray-800">
                          {service.name}
                        </td>
                        <td className="px-5 py-3 text-sm text-rose-500 font-semibold text-right">
                          ${service.price}
                        </td>
                        <td className="px-5 py-3 text-sm text-gray-500 text-right">
                          {service.duration_minutes}{t.services.minutes}
                        </td>
                        <td className="px-5 py-3 text-center">
                          <span
                            className={`inline-flex px-2 py-0.5 rounded-full text-xs font-medium
                            ${service.is_active
                              ? 'bg-green-50 text-green-700'
                              : 'bg-gray-100 text-gray-500'
                            }`}
                          >
                            {service.is_active ? t.services.active : t.services.inactive}
                          </span>
                        </td>
                        <td className="px-5 py-3 text-right">
                          <div className="flex items-center justify-end gap-1">
                            <button
                              onClick={() => openEditForm(service)}
                              className="p-1.5 rounded-lg text-gray-400 hover:text-rose-500 hover:bg-rose-50 transition-colors"
                            >
                              <Pencil className="w-4 h-4" />
                            </button>
                            <button
                              onClick={() => toggleActive(service)}
                              className={`p-1.5 rounded-lg transition-colors ${
                                service.is_active
                                  ? 'text-gray-400 hover:text-red-500 hover:bg-red-50'
                                  : 'text-gray-400 hover:text-green-500 hover:bg-green-50'
                              }`}
                            >
                              <Power className="w-4 h-4" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        ))}
      </div>

      {showForm && (
        <Modal onClose={() => setShowForm(false)}>
          <h3 className="text-lg font-bold text-gray-900 mb-4">
            {editingService ? t.services.editService : t.services.addServiceTitle}
          </h3>
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-sm text-gray-600 mb-1">{t.services.serviceName}</label>
              <input
                type="text"
                required
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                className="w-full px-3 py-2 border border-gray-200 rounded-xl text-sm focus:outline-none focus:border-rose-300"
              />
            </div>
            <div>
              <label className="block text-sm text-gray-600 mb-1">{t.services.category}</label>
              <select
                value={form.category_id}
                onChange={(e) => setForm({ ...form, category_id: e.target.value })}
                className="w-full px-3 py-2 border border-gray-200 rounded-xl text-sm focus:outline-none focus:border-rose-300"
              >
                <option value="">{t.services.uncategorized}</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-sm text-gray-600 mb-1">{t.services.priceLabel}</label>
                <input
                  type="number"
                  required
                  min="0"
                  value={form.price}
                  onChange={(e) => setForm({ ...form, price: e.target.value })}
                  className="w-full px-3 py-2 border border-gray-200 rounded-xl text-sm focus:outline-none focus:border-rose-300"
                />
              </div>
              <div>
                <label className="block text-sm text-gray-600 mb-1">{t.services.durationLabel}</label>
                <input
                  type="number"
                  required
                  min="1"
                  value={form.duration_minutes}
                  onChange={(e) => setForm({ ...form, duration_minutes: e.target.value })}
                  className="w-full px-3 py-2 border border-gray-200 rounded-xl text-sm focus:outline-none focus:border-rose-300"
                />
              </div>
            </div>
            <div className="flex gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowForm(false)}
                className="flex-1 py-2.5 border border-gray-200 rounded-xl text-sm font-medium text-gray-600 hover:bg-gray-50 transition-colors"
              >
                {t.services.cancel}
              </button>
              <button
                type="submit"
                className="flex-1 py-2.5 bg-rose-500 text-white rounded-xl text-sm font-medium hover:bg-rose-600 transition-colors"
              >
                {editingService ? t.services.save : t.services.add}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {showCategoryForm && (
        <Modal onClose={() => setShowCategoryForm(false)}>
          <h3 className="text-lg font-bold text-gray-900 mb-4">{t.services.addCategoryTitle}</h3>
          <form onSubmit={addCategory} className="space-y-4">
            <div>
              <label className="block text-sm text-gray-600 mb-1">{t.services.categoryName}</label>
              <input
                type="text"
                required
                value={newCategoryName}
                onChange={(e) => setNewCategoryName(e.target.value)}
                className="w-full px-3 py-2 border border-gray-200 rounded-xl text-sm focus:outline-none focus:border-rose-300"
                autoFocus
              />
            </div>
            <div className="flex gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowCategoryForm(false)}
                className="flex-1 py-2.5 border border-gray-200 rounded-xl text-sm font-medium text-gray-600 hover:bg-gray-50 transition-colors"
              >
                {t.services.cancel}
              </button>
              <button
                type="submit"
                className="flex-1 py-2.5 bg-rose-500 text-white rounded-xl text-sm font-medium hover:bg-rose-600 transition-colors"
              >
                {t.services.add}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}

function Modal({ children, onClose }: { children: React.ReactNode; onClose: () => void }) {
  return (
    <div className="fixed inset-0 bg-black/40 backdrop-blur-sm flex items-center justify-center z-50">
      <div className="bg-white rounded-2xl p-6 w-full max-w-md shadow-xl mx-4 relative">
        <button
          onClick={onClose}
          className="absolute top-4 right-4 p-1 rounded-lg text-gray-400 hover:text-gray-600 hover:bg-gray-100 transition-colors"
        >
          <X className="w-5 h-5" />
        </button>
        {children}
      </div>
    </div>
  );
}
