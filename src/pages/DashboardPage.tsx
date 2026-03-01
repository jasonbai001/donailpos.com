import { useState, useEffect } from 'react';
import { supabase } from '../lib/supabase';
import { useI18n } from '../i18n/context';
import type { Order } from '../types/database';
import {
  TrendingUp,
  ShoppingBag,
  DollarSign,
  ArrowUpRight,
  ArrowDownRight,
} from 'lucide-react';

interface DailyStats {
  todayTotal: number;
  todayOrders: number;
  todayAvg: number;
  todayTips: number;
  yesterdayTotal: number;
  topStaff: { name: string; total: number }[];
  recentOrders: Order[];
  hourlyData: { hour: number; amount: number }[];
}

export default function DashboardPage() {
  const { t, locale } = useI18n();
  const [stats, setStats] = useState<DailyStats | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    loadStats();
  }, []);

  async function loadStats() {
    setLoading(true);
    const now = new Date();
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).toISOString();
    const yesterdayStart = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate() - 1
    ).toISOString();

    const [todayRes, yesterdayRes, recentRes] = await Promise.all([
      supabase
        .from('orders')
        .select('*')
        .gte('created_at', todayStart)
        .eq('status', 'completed'),
      supabase
        .from('orders')
        .select('total')
        .gte('created_at', yesterdayStart)
        .lt('created_at', todayStart)
        .eq('status', 'completed'),
      supabase
        .from('orders')
        .select('*')
        .eq('status', 'completed')
        .order('created_at', { ascending: false })
        .limit(5),
    ]);

    const todayOrders = todayRes.data || [];
    const yesterdayOrders = yesterdayRes.data || [];
    const todayTotal = todayOrders.reduce((s, o) => s + Number(o.total), 0);
    const todayTips = todayOrders.reduce((s, o) => s + Number(o.tip_amount), 0);
    const yesterdayTotal = yesterdayOrders.reduce((s, o) => s + Number(o.total), 0);

    const staffTotals: Record<string, { name: string; total: number }> = {};
    for (const order of todayOrders) {
      if (order.staff_id) {
        if (!staffTotals[order.staff_id]) {
          staffTotals[order.staff_id] = { name: '', total: 0 };
        }
        staffTotals[order.staff_id].total += Number(order.total);
      }
    }

    if (Object.keys(staffTotals).length > 0) {
      const { data: staffData } = await supabase
        .from('staff')
        .select('id, name')
        .in('id', Object.keys(staffTotals));
      if (staffData) {
        for (const s of staffData) {
          if (staffTotals[s.id]) staffTotals[s.id].name = s.name;
        }
      }
    }

    const hourlyData: { hour: number; amount: number }[] = [];
    for (let h = 9; h <= 21; h++) {
      const hourOrders = todayOrders.filter((o) => new Date(o.created_at).getHours() === h);
      hourlyData.push({
        hour: h,
        amount: hourOrders.reduce((s, o) => s + Number(o.total), 0),
      });
    }

    setStats({
      todayTotal,
      todayOrders: todayOrders.length,
      todayAvg: todayOrders.length > 0 ? todayTotal / todayOrders.length : 0,
      todayTips,
      yesterdayTotal,
      topStaff: Object.values(staffTotals).sort((a, b) => b.total - a.total),
      recentOrders: recentRes.data || [],
      hourlyData,
    });
    setLoading(false);
  }

  if (loading || !stats) {
    return (
      <div className="h-full flex items-center justify-center">
        <div className="w-8 h-8 border-3 border-rose-200 border-t-rose-500 rounded-full animate-spin" />
      </div>
    );
  }

  const trend = stats.yesterdayTotal > 0
    ? ((stats.todayTotal - stats.yesterdayTotal) / stats.yesterdayTotal) * 100
    : 0;
  const trendUp = trend >= 0;
  const maxHourly = Math.max(...stats.hourlyData.map((h) => h.amount), 1);

  const dateLocale = locale === 'zh' ? 'zh-CN' : 'en-US';

  return (
    <div className="p-6 space-y-6 overflow-y-auto h-full">
      <div className="flex items-center justify-between">
        <h2 className="text-xl font-bold text-gray-900">{t.dashboard.title}</h2>
        <span className="text-sm text-gray-400">
          {new Date().toLocaleDateString(dateLocale, {
            year: 'numeric',
            month: 'long',
            day: 'numeric',
            weekday: 'long',
          })}
        </span>
      </div>

      <div className="grid grid-cols-4 gap-4">
        <StatCard
          icon={DollarSign}
          label={t.dashboard.todayRevenue}
          value={`$${stats.todayTotal.toFixed(2)}`}
          trend={trend}
          trendUp={trendUp}
          color="rose"
        />
        <StatCard
          icon={ShoppingBag}
          label={t.dashboard.todayOrders}
          value={String(stats.todayOrders)}
          color="sky"
        />
        <StatCard
          icon={TrendingUp}
          label={t.dashboard.avgOrderValue}
          value={`$${stats.todayAvg.toFixed(2)}`}
          color="amber"
        />
        <StatCard
          icon={DollarSign}
          label={t.dashboard.todayTips}
          value={`$${stats.todayTips.toFixed(2)}`}
          color="emerald"
        />
      </div>

      <div className="grid grid-cols-3 gap-4">
        <div className="col-span-2 bg-white rounded-2xl p-5 border border-gray-100">
          <h3 className="font-semibold text-gray-900 mb-4">{t.dashboard.hourlyRevenue}</h3>
          <div className="flex items-end gap-1.5 h-40">
            {stats.hourlyData.map((h) => (
              <div key={h.hour} className="flex-1 flex flex-col items-center gap-1">
                <div
                  className="w-full bg-rose-100 rounded-t-lg transition-all duration-500 relative group hover:bg-rose-200"
                  style={{
                    height: `${(h.amount / maxHourly) * 100}%`,
                    minHeight: h.amount > 0 ? '4px' : '2px',
                  }}
                >
                  {h.amount > 0 && (
                    <div className="absolute -top-8 left-1/2 -translate-x-1/2 bg-gray-800 text-white text-xs px-2 py-1 rounded opacity-0 group-hover:opacity-100 transition-opacity whitespace-nowrap">
                      ${h.amount}
                    </div>
                  )}
                </div>
                <span className="text-xs text-gray-400">{h.hour}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="bg-white rounded-2xl p-5 border border-gray-100">
          <h3 className="font-semibold text-gray-900 mb-4">{t.dashboard.staffPerformance}</h3>
          {stats.topStaff.length === 0 ? (
            <p className="text-sm text-gray-400 text-center py-8">{t.dashboard.noDataToday}</p>
          ) : (
            <div className="space-y-3">
              {stats.topStaff.map((s, i) => (
                <div key={i} className="flex items-center gap-3">
                  <div
                    className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold text-white
                    ${i === 0 ? 'bg-rose-500' : i === 1 ? 'bg-rose-300' : 'bg-gray-300'}`}
                  >
                    {i + 1}
                  </div>
                  <div className="flex-1">
                    <p className="text-sm font-medium text-gray-800">{s.name}</p>
                  </div>
                  <span className="text-sm font-semibold text-gray-700">${s.total.toFixed(0)}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="bg-white rounded-2xl border border-gray-100">
        <div className="p-5 border-b border-gray-100">
          <h3 className="font-semibold text-gray-900">{t.dashboard.recentOrders}</h3>
        </div>
        {stats.recentOrders.length === 0 ? (
          <p className="text-sm text-gray-400 text-center py-8">{t.dashboard.noOrders}</p>
        ) : (
          <table className="w-full">
            <thead>
              <tr className="text-xs text-gray-500 border-b border-gray-50">
                <th className="text-left px-5 py-3 font-medium">{t.dashboard.orderNumber}</th>
                <th className="text-left px-5 py-3 font-medium">{t.dashboard.customer}</th>
                <th className="text-left px-5 py-3 font-medium">{t.dashboard.paymentMethod}</th>
                <th className="text-right px-5 py-3 font-medium">{t.dashboard.amount}</th>
                <th className="text-right px-5 py-3 font-medium">{t.dashboard.time}</th>
              </tr>
            </thead>
            <tbody>
              {stats.recentOrders.map((order) => (
                <tr key={order.id} className="border-b border-gray-50 last:border-0 hover:bg-gray-50 transition-colors">
                  <td className="px-5 py-3 text-sm font-mono text-gray-600">
                    #{String(order.order_number).padStart(4, '0')}
                  </td>
                  <td className="px-5 py-3 text-sm text-gray-700">
                    {order.customer_name || t.dashboard.walkIn}
                  </td>
                  <td className="px-5 py-3 text-sm text-gray-500">
                    {t.payment[order.payment_method as keyof typeof t.payment] || order.payment_method}
                  </td>
                  <td className="px-5 py-3 text-sm font-semibold text-gray-900 text-right">
                    ${Number(order.total).toFixed(2)}
                  </td>
                  <td className="px-5 py-3 text-sm text-gray-400 text-right">
                    {new Date(order.created_at).toLocaleTimeString(dateLocale, {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}

function StatCard({
  icon: Icon,
  label,
  value,
  trend,
  trendUp,
  color,
}: {
  icon: React.ElementType;
  label: string;
  value: string;
  trend?: number;
  trendUp?: boolean;
  color: string;
}) {
  const colorMap: Record<string, { bg: string; icon: string }> = {
    rose: { bg: 'bg-rose-50', icon: 'text-rose-500' },
    sky: { bg: 'bg-sky-50', icon: 'text-sky-500' },
    amber: { bg: 'bg-amber-50', icon: 'text-amber-500' },
    emerald: { bg: 'bg-emerald-50', icon: 'text-emerald-500' },
  };
  const c = colorMap[color] || colorMap.rose;

  return (
    <div className="bg-white rounded-2xl p-5 border border-gray-100">
      <div className="flex items-center gap-3 mb-3">
        <div className={`w-10 h-10 ${c.bg} rounded-xl flex items-center justify-center`}>
          <Icon className={`w-5 h-5 ${c.icon}`} />
        </div>
        <span className="text-sm text-gray-500">{label}</span>
      </div>
      <div className="flex items-end gap-2">
        <span className="text-2xl font-bold text-gray-900">{value}</span>
        {trend !== undefined && (
          <span
            className={`flex items-center gap-0.5 text-xs font-medium mb-1 ${
              trendUp ? 'text-green-600' : 'text-red-500'
            }`}
          >
            {trendUp ? (
              <ArrowUpRight className="w-3.5 h-3.5" />
            ) : (
              <ArrowDownRight className="w-3.5 h-3.5" />
            )}
            {Math.abs(trend).toFixed(1)}%
          </span>
        )}
      </div>
    </div>
  );
}
