import { useState, useEffect } from 'react';
import { supabase } from '../../lib/supabase';
import { useI18n } from '../../i18n/context';
import { computeRiskLevel } from './useBookingData';
import type { BookingSettings } from './useBookingData';
import type { CustomerRiskRecord } from '../../types/database';
import {
  BarChart3, TrendingUp, UserX, Clock, Calendar, X
} from 'lucide-react';

interface BookingStatsProps {
  settings: BookingSettings;
  onClose: () => void;
}

interface ApptData {
  id: string;
  status: string;
  start_time: string;
  end_time: string;
  staff_id: string | null;
  customer_phone: string;
}

export default function BookingStats({ settings, onClose }: BookingStatsProps) {
  const { t } = useI18n();
  const [stats, setStats] = useState({
    total: 0, checkedIn: 0, completed: 0, cancelled: 0, noShow: 0, lateCancel: 0,
  });
  const [hotSlots, setHotSlots] = useState<{ hour: number; count: number }[]>([]);
  const [hotServices, setHotServices] = useState<{ name: string; count: number }[]>([]);
  const [staffLoad, setStaffLoad] = useState<{ name: string; count: number; hours: number }[]>([]);
  const [riskDist, setRiskDist] = useState({ normal: 0, observe: 0, restrict: 0, blacklist: 0 });
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    loadStats();
  }, []);

  async function loadStats() {
    const now = new Date();
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1).toISOString();

    const { data: rawAppts } = await supabase
      .from('appointments')
      .select('*')
      .gte('created_at', monthStart);

    if (!rawAppts) { setLoading(false); return; }
    const appts = rawAppts as unknown as ApptData[];

    const s = { total: appts.length, checkedIn: 0, completed: 0, cancelled: 0, noShow: 0, lateCancel: 0 };
    const hourMap: Record<number, number> = {};
    for (const a of appts) {
      if (a.status === 'checked_in') s.checkedIn++;
      if (a.status === 'completed') s.completed++;
      if (a.status === 'cancelled') s.cancelled++;
      if (a.status === 'no_show') s.noShow++;
      if (a.status === 'late_cancel') s.lateCancel++;
      const h = new Date(a.start_time).getHours();
      hourMap[h] = (hourMap[h] || 0) + 1;
    }
    setStats(s);
    setHotSlots(
      Object.entries(hourMap)
        .map(([h, c]) => ({ hour: Number(h), count: c }))
        .sort((a, b) => b.count - a.count)
        .slice(0, 5)
    );

    const ids = appts.map((a) => a.id);
    if (ids.length > 0) {
      const { data: svcs } = await supabase
        .from('appointment_services')
        .select('service_name')
        .in('appointment_id', ids);
      const svcMap: Record<string, number> = {};
      for (const svc of svcs || []) {
        svcMap[svc.service_name] = (svcMap[svc.service_name] || 0) + 1;
      }
      setHotServices(
        Object.entries(svcMap)
          .map(([name, count]) => ({ name, count }))
          .sort((a, b) => b.count - a.count)
          .slice(0, 5)
      );
    }

    const staffIds = [...new Set(appts.filter((a) => a.staff_id).map((a) => a.staff_id!))];
    if (staffIds.length > 0) {
      const { data: staffData } = await supabase.from('staff').select('id, name').in('id', staffIds);
      const nameMap: Record<string, string> = {};
      for (const sd of staffData || []) nameMap[sd.id] = sd.name;

      const loadMap: Record<string, { count: number; mins: number }> = {};
      for (const a of appts) {
        if (!a.staff_id) continue;
        if (!loadMap[a.staff_id]) loadMap[a.staff_id] = { count: 0, mins: 0 };
        loadMap[a.staff_id].count += 1;
        const dur = (new Date(a.end_time).getTime() - new Date(a.start_time).getTime()) / 60000;
        loadMap[a.staff_id].mins += dur;
      }
      setStaffLoad(
        Object.entries(loadMap)
          .map(([id, data]) => ({ name: nameMap[id] || id, count: data.count, hours: Math.round(data.mins / 60) }))
          .sort((a, b) => b.count - a.count)
      );
    }

    const { data: rawRisk } = await supabase.from('customer_risk_records').select('*');
    const riskData = rawRisk as unknown as CustomerRiskRecord[] | null;
    if (riskData && riskData.length > 0) {
      const byPhone: Record<string, CustomerRiskRecord[]> = {};
      for (const r of riskData) {
        if (!byPhone[r.customer_phone]) byPhone[r.customer_phone] = [];
        byPhone[r.customer_phone].push(r);
      }
      const dist = { normal: 0, observe: 0, restrict: 0, blacklist: 0 };
      for (const records of Object.values(byPhone)) {
        const level = computeRiskLevel(records, settings);
        dist[level]++;
      }
      setRiskDist(dist);
    }

    setLoading(false);
  }

  const showRate = stats.total > 0
    ? ((stats.checkedIn + stats.completed) / stats.total * 100).toFixed(1)
    : '0';
  const noShowRate = stats.total > 0 ? (stats.noShow / stats.total * 100).toFixed(1) : '0';
  const lateCancelRate = stats.total > 0 ? (stats.lateCancel / stats.total * 100).toFixed(1) : '0';

  if (loading) {
    return (
      <div className="fixed inset-0 bg-black/40 backdrop-blur-sm flex items-center justify-center z-50">
        <div className="bg-white rounded-2xl p-8">
          <div className="w-8 h-8 border-3 border-rose-200 border-t-rose-500 rounded-full animate-spin" />
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 bg-black/40 backdrop-blur-sm flex items-center justify-center z-50">
      <div className="bg-white rounded-2xl w-full max-w-2xl shadow-xl mx-4 relative max-h-[90vh] overflow-y-auto">
        <div className="sticky top-0 bg-white border-b border-gray-100 px-6 py-4 flex items-center justify-between rounded-t-2xl z-10">
          <div className="flex items-center gap-2">
            <BarChart3 className="w-5 h-5 text-rose-500" />
            <h3 className="text-lg font-bold text-gray-900">{t.booking.stats}</h3>
          </div>
          <button onClick={onClose} className="p-1 rounded-lg text-gray-400 hover:text-gray-600 hover:bg-gray-100 transition-colors">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-6">
          <div className="grid grid-cols-4 gap-3">
            <StatCard icon={Calendar} label={t.booking.totalBookings} value={stats.total} color="text-gray-700" bg="bg-gray-50" />
            <StatCard icon={TrendingUp} label={t.booking.showRate} value={`${showRate}%`} color="text-emerald-600" bg="bg-emerald-50" />
            <StatCard icon={UserX} label={t.booking.noShowRate} value={`${noShowRate}%`} color="text-red-600" bg="bg-red-50" />
            <StatCard icon={Clock} label={t.booking.lateCancelRate} value={`${lateCancelRate}%`} color="text-orange-600" bg="bg-orange-50" />
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="bg-gray-50 rounded-xl p-4">
              <h4 className="text-sm font-semibold text-gray-700 mb-3">{t.booking.hotTimeSlots}</h4>
              {hotSlots.length === 0 ? (
                <p className="text-xs text-gray-400">{t.booking.noRecords}</p>
              ) : (
                <div className="space-y-2">
                  {hotSlots.map((s) => (
                    <div key={s.hour} className="flex items-center justify-between">
                      <span className="text-sm text-gray-600">{String(s.hour).padStart(2, '0')}:00</span>
                      <div className="flex-1 mx-3">
                        <div className="h-2 bg-gray-200 rounded-full overflow-hidden">
                          <div
                            className="h-full bg-rose-400 rounded-full"
                            style={{ width: `${Math.min(100, (s.count / (hotSlots[0]?.count || 1)) * 100)}%` }}
                          />
                        </div>
                      </div>
                      <span className="text-xs text-gray-500 w-8 text-right">{s.count}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="bg-gray-50 rounded-xl p-4">
              <h4 className="text-sm font-semibold text-gray-700 mb-3">{t.booking.hotServices}</h4>
              {hotServices.length === 0 ? (
                <p className="text-xs text-gray-400">{t.booking.noRecords}</p>
              ) : (
                <div className="space-y-2">
                  {hotServices.map((s) => (
                    <div key={s.name} className="flex items-center justify-between">
                      <span className="text-sm text-gray-600 truncate mr-2">{s.name}</span>
                      <span className="text-xs text-gray-500 flex-shrink-0">{s.count}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="bg-gray-50 rounded-xl p-4">
              <h4 className="text-sm font-semibold text-gray-700 mb-3">{t.booking.staffLoad}</h4>
              {staffLoad.length === 0 ? (
                <p className="text-xs text-gray-400">{t.booking.noRecords}</p>
              ) : (
                <div className="space-y-2">
                  {staffLoad.map((s) => (
                    <div key={s.name} className="flex items-center justify-between">
                      <span className="text-sm text-gray-600">{s.name}</span>
                      <span className="text-xs text-gray-500">{s.count} / {s.hours}h</span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="bg-gray-50 rounded-xl p-4">
              <h4 className="text-sm font-semibold text-gray-700 mb-3">{t.booking.riskDistribution}</h4>
              <div className="space-y-2">
                <RiskBar label={t.booking.riskNormal} count={riskDist.normal} color="bg-emerald-400" total={Object.values(riskDist).reduce((s, v) => s + v, 0)} />
                <RiskBar label={t.booking.riskObserve} count={riskDist.observe} color="bg-amber-400" total={Object.values(riskDist).reduce((s, v) => s + v, 0)} />
                <RiskBar label={t.booking.riskRestrict} count={riskDist.restrict} color="bg-orange-400" total={Object.values(riskDist).reduce((s, v) => s + v, 0)} />
                <RiskBar label={t.booking.riskBlacklist} count={riskDist.blacklist} color="bg-red-500" total={Object.values(riskDist).reduce((s, v) => s + v, 0)} />
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function StatCard({ icon: Icon, label, value, color, bg }: {
  icon: React.ElementType; label: string; value: string | number; color: string; bg: string;
}) {
  return (
    <div className={`${bg} rounded-xl p-3 text-center`}>
      <Icon className={`w-5 h-5 ${color} mx-auto mb-1`} />
      <p className={`text-lg font-bold ${color}`}>{value}</p>
      <p className="text-xs text-gray-500 mt-0.5">{label}</p>
    </div>
  );
}

function RiskBar({ label, count, color, total }: {
  label: string; count: number; color: string; total: number;
}) {
  const pct = total > 0 ? (count / total) * 100 : 0;
  return (
    <div className="flex items-center justify-between">
      <span className="text-sm text-gray-600 w-16">{label}</span>
      <div className="flex-1 mx-3">
        <div className="h-2 bg-gray-200 rounded-full overflow-hidden">
          <div className={`h-full ${color} rounded-full`} style={{ width: `${pct}%` }} />
        </div>
      </div>
      <span className="text-xs text-gray-500 w-6 text-right">{count}</span>
    </div>
  );
}
