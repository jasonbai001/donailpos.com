import { useState, useEffect } from 'react';
import { supabase } from '../../lib/supabase';
import { useI18n } from '../../i18n/context';
import type { Staff, CustomerRiskRecord } from '../../types/database';
import type { AppointmentWithServices, BookingSettings } from './useBookingData';
import { computeRiskLevel } from './useBookingData';
import { STATUS_COLORS } from './AppointmentCard';
import {
  X, Clock, User, Phone, Pencil, Trash2, CheckCircle2,
  LogIn, XCircle, Ban, ShieldAlert, FileText
} from 'lucide-react';

interface AppointmentDetailProps {
  appointment: AppointmentWithServices;
  staffList: Staff[];
  settings: BookingSettings;
  onClose: () => void;
  onEdit: () => void;
  onDeleted: () => void;
  onStatusChanged: () => void;
  onCheckinAndOrder: (apptId: string) => void;
}

const RISK_COLORS: Record<string, { bg: string; text: string }> = {
  normal: { bg: 'bg-emerald-50', text: 'text-emerald-700' },
  observe: { bg: 'bg-amber-50', text: 'text-amber-700' },
  restrict: { bg: 'bg-orange-50', text: 'text-orange-700' },
  blacklist: { bg: 'bg-red-50', text: 'text-red-700' },
};

