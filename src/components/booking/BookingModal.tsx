import { useState, useEffect, useMemo } from 'react';
import { supabase } from '../../lib/supabase';
import { useI18n } from '../../i18n/context';
import type { Service, ServiceCategory, Staff } from '../../types/database';
import type { AppointmentWithServices, BookingSettings } from './useBookingData';
import { X, Plus, Trash2, AlertTriangle, Clock } from 'lucide-react';

interface BookingModalProps {
  appointment?: AppointmentWithServices | null;
  initialTime?: { start: Date; end: Date; staffId?: string } | null;
  staffList: Staff[];
  serviceList: Service[];
  categories: ServiceCategory[];
  settings: BookingSettings;
  onClose: () => void;
  onSaved: () => void;
}

interface ServiceRow {
  serviceId: string;
  serviceName: string;
  price: number;
  durationMinutes: number;
  isAddon: boolean;
}

export default function BookingModal({
  appointment,
  initialTime,
  staffList,
  serviceList,
  categories,
  settings,
  onClose,
  onSaved,
}: BookingModalProps) {
  const { t } = useI18n();
  const isEdit = !!appointment;

  const [customerName, setCustomerName] = useState(appointment?.customer_name || '');
  const [customerPhone, setCustomerPhone] = useState(appointment?.customer_phone || '');
  const [staffId, setStaffId] = useState<string | null>(
    appointment?.staff_id || initialTime?.staffId || null
  );
  const [partySize, setPartySize] = useState(appointment?.party_size || 1);
  const [notes, setNotes] = useState(appointment?.notes || '');
  const [startDate, setStartDate] = useState('');
  const [startTime, setStartTime] = useState('');
  const [selectedServices, setSelectedServices] = useState<ServiceRow[]>([]);
  const [saving, setSaving] = useState(false);
  const [conflict, setConflict] = useState(false);
  const [isOldCustomer, setIsOldCustomer] = useState(false);
  const [lastOrderInfo, setLastOrderInfo] = useState('');

  useEffect(() => {
    if (appointment) {
      const s = new Date(appointment.start_time);
      setStartDate(formatDateInput(s));
      setStartTime(formatTimeInput(s));
      setSelectedServices(
        appointment.services.map((svc) => ({
          serviceId: svc.service_id || '',
          serviceName: svc.service_name,
          price: svc.price,
          durationMinutes: svc.duration_minutes,
          isAddon: svc.is_addon,
        }))
      );
    } else if (initialTime) {
      setStartDate(formatDateInput(initialTime.start));
      setStartTime(formatTimeInput(initialTime.start));
    } else {
      const now = new Date();
      setStartDate(formatDateInput(now));
      const h = now.getHours();
      const m = Math.ceil(now.getMinutes() / settings.slot_duration) * settings.slot_duration;
      setStartTime(`${String(h).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`);
    }
  }, [appointment, initialTime, settings.slot_duration]);

  useEffect(() => {
    if (customerPhone.length >= 4) {
      supabase
        .from('orders')
        .select('id, customer_name, created_at, total')
        .eq('customer_phone', customerPhone)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle()
        .then(({ data }) => {
          if (data) {
            setIsOldCustomer(true);
            setLastOrderInfo(`$${Number(data.total).toFixed(0)} - ${new Date(data.created_at).toLocaleDateString()}`);
            if (!customerName && data.customer_name) setCustomerName(data.customer_name);
          } else {
            setIsOldCustomer(false);
            setLastOrderInfo('');
          }
        });
    }
  }, [customerPhone]);

  const totalDuration = useMemo(
    () => selectedServices.reduce((s, svc) => s + svc.durationMinutes, 0),
    [selectedServices]
  );

  const endTime = useMemo(() => {
    if (!startDate || !startTime) return null;
    const d = new Date(`${startDate}T${startTime}`);
    d.setMinutes(d.getMinutes() + (totalDuration || settings.slot_duration));
    return d;
  }, [startDate, startTime, totalDuration, settings.slot_duration]);

  function addService(isAddon: boolean) {
    setSelectedServices((prev) => [
      ...prev,
      { serviceId: '', serviceName: '', price: 0, durationMinutes: 0, isAddon },
    ]);
  }

  function updateService(index: number, serviceId: string) {
    const svc = serviceList.find((s) => s.id === serviceId);
    if (!svc) return;
    setSelectedServices((prev) =>
      prev.map((row, i) =>
        i === index
          ? { ...row, serviceId: svc.id, serviceName: svc.name, price: svc.price, durationMinutes: svc.duration_minutes }
          : row
      )
    );
  }

  function removeService(index: number) {
    setSelectedServices((prev) => prev.filter((_, i) => i !== index));
  }

  async function checkConflict(): Promise<boolean> {
    if (!staffId || !startDate || !startTime || !endTime) return false;
    const start = new Date(`${startDate}T${startTime}`).toISOString();
    const end = endTime.toISOString();

    const { data } = await supabase
      .from('appointments')
      .select('id')
      .eq('staff_id', staffId)
      .not('status', 'in', '("cancelled","no_show","late_cancel")')
      .lt('start_time', end)
      .gt('end_time', start);

    const conflicting = (data || []).filter((a) => !appointment || a.id !== appointment.id);
    return conflicting.length > 0;
  }

  async function handleSave() {
    if (!startDate || !startTime || selectedServices.length === 0) return;
    setSaving(true);

    const hasConflict = await checkConflict();
    if (hasConflict) {
      setConflict(true);
      setSaving(false);
      return;
    }

    const start = new Date(`${startDate}T${startTime}`).toISOString();
    const end = endTime!.toISOString();

    if (isEdit && appointment) {
      await supabase.from('appointments').update({
        customer_name: customerName,
        customer_phone: customerPhone,
        staff_id: staffId,
        start_time: start,
        end_time: end,
        party_size: partySize,
        notes,
        updated_at: new Date().toISOString(),
      }).eq('id', appointment.id);

      await supabase.from('appointment_services').delete().eq('appointment_id', appointment.id);
      if (selectedServices.length > 0) {
        await supabase.from('appointment_services').insert(
          selectedServices.map((svc) => ({
            appointment_id: appointment.id,
            service_id: svc.serviceId || null,
            service_name: svc.serviceName,
            price: svc.price,
            duration_minutes: svc.durationMinutes,
            is_addon: svc.isAddon,
          }))
        );
      }
    } else {
      const { data: newAppt } = await supabase.from('appointments').insert({
        customer_name: customerName,
        customer_phone: customerPhone,
        staff_id: staffId,
        start_time: start,
        end_time: end,
        party_size: partySize,
        notes,
        status: 'confirmed',
      }).select().maybeSingle();

      const appt = newAppt as unknown as { id: string } | null;
      if (appt && selectedServices.length > 0) {
        await supabase.from('appointment_services').insert(
          selectedServices.map((svc) => ({
            appointment_id: appt.id,
            service_id: svc.serviceId || null,
            service_name: svc.serviceName,
            price: svc.price,
            duration_minutes: svc.durationMinutes,
            is_addon: svc.isAddon,
          }))
        );
      }
    }

    setSaving(false);
    onSaved();
  }

  async function handleFindNextSlot() {
    if (!staffId || !endTime) return;
    const { data } = await supabase
      .from('appointments')
      .select('start_time, end_time')
      .eq('staff_id', staffId)
      .not('status', 'in', '("cancelled","no_show","late_cancel")')
      .gte('start_time', new Date(`${startDate}T${startTime}`).toISOString())
      .order('start_time')
      .limit(10);

    if (!data || data.length === 0) return;

    const dur = totalDuration || settings.slot_duration;
    let candidate = new Date(`${startDate}T${startTime}`);
    for (const appt of data) {
      const aStart = new Date(appt.start_time);
      const aEnd = new Date(appt.end_time);
      const candidateEnd = new Date(candidate.getTime() + dur * 60000);
      if (candidateEnd <= aStart) break;
      candidate = new Date(aEnd);
    }
    setStartTime(formatTimeInput(candidate));
    setConflict(false);
  }

  function handleChangeTech() {
    const otherStaff = staffList.filter((s) => s.id !== staffId);
    if (otherStaff.length > 0) {
      setStaffId(otherStaff[0].id);
      setConflict(false);
    }
  }

  const groupedServices = useMemo(() => {
    const groups: Record<string, Service[]> = {};
    for (const svc of serviceList) {
      const catId = svc.category_id || 'uncategorized';
      if (!groups[catId]) groups[catId] = [];
      groups[catId].push(svc);
    }
    return groups;
  }, [serviceList]);

  return (
    <div className="fixed inset-0 bg-black/40 backdrop-blur-sm flex items-center justify-center z-50">
      <div className="bg-white rounded-2xl w-full max-w-xl shadow-xl mx-4 relative max-h-[90vh] overflow-y-auto">
        <div className="sticky top-0 bg-white border-b border-gray-100 px-6 py-4 flex items-center justify-between rounded-t-2xl z-10">
          <h3 className="text-lg font-bold text-gray-900">
            {isEdit ? t.booking.edit : t.booking.newBooking}
          </h3>
          <button onClick={onClose} className="p-1 rounded-lg text-gray-400 hover:text-gray-600 hover:bg-gray-100 transition-colors">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-4">
          {conflict && (
            <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-500 mt-0.5 flex-shrink-0" />
              <div className="flex-1">
                <p className="text-sm font-medium text-amber-800">{t.booking.conflictMsg}</p>
                <div className="flex gap-2 mt-2">
                  <button onClick={handleFindNextSlot} className="px-3 py-1 bg-amber-500 text-white text-xs rounded-lg hover:bg-amber-600 transition-colors">
                    {t.booking.findNextSlot}
                  </button>
                  <button onClick={handleChangeTech} className="px-3 py-1 bg-white border border-amber-300 text-amber-700 text-xs rounded-lg hover:bg-amber-50 transition-colors">
                    {t.booking.changeTech}
                  </button>
                </div>
              </div>
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-sm text-gray-600 mb-1">{t.booking.customerName}</label>
              <input
                type="text"
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                className="w-full px-3 py-2.5 border border-gray-200 rounded-xl text-sm focus:outline-none focus:border-rose-300"
              />
            </div>
            <div>
              <label className="block text-sm text-gray-600 mb-1">{t.booking.customerPhone}</label>
              <input
                type="tel"
                value={customerPhone}
                onChange={(e) => setCustomerPhone(e.target.value)}
                className="w-full px-3 py-2.5 border border-gray-200 rounded-xl text-sm focus:outline-none focus:border-rose-300"
              />
              {isOldCustomer && (
                <p className="text-xs text-emerald-600 mt-1">
                  {t.booking.oldCustomer} -- {t.booking.lastVisit}: {lastOrderInfo}
                </p>
              )}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-sm text-gray-600 mb-1">{t.orders.time}</label>
              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="w-full px-3 py-2.5 border border-gray-200 rounded-xl text-sm focus:outline-none focus:border-rose-300"
              />
            </div>
            <div>
              <label className="block text-sm text-gray-600 mb-1">&nbsp;</label>
              <input
                type="time"
                value={startTime}
                step={settings.slot_duration * 60}
                onChange={(e) => { setStartTime(e.target.value); setConflict(false); }}
                className="w-full px-3 py-2.5 border border-gray-200 rounded-xl text-sm focus:outline-none focus:border-rose-300"
              />
            </div>
          </div>

          <div>
            <label className="block text-sm text-gray-600 mb-1">{t.booking.selectTech}</label>
            <div className="flex gap-1.5 flex-wrap">
              <button
                type="button"
                onClick={() => setStaffId(null)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${
                  staffId === null ? 'bg-rose-500 text-white' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                }`}
              >
                {t.booking.noPreference}
              </button>
              {staffList.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => { setStaffId(s.id); setConflict(false); }}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${
                    staffId === s.id ? 'bg-rose-500 text-white' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                  }`}
                >
                  {s.name}
                </button>
              ))}
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-sm text-gray-600">{t.booking.selectService}</label>
              <div className="flex items-center gap-2 text-xs text-gray-500">
                <Clock className="w-3.5 h-3.5" />
                {t.booking.estimatedDuration}: {totalDuration} {t.booking.minutes}
              </div>
            </div>
            <div className="space-y-2">
              {selectedServices.map((row, idx) => (
                <div key={idx} className="flex items-center gap-2">
                  <span className={`text-xs px-1.5 py-0.5 rounded ${row.isAddon ? 'bg-sky-50 text-sky-600' : 'bg-rose-50 text-rose-600'}`}>
                    {row.isAddon ? t.booking.addOnService : t.booking.mainService}
                  </span>
                  <select
                    value={row.serviceId}
                    onChange={(e) => updateService(idx, e.target.value)}
                    className="flex-1 px-3 py-2 border border-gray-200 rounded-xl text-sm focus:outline-none focus:border-rose-300 bg-white"
                  >
                    <option value="">{t.booking.selectService}</option>
                    {categories.map((cat) => (
                      <optgroup key={cat.id} label={cat.name}>
                        {(groupedServices[cat.id] || []).map((svc) => (
                          <option key={svc.id} value={svc.id}>
                            {svc.name} - ${svc.price} ({svc.duration_minutes}{t.booking.minutes})
                          </option>
                        ))}
                      </optgroup>
                    ))}
                    {groupedServices['uncategorized'] && (
                      <optgroup label="--">
                        {groupedServices['uncategorized'].map((svc) => (
                          <option key={svc.id} value={svc.id}>
                            {svc.name} - ${svc.price} ({svc.duration_minutes}{t.booking.minutes})
                          </option>
                        ))}
                      </optgroup>
                    )}
                  </select>
                  <button onClick={() => removeService(idx)} className="p-1.5 text-gray-400 hover:text-red-500 transition-colors">
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
              <div className="flex gap-2">
                {selectedServices.filter((s) => !s.isAddon).length === 0 && (
                  <button
                    onClick={() => addService(false)}
                    className="flex items-center gap-1 px-3 py-1.5 bg-rose-50 text-rose-600 rounded-lg text-xs font-medium hover:bg-rose-100 transition-colors"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    {t.booking.mainService}
                  </button>
                )}
                <button
                  onClick={() => addService(true)}
                  className="flex items-center gap-1 px-3 py-1.5 bg-sky-50 text-sky-600 rounded-lg text-xs font-medium hover:bg-sky-100 transition-colors"
                >
                  <Plus className="w-3.5 h-3.5" />
                  {t.booking.addAddon}
                </button>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-sm text-gray-600 mb-1">{t.booking.partySize}</label>
              <input
                type="number"
                min={1}
                max={6}
                value={partySize}
                onChange={(e) => setPartySize(Number(e.target.value) || 1)}
                className="w-full px-3 py-2.5 border border-gray-200 rounded-xl text-sm focus:outline-none focus:border-rose-300"
              />
            </div>
            <div>
              <label className="block text-sm text-gray-600 mb-1">{t.booking.bookingNotes}</label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="w-full px-3 py-2.5 border border-gray-200 rounded-xl text-sm focus:outline-none focus:border-rose-300"
              />
            </div>
          </div>
        </div>

        <div className="sticky bottom-0 bg-white border-t border-gray-100 px-6 py-4 flex gap-2 rounded-b-2xl">
          <button
            onClick={onClose}
            className="flex-1 py-2.5 border border-gray-200 rounded-xl text-sm font-medium text-gray-600 hover:bg-gray-50 transition-colors"
          >
            {t.booking.cancel}
          </button>
          <button
            onClick={handleSave}
            disabled={saving || selectedServices.length === 0 || !startDate || !startTime}
            className="flex-1 py-2.5 bg-rose-500 text-white rounded-xl text-sm font-medium hover:bg-rose-600 transition-colors disabled:opacity-60"
          >
            {saving ? t.cashier.processing : t.booking.save}
          </button>
        </div>
      </div>
    </div>
  );
}

function formatDateInput(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function formatTimeInput(d: Date): string {
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}
