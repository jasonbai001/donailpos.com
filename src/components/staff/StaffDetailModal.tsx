import { useState, useEffect } from 'react';
import { supabase } from '../../lib/supabase';
import { useI18n } from '../../i18n/context';
import type { Staff } from '../../types/database';
import { X, CheckCircle2, Clock, DollarSign, TrendingUp, AlertCircle } from 'lucide-react';

interface OrderDetail {
  id: string;
  order_number: number;
  total: number;
  tip_amount: number;
  tip_to_staff: boolean;
  subtotal: number;
  discount: number;
  staff_id: string | null;
  assistant_staff_id: string | null;
  split_ratio: number;
  commission_settled: boolean;
  created_at: string;
}

interface StaffDetailModalProps {
  staff: Staff;
  onClose: () => void;
  onSettled: () => void;
}

function computeCommission(order: OrderDetail, staffId: string, rate: number) {
  const serviceRevenue = Math.max(0, Number(order.subtotal) - Number(order.discount));
  const tip = Number(order.tip_amount);
  const isMain = order.staff_id === staffId;
  const isAssist = order.assistant_staff_id === staffId;

  if (!isMain && !isAssist) return { tip: 0, commission: 0 };

  const ratio = isMain
    ? (order.assistant_staff_id ? order.split_ratio / 100 : 1)
    : (1 - order.split_ratio / 100);

  let commissionBase = serviceRevenue * ratio;
  if (order.tip_to_staff) commissionBase += tip * ratio;

  return {
    tip: isMain ? tip : 0,
    commission: commissionBase * (rate / 100),
  };
}

