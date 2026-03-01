import { useState, useMemo, useRef, useCallback } from 'react';
import { useI18n } from '../../i18n/context';
import type { Staff } from '../../types/database';
import type { AppointmentWithServices, BookingSettings } from './useBookingData';
import AppointmentCard from './AppointmentCard';

interface DayViewProps {
  date: Date;
  appointments: AppointmentWithServices[];
  staffList: Staff[];
  settings: BookingSettings;
  filterStaffId: string | null;
  filterStatus: string | null;
  onClickSlot: (start: Date, end: Date, staffId?: string) => void;
  onClickAppointment: (appt: AppointmentWithServices) => void;
  onDragEnd: (apptId: string, newStart: Date, newEnd: Date) => void;
}

export default function DayView({
  date,
  appointments,
  staffList,
  settings,
  filterStaffId,
  filterStatus,
  onClickSlot,
  onClickAppointment,
  onDragEnd,
}: DayViewProps) {
  const { t } = useI18n();
  const containerRef = useRef<HTMLDivElement>(null);
  const [dragInfo, setDragInfo] = useState<{
    apptId: string;
    startY: number;
    originalTop: number;
    originalHeight: number;
    mode: 'move' | 'resize';
  } | null>(null);

  const startHour = parseInt(settings.business_hours_start.split(':')[0], 10);
  const endHour = parseInt(settings.business_hours_end.split(':')[0], 10);
  const totalSlots = ((endHour - startHour) * 60) / settings.slot_duration;
  const slotHeight = 48;
  const totalHeight = totalSlots * slotHeight;

  const displayStaff = useMemo(() => {
    if (filterStaffId) return staffList.filter((s) => s.id === filterStaffId);
    return staffList;
  }, [staffList, filterStaffId]);

  const filtered = useMemo(() => {
    let list = appointments;
    if (filterStaffId) list = list.filter((a) => a.staff_id === filterStaffId);
    if (filterStatus) list = list.filter((a) => a.status === filterStatus);
    return list;
  }, [appointments, filterStaffId, filterStatus]);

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

  function getApptPosition(appt: AppointmentWithServices) {
    const s = new Date(appt.start_time);
    const e = new Date(appt.end_time);
    const dayBase = new Date(date);
    dayBase.setHours(startHour, 0, 0, 0);
    const topMins = (s.getTime() - dayBase.getTime()) / 60000;
    const heightMins = (e.getTime() - s.getTime()) / 60000;
    return {
      top: (topMins / settings.slot_duration) * slotHeight,
      height: Math.max((heightMins / settings.slot_duration) * slotHeight, slotHeight / 2),
    };
  }

  function getApptsForStaff(sId: string) {
    return filtered.filter((a) => a.staff_id === sId);
  }

  const getUnassigned = () => filtered.filter((a) => !a.staff_id);

  function handleSlotClick(slotIndex: number, staffId?: string) {
    const mins = startHour * 60 + slotIndex * settings.slot_duration;
    const s = new Date(date);
    s.setHours(Math.floor(mins / 60), mins % 60, 0, 0);
    const e = new Date(s);
    e.setMinutes(e.getMinutes() + settings.slot_duration);
    onClickSlot(s, e, staffId);
  }

  const handleMouseDown = useCallback(
    (e: React.MouseEvent, apptId: string, mode: 'move' | 'resize') => {
      const appt = filtered.find((a) => a.id === apptId);
      if (!appt) return;
      if (appt.status === 'checked_in' || appt.status === 'completed') return;
      e.stopPropagation();
      const pos = getApptPosition(appt);
      setDragInfo({ apptId, startY: e.clientY, originalTop: pos.top, originalHeight: pos.height, mode });
    },
    [filtered]
  );

  const handleMouseMove = useCallback(
    (e: React.MouseEvent) => {
      if (!dragInfo) return;
      e.preventDefault();
    },
    [dragInfo]
  );

  const handleMouseUp = useCallback(
    (e: React.MouseEvent) => {
      if (!dragInfo) return;
      const dy = e.clientY - dragInfo.startY;
      const slotDelta = Math.round(dy / slotHeight);
      if (slotDelta === 0) {
        setDragInfo(null);
        return;
      }

      const appt = filtered.find((a) => a.id === dragInfo.apptId);
      if (!appt) { setDragInfo(null); return; }

      const oldStart = new Date(appt.start_time);
      const oldEnd = new Date(appt.end_time);
      const deltaMins = slotDelta * settings.slot_duration;

      if (dragInfo.mode === 'move') {
        const ns = new Date(oldStart.getTime() + deltaMins * 60000);
        const ne = new Date(oldEnd.getTime() + deltaMins * 60000);
        onDragEnd(dragInfo.apptId, ns, ne);
      } else {
        const ne = new Date(oldEnd.getTime() + deltaMins * 60000);
        if (ne > oldStart) onDragEnd(dragInfo.apptId, oldStart, ne);
      }

      setDragInfo(null);
    },
    [dragInfo, filtered, settings.slot_duration, onDragEnd, slotHeight]
  );

  const nowLine = useMemo(() => {
    const now = new Date();
    const todayStr = date.toDateString();
    if (now.toDateString() !== todayStr) return null;
    const dayBase = new Date(date);
    dayBase.setHours(startHour, 0, 0, 0);
    const mins = (now.getTime() - dayBase.getTime()) / 60000;
    if (mins < 0 || mins > (endHour - startHour) * 60) return null;
    return (mins / settings.slot_duration) * slotHeight;
  }, [date, startHour, endHour, settings.slot_duration, slotHeight]);

  const colWidth = displayStaff.length > 0 ? `${100 / (displayStaff.length + (getUnassigned().length > 0 ? 1 : 0))}%` : '100%';

  return (
    <div
      ref={containerRef}
      className="flex-1 overflow-auto bg-white rounded-xl border border-gray-100"
      onMouseMove={handleMouseMove}
      onMouseUp={handleMouseUp}
    >
      <div className="sticky top-0 z-10 bg-white border-b border-gray-200 flex">
        <div className="w-16 flex-shrink-0 border-r border-gray-100" />
        {displayStaff.map((s) => (
          <div key={s.id} style={{ width: colWidth }} className="px-2 py-2 text-center border-r border-gray-100">
            <p className="text-sm font-medium text-gray-800 truncate">{s.name}</p>
            {s.station && <p className="text-xs text-gray-400">{s.station}</p>}
          </div>
        ))}
        {getUnassigned().length > 0 && (
          <div style={{ width: colWidth }} className="px-2 py-2 text-center">
            <p className="text-sm font-medium text-gray-400">{t.booking.noPreference}</p>
          </div>
        )}
      </div>

      <div className="relative flex" style={{ height: totalHeight }}>
        <div className="w-16 flex-shrink-0 border-r border-gray-100 relative">
          {timeSlots.map((slot, i) => (
            <div
              key={i}
              style={{ top: i * slotHeight, height: slotHeight }}
              className="absolute left-0 right-0 flex items-start justify-end pr-2 pt-0.5"
            >
              <span className="text-xs text-gray-400">{slot}</span>
            </div>
          ))}
        </div>

        {displayStaff.map((s) => (
          <div key={s.id} style={{ width: colWidth }} className="relative border-r border-gray-50">
            {timeSlots.map((_, i) => (
              <div
                key={i}
                style={{ top: i * slotHeight, height: slotHeight }}
                className="absolute left-0 right-0 border-b border-gray-50 cursor-pointer hover:bg-rose-50/30 transition-colors"
                onClick={() => handleSlotClick(i, s.id)}
              />
            ))}
            {getApptsForStaff(s.id).map((appt) => {
              const pos = getApptPosition(appt);
              return (
                <div
                  key={appt.id}
                  style={{ top: pos.top, height: pos.height, left: 4, right: 4, position: 'absolute' }}
                  className="z-[5]"
                >
                  <AppointmentCard
                    appointment={appt}
                    compact={pos.height < slotHeight * 1.5}
                    onClick={() => onClickAppointment(appt)}
                    onDragStart={(e, mode) => handleMouseDown(e, appt.id, mode)}
                  />
                </div>
              );
            })}
          </div>
        ))}

        {getUnassigned().length > 0 && (
          <div style={{ width: colWidth }} className="relative">
            {timeSlots.map((_, i) => (
              <div
                key={i}
                style={{ top: i * slotHeight, height: slotHeight }}
                className="absolute left-0 right-0 border-b border-gray-50 cursor-pointer hover:bg-rose-50/30 transition-colors"
                onClick={() => handleSlotClick(i)}
              />
            ))}
            {getUnassigned().map((appt) => {
              const pos = getApptPosition(appt);
              return (
                <div
                  key={appt.id}
                  style={{ top: pos.top, height: pos.height, left: 4, right: 4, position: 'absolute' }}
                  className="z-[5]"
                >
                  <AppointmentCard
                    appointment={appt}
                    compact={pos.height < slotHeight * 1.5}
                    onClick={() => onClickAppointment(appt)}
                    onDragStart={(e, mode) => handleMouseDown(e, appt.id, mode)}
                  />
                </div>
              );
            })}
          </div>
        )}

        {nowLine !== null && (
          <div className="absolute left-16 right-0 z-20 pointer-events-none" style={{ top: nowLine }}>
            <div className="flex items-center">
              <div className="w-2 h-2 rounded-full bg-red-500 -ml-1" />
              <div className="flex-1 h-px bg-red-500" />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
