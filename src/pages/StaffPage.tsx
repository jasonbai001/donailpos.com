import { useState, useEffect } from 'react';
import { supabase } from '../lib/supabase';
import { useI18n } from '../i18n/context';
import type { Staff, StaffSchedule } from '../types/database';
import StaffDetailModal from '../components/staff/StaffDetailModal';
import {
  Plus, Pencil, Power, X, Phone, User, Clock, Calendar,
  ClipboardList, DollarSign, TrendingUp, AlertCircle, ChevronRight,
} from 'lucide-react';

interface StaffStats {
  weeklyOrders: number;
  weeklyRevenue: number;
  weeklyTips: number;
  weeklyCommission: number;
  unsettledTips: number;
  unsettledCommission: number;
}

function getWeekStart() {
  const now = new Date();
  const day = now.getDay();
  const diff = day === 0 ? 6 : day - 1;
  const start = new Date(now);
  start.setDate(now.getDate() - diff);
  start.setHours(0, 0, 0, 0);
  return start.toISOString();
}

export default function StaffPage() {
  const { t, locale } = useI18n();
  const [staffList, setStaffList] = useState<Staff[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [editingStaff, setEditingStaff] = useState<Staff | null>(null);
  const [form, setForm] = useState({ name: '', phone: '', commission_rate: '0', station: '' });
  const [staffStats, setStaffStats] = useState<Record<string, StaffStats>>({});
  const [schedules, setSchedules] = useState<StaffSchedule[]>([]);
  const [showScheduleForm, setShowScheduleForm] = useState(false);
  const [scheduleStaffId, setScheduleStaffId] = useState<string | null>(null);
  const [scheduleForm, setScheduleForm] = useState({ start_time: '09:00', end_time: '18:00', station: '' });
  const [detailStaff, setDetailStaff] = useState<Staff | null>(null);

  const dateLocale = locale === 'zh' ? 'zh-CN' : 'en-US';
  const today = new Date().toISOString().split('T')[0];

  useEffect(() => {
    loadData();
  }, []);

  async function loadData() {
    setLoading(true);
    const [staffRes, scheduleRes] = await Promise.all([
      supabase.from('staff').select('*').order('created_at'),
      supabase.from('staff_schedules').select('*').eq('work_date', today),
    ]);
    if (staffRes.data) {
      setStaffList(staffRes.data);
      await loadStats(staffRes.data);
    }
    if (scheduleRes.data) setSchedules(scheduleRes.data);
    setLoading(false);
  }

  async function loadStats(staffData: Staff[]) {
    const weekStart = getWeekStart();

    const [weeklyRes, unsettledRes] = await Promise.all([
      supabase
        .from('orders')
        .select('id, staff_id, assistant_staff_id, split_ratio, total, tip_amount, tip_to_staff, subtotal, discount, commission_settled')
        .gte('created_at', weekStart)
        .eq('status', 'completed'),
      supabase
        .from('orders')
        .select('id, staff_id, assistant_staff_id, split_ratio, total, tip_amount, tip_to_staff, subtotal, discount')
        .eq('status', 'completed')
        .eq('commission_settled', false),
    ]);

    const rateMap: Record<string, number> = {};
    for (const s of staffData) rateMap[s.id] = s.commission_rate;

    const stats: Record<string, StaffStats> = {};
    for (const s of staffData) {
      stats[s.id] = {
        weeklyOrders: 0, weeklyRevenue: 0, weeklyTips: 0, weeklyCommission: 0,
        unsettledTips: 0, unsettledCommission: 0,
      };
    }

    for (const o of weeklyRes.data || []) {
      const serviceRevenue = Math.max(0, Number(o.subtotal) - Number(o.discount));
      const tip = Number(o.tip_amount);

      if (o.staff_id && stats[o.staff_id]) {
        stats[o.staff_id].weeklyOrders += 1;
        stats[o.staff_id].weeklyRevenue += Number(o.total);
        stats[o.staff_id].weeklyTips += tip;
        const ratio = o.assistant_staff_id ? (o.split_ratio / 100) : 1;
        let commBase = serviceRevenue * ratio;
        if (o.tip_to_staff) commBase += tip * ratio;
        stats[o.staff_id].weeklyCommission += commBase * ((rateMap[o.staff_id] || 0) / 100);
      }

      if (o.assistant_staff_id && stats[o.assistant_staff_id]) {
        const assistRatio = 1 - (o.split_ratio / 100);
        let commBase = serviceRevenue * assistRatio;
        if (o.tip_to_staff) commBase += tip * assistRatio;
        stats[o.assistant_staff_id].weeklyCommission += commBase * ((rateMap[o.assistant_staff_id] || 0) / 100);
      }
    }

    for (const o of unsettledRes.data || []) {
      const serviceRevenue = Math.max(0, Number(o.subtotal) - Number(o.discount));
      const tip = Number(o.tip_amount);

      if (o.staff_id && stats[o.staff_id]) {
        stats[o.staff_id].unsettledTips += tip;
        const ratio = o.assistant_staff_id ? (o.split_ratio / 100) : 1;
        let commBase = serviceRevenue * ratio;
        if (o.tip_to_staff) commBase += tip * ratio;
        stats[o.staff_id].unsettledCommission += commBase * ((rateMap[o.staff_id] || 0) / 100);
      }

      if (o.assistant_staff_id && stats[o.assistant_staff_id]) {
        const assistRatio = 1 - (o.split_ratio / 100);
        let commBase = serviceRevenue * assistRatio;
        if (o.tip_to_staff) commBase += tip * assistRatio;
        stats[o.assistant_staff_id].unsettledCommission += commBase * ((rateMap[o.assistant_staff_id] || 0) / 100);
      }
    }

    setStaffStats(stats);
  }

  function openAddForm() {
    setEditingStaff(null);
    setForm({ name: '', phone: '', commission_rate: '0', station: '' });
    setShowForm(true);
  }

  function openEditForm(staff: Staff) {
    setEditingStaff(staff);
    setForm({
      name: staff.name,
      phone: staff.phone,
      commission_rate: String(staff.commission_rate),
      station: staff.station,
    });
    setShowForm(true);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const payload = {
      name: form.name,
      phone: form.phone,
      commission_rate: Number(form.commission_rate) || 0,
      station: form.station,
    };
    if (editingStaff) {
      await supabase.from('staff').update(payload).eq('id', editingStaff.id);
    } else {
      await supabase.from('staff').insert(payload);
    }
    setShowForm(false);
    loadData();
  }

  async function toggleActive(staff: Staff) {
    await supabase.from('staff').update({ is_active: !staff.is_active }).eq('id', staff.id);
    loadData();
  }

  function openScheduleForm(staffId: string) {
    setScheduleStaffId(staffId);
    const existing = schedules.find((s) => s.staff_id === staffId);
    if (existing) {
      setScheduleForm({
        start_time: existing.start_time,
        end_time: existing.end_time,
        station: existing.station,
      });
    } else {
      setScheduleForm({ start_time: '09:00', end_time: '18:00', station: '' });
    }
    setShowScheduleForm(true);
  }

  async function handleScheduleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!scheduleStaffId) return;
    const existing = schedules.find((s) => s.staff_id === scheduleStaffId);
    if (existing) {
      await supabase
        .from('staff_schedules')
        .update({ ...scheduleForm })
        .eq('id', existing.id);
    } else {
      await supabase.from('staff_schedules').insert({
        staff_id: scheduleStaffId,
        work_date: today,
        ...scheduleForm,
      });
    }
    setShowScheduleForm(false);
    const { data } = await supabase.from('staff_schedules').select('*').eq('work_date', today);
    if (data) setSchedules(data);
  }

  if (loading) {
    return (
      <div className="h-full flex items-center justify-center">
        <div className="w-8 h-8 border-3 border-rose-200 border-t-rose-500 rounded-full animate-spin" />
      </div>
    );
  }

  const scheduledStaff = schedules.map((s) => s.staff_id);

  return (
    <div className="p-6 h-full overflow-y-auto">
      <div className="flex items-center justify-between mb-5">
        <h2 className="text-xl font-bold text-gray-900">{t.staff.title}</h2>
        <button
          onClick={openAddForm}
          className="flex items-center gap-1.5 px-4 py-2 bg-rose-500 text-white rounded-xl text-sm font-medium hover:bg-rose-600 transition-colors shadow-md shadow-rose-200"
        >
          <Plus className="w-4 h-4" />
          {t.staff.addStaff}
        </button>
      </div>

      <div className="bg-white rounded-2xl border border-gray-100 p-5 mb-5">
        <div className="flex items-center justify-between mb-3">
          <h3 className="font-semibold text-gray-900 flex items-center gap-2">
            <Calendar className="w-4.5 h-4.5 text-rose-500" />
            {t.staff.todaySchedule}
          </h3>
          <span className="text-xs text-gray-400">
            {new Date().toLocaleDateString(dateLocale, { weekday: 'long', month: 'long', day: 'numeric' })}
          </span>
        </div>
        {schedules.length === 0 ? (
          <p className="text-sm text-gray-400 text-center py-4">{t.staff.noSchedule}</p>
        ) : (
          <div className="flex gap-3 flex-wrap">
            {schedules.map((sch) => {
              const staff = staffList.find((s) => s.id === sch.staff_id);
              if (!staff) return null;
              return (
                <div key={sch.id} className="flex items-center gap-2 bg-emerald-50 rounded-xl px-3 py-2">
                  <div className="w-7 h-7 rounded-lg bg-emerald-500 flex items-center justify-center text-xs font-bold text-white">
                    {staff.name.charAt(0)}
                  </div>
                  <div>
                    <p className="text-sm font-medium text-gray-800">{staff.name}</p>
                    <p className="text-xs text-gray-500">
                      {sch.start_time} - {sch.end_time}
                      {sch.station && ` | ${sch.station}`}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <div className="grid grid-cols-2 xl:grid-cols-3 gap-4">
        {staffList.map((staff) => {
          const stat = staffStats[staff.id] || {
            weeklyOrders: 0, weeklyRevenue: 0, weeklyTips: 0, weeklyCommission: 0,
            unsettledTips: 0, unsettledCommission: 0,
          };
          const isScheduled = scheduledStaff.includes(staff.id);
          const hasUnsettled = stat.unsettledTips > 0 || stat.unsettledCommission > 0;

          return (
            <div
              key={staff.id}
              className={`bg-white rounded-2xl border p-5 transition-all ${
                staff.is_active ? 'border-gray-100' : 'border-gray-100 opacity-60'
              }`}
            >
              <div className="flex items-start justify-between mb-4">
                <div className="flex items-center gap-3">
                  <div
                    className={`w-12 h-12 rounded-xl flex items-center justify-center text-lg font-bold text-white ${
                      staff.is_active ? 'bg-rose-400' : 'bg-gray-300'
                    }`}
                  >
                    {staff.name.charAt(0)}
                  </div>
                  <div>
                    <h3 className="font-semibold text-gray-900">{staff.name}</h3>
                    {staff.phone && (
                      <p className="text-xs text-gray-400 flex items-center gap-1 mt-0.5">
                        <Phone className="w-3 h-3" />
                        {staff.phone}
                      </p>
                    )}
                  </div>
                </div>
                <div className="flex flex-col items-end gap-1">
                  <span
                    className={`px-2 py-0.5 rounded-full text-xs font-medium ${
                      staff.is_active ? 'bg-green-50 text-green-700' : 'bg-gray-100 text-gray-500'
                    }`}
                  >
                    {staff.is_active ? t.staff.active : t.staff.inactive}
                  </span>
                  {isScheduled && (
                    <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-emerald-50 text-emerald-700">
                      {t.staff.onDuty}
                    </span>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2 mb-3">
                <div className="bg-gray-50 rounded-xl p-2.5 text-center">
                  <div className="flex items-center justify-center gap-1 mb-1">
                    <ClipboardList className="w-3 h-3 text-gray-400" />
                  </div>
                  <p className="text-lg font-bold text-gray-900">{stat.weeklyOrders}</p>
                  <p className="text-xs text-gray-500">{t.staff.weeklyOrders}</p>
                </div>
                <div className="bg-gray-50 rounded-xl p-2.5 text-center">
                  <div className="flex items-center justify-center gap-1 mb-1">
                    <DollarSign className="w-3 h-3 text-rose-400" />
                  </div>
                  <p className="text-lg font-bold text-rose-500">${stat.weeklyRevenue.toFixed(0)}</p>
                  <p className="text-xs text-gray-500">{t.staff.weeklyRevenue}</p>
                </div>
                <div className="bg-gray-50 rounded-xl p-2.5 text-center">
                  <div className="flex items-center justify-center gap-1 mb-1">
                    <TrendingUp className="w-3 h-3 text-emerald-400" />
                  </div>
                  <p className="text-lg font-bold text-emerald-500">
                    ${(stat.weeklyTips + stat.weeklyCommission).toFixed(0)}
                  </p>
                  <p className="text-xs text-gray-500">{t.staff.weeklyTips}/{t.staff.weeklyCommission}</p>
                </div>
              </div>

              {hasUnsettled && (
                <div className="mb-3 bg-amber-50 rounded-xl p-3 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 text-amber-500" />
                    <span className="text-xs font-medium text-amber-700">{t.staff.unsettledTotal}</span>
                  </div>
                  <span className="text-sm font-bold text-amber-700">
                    ${(stat.unsettledTips + stat.unsettledCommission).toFixed(2)}
                  </span>
                </div>
              )}

              <div className="flex items-center justify-between text-xs text-gray-500 mb-3 px-1">
                <span>{t.staff.commission}: {staff.commission_rate}%</span>
                {staff.station && <span>{t.staff.stationLabel}: {staff.station}</span>}
              </div>

              <div className="flex gap-2">
                <button
                  onClick={() => setDetailStaff(staff)}
                  className="flex-1 flex items-center justify-center gap-1.5 py-2 bg-gray-900 text-white rounded-xl text-sm font-medium hover:bg-gray-800 transition-colors"
                >
                  {t.staff.viewDetail}
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
                <button
                  onClick={() => openEditForm(staff)}
                  className="flex items-center justify-center gap-1.5 px-3 py-2 border border-gray-200 rounded-xl text-sm text-gray-600 hover:bg-gray-50 transition-colors"
                >
                  <Pencil className="w-3.5 h-3.5" />
                </button>
                <button
                  onClick={() => openScheduleForm(staff.id)}
                  className="flex items-center justify-center gap-1.5 px-3 py-2 border border-sky-200 text-sky-600 rounded-xl text-sm hover:bg-sky-50 transition-colors"
                >
                  <Clock className="w-3.5 h-3.5" />
                </button>
                <button
                  onClick={() => toggleActive(staff)}
                  className={`flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-sm transition-colors ${
                    staff.is_active
                      ? 'border border-red-200 text-red-600 hover:bg-red-50'
                      : 'border border-green-200 text-green-600 hover:bg-green-50'
                  }`}
                >
                  <Power className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {detailStaff && (
        <StaffDetailModal
          staff={detailStaff}
          onClose={() => setDetailStaff(null)}
          onSettled={() => loadStats(staffList)}
        />
      )}

      {showForm && (
        <div className="fixed inset-0 bg-black/40 backdrop-blur-sm flex items-center justify-center z-50">
          <div className="bg-white rounded-2xl p-6 w-full max-w-md shadow-xl mx-4 relative">
            <button
              onClick={() => setShowForm(false)}
              className="absolute top-4 right-4 p-1 rounded-lg text-gray-400 hover:text-gray-600 hover:bg-gray-100 transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
            <h3 className="text-lg font-bold text-gray-900 mb-4">
              {editingStaff ? t.staff.editStaff : t.staff.addStaffTitle}
            </h3>
            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="block text-sm text-gray-600 mb-1">{t.staff.name}</label>
                <div className="relative">
                  <User className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-300" />
                  <input
                    type="text"
                    required
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    className="w-full pl-9 pr-3 py-2.5 border border-gray-200 rounded-xl text-sm focus:outline-none focus:border-rose-300"
                    autoFocus
                  />
                </div>
              </div>
              <div>
                <label className="block text-sm text-gray-600 mb-1">{t.staff.phone}</label>
                <div className="relative">
                  <Phone className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-300" />
                  <input
                    type="tel"
                    value={form.phone}
                    onChange={(e) => setForm({ ...form, phone: e.target.value })}
                    className="w-full pl-9 pr-3 py-2.5 border border-gray-200 rounded-xl text-sm focus:outline-none focus:border-rose-300"
                    placeholder={t.staff.phonePlaceholder}
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-sm text-gray-600 mb-1">{t.staff.commissionRate}</label>
                  <input
                    type="number"
                    min="0"
                    max="100"
                    value={form.commission_rate}
                    onChange={(e) => setForm({ ...form, commission_rate: e.target.value })}
                    className="w-full px-3 py-2.5 border border-gray-200 rounded-xl text-sm focus:outline-none focus:border-rose-300"
                  />
                </div>
                <div>
                  <label className="block text-sm text-gray-600 mb-1">{t.staff.stationLabel}</label>
                  <input
                    type="text"
                    value={form.station}
                    onChange={(e) => setForm({ ...form, station: e.target.value })}
                    className="w-full px-3 py-2.5 border border-gray-200 rounded-xl text-sm focus:outline-none focus:border-rose-300"
                    placeholder="A1"
                  />
                </div>
              </div>
              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowForm(false)}
                  className="flex-1 py-2.5 border border-gray-200 rounded-xl text-sm font-medium text-gray-600 hover:bg-gray-50 transition-colors"
                >
                  {t.staff.cancel}
                </button>
                <button
                  type="submit"
                  className="flex-1 py-2.5 bg-rose-500 text-white rounded-xl text-sm font-medium hover:bg-rose-600 transition-colors"
                >
                  {editingStaff ? t.staff.save : t.staff.add}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {showScheduleForm && (
        <div className="fixed inset-0 bg-black/40 backdrop-blur-sm flex items-center justify-center z-50">
          <div className="bg-white rounded-2xl p-6 w-full max-w-sm shadow-xl mx-4 relative">
            <button
              onClick={() => setShowScheduleForm(false)}
              className="absolute top-4 right-4 p-1 rounded-lg text-gray-400 hover:text-gray-600 hover:bg-gray-100 transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
            <h3 className="text-lg font-bold text-gray-900 mb-1">{t.staff.addSchedule}</h3>
            <p className="text-sm text-gray-400 mb-4">
              {staffList.find((s) => s.id === scheduleStaffId)?.name} - {new Date().toLocaleDateString(dateLocale)}
            </p>
            <form onSubmit={handleScheduleSubmit} className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-sm text-gray-600 mb-1">{t.staff.startTime}</label>
                  <input
                    type="time"
                    value={scheduleForm.start_time}
                    onChange={(e) => setScheduleForm({ ...scheduleForm, start_time: e.target.value })}
                    className="w-full px-3 py-2.5 border border-gray-200 rounded-xl text-sm focus:outline-none focus:border-rose-300"
                  />
                </div>
                <div>
                  <label className="block text-sm text-gray-600 mb-1">{t.staff.endTime}</label>
                  <input
                    type="time"
                    value={scheduleForm.end_time}
                    onChange={(e) => setScheduleForm({ ...scheduleForm, end_time: e.target.value })}
                    className="w-full px-3 py-2.5 border border-gray-200 rounded-xl text-sm focus:outline-none focus:border-rose-300"
                  />
                </div>
              </div>
              <div>
                <label className="block text-sm text-gray-600 mb-1">{t.staff.stationLabel}</label>
                <input
                  type="text"
                  value={scheduleForm.station}
                  onChange={(e) => setScheduleForm({ ...scheduleForm, station: e.target.value })}
                  className="w-full px-3 py-2.5 border border-gray-200 rounded-xl text-sm focus:outline-none focus:border-rose-300"
                  placeholder="A1"
                />
              </div>
              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowScheduleForm(false)}
                  className="flex-1 py-2.5 border border-gray-200 rounded-xl text-sm font-medium text-gray-600 hover:bg-gray-50 transition-colors"
                >
                  {t.staff.cancel}
                </button>
                <button
                  type="submit"
                  className="flex-1 py-2.5 bg-rose-500 text-white rounded-xl text-sm font-medium hover:bg-rose-600 transition-colors"
                >
                  {t.staff.save}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