export default function StaffDetailModal({ staff, onClose, onSettled }: StaffDetailModalProps) {
  const { t, locale } = useI18n();
  const dateLocale = locale === 'zh' ? 'zh-CN' : 'en-US';
  const [orders, setOrders] = useState<OrderDetail[]>([]);
  const [loading, setLoading] = useState(true);
  const [settling, setSettling] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [filter, setFilter] = useState<'all' | 'unsettled' | 'settled'>('all');

  useEffect(() => {
    loadOrders();
  }, [staff.id]);

  async function loadOrders() {
    setLoading(true);
    const { data } = await supabase
      .from('orders')
      .select('id, order_number, total, tip_amount, tip_to_staff, subtotal, discount, staff_id, assistant_staff_id, split_ratio, commission_settled, created_at')
      .eq('status', 'completed')
      .or(`staff_id.eq.${staff.id},assistant_staff_id.eq.${staff.id}`)
      .order('created_at', { ascending: false })
      .limit(200);
    setOrders(data || []);
    setLoading(false);
  }

  async function handleSettleAll() {
    setSettling(true);
    const unsettledIds = orders
      .filter((o) => !o.commission_settled)
      .map((o) => o.id);

    if (unsettledIds.length > 0) {
      await supabase
        .from('orders')
        .update({ commission_settled: true, settled_at: new Date().toISOString() })
        .in('id', unsettledIds);
    }

    setShowConfirm(false);
    setSettling(false);
    await loadOrders();
    onSettled();
  }

  const filtered = orders.filter((o) => {
    if (filter === 'unsettled') return !o.commission_settled;
    if (filter === 'settled') return o.commission_settled;
    return true;
  });

  const unsettledOrders = orders.filter((o) => !o.commission_settled);
  const unsettledTotals = unsettledOrders.reduce(
    (acc, o) => {
      const c = computeCommission(o, staff.id, staff.commission_rate);
      return { tips: acc.tips + c.tip, commission: acc.commission + c.commission };
    },
    { tips: 0, commission: 0 }
  );

  return (
    <div className="fixed inset-0 bg-black/40 backdrop-blur-sm flex items-center justify-center z-50">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl mx-4 max-h-[85vh] flex flex-col">
        <div className="p-5 border-b border-gray-100 flex items-center justify-between flex-shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-rose-400 flex items-center justify-center text-white font-bold">
              {staff.name.charAt(0)}
            </div>
            <div>
              <h3 className="text-lg font-bold text-gray-900">{staff.name}</h3>
              <p className="text-xs text-gray-400">{t.staff.detailTitle}</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 rounded-xl text-gray-400 hover:text-gray-600 hover:bg-gray-100 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 border-b border-gray-100 flex-shrink-0">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <AlertCircle className="w-4 h-4 text-amber-500" />
              <span className="text-sm font-semibold text-gray-700">{t.staff.unsettledTotal}</span>
            </div>
            {unsettledOrders.length > 0 && (
              <button
                onClick={() => setShowConfirm(true)}
                className="px-4 py-1.5 bg-emerald-500 text-white text-xs font-semibold rounded-lg hover:bg-emerald-600 transition-colors"
              >
                {t.staff.settleAll} ({unsettledOrders.length})
              </button>
            )}
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="bg-amber-50 rounded-xl p-3 flex items-center gap-3">
              <div className="w-9 h-9 rounded-lg bg-amber-100 flex items-center justify-center">
                <DollarSign className="w-4.5 h-4.5 text-amber-600" />
              </div>
              <div>
                <p className="text-lg font-bold text-amber-700">${unsettledTotals.tips.toFixed(2)}</p>
                <p className="text-xs text-amber-500">{t.staff.unsettledTips}</p>
              </div>
            </div>
            <div className="bg-sky-50 rounded-xl p-3 flex items-center gap-3">
              <div className="w-9 h-9 rounded-lg bg-sky-100 flex items-center justify-center">
                <TrendingUp className="w-4.5 h-4.5 text-sky-600" />
              </div>
              <div>
                <p className="text-lg font-bold text-sky-700">${unsettledTotals.commission.toFixed(2)}</p>
                <p className="text-xs text-sky-500">{t.staff.unsettledCommission}</p>
              </div>
            </div>
          </div>
        </div>

        <div className="px-5 pt-4 pb-2 flex gap-2 flex-shrink-0">
          {(['all', 'unsettled', 'settled'] as const).map((f) => (
            <button
              key={f}
              onClick={() => setFilter(f)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                filter === f
                  ? 'bg-gray-900 text-white'
                  : 'bg-gray-100 text-gray-500 hover:bg-gray-200'
              }`}
            >
              {f === 'all' ? `${t.staff.detailTitle} (${orders.length})` :
               f === 'unsettled' ? `${t.staff.unsettled} (${unsettledOrders.length})` :
               `${t.staff.settled} (${orders.length - unsettledOrders.length})`}
            </button>
          ))}
        </div>

        <div className="flex-1 overflow-y-auto px-5 pb-5">
          {loading ? (
            <div className="flex items-center justify-center py-12">
              <div className="w-6 h-6 border-2 border-rose-200 border-t-rose-500 rounded-full animate-spin" />
            </div>
          ) : filtered.length === 0 ? (
            <div className="text-center py-12 text-gray-400 text-sm">{t.staff.noOrders}</div>
          ) : (
            <div className="space-y-2 mt-2">
              {filtered.map((order) => {
                const c = computeCommission(order, staff.id, staff.commission_rate);
                return (
                  <div
                    key={order.id}
                    className={`flex items-center justify-between p-3 rounded-xl border transition-colors ${
                      order.commission_settled
                        ? 'border-gray-100 bg-gray-50/50'
                        : 'border-amber-100 bg-amber-50/30'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className={`w-8 h-8 rounded-lg flex items-center justify-center flex-shrink-0 ${
                        order.commission_settled ? 'bg-emerald-100' : 'bg-amber-100'
                      }`}>
                        {order.commission_settled ? (
                          <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                        ) : (
                          <Clock className="w-4 h-4 text-amber-500" />
                        )}
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-medium text-gray-800">#{order.order_number}</span>
                          <span className="text-xs text-gray-400">
                            {new Date(order.created_at).toLocaleDateString(dateLocale, { month: 'short', day: 'numeric' })}
                          </span>
                        </div>
                        <p className="text-xs text-gray-400">
                          ${Number(order.total).toFixed(2)}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-4 text-right flex-shrink-0">
                      <div>
                        <p className="text-xs text-gray-400">{t.staff.tipAmount}</p>
                        <p className="text-sm font-semibold text-amber-600">${c.tip.toFixed(2)}</p>
                      </div>
                      <div>
                        <p className="text-xs text-gray-400">{t.staff.commissionAmount}</p>
                        <p className="text-sm font-semibold text-sky-600">${c.commission.toFixed(2)}</p>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {showConfirm && (
        <div className="fixed inset-0 bg-black/30 flex items-center justify-center z-[60]">
          <div className="bg-white rounded-2xl p-6 w-full max-w-sm mx-4 shadow-2xl">
            <h4 className="text-lg font-bold text-gray-900 mb-2">{t.staff.settleConfirm}</h4>
            <p className="text-sm text-gray-500 mb-5">{t.staff.settleConfirmMsg}</p>
            <div className="bg-gray-50 rounded-xl p-3 mb-5 flex justify-between text-sm">
              <span className="text-gray-500">{t.staff.unsettledTips} + {t.staff.unsettledCommission}</span>
              <span className="font-bold text-gray-900">${(unsettledTotals.tips + unsettledTotals.commission).toFixed(2)}</span>
            </div>
            <div className="flex gap-2">
              <button
                onClick={() => setShowConfirm(false)}
                disabled={settling}
                className="flex-1 py-2.5 border border-gray-200 rounded-xl text-sm font-medium text-gray-600 hover:bg-gray-50 transition-colors"
              >
                {t.staff.cancel}
              </button>
              <button
                onClick={handleSettleAll}
                disabled={settling}
                className="flex-1 py-2.5 bg-emerald-500 text-white rounded-xl text-sm font-medium hover:bg-emerald-600 transition-colors disabled:opacity-50"
              >
                {settling ? '...' : t.staff.settleConfirm}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
