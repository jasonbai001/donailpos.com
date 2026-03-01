import { useState, useEffect, useMemo } from 'react';
import { useI18n } from '../../i18n/context';
import type { BookingSettings, AppointmentWithServices } from './useBookingData';
import { STATUS_COLORS } from './AppointmentCard';

interface WeekViewProps {
  weekStart: Date;
  settings: BookingSettings;
  filterStaffId: string | null;
  filterStatus: string | null;
  loadWeekAppointments: (weekStart: Date) => Promise<AppointmentWithServices[]>;
  onClickAppointment: (appt: AppointmentWithServices) => void;
  onClickSlot: (start: Date, end: Date, staffId?: string) => void;
}

export default function WeekView({
  weekStart,
  settings,
  filterStaffId,
  filterStatus,
  loadWeekAppointments,
  onClickAppointment,
  onClickSlot,
}: WeekViewProps) {
  const { locale } = useI18n();
  const [appointments, setAppointments] = useState<AppointmentWithServices[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    loadWeekAppointments(weekStart).then((data) => {
      setAppointments(data);
      setLoading(false);
    });
  }, [weekStart, loadWeekAppointments]);

  const days = useMemo(() => {
    const result: Date[] = [];
    for (let i = 0; i < 7; i++) {
      const d = new Date(weekStart);
      d.setDate(d.getDate() + i);
      result.push(d);
    }
    return result;
  }, [weekStart]);

  const filtered = useMemo(() => {
    let list = appointments;
    if (filterStaffId) list = list.filter((a) => a.staff_id === filterStaffId);
    if (filterStatus) list = list.filter((a) => a.status === filterStatus);
    return list;
  }, [appointments, filterStaffId, filterStatus]);

  const startHour = parseInt(settings.business_hours_start.split(':')[0], 10);
  const endHour = parseInt(settings.business_hours_end.split(':')[0], 10);
  const totalSlots = ((endHour - startHour) * 60) / settings.slot_duration;
  const slotHeight = 36;
  const totalHeight = totalSlots * slotHeight;

  const timeSlots = useMemo(() => {
    const slots: string[] = [];
    for (let i = 0; i < totalSlots; i++) {
      const mins = startHour * 60 + i * settings.slot_duration;
      const h = Math.floor(mins / 60);
      const m = mins % 60;
      slots.push(`${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`);
    }
    return slots;
  }, [startHour, totalSlots, settings.slot_duration]);

  function getApptsForDay(day: Date) {
    const dayStr = day.toDateString();
    return filtered.filter((a) => new Date(a.start_time).toDateString() === dayStr);
  }

  function getApptPosition(appt: AppointmentWithServices, day: Date) {
    const s = new Date(appt.start_time);
    const e = new Date(appt.end_time);
    const dayBase = new Date(day);
    dayBase.setHours(startHour, 0, 0, 0);
    const topMins = (s.getTime() - dayBase.getTime()) / 60000;
    const heightMins = (e.getTime() - s.getTime()) / 60000;
    return {
      top: (topMins / settings.slot_duration) * slotHeight,
      height: Math.max((heightMins / settings.slot_duration) * slotHeight, slotHeight / 2),
    };
  }

  const dateLocale = locale === 'zh' ? 'zh-CN' : 'en-US';
  const todayStr = new Date().toDateString();

  if (loading) {
    return (
      <div className="flex-1 flex items-center justify-center">
        <div className="w-8 h-8 border-3 border-rose-200 border-t-rose-500 rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <div className="flex-1 overflow-auto bg-white rounded-xl border border-gray-100">
      <div className="sticky top-0 z-10 bg-white border-b border-gray-200 flex">
        <div className="w-14 flex-shrink-0 border-r border-gray-100" />
        {days.map((day, i) => {
          const isToday = day.toDateString() === todayStr;
          return (
            <div key={i} className="flex-1 px-1 py-2 text-center border-r border-gray-100">
              <p className="text-xs text-gray-400">
                {day.toLocaleDateString(dateLocale, { weekday: 'short' })}
              </p>
              <p className={`text-sm font-bold ${isToday ? 'text-rose-500' : 'text-gray-800'}`}>
                {day.getDate()}
              </p>
            </div>
          );
        })}
      </div>

      <div className="relative flex" style={{ height: totalHeight }}>
        <div className="w-14 flex-shrink-0 border-r border-gray-100 relative">
          {timeSlots.map((slot, i) => (
            <div
              key={i}
              style={{ top: i * slotHeight, height: slotHeight }}
              className="absolute left-0 right-0 flex items-start justify-end pr-1.5 pt-0.5"
            >
              <span className="text-[10px] text-gray-400">{slot}</span>
            </div>
          ))}
        </div>

        {days.map((day, di) => (
          <div key={di} className="flex-1 relative border-r border-gray-50">
            {timeSlots.map((_, i) => (
              <div
                key={i}
                style={{ top: i * slotHeight, height: slotHeight }}
                className="absolute left-0 right-0 border-b border-gray-50 cursor-pointer hover:bg-rose-50/20 transition-colors"
                onClick={() => {
                  const mins = startHour * 60 + i * settings.slot_duration;
                  const s = new Date(day);
                  s.setHours(Math.floor(mins / 60), mins % 60, 0, 0);
                  const e = new Date(s);
                  e.setMinutes(e.getMinutes() + settings.slot_duration);
                  onClickSlot(s, e);
                }}
              />
            ))}
            {getApptsForDay(day).map((appt) => {
              const pos = getApptPosition(appt, day);
              const colors = STATUS_COLORS[appt.status] || STATUS_COLORS.pending;
              return (
                <div
                  key={appt.id}
                  style={{ top: pos.top, height: pos.height, left: 2, right: 2, position: 'absolute' }}
                  className={`z-[5] rounded border ${colors.border} ${colors.bg} px-1 py-0.5 cursor-pointer text-[10px] ${colors.text} font-medium overflow-hidden hover:shadow-md transition-shadow`}
                  onClick={() => onClickAppointment(appt)}
                >
                  <span className="truncate block">{appt.customer_name || '--'}</span>
                </div>
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
}
