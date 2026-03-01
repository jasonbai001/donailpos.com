import { useState, useCallback } from 'react';
import { supabase } from '../lib/supabase';
import { useI18n } from '../i18n/context';
import { useBookingData } from '../components/booking/useBookingData';
import type { AppointmentWithServices } from '../components/booking/useBookingData';
import DayView from '../components/booking/DayView';
import WeekView from '../components/booking/WeekView';
import MonthView from '../components/booking/MonthView';
import BookingModal from '../components/booking/BookingModal';
import AppointmentDetail from '../components/booking/AppointmentDetail';
import BookingStats from '../components/booking/BookingStats';
import {
  Plus, ChevronLeft, ChevronRight, BarChart3, Filter,
} from 'lucide-react';

type ViewMode = 'day' | 'week' | 'month';

interface BookingPageProps {
  onNavigateToCashier?: (appointmentId: string) => void;
}

export default function BookingPage({ onNavigateToCashier }: BookingPageProps) {
  const { t, locale } = useI18n();
  const [selectedDate, setSelectedDate] = useState(new Date());
  const [viewMode, setViewMode] = useState<ViewMode>('day');
  const [showBookingModal, setShowBookingModal] = useState(false);
  const [editingAppt, setEditingAppt] = useState<AppointmentWithServices | null>(null);
  const [selectedAppt, setSelectedAppt] = useState<AppointmentWithServices | null>(null);
  const [initialTime, setInitialTime] = useState<{ start: Date; end: Date; staffId?: string } | null>(null);
  const [filterStaffId, setFilterStaffId] = useState<string | null>(null);
  const [filterStatus, setFilterStatus] = useState<string | null>(null);
  const [showFilters, setShowFilters] = useState(false);
  const [showStats, setShowStats] = useState(false);

  const {
    appointments, staffList, serviceList, categories, settings, reload,
    loadWeekAppointments, loadMonthAppointments,
  } = useBookingData(selectedDate);

  const dateLocale = locale === 'zh' ? 'zh-CN' : 'en-US';

  function navigateDate(delta: number) {
    const d = new Date(selectedDate);
    if (viewMode === 'day') d.setDate(d.getDate() + delta);
    else if (viewMode === 'week') d.setDate(d.getDate() + delta * 7);
    else d.setMonth(d.getMonth() + delta);
    setSelectedDate(d);
  }

  function goToday() {
    setSelectedDate(new Date());
  }

  const weekStart = getWeekStart(selectedDate);

  function handleClickSlot(start: Date, end: Date, staffId?: string) {
    setInitialTime({ start, end, staffId });
    setEditingAppt(null);
    setShowBookingModal(true);
  }

  function handleClickAppointment(appt: AppointmentWithServices) {
    setSelectedAppt(appt);
  }

  function handleNewBooking() {
    setEditingAppt(null);
    setInitialTime(null);
    setShowBookingModal(true);
  }

  function handleEditFromDetail() {
    if (selectedAppt) {
      setEditingAppt(selectedAppt);
      setSelectedAppt(null);
      setShowBookingModal(true);
    }
  }

  function handleSaved() {
    setShowBookingModal(false);
    setEditingAppt(null);
    setInitialTime(null);
    reload();
  }

  function handleDeleted() {
    setSelectedAppt(null);
    reload();
  }

  function handleStatusChanged() {
    setSelectedAppt(null);
    reload();
  }

  const handleDragEnd = useCallback(async (apptId: string, newStart: Date, newEnd: Date) => {
    await supabase.from('appointments').update({
      start_time: newStart.toISOString(),
      end_time: newEnd.toISOString(),
      updated_at: new Date().toISOString(),
    }).eq('id', apptId);
    reload();
  }, [reload]);

  function handleCheckinAndOrder(apptId: string) {
    setSelectedAppt(null);
    if (onNavigateToCashier) {
      onNavigateToCashier(apptId);
    }
  }

  function handleMonthDaySelect(date: Date) {
    setSelectedDate(date);
    setViewMode('day');
  }

  const dateLabel = viewMode === 'day'
    ? selectedDate.toLocaleDateString(dateLocale, { year: 'numeric', month: 'long', day: 'numeric', weekday: 'short' })
    : viewMode === 'week'
      ? `${weekStart.toLocaleDateString(dateLocale, { month: 'short', day: 'numeric' })} - ${new Date(weekStart.getTime() + 6 * 86400000).toLocaleDateString(dateLocale, { month: 'short', day: 'numeric' })}`
      : selectedDate.toLocaleDateString(dateLocale, { year: 'numeric', month: 'long' });

  const statuses = [
    { key: 'pending', label: t.booking.statusPending },
    { key: 'confirmed', label: t.booking.statusConfirmed },
    { key: 'checked_in', label: t.booking.statusCheckedIn },
    { key: 'completed', label: t.booking.statusCompleted },
    { key: 'cancelled', label: t.booking.statusCancelled },
    { key: 'no_show', label: t.booking.statusNoShow },
    { key: 'late_cancel', label: t.booking.statusLateCancel },
  ];

  return (
    <div className="p-6 h-full flex flex-col">
      <div className="flex items-center justify-between mb-4 flex-shrink-0">
        <div className="flex items-center gap-3">
          <h2 className="text-xl font-bold text-gray-900">{t.booking.title}</h2>
          <div className="flex bg-white border border-gray-200 rounded-xl overflow-hidden">
            {(['day', 'week', 'month'] as ViewMode[]).map((mode) => (
              <button
                key={mode}
                onClick={() => setViewMode(mode)}
                className={`px-3 py-1.5 text-xs font-medium transition-colors ${
                  viewMode === mode ? 'bg-rose-500 text-white' : 'text-gray-600 hover:bg-gray-50'
                }`}
              >
                {mode === 'day' ? t.booking.dayView : mode === 'week' ? t.booking.weekView : t.booking.monthView}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => setShowFilters(!showFilters)}
            className={`flex items-center gap-1.5 px-3 py-2 rounded-xl text-sm font-medium transition-colors ${
              showFilters || filterStaffId || filterStatus
                ? 'bg-rose-50 text-rose-600 border border-rose-200'
                : 'bg-white border border-gray-200 text-gray-600 hover:bg-gray-50'
            }`}
          >
            <Filter className="w-4 h-4" />
          </button>
          <button
            onClick={() => setShowStats(true)}
            className="flex items-center gap-1.5 px-3 py-2 bg-white border border-gray-200 text-gray-600 rounded-xl text-sm font-medium hover:bg-gray-50 transition-colors"
          >
            <BarChart3 className="w-4 h-4" />
            {t.booking.stats}
          </button>
          <button
            onClick={handleNewBooking}
            className="flex items-center gap-1.5 px-4 py-2 bg-rose-500 text-white rounded-xl text-sm font-medium hover:bg-rose-600 transition-colors"
          >
            <Plus className="w-4 h-4" />
            {t.booking.newBooking}
          </button>
        </div>
      </div>

      <div className="flex items-center justify-between mb-3 flex-shrink-0">
        <div className="flex items-center gap-2">
          <button onClick={() => navigateDate(-1)} className="p-1.5 rounded-lg hover:bg-gray-100 text-gray-500 transition-colors">
            <ChevronLeft className="w-5 h-5" />
          </button>
          <button onClick={goToday} className="px-3 py-1 bg-white border border-gray-200 rounded-lg text-xs font-medium text-gray-600 hover:bg-gray-50 transition-colors">
            {t.booking.today}
          </button>
          <button onClick={() => navigateDate(1)} className="p-1.5 rounded-lg hover:bg-gray-100 text-gray-500 transition-colors">
            <ChevronRight className="w-5 h-5" />
          </button>
          <span className="text-sm font-semibold text-gray-800 ml-2">{dateLabel}</span>
        </div>
        {viewMode === 'day' && (
          <span className="text-xs text-gray-400">{appointments.length} {t.booking.totalBookings.toLowerCase()}</span>
        )}
      </div>

      {showFilters && (
        <div className="flex items-center gap-3 mb-3 flex-shrink-0 bg-gray-50 rounded-xl p-3 flex-wrap">
          <div className="flex items-center gap-1.5">
            <span className="text-xs text-gray-500">{t.booking.selectTech}:</span>
            <button
              onClick={() => setFilterStaffId(null)}
              className={`px-2 py-1 rounded-lg text-xs font-medium transition-all ${
                filterStaffId === null ? 'bg-rose-500 text-white' : 'bg-white text-gray-600 hover:bg-gray-100'
              }`}
            >
              {t.booking.allStaff}
            </button>
            {staffList.map((s) => (
              <button
                key={s.id}
                onClick={() => setFilterStaffId(filterStaffId === s.id ? null : s.id)}
                className={`px-2 py-1 rounded-lg text-xs font-medium transition-all ${
                  filterStaffId === s.id ? 'bg-rose-500 text-white' : 'bg-white text-gray-600 hover:bg-gray-100'
                }`}
              >
                {s.name}
              </button>
            ))}
          </div>
          <div className="w-px h-5 bg-gray-200" />
          <div className="flex items-center gap-1.5">
            <span className="text-xs text-gray-500">{t.orders.status}:</span>
            <button
              onClick={() => setFilterStatus(null)}
              className={`px-2 py-1 rounded-lg text-xs font-medium transition-all ${
                filterStatus === null ? 'bg-rose-500 text-white' : 'bg-white text-gray-600 hover:bg-gray-100'
              }`}
            >
              {t.booking.allStatuses}
            </button>
            {statuses.map((s) => (
              <button
                key={s.key}
                onClick={() => setFilterStatus(filterStatus === s.key ? null : s.key)}
                className={`px-2 py-1 rounded-lg text-xs font-medium transition-all ${
                  filterStatus === s.key ? 'bg-rose-500 text-white' : 'bg-white text-gray-600 hover:bg-gray-100'
                }`}
              >
                {s.label}
              </button>
            ))}
          </div>
        </div>
      )}

      {viewMode === 'day' && (
        <DayView
          date={selectedDate}
          appointments={appointments}
          staffList={staffList}
          settings={settings}
          filterStaffId={filterStaffId}
          filterStatus={filterStatus}
          onClickSlot={handleClickSlot}
          onClickAppointment={handleClickAppointment}
          onDragEnd={handleDragEnd}
        />
      )}

      {viewMode === 'week' && (
        <WeekView
          weekStart={weekStart}
          settings={settings}
          filterStaffId={filterStaffId}
          filterStatus={filterStatus}
          loadWeekAppointments={loadWeekAppointments}
          onClickAppointment={handleClickAppointment}
          onClickSlot={handleClickSlot}
        />
      )}

      {viewMode === 'month' && (
        <MonthView
          year={selectedDate.getFullYear()}
          month={selectedDate.getMonth()}
          loadMonthAppointments={loadMonthAppointments}
          onSelectDay={handleMonthDaySelect}
        />
      )}

      {showBookingModal && (
        <BookingModal
          appointment={editingAppt}
          initialTime={initialTime}
          staffList={staffList}
          serviceList={serviceList}
          categories={categories}
          settings={settings}
          onClose={() => { setShowBookingModal(false); setEditingAppt(null); setInitialTime(null); }}
          onSaved={handleSaved}
        />
      )}

      {selectedAppt && (
        <AppointmentDetail
          appointment={selectedAppt}
          staffList={staffList}
          settings={settings}
          onClose={() => setSelectedAppt(null)}
          onEdit={handleEditFromDetail}
          onDeleted={handleDeleted}
          onStatusChanged={handleStatusChanged}
          onCheckinAndOrder={handleCheckinAndOrder}
        />
      )}

      {showStats && (
        <BookingStats settings={settings} onClose={() => setShowStats(false)} />
      )}
    </div>
  );
}

function getWeekStart(date: Date): Date {
  const d = new Date(date);
  const day = d.getDay();
  d.setDate(d.getDate() - day);
  d.setHours(0, 0, 0, 0);
  return d;
}
