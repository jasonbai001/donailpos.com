import { useState, useEffect } from 'react';
import { supabase } from '../lib/supabase';
import { useI18n } from '../i18n/context';
import { Download, Calendar, BarChart3, List } from 'lucide-react';

interface ReportData {
  totalRevenue: number;
  cashRevenue: number;
  cardRevenue: number;
  giftcardRevenue: number;
  balanceRevenue: number;
  totalOrders: number;
  avgOrderValue: number;
  totalDiscount: number;
  totalTips: number;
  totalRefunds: number;
  serviceBreakdown: { name: string; count: number; revenue: number }[];
  staffRanking: {
    name: string;
    orders: number;
    revenue: number;
    avgOrder: number;
    tips: number;
    commission: number;
  }[];
}

type Period = 'daily' | 'weekly' | 'monthly';
type Tab = 'summary' | 'log';

function getDateRange(period: Period, dateStr: string): { start: string; end: string } {
  if (period === 'daily') {
    const d = new Date(dateStr);
    const start = new Date(d.getFullYear(), d.getMonth(), d.getDate()).toISOString();
    const end = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).toISOString();
    return { start, end };
  }
  if (period === 'weekly') {
    const d = new Date(dateStr);
    const day = d.getDay();
    const diff = d.getDate() - day + (day === 0 ? -6 : 1);
    const monday = new Date(d.getFullYear(), d.getMonth(), diff);
    const start = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate()).toISOString();
    const end = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + 7).toISOString();
    return { start, end };
  }
  const [year, month] = dateStr.split('-').map(Number);
  const start = new Date(year, month - 1, 1).toISOString();
  const end = new Date(year, month, 1).toISOString();
  return { start, end };
}