export default function AppointmentDetail({
  appointment,
  staffList,
  settings,
  onClose,
  onEdit,
  onDeleted,
  onStatusChanged,
  onCheckinAndOrder,
}: AppointmentDetailProps) {
  const { t, locale } = useI18n();
  const [deleteConfirm, setDeleteConfirm] = useState(false);
  const [riskRecords, setRiskRecords] = useState<CustomerRiskRecord[]>([]);
  const [riskLevel, setRiskLevel] = useState<string>('normal');

  const colors = STATUS_COLORS[appointment.status] || STATUS_COLORS.pending;
  const staffName = staffList.find((s) => s.id === appointment.staff_id)?.name || t.booking.noPreference;
  const dateLocale = locale === 'zh' ? 'zh-CN' : 'en-US';

  useEffect(() => {
    if (appointment.customer_phone) {
      supabase
        .from('customer_risk_records')
        .select('*')
        .eq('customer_phone', appointment.customer_phone)
        .order('created_at', { ascending: false })
        .then(({ data }) => {
          if (data) {
            const records = data as unknown as CustomerRiskRecord[];
            setRiskRecords(records);
            setRiskLevel(computeRiskLevel(records, settings));
          }
        });
    }
  }, [appointment.customer_phone, settings]);

  const statusLabel: Record<string, string> = {
    pending: t.booking.statusPending,
    confirmed: t.booking.statusConfirmed,
    checked_in: t.booking.statusCheckedIn,
    completed: t.booking.statusCompleted,
    cancelled: t.booking.statusCancelled,
    no_show: t.booking.statusNoShow,
    late_cancel: t.booking.statusLateCancel,
  };

  const riskLabel: Record<string, string> = {
    normal: t.booking.riskNormal,
    observe: t.booking.riskObserve,
    restrict: t.booking.riskRestrict,
    blacklist: t.booking.riskBlacklist,
  };

  async function updateStatus(status: string) {
    const updates: Record<string, unknown> = { status, updated_at: new Date().toISOString() };
    if (status === 'checked_in') {
      updates.actual_start_time = new Date().toISOString();
    }
    await supabase.from('appointments').update(updates).eq('id', appointment.id);

    if (['no_show', 'late_cancel'].includes(status) && appointment.customer_phone) {
      await supabase.from('customer_risk_records').insert({
        customer_phone: appointment.customer_phone,
        customer_name: appointment.customer_name,
        incident_type: status === 'no_show' ? 'no_show' : 'late_cancel',
        appointment_id: appointment.id,
      });
    }

    onStatusChanged();
  }

  async function handleDelete() {
    await supabase.from('appointment_services').delete().eq('appointment_id', appointment.id);
    await supabase.from('appointments').delete().eq('id', appointment.id);
    onDeleted();
  }

  async function handleCheckinOnly() {
    await updateStatus('checked_in');
  }

  async function handleCheckinAndOrder() {
    await supabase.from('appointments').update({
      status: 'checked_in',
      actual_start_time: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    }).eq('id', appointment.id);
    onCheckinAndOrder(appointment.id);
  }

  const canCheckin = ['pending', 'confirmed'].includes(appointment.status);
  const canModify = !['completed', 'no_show', 'late_cancel'].includes(appointment.status);
  const canMarkNoShow = ['pending', 'confirmed'].includes(appointment.status);
  const riskC = RISK_COLORS[riskLevel] || RISK_COLORS.normal;

  return (
    <div className="fixed inset-0 bg-black/40 backdrop-blur-sm flex items-center justify-center z-50">
      <div className="bg-white rounded-2xl w-full max-w-md shadow-xl mx-4 relative max-h-[90vh] overflow-y-auto">
        <div className="sticky top-0 bg-white border-b border-gray-100 px-5 py-4 flex items-center justify-between rounded-t-2xl z-10">
          <div className="flex items-center gap-2">
            <span className={`inline-flex px-2 py-0.5 rounded-full text-xs font-medium ${colors.bg} ${colors.text} border ${colors.border}`}>
              {statusLabel[appointment.status] || appointment.status}
            </span>
            <span className="text-sm text-gray-400">
              #{appointment.id.slice(0, 6)}
            </span>
          </div>
          <button onClick={onClose} className="p-1 rounded-lg text-gray-400 hover:text-gray-600 hover:bg-gray-100 transition-colors">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div className="flex items-start justify-between">
            <div>
              <div className="flex items-center gap-2">
                <User className="w-4 h-4 text-gray-400" />
                <span className="text-base font-bold text-gray-900">{appointment.customer_name || '--'}</span>
              </div>
              {appointment.customer_phone && (
                <div className="flex items-center gap-2 mt-1">
                  <Phone className="w-3.5 h-3.5 text-gray-400" />
                  <span className="text-sm text-gray-500">{appointment.customer_phone}</span>
                </div>
              )}
            </div>
            {appointment.customer_phone && (
              <span className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-medium ${riskC.bg} ${riskC.text}`}>
                <ShieldAlert className="w-3 h-3" />
                {riskLabel[riskLevel]}
              </span>
            )}
          </div>

          <div className="flex items-center gap-2 text-sm text-gray-600">
            <Clock className="w-4 h-4 text-gray-400" />
            <span>
              {new Date(appointment.start_time).toLocaleString(dateLocale, {
                month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit',
              })}
              {' - '}
              {new Date(appointment.end_time).toLocaleTimeString(dateLocale, {
                hour: '2-digit', minute: '2-digit',
              })}
            </span>
            <span className="text-gray-400">|</span>
            <span>{staffName}</span>
          </div>

          <div className="bg-gray-50 rounded-xl p-3 space-y-1.5">
            {appointment.services.map((svc) => (
              <div key={svc.id} className="flex items-center justify-between text-sm">
                <div className="flex items-center gap-2">
                  <span className={`text-[10px] px-1 py-0.5 rounded ${svc.is_addon ? 'bg-sky-100 text-sky-600' : 'bg-rose-100 text-rose-600'}`}>
                    {svc.is_addon ? t.booking.addOnService : t.booking.mainService}
                  </span>
                  <span className="text-gray-700">{svc.service_name}</span>
                </div>
                <div className="flex items-center gap-3 text-gray-500">
                  <span>{svc.duration_minutes}{t.booking.minutes}</span>
                  <span className="font-medium text-gray-700">${svc.price}</span>
                </div>
              </div>
            ))}
          </div>

          {appointment.notes && (
            <div className="flex items-start gap-2 text-sm text-gray-500">
              <FileText className="w-4 h-4 text-gray-400 mt-0.5 flex-shrink-0" />
              <span>{appointment.notes}</span>
            </div>
          )}

          {riskRecords.length > 0 && (
            <div className="border-t border-gray-100 pt-3">
              <p className="text-xs text-gray-500 mb-2">{t.booking.riskHistory}</p>
              <div className="space-y-1 max-h-24 overflow-y-auto">
                {riskRecords.slice(0, 5).map((r) => (
                  <div key={r.id} className="flex items-center justify-between text-xs">
                    <span className={`px-1.5 py-0.5 rounded ${
                      r.incident_type === 'no_show' ? 'bg-red-50 text-red-600'
                        : r.incident_type === 'late_cancel' ? 'bg-orange-50 text-orange-600'
                        : 'bg-amber-50 text-amber-600'
                    }`}>
                      {r.incident_type}
                    </span>
                    <span className="text-gray-400">{new Date(r.created_at).toLocaleDateString(dateLocale)}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="sticky bottom-0 bg-white border-t border-gray-100 p-4 space-y-2 rounded-b-2xl">
          {canCheckin && (
            <div className="flex gap-2">
              <button
                onClick={handleCheckinAndOrder}
                className="flex-1 py-2.5 bg-emerald-500 text-white rounded-xl text-sm font-medium hover:bg-emerald-600 transition-colors flex items-center justify-center gap-1.5"
              >
                <LogIn className="w-4 h-4" />
                {t.booking.checkInAndOrder}
              </button>
              <button
                onClick={handleCheckinOnly}
                className="px-4 py-2.5 border border-emerald-200 text-emerald-700 rounded-xl text-sm font-medium hover:bg-emerald-50 transition-colors"
              >
                {t.booking.checkInOnly}
              </button>
            </div>
          )}

          {appointment.status === 'pending' && (
            <button
              onClick={() => updateStatus('confirmed')}
              className="w-full py-2.5 bg-sky-500 text-white rounded-xl text-sm font-medium hover:bg-sky-600 transition-colors flex items-center justify-center gap-1.5"
            >
              <CheckCircle2 className="w-4 h-4" />
              {t.booking.confirm}
            </button>
          )}

          <div className="flex gap-2">
            {canModify && (
              <button
                onClick={onEdit}
                className="flex-1 py-2 border border-gray-200 text-gray-600 rounded-xl text-sm font-medium hover:bg-gray-50 transition-colors flex items-center justify-center gap-1.5"
              >
                <Pencil className="w-3.5 h-3.5" />
                {t.booking.edit}
              </button>
            )}
            {canMarkNoShow && (
              <>
                <button
                  onClick={() => updateStatus('no_show')}
                  className="px-3 py-2 border border-red-200 text-red-500 rounded-xl text-xs font-medium hover:bg-red-50 transition-colors flex items-center gap-1"
                >
                  <Ban className="w-3.5 h-3.5" />
                  {t.booking.markNoShow}
                </button>
                <button
                  onClick={() => updateStatus('late_cancel')}
                  className="px-3 py-2 border border-orange-200 text-orange-500 rounded-xl text-xs font-medium hover:bg-orange-50 transition-colors flex items-center gap-1"
                >
                  <XCircle className="w-3.5 h-3.5" />
                  {t.booking.markLateCancel}
                </button>
              </>
            )}
            {canModify && (
              <button
                onClick={() => updateStatus('cancelled')}
                className="px-3 py-2 border border-gray-200 text-gray-500 rounded-xl text-xs font-medium hover:bg-gray-50 transition-colors"
              >
                {t.booking.cancel}
              </button>
            )}
          </div>

          {!deleteConfirm ? (
            <button
              onClick={() => setDeleteConfirm(true)}
              className="w-full py-2 text-xs text-gray-400 hover:text-red-500 transition-colors flex items-center justify-center gap-1"
            >
              <Trash2 className="w-3 h-3" />
              {t.booking.delete}
            </button>
          ) : (
            <div className="flex gap-2">
              <button onClick={() => setDeleteConfirm(false)} className="flex-1 py-2 border border-gray-200 text-gray-500 rounded-xl text-xs">
                {t.booking.cancel}
              </button>
              <button onClick={handleDelete} className="flex-1 py-2 bg-red-500 text-white rounded-xl text-xs font-medium hover:bg-red-600 transition-colors">
                {t.booking.confirmDelete}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
