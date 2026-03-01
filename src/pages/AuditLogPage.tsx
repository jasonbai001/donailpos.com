import { useState, useEffect } from 'react';
import { supabase } from '../lib/supabase';
import { useI18n } from '../i18n/context';
import {
  ShieldAlert,
  Calendar,
  RefreshCw,
  DollarSign,
  Percent,
  RotateCcw,
  Trash2,
  Wallet,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';

interface AuditLog {
  id: string;
  action: string;
  operator: string;
  operator_id: string;
  store_name: string;
  order_id: string | null;
  order_number: number | null;
  member_id: string | null;
  member_name: string;
  reason: string;
  before_value: string;
  after_value: string;
  diff: number;
  metadata: Record<string, unknown>;
  created_at: string;
}

const ACTION_ICONS: Record<string, React.ElementType> = {
  price_change: DollarSign,
  discount: Percent,
  custom_discount: Percent,
  refund: RotateCcw,
  void: Trash2,
  balance_adjustment: Wallet,
};

const ACTION_COLORS: Record<string, string> = {
  price_change: 'bg-sky-50 text-sky-600',
  discount: 'bg-green-50 text-green-600',
  custom_discount: 'bg-emerald-50 text-emerald-600',
  refund: 'bg-red-50 text-red-600',
  void: 'bg-gray-100 text-gray-600',
  balance_adjustment: 'bg-amber-50 text-amber-600',
};

export default function AuditLogPage() {
  const { t, locale } = useI18n();
  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [dateFilter, setDateFilter] = useState('today');
  const [actionFilter, setActionFilter] = useState('all');
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const dateLocale = locale === 'zh' ? 'zh-CN' : 'en-US';

  useEffect(() => {
    loadLogs();
  }, [dateFilter, actionFilter]);

  async function loadLogs() {
    setLoading(true);
    const now = new Date();
    let startDate: string | null = null;

    if (dateFilter === 'today') {
      startDate = new Date(now.getFullYear(), now.getMonth(), now.getDate()).toISOString();
    } else if (dateFilter === 'week') {
      const d = new Date(now);
      const day = d.getDay();
      const diff = day === 0 ? 6 : day - 1;
      d.setDate(d.getDate() - diff);
      d.setHours(0, 0, 0, 0);
      startDate = d.toISOString();
    } else if (dateFilter === 'month') {
      startDate = new Date(now.getFullYear(), now.getMonth(), 1).toISOString();
    }

    let query = supabase
      .from('audit_logs')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(200);

    if (startDate) query = query.gte('created_at', startDate);
    if (actionFilter !== 'all') query = query.eq('action', actionFilter);

    const { data } = await query;
    setLogs(data || []);
    setLoading(false);
  }

  const actionLabel = (action: string): string => {
    const map: Record<string, string> = {
      price_change: t.audit.priceChange,
      discount: t.audit.discount,
      custom_discount: t.audit.customDiscount,
      refund: t.audit.refund,
      void: t.audit.void,
      balance_adjustment: t.audit.balanceAdjustment,
    };
    return map[action] || action;
  };

  const dateFilters = [
    { key: 'today', label: t.audit.today },
    { key: 'week', label: t.audit.thisWeek },
    { key: 'month', label: t.audit.thisMonth },
    { key: 'all', label: t.audit.all },
  ];

  const actionFilters = [
    { key: 'all', label: t.audit.all },
    { key: 'discount', label: t.audit.discount },
    { key: 'custom_discount', label: t.audit.customDiscount },
    { key: 'refund', label: t.audit.refund },
    { key: 'void', label: t.audit.void },
    { key: 'balance_adjustment', label: t.audit.balanceAdjustment },
  ];

  return (
    <div className="p-6 h-full flex flex-col">
      <div className="flex items-center justify-between mb-5 flex-shrink-0">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-amber-50 flex items-center justify-center">
            <ShieldAlert className="w-5 h-5 text-amber-500" />
          </div>
          <h2 className="text-xl font-bold text-gray-900">{t.audit.title}</h2>
        </div>
        <button
          onClick={loadLogs}
          className="flex items-center gap-1.5 text-sm text-gray-500 hover:text-gray-700 transition-colors"
        >
          <RefreshCw className="w-4 h-4" />
        </button>
      </div>

      <div className="flex items-center gap-3 mb-4 flex-shrink-0 flex-wrap">
        <div className="flex bg-white border border-gray-200 rounded-xl overflow-hidden">
          {dateFilters.map(({ key, label }) => (
            <button
              key={key}
              onClick={() => setDateFilter(key)}
              className={`px-3.5 py-2 text-sm font-medium transition-colors ${
                dateFilter === key
                  ? 'bg-gray-900 text-white'
                  : 'text-gray-600 hover:bg-gray-50'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex gap-1.5 flex-wrap">
          {actionFilters.map(({ key, label }) => (
            <button
              key={key}
              onClick={() => setActionFilter(key)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${
                actionFilter === key
                  ? 'bg-amber-500 text-white'
                  : 'bg-white border border-gray-200 text-gray-600 hover:bg-gray-50'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="ml-auto bg-white border border-gray-200 rounded-xl px-4 py-2 text-sm">
          <span className="text-gray-500">{logs.length}</span>
          <span className="text-gray-400 ml-1">{locale === 'zh' ? '条记录' : 'records'}</span>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto bg-white rounded-2xl border border-gray-100">
        {loading ? (
          <div className="flex items-center justify-center py-20">
            <div className="w-8 h-8 border-3 border-amber-200 border-t-amber-500 rounded-full animate-spin" />
          </div>
        ) : logs.length === 0 ? (
          <div className="text-center py-20 text-gray-400">
            <Calendar className="w-12 h-12 mx-auto mb-3 text-gray-200" />
            <p>{t.audit.noLogs}</p>
          </div>
        ) : (
          <div className="divide-y divide-gray-50">
            {logs.map((log) => {
              const Icon = ACTION_ICONS[log.action] || ShieldAlert;
              const color = ACTION_COLORS[log.action] || 'bg-gray-100 text-gray-600';
              const isExpanded = expandedId === log.id;

              return (
                <div key={log.id} className="hover:bg-gray-50/50 transition-colors">
                  <div
                    className="flex items-center gap-4 px-5 py-3.5 cursor-pointer"
                    onClick={() => setExpandedId(isExpanded ? null : log.id)}
                  >
                    <div className={`w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0 ${color}`}>
                      <Icon className="w-4.5 h-4.5" />
                    </div>

                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 mb-0.5">
                        <span className={`px-2 py-0.5 rounded-full text-xs font-semibold ${color}`}>
                          {actionLabel(log.action)}
                        </span>
                        {log.order_number && (
                          <span className="text-xs text-gray-400 font-mono">
                            #{String(log.order_number).padStart(4, '0')}
                          </span>
                        )}
                        {log.member_name && (
                          <span className="text-xs text-gray-400">
                            {log.member_name}
                          </span>
                        )}
                      </div>
                      <p className="text-sm text-gray-600 truncate">
                        {log.reason || '-'}
                      </p>
                    </div>

                    <div className="text-right flex-shrink-0 mr-2">
                      <p className="text-xs text-gray-400">{log.operator}</p>
                      <p className="text-xs text-gray-300">
                        {new Date(log.created_at).toLocaleString(dateLocale, {
                          month: '2-digit',
                          day: '2-digit',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </p>
                    </div>

                    <div className="flex-shrink-0">
                      {isExpanded ? (
                        <ChevronUp className="w-4 h-4 text-gray-300" />
                      ) : (
                        <ChevronDown className="w-4 h-4 text-gray-300" />
                      )}
                    </div>
                  </div>

                  {isExpanded && (
                    <div className="px-5 pb-4 pt-0">
                      <div className="bg-gray-50 rounded-xl p-4 grid grid-cols-2 md:grid-cols-4 gap-3 text-sm">
                        <div>
                          <p className="text-xs text-gray-400 mb-0.5">{t.audit.operator}</p>
                          <p className="font-medium text-gray-800">{log.operator || '-'}</p>
                        </div>
                        <div>
                          <p className="text-xs text-gray-400 mb-0.5">{t.audit.store}</p>
                          <p className="font-medium text-gray-800">{log.store_name || '-'}</p>
                        </div>
                        <div>
                          <p className="text-xs text-gray-400 mb-0.5">{t.audit.beforeValue}</p>
                          <p className="font-medium text-gray-800">{log.before_value || '-'}</p>
                        </div>
                        <div>
                          <p className="text-xs text-gray-400 mb-0.5">{t.audit.afterValue}</p>
                          <p className="font-medium text-gray-800">{log.after_value || '-'}</p>
                        </div>
                        <div>
                          <p className="text-xs text-gray-400 mb-0.5">{t.audit.diff}</p>
                          <p className={`font-bold ${Number(log.diff) >= 0 ? 'text-emerald-600' : 'text-red-500'}`}>
                            {Number(log.diff) >= 0 ? '+' : ''}${Number(log.diff).toFixed(2)}
                          </p>
                        </div>
                        <div>
                          <p className="text-xs text-gray-400 mb-0.5">{t.audit.time}</p>
                          <p className="font-medium text-gray-800">
                            {new Date(log.created_at).toLocaleString(dateLocale, {
                              year: 'numeric',
                              month: '2-digit',
                              day: '2-digit',
                              hour: '2-digit',
                              minute: '2-digit',
                              second: '2-digit',
                            })}
                          </p>
                        </div>
                        {log.order_number && (
                          <div>
                            <p className="text-xs text-gray-400 mb-0.5">{t.audit.orderNo}</p>
                            <p className="font-medium text-gray-800 font-mono">
                              #{String(log.order_number).padStart(4, '0')}
                            </p>
                          </div>
                        )}
                        {log.member_name && (
                          <div>
                            <p className="text-xs text-gray-400 mb-0.5">{t.audit.member}</p>
                            <p className="font-medium text-gray-800">{log.member_name}</p>
                          </div>
                        )}
                        <div className="col-span-2 md:col-span-4">
                          <p className="text-xs text-gray-400 mb-0.5">{t.audit.reason}</p>
                          <p className="font-medium text-gray-800">{log.reason || '-'}</p>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