function formatToday(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function formatMonth(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

interface OrderLog {
  id: string;
  order_number: number;
  customer_name: string;
  staff_name: string;
  payment_method: string;
  subtotal: number;
  discount: number;
  tip_amount: number;
  total: number;
  status: string;
  created_at: string;
  items: { service_name: string; quantity: number; price: number }[];
}

export default function ReportsPage() {
  const { t, locale } = useI18n();
  const [tab, setTab] = useState<Tab>('summary');
  const [period, setPeriod] = useState<Period>('daily');
  const [selectedDate, setSelectedDate] = useState(formatToday());
  const [selectedMonth, setSelectedMonth] = useState(formatMonth());
  const [report, setReport] = useState<ReportData | null>(null);
  const [loading, setLoading] = useState(true);

  const [logs, setLogs] = useState<OrderLog[]>([]);
  const [logLoading, setLogLoading] = useState(false);
  const [logPage, setLogPage] = useState(0);
  const [logTotal, setLogTotal] = useState(0);
  const [expandedLog, setExpandedLog] = useState<string | null>(null);
  const PAGE_SIZE = 50;

  const dateLocale = locale === 'zh' ? 'zh-CN' : 'en-US';

  useEffect(() => {
    if (tab === 'summary') loadReport();
  }, [period, selectedDate, selectedMonth, tab]);

  useEffect(() => {
    if (tab === 'log') {
      setLogPage(0);
      loadLogs(0);
    }
  }, [tab]);

  async function loadReport() {
    setLoading(true);
    const dateInput = period === 'monthly' ? `${selectedMonth}-01` : selectedDate;
    const { start, end } = getDateRange(period, dateInput);

    const { data: orders } = await supabase
      .from('orders')
      .select('*')
      .gte('created_at', start)
      .lt('created_at', end);

    const completedOrders = (orders || []).filter((o) => o.status === 'completed');
    const refundedOrders = (orders || []).filter((o) => o.status === 'refunded');

    const totalRevenue = completedOrders.reduce((s, o) => s + Number(o.total), 0);
    const cashRevenue = completedOrders.filter((o) => o.payment_method === 'cash').reduce((s, o) => s + Number(o.total), 0);
    const cardRevenue = completedOrders.filter((o) => o.payment_method === 'card').reduce((s, o) => s + Number(o.total), 0);
    const giftcardRevenue = completedOrders.filter((o) => o.payment_method === 'giftcard').reduce((s, o) => s + Number(o.total), 0);
    const balanceRevenue = completedOrders.filter((o) => o.payment_method === 'balance').reduce((s, o) => s + Number(o.total), 0);
    const totalDiscount = completedOrders.reduce((s, o) => s + Number(o.discount), 0);
    const totalTips = completedOrders.reduce((s, o) => s + Number(o.tip_amount), 0);
    const totalRefunds = refundedOrders.reduce((s, o) => s + Number(o.total), 0);

    const orderIds = completedOrders.map((o) => o.id);
    let serviceBreakdown: ReportData['serviceBreakdown'] = [];
    if (orderIds.length > 0) {
      const { data: items } = await supabase
        .from('order_items')
        .select('service_name, price, quantity')
        .in('order_id', orderIds);
      const svcMap: Record<string, { count: number; revenue: number }> = {};
      for (const item of items || []) {
        if (!svcMap[item.service_name]) svcMap[item.service_name] = { count: 0, revenue: 0 };
        svcMap[item.service_name].count += item.quantity;
        svcMap[item.service_name].revenue += Number(item.price) * item.quantity;
      }
      serviceBreakdown = Object.entries(svcMap)
        .map(([name, v]) => ({ name, ...v }))
        .sort((a, b) => b.revenue - a.revenue);
    }

    const staffIds = [...new Set(completedOrders.map((o) => o.staff_id).filter(Boolean))] as string[];
    let staffRanking: ReportData['staffRanking'] = [];
    if (staffIds.length > 0) {
      const { data: staffData } = await supabase
        .from('staff')
        .select('id, name, commission_rate')
        .in('id', staffIds);
      const staffMap: Record<string, { name: string; commission_rate: number }> = {};
      for (const s of staffData || []) {
        staffMap[s.id] = { name: s.name, commission_rate: Number(s.commission_rate) };
      }
      const staffStats: Record<string, { orders: number; revenue: number; tips: number }> = {};
      for (const o of completedOrders) {
        if (!o.staff_id) continue;
        if (!staffStats[o.staff_id]) staffStats[o.staff_id] = { orders: 0, revenue: 0, tips: 0 };
        staffStats[o.staff_id].orders += 1;
        staffStats[o.staff_id].revenue += Number(o.total);
        staffStats[o.staff_id].tips += Number(o.tip_amount);
      }
      staffRanking = Object.entries(staffStats)
        .map(([id, s]) => ({
          name: staffMap[id]?.name || '-',
          orders: s.orders,
          revenue: s.revenue,
          avgOrder: s.orders > 0 ? s.revenue / s.orders : 0,
          tips: s.tips,
          commission: s.revenue * ((staffMap[id]?.commission_rate || 0) / 100),
        }))
        .sort((a, b) => b.revenue - a.revenue);
    }

    setReport({
      totalRevenue, cashRevenue, cardRevenue, giftcardRevenue, balanceRevenue,
      totalOrders: completedOrders.length,
      avgOrderValue: completedOrders.length > 0 ? totalRevenue / completedOrders.length : 0,
      totalDiscount, totalTips, totalRefunds, serviceBreakdown, staffRanking,
    });
    setLoading(false);
  }

  async function loadLogs(page: number) {
    setLogLoading(true);
    const from = page * PAGE_SIZE;
    const to = from + PAGE_SIZE - 1;

    const { count } = await supabase
      .from('orders')
      .select('id', { count: 'exact', head: true });
    setLogTotal(count || 0);

    const { data: orders } = await supabase
      .from('orders')
      .select('*')
      .order('created_at', { ascending: false })
      .range(from, to);

    if (!orders || orders.length === 0) {
      if (page === 0) setLogs([]);
      setLogLoading(false);
      return;
    }

    const orderIds = orders.map((o) => o.id);
    const staffIds = [...new Set(orders.map((o) => o.staff_id).filter(Boolean))] as string[];

    const [itemsRes, staffRes] = await Promise.all([
      supabase.from('order_items').select('order_id, service_name, quantity, price').in('order_id', orderIds),
      staffIds.length > 0
        ? supabase.from('staff').select('id, name').in('id', staffIds)
        : Promise.resolve({ data: [] as { id: string; name: string }[] }),
    ]);

    const staffMap: Record<string, string> = {};
    for (const s of staffRes.data || []) {
      staffMap[s.id] = s.name;
    }

    const itemsMap: Record<string, { service_name: string; quantity: number; price: number }[]> = {};
    for (const item of itemsRes.data || []) {
      if (!itemsMap[item.order_id]) itemsMap[item.order_id] = [];
      itemsMap[item.order_id].push({
        service_name: item.service_name,
        quantity: item.quantity,
        price: Number(item.price),
      });
    }

    const mapped: OrderLog[] = orders.map((o) => ({
      id: o.id,
      order_number: o.order_number,
      customer_name: o.customer_name || '',
      staff_name: o.staff_id ? (staffMap[o.staff_id] || '-') : '-',
      payment_method: o.payment_method,
      subtotal: Number(o.subtotal),
      discount: Number(o.discount),
      tip_amount: Number(o.tip_amount),
      total: Number(o.total),
      status: o.status,
      created_at: o.created_at,
      items: itemsMap[o.id] || [],
    }));

    if (page === 0) {
      setLogs(mapped);
    } else {
      setLogs((prev) => [...prev, ...mapped]);
    }
    setLogLoading(false);
  }

  function handleLoadMore() {
    const next = logPage + 1;
    setLogPage(next);
    loadLogs(next);
  }

  function exportCSV() {
    if (!report) return;
    const rows: string[][] = [];
    rows.push([t.reports.totalRevenue, `$${report.totalRevenue.toFixed(2)}`]);
    rows.push([t.reports.totalOrders, String(report.totalOrders)]);
    rows.push([t.reports.avgOrderValue, `$${report.avgOrderValue.toFixed(2)}`]);
    rows.push([t.reports.cashRevenue, `$${report.cashRevenue.toFixed(2)}`]);
    rows.push([t.reports.cardRevenue, `$${report.cardRevenue.toFixed(2)}`]);
    rows.push([t.reports.giftcardRevenue, `$${report.giftcardRevenue.toFixed(2)}`]);
    rows.push([t.reports.balanceRevenue, `$${report.balanceRevenue.toFixed(2)}`]);
    rows.push([t.reports.totalDiscount, `$${report.totalDiscount.toFixed(2)}`]);
    rows.push([t.reports.totalTips, `$${report.totalTips.toFixed(2)}`]);
    rows.push([t.reports.totalRefunds, `$${report.totalRefunds.toFixed(2)}`]);
    rows.push([]);
    rows.push([t.reports.serviceBreakdown]);
    rows.push([t.services.name, t.reports.orderCount, t.reports.revenue]);
    for (const svc of report.serviceBreakdown) {
      rows.push([svc.name, String(svc.count), `$${svc.revenue.toFixed(2)}`]);
    }
    rows.push([]);
    rows.push([t.reports.staffRanking]);
    rows.push([t.reports.staffName, t.reports.orderCount, t.reports.revenue, t.reports.avgOrder, t.reports.tips, t.reports.commissionAmount]);
    for (const s of report.staffRanking) {
      rows.push([s.name, String(s.orders), `$${s.revenue.toFixed(2)}`, `$${s.avgOrder.toFixed(2)}`, `$${s.tips.toFixed(2)}`, `$${s.commission.toFixed(2)}`]);
    }
    const csv = rows.map((r) => r.join(',')).join('\n');
    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `report-${period}-${period === 'monthly' ? selectedMonth : selectedDate}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  function exportLogCSV() {
    if (logs.length === 0) return;
    const rows: string[][] = [];
    rows.push([t.reports.orderNo, t.reports.customer, t.reports.technician, t.reports.services, t.reports.paymentMethod, t.reports.amount, t.reports.status, t.reports.time]);
    for (const log of logs) {
      const svcNames = log.items.map((i) => `${i.service_name}x${i.quantity}`).join('; ');
      rows.push([
        `#${String(log.order_number).padStart(4, '0')}`,
        log.customer_name || t.reports.walkIn,
        log.staff_name,
        svcNames,
        paymentLabel(log.payment_method),
        `$${log.total.toFixed(2)}`,
        log.status === 'completed' ? t.reports.completed : t.reports.refunded,
        new Date(log.created_at).toLocaleString(dateLocale),
      ]);
    }
    const csv = rows.map((r) => r.map((c) => `"${c}"`).join(',')).join('\n');
    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `consumption-log-${formatToday()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  const paymentLabel = (key: string) => t.payment[key as keyof typeof t.payment] || key;

  const periods: { key: Period; label: string }[] = [
    { key: 'daily', label: t.reports.daily },
    { key: 'weekly', label: t.reports.weekly },
    { key: 'monthly', label: t.reports.monthly },
  ];

  return (
    <div className="p-6 h-full overflow-y-auto">
      <div className="flex items-center justify-between mb-5">
        <div className="flex items-center gap-3">
          <h2 className="text-xl font-bold text-gray-900">{t.reports.title}</h2>
          <div className="flex bg-white border border-gray-200 rounded-xl overflow-hidden">
            <button
              onClick={() => setTab('summary')}
              className={`px-4 py-2 text-sm font-medium transition-colors flex items-center gap-1.5 ${
                tab === 'summary' ? 'bg-rose-500 text-white' : 'text-gray-600 hover:bg-gray-50'
              }`}
            >
              <BarChart3 className="w-4 h-4" />
              {t.reports.title}
            </button>
            <button
              onClick={() => setTab('log')}
              className={`px-4 py-2 text-sm font-medium transition-colors flex items-center gap-1.5 ${
                tab === 'log' ? 'bg-rose-500 text-white' : 'text-gray-600 hover:bg-gray-50'
              }`}
            >
              <List className="w-4 h-4" />
              {t.reports.consumptionLog}
            </button>
          </div>
        </div>

        {tab === 'summary' && (
          <div className="flex items-center gap-3">
            <div className="flex bg-white border border-gray-200 rounded-xl overflow-hidden">
              {periods.map(({ key, label }) => (
                <button
                  key={key}
                  onClick={() => setPeriod(key)}
                  className={`px-4 py-2 text-sm font-medium transition-colors ${
                    period === key ? 'bg-rose-500 text-white' : 'text-gray-600 hover:bg-gray-50'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            {(period === 'daily' || period === 'weekly') && (
              <div className="relative">
                <Calendar className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                <input
                  type="date"
                  value={selectedDate}
                  onChange={(e) => setSelectedDate(e.target.value)}
                  className="pl-10 pr-3 py-2 bg-white border border-gray-200 rounded-xl text-sm focus:outline-none focus:border-rose-300"
                />
              </div>
            )}
            {period === 'monthly' && (
              <div className="relative">
                <Calendar className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                <input
                  type="month"
                  value={selectedMonth}
                  onChange={(e) => setSelectedMonth(e.target.value)}
                  className="pl-10 pr-3 py-2 bg-white border border-gray-200 rounded-xl text-sm focus:outline-none focus:border-rose-300"
                />
              </div>
            )}

            <button
              onClick={exportCSV}
              disabled={!report || loading}
              className="flex items-center gap-1.5 px-4 py-2 bg-emerald-500 text-white rounded-xl text-sm font-medium hover:bg-emerald-600 transition-colors disabled:opacity-40"
            >
              <Download className="w-4 h-4" />
              {t.reports.exportCSV}
            </button>
          </div>
        )}

        {tab === 'log' && (
          <button
            onClick={exportLogCSV}
            disabled={logs.length === 0}
            className="flex items-center gap-1.5 px-4 py-2 bg-emerald-500 text-white rounded-xl text-sm font-medium hover:bg-emerald-600 transition-colors disabled:opacity-40"
          >
            <Download className="w-4 h-4" />
            {t.reports.exportCSV}
          </button>
        )}
      </div>

      {tab === 'summary' && (
        <>
          {loading ? (
            <div className="flex items-center justify-center py-20">
              <div className="w-8 h-8 border-3 border-rose-200 border-t-rose-500 rounded-full animate-spin" />
            </div>
          ) : !report ? (
            <div className="text-center py-20 text-gray-400">
              <BarChart3 className="w-12 h-12 mx-auto mb-3 text-gray-200" />
              <p>{t.reports.noData}</p>
            </div>
          ) : (
            <div className="space-y-5">
              <RevenueCards report={report} t={t} />
              <div className="grid grid-cols-2 gap-5">
                <PaymentBreakdown report={report} t={t} />
                <ServiceBreakdownTable report={report} t={t} />
              </div>
              <StaffRankingTable report={report} t={t} />
            </div>
          )}
        </>
      )}

      {tab === 'log' && (
        <ConsumptionLog
          logs={logs}
          logTotal={logTotal}
          logLoading={logLoading}
          expandedLog={expandedLog}
          setExpandedLog={setExpandedLog}
          onLoadMore={handleLoadMore}
          t={t}
          dateLocale={dateLocale}
          paymentLabel={paymentLabel}
          pageSize={PAGE_SIZE}
        />
      )}
    </div>
  );
}

