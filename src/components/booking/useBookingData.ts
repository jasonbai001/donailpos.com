import { useState, useEffect, useCallback } from 'react';
import { supabase } from '../../lib/supabase';
import type { Appointment, AppointmentService, Staff, Service, ServiceCategory, CustomerRiskRecord } from '../../types/database';
import type { RiskLevel } from '../../types/database';

export interface AppointmentWithServices extends Appointment {
  services: AppointmentService[];
}

export interface BookingSettings {
  business_hours_start: string;
  business_hours_end: string;
  slot_duration: number;
  noshow_threshold_minutes: number;
  late_cancel_hours: number;
  risk_observe_noshow: number;
  risk_observe_late_cancel: number;
  risk_restrict_noshow: number;
  risk_blacklist_noshow: number;
}

const DEFAULT_SETTINGS: BookingSettings = {
  business_hours_start: '09:00',
  business_hours_end: '19:00',
  slot_duration: 30,
  noshow_threshold_minutes: 15,
  late_cancel_hours: 2,
  risk_observe_noshow: 1,
  risk_observe_late_cancel: 2,
  risk_restrict_noshow: 2,
  risk_blacklist_noshow: 3,
};

export function computeRiskLevel(
  records: CustomerRiskRecord[],
  settings: BookingSettings
): RiskLevel {
  const now = new Date();
  const d60 = new Date(now.getTime() - 60 * 24 * 60 * 60 * 1000);
  const d90 = new Date(now.getTime() - 90 * 24 * 60 * 60 * 1000);
  const d180 = new Date(now.getTime() - 180 * 24 * 60 * 60 * 1000);

  const noshow180 = records.filter(
    (r) => r.incident_type === 'no_show' && new Date(r.created_at) >= d180
  ).length;
  if (noshow180 >= settings.risk_blacklist_noshow) return 'blacklist';

  const noshow90 = records.filter(
    (r) => r.incident_type === 'no_show' && new Date(r.created_at) >= d90
  ).length;
  if (noshow90 >= settings.risk_restrict_noshow) return 'restrict';

  const noshow60 = records.filter(
    (r) => r.incident_type === 'no_show' && new Date(r.created_at) >= d60
  ).length;
  const lateCancel60 = records.filter(
    (r) => r.incident_type === 'late_cancel' && new Date(r.created_at) >= d60
  ).length;
  if (noshow60 >= settings.risk_observe_noshow || lateCancel60 >= settings.risk_observe_late_cancel) return 'observe';

  return 'normal';
}

export function useBookingData(selectedDate: Date) {
  const [appointments, setAppointments] = useState<AppointmentWithServices[]>([]);
  const [staffList, setStaffList] = useState<Staff[]>([]);
  const [serviceList, setServiceList] = useState<Service[]>([]);
  const [categories, setCategories] = useState<ServiceCategory[]>([]);
  const [settings, setSettings] = useState<BookingSettings>(DEFAULT_SETTINGS);
  const [loading, setLoading] = useState(true);

  const loadSettings = useCallback(async () => {
    const { data } = await supabase.from('appointment_settings').select('*');
    if (data) {
      const rows = data as unknown as { key: string; value: string }[];
      const s = { ...DEFAULT_SETTINGS };
      for (const row of rows) {
        const k = row.key as keyof BookingSettings;
        if (k in s) {
          if (typeof s[k] === 'number') {
            (s as Record<string, unknown>)[k] = Number(row.value);
          } else {
            (s as Record<string, unknown>)[k] = row.value;
          }
        }
      }
      setSettings(s);
    }
  }, []);

  const loadAppointments = useCallback(async () => {
    const dayStart = new Date(selectedDate);
    dayStart.setHours(0, 0, 0, 0);
    const dayEnd = new Date(selectedDate);
    dayEnd.setHours(23, 59, 59, 999);

    const { data: appts } = await supabase
      .from('appointments')
      .select('*')
      .gte('start_time', dayStart.toISOString())
      .lte('start_time', dayEnd.toISOString())
      .order('start_time');

    if (!appts || appts.length === 0) {
      setAppointments([]);
      setLoading(false);
      return;
    }

    const typedAppts = appts as unknown as Appointment[];
    const ids = typedAppts.map((a) => a.id);
    const { data: svcs } = await supabase
      .from('appointment_services')
      .select('*')
      .in('appointment_id', ids);

    const typedSvcs = (svcs || []) as unknown as AppointmentService[];
    const svcMap: Record<string, AppointmentService[]> = {};
    for (const s of typedSvcs) {
      if (!svcMap[s.appointment_id]) svcMap[s.appointment_id] = [];
      svcMap[s.appointment_id].push(s);
    }

    setAppointments(
      typedAppts.map((a) => ({ ...a, services: svcMap[a.id] || [] }))
    );
    setLoading(false);
  }, [selectedDate]);

  const loadWeekAppointments = useCallback(async (weekStart: Date) => {
    const weekEnd = new Date(weekStart);
    weekEnd.setDate(weekEnd.getDate() + 7);
    weekEnd.setHours(23, 59, 59, 999);

    const { data: appts } = await supabase
      .from('appointments')
      .select('*')
      .gte('start_time', weekStart.toISOString())
      .lte('start_time', weekEnd.toISOString())
      .order('start_time');

    if (!appts || appts.length === 0) return [] as AppointmentWithServices[];

    const typedAppts = appts as unknown as Appointment[];
    const ids = typedAppts.map((a) => a.id);
    const { data: svcs } = await supabase
      .from('appointment_services')
      .select('*')
      .in('appointment_id', ids);

    const typedSvcs = (svcs || []) as unknown as AppointmentService[];
    const svcMap: Record<string, AppointmentService[]> = {};
    for (const s of typedSvcs) {
      if (!svcMap[s.appointment_id]) svcMap[s.appointment_id] = [];
      svcMap[s.appointment_id].push(s);
    }

    return typedAppts.map((a) => ({ ...a, services: svcMap[a.id] || [] })) as AppointmentWithServices[];
  }, []);

  const loadMonthAppointments = useCallback(async (year: number, month: number) => {
    const monthStart = new Date(year, month, 1);
    const monthEnd = new Date(year, month + 1, 0, 23, 59, 59, 999);

    const { data } = await supabase
      .from('appointments')
      .select('id, start_time, status')
      .gte('start_time', monthStart.toISOString())
      .lte('start_time', monthEnd.toISOString());

    return (data || []) as unknown as { id: string; start_time: string; status: string }[];
  }, []);

  useEffect(() => {
    supabase.from('staff').select('*').eq('is_active', true).order('name').then(({ data }) => {
      if (data) setStaffList(data as unknown as Staff[]);
    });
    supabase.from('services').select('*').eq('is_active', true).order('name').then(({ data }) => {
      if (data) setServiceList(data as unknown as Service[]);
    });
    supabase.from('service_categories').select('*').order('sort_order').then(({ data }) => {
      if (data) setCategories(data as unknown as ServiceCategory[]);
    });
    loadSettings();
  }, [loadSettings]);

  useEffect(() => {
    setLoading(true);
    loadAppointments();
  }, [loadAppointments]);

  return {
    appointments,
    staffList,
    serviceList,
    categories,
    settings,
    loading,
    reload: loadAppointments,
    loadWeekAppointments,
    loadMonthAppointments,
    loadSettings,
  };
}