type TType = ReturnType<typeof import('../i18n/context').useI18n>['t'];

function ConsumptionLog({
  logs,
  logTotal,
  logLoading,
  expandedLog,
  setExpandedLog,
  onLoadMore,
  t,
  dateLocale,
  paymentLabel,
  pageSize,
}: {
  logs: OrderLog[];
  logTotal: number;
  logLoading: boolean;
  expandedLog: string | null;
  setExpandedLog: (id: string | null) => void;
  onLoadMore: () => void;
  t: TType;
  dateLocale: string;
  paymentLabel: (key: string) => string;
  pageSize: number;
}) {
  if (logLoading && logs.length === 0) {
    return (
      <div className="flex items-center justify-center py-20">
        <div className="w-8 h-8 border-3 border-rose-200 border-t-rose-500 rounded-full animate-spin" />
      </div>
    );
  }

  if (logs.length === 0) {
    return (
      <div className="text-center py-20 text-gray-400">
        <List className="w-12 h-12 mx-auto mb-3 text-gray-200" />
        <p>{t.reports.noData}</p>
      </div>
    );
  }

  return (
    <div>
      <div className="bg-white rounded-2xl border border-gray-100 overflow-hidden">
        <table className="w-full">
          <thead>
            <tr className="text-xs text-gray-500 border-b border-gray-100 bg-gray-50/50">
              <th className="text-left px-4 py-3 font-medium">{t.reports.orderNo}</th>
              <th className="text-left px-4 py-3 font-medium">{t.reports.customer}</th>
              <th className="text-left px-4 py-3 font-medium">{t.reports.technician}</th>
              <th className="text-left px-4 py-3 font-medium">{t.reports.services}</th>
              <th className="text-left px-4 py-3 font-medium">{t.reports.paymentMethod}</th>
              <th className="text-right px-4 py-3 font-medium">{t.reports.amount}</th>
              <th className="text-center px-4 py-3 font-medium">{t.reports.status}</th>
              <th className="text-right px-4 py-3 font-medium">{t.reports.time}</th>
            </tr>
          </thead>
          <tbody>
            {logs.map((log) => {
              const isExpanded = expandedLog === log.id;
              return (
                <tr
                  key={log.id}
                  onClick={() => setExpandedLog(isExpanded ? null : log.id)}
                  className="border-b border-gray-50 last:border-0 hover:bg-gray-50/50 transition-colors cursor-pointer"
                >
                  <td className="px-4 py-3 text-sm font-medium text-gray-800">
                    #{String(log.order_number).padStart(4, '0')}
                  </td>
                  <td className="px-4 py-3 text-sm text-gray-600">
                    {log.customer_name || t.reports.walkIn}
                  </td>
                  <td className="px-4 py-3 text-sm text-gray-600">{log.staff_name}</td>
                  <td className="px-4 py-3 text-sm text-gray-500">
                    <div className="max-w-48">
                      {isExpanded ? (
                        <div className="space-y-0.5">
                          {log.items.map((item, i) => (
                            <div key={i} className="flex justify-between text-xs">
                              <span>{item.service_name} x{item.quantity}</span>
                              <span className="text-gray-400 ml-2">${(item.price * item.quantity).toFixed(0)}</span>
                            </div>
                          ))}
                          {log.discount > 0 && (
                            <div className="flex justify-between text-xs text-green-600 pt-0.5 border-t border-dashed border-gray-200">
                              <span>{t.reports.totalDiscount}</span>
                              <span>-${log.discount.toFixed(2)}</span>
                            </div>
                          )}
                          {log.tip_amount > 0 && (
                            <div className="flex justify-between text-xs text-amber-600">
                              <span>{t.reports.totalTips}</span>
                              <span>${log.tip_amount.toFixed(2)}</span>
                            </div>
                          )}
                        </div>
                      ) : (
                        <span className="truncate block text-xs">
                          {log.items.map((i) => i.service_name).join(', ')}
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="px-4 py-3 text-sm text-gray-600">
                    {paymentLabel(log.payment_method)}
                  </td>
                  <td className="px-4 py-3 text-sm font-semibold text-gray-900 text-right">
                    ${log.total.toFixed(2)}
                  </td>
                  <td className="px-4 py-3 text-center">
                    <span className={`inline-flex px-2 py-0.5 rounded-full text-xs font-medium ${
                      log.status === 'completed'
                        ? 'bg-green-50 text-green-700'
                        : 'bg-red-50 text-red-600'
                    }`}>
                      {log.status === 'completed' ? t.reports.completed : t.reports.refunded}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-sm text-gray-400 text-right whitespace-nowrap">
                    {new Date(log.created_at).toLocaleString(dateLocale, {
                      month: 'short',
                      day: 'numeric',
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div className="flex items-center justify-between mt-4">
        <p className="text-xs text-gray-400">
          {t.reports.showing} {logs.length} {t.reports.of} {logTotal} {t.reports.records}
        </p>
        {logs.length < logTotal && (
          <button
            onClick={onLoadMore}
            disabled={logLoading}
            className="px-4 py-2 bg-white border border-gray-200 rounded-xl text-sm text-gray-600 hover:bg-gray-50 transition-colors disabled:opacity-40"
          >
            {logLoading ? t.common.loading : t.reports.loadMore}
          </button>
        )}
      </div>
    </div>
  );
}

function RevenueCards({ report, t }: { report: ReportData; t: TType }) {
  const cards = [
    { label: t.reports.totalRevenue, value: report.totalRevenue, color: 'rose' },
    { label: t.reports.totalOrders, value: report.totalOrders, isCount: true, color: 'sky' },
    { label: t.reports.avgOrderValue, value: report.avgOrderValue, color: 'amber' },
    { label: t.reports.totalTips, value: report.totalTips, color: 'emerald' },
    { label: t.reports.totalDiscount, value: report.totalDiscount, color: 'orange' },
    { label: t.reports.totalRefunds, value: report.totalRefunds, color: 'red' },
  ];

  const colorMap: Record<string, string> = {
    rose: 'bg-rose-50 text-rose-600',
    sky: 'bg-sky-50 text-sky-600',
    amber: 'bg-amber-50 text-amber-600',
    emerald: 'bg-emerald-50 text-emerald-600',
    orange: 'bg-orange-50 text-orange-600',
    red: 'bg-red-50 text-red-600',
  };

  return (
    <div className="grid grid-cols-3 xl:grid-cols-6 gap-4">
      {cards.map((card) => (
        <div key={card.label} className="bg-white rounded-2xl border border-gray-100 p-4">
          <p className="text-xs text-gray-500 mb-2">{card.label}</p>
          <p className={`text-xl font-bold ${colorMap[card.color]?.split(' ')[1] || 'text-gray-900'}`}>
            {card.isCount ? card.value : `$${card.value.toFixed(2)}`}
          </p>
        </div>
      ))}
    </div>
  );
}

function PaymentBreakdown({ report, t }: { report: ReportData; t: TType }) {
  const payments = [
    { label: t.reports.cashRevenue, value: report.cashRevenue, color: 'bg-emerald-500' },
    { label: t.reports.cardRevenue, value: report.cardRevenue, color: 'bg-sky-500' },
    { label: t.reports.giftcardRevenue, value: report.giftcardRevenue, color: 'bg-amber-500' },
    { label: t.reports.balanceRevenue, value: report.balanceRevenue, color: 'bg-rose-500' },
  ];

  const total = payments.reduce((s, p) => s + p.value, 0);

  return (
    <div className="bg-white rounded-2xl border border-gray-100 p-5">
      <h3 className="font-semibold text-gray-900 mb-4">{t.reports.paymentBreakdown}</h3>
      {total === 0 ? (
        <p className="text-sm text-gray-400 text-center py-8">{t.reports.noData}</p>
      ) : (
        <div className="space-y-3">
          <div className="h-3 rounded-full overflow-hidden flex bg-gray-100">
            {payments.map((p) =>
              p.value > 0 ? (
                <div
                  key={p.label}
                  className={`${p.color} h-full transition-all duration-500`}
                  style={{ width: `${(p.value / total) * 100}%` }}
                />
              ) : null
            )}
          </div>
          <div className="space-y-2">
            {payments.map((p) => (
              <div key={p.label} className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <div className={`w-3 h-3 rounded-full ${p.color}`} />
                  <span className="text-sm text-gray-600">{p.label}</span>
                </div>
                <div className="flex items-center gap-3">
                  <span className="text-sm font-semibold text-gray-900">${p.value.toFixed(2)}</span>
                  <span className="text-xs text-gray-400 w-12 text-right">
                    {total > 0 ? ((p.value / total) * 100).toFixed(1) : 0}%
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function ServiceBreakdownTable({ report, t }: { report: ReportData; t: TType }) {
  return (
    <div className="bg-white rounded-2xl border border-gray-100 p-5">
      <h3 className="font-semibold text-gray-900 mb-4">{t.reports.serviceBreakdown}</h3>
      {report.serviceBreakdown.length === 0 ? (
        <p className="text-sm text-gray-400 text-center py-8">{t.reports.noData}</p>
      ) : (
        <div className="space-y-2 max-h-64 overflow-y-auto">
          {report.serviceBreakdown.map((svc, i) => {
            const maxRevenue = report.serviceBreakdown[0]?.revenue || 1;
            return (
              <div key={i} className="flex items-center gap-3">
                <span className="text-sm text-gray-700 w-32 truncate flex-shrink-0">{svc.name}</span>
                <div className="flex-1 h-6 bg-gray-50 rounded-full overflow-hidden relative">
                  <div
                    className="h-full bg-rose-100 rounded-full transition-all duration-500"
                    style={{ width: `${(svc.revenue / maxRevenue) * 100}%` }}
                  />
                  <span className="absolute right-2 top-1/2 -translate-y-1/2 text-xs text-gray-500">
                    {svc.count}x
                  </span>
                </div>
                <span className="text-sm font-semibold text-gray-800 w-20 text-right">${svc.revenue.toFixed(0)}</span>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

function StaffRankingTable({ report, t }: { report: ReportData; t: TType }) {
  return (
    <div className="bg-white rounded-2xl border border-gray-100">
      <div className="px-5 py-3.5 border-b border-gray-100">
        <h3 className="font-semibold text-gray-900">{t.reports.staffRanking}</h3>
      </div>
      {report.staffRanking.length === 0 ? (
        <p className="text-sm text-gray-400 text-center py-8">{t.reports.noData}</p>
      ) : (
        <table className="w-full">
          <thead>
            <tr className="text-xs text-gray-500 border-b border-gray-100">
              <th className="text-left px-5 py-3 font-medium">#</th>
              <th className="text-left px-5 py-3 font-medium">{t.reports.staffName}</th>
              <th className="text-right px-5 py-3 font-medium">{t.reports.orderCount}</th>
              <th className="text-right px-5 py-3 font-medium">{t.reports.revenue}</th>
              <th className="text-right px-5 py-3 font-medium">{t.reports.avgOrder}</th>
              <th className="text-right px-5 py-3 font-medium">{t.reports.tips}</th>
              <th className="text-right px-5 py-3 font-medium">{t.reports.commissionAmount}</th>
            </tr>
          </thead>
          <tbody>
            {report.staffRanking.map((s, i) => (
              <tr key={i} className="border-b border-gray-50 last:border-0 hover:bg-gray-50 transition-colors">
                <td className="px-5 py-3">
                  <span className={`w-6 h-6 inline-flex items-center justify-center rounded-full text-xs font-bold text-white ${
                    i === 0 ? 'bg-rose-500' : i === 1 ? 'bg-rose-300' : i === 2 ? 'bg-rose-200' : 'bg-gray-200'
                  }`}>
                    {i + 1}
                  </span>
                </td>
                <td className="px-5 py-3 text-sm font-medium text-gray-800">{s.name}</td>
                <td className="px-5 py-3 text-sm text-gray-600 text-right">{s.orders}</td>
                <td className="px-5 py-3 text-sm font-semibold text-gray-900 text-right">${s.revenue.toFixed(2)}</td>
                <td className="px-5 py-3 text-sm text-gray-600 text-right">${s.avgOrder.toFixed(2)}</td>
                <td className="px-5 py-3 text-sm text-gray-600 text-right">${s.tips.toFixed(2)}</td>
                <td className="px-5 py-3 text-sm text-emerald-600 font-medium text-right">${s.commission.toFixed(2)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
