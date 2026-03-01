import { useState, useEffect } from 'react';
import { supabase } from '../lib/supabase';
import { useI18n } from '../i18n/context';
import { useAuth } from '../auth/context';
import { useStoreSettings } from '../hooks/useStoreSettings';
import { writeAuditLog } from '../utils/auditLog';
import AuditPasswordModal from '../components/AuditPasswordModal';
import type { Order, OrderItem, Staff } from '../types/database';
import {
  Search,
  ChevronDown,
  ChevronUp,
  RefreshCw,
  Calendar,
  Trash2,
  Pencil,
  X,
} from 'lucide-react';

interface OrderWithDetails extends Order {
  items: OrderItem[];
  staff_name?: string;
}

export default function OrdersPage() {
  const { t, locale } = useI18n();
  const { user } = useAuth();
  const { settings } = useStoreSettings();
  const [orders, setOrders] = useState<OrderWithDetails[]>([]);
  const [staffMap, setStaffMap] = useState<Record<string, string>>({});
  const [staffList, setStaffList] = useState<Staff[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [expandedOrder, setExpandedOrder] = useState<string | null>(null);
  const [dateFilter, setDateFilter] = useState('today');
  const [editingOrder, setEditingOrder] = useState<OrderWithDetails | null>(null);
  const [deleteConfirm, setDeleteConfirm] = useState<string | null>(null);
  const [auditAction, setAuditAction] = useState<{ type: 'void' | 'refund'; orderId: string; order: OrderWithDetails } | null>(null);

  useEffect(() => {
    loadOrders();
  }, [dateFilter]);

  useEffect(() => {
    supabase.from('staff').select('*').eq('is_active', true).order('name').then(({ data }) => {
      if (data) setStaffList(data);
    });
  }, []);

  async function loadOrders() {
    setLoading(true);

    const now = new Date();
    let startDate: string | null = null;

    if (dateFilter === 'today') {
      startDate = new Date(now.getFullYear(), now.getMonth(), now.getDate()).toISOString();
    } else if (dateFilter === 'week') {
      const d = new Date(now);
      d.setDate(d.getDate() - 7);
      startDate = d.toISOString();
    } else if (dateFilter === 'month') {
      startDate = new Date(now.getFullYear(), now.getMonth(), 1).toISOString();
    }

    let query = supabase
      .from('orders')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(100);

    if (startDate) {
      query = query.gte('created_at', startDate);
    }

    const { data: ordersData } = await query;
    const ordersList = ordersData || [];

    if (ordersList.length > 0) {
      const orderIds = ordersList.map((o) => o.id);
      const { data: itemsData } = await supabase
        .from('order_items')
        .select('*')
        .in('order_id', orderIds);

      const staffIds = [...new Set(ordersList.map((o) => o.staff_id).filter(Boolean))];
      if (staffIds.length > 0) {
        const { data: staffData } = await supabase
          .from('staff')
          .select('id, name')
          .in('id', staffIds as string[]);
        if (staffData) {
          const map: Record<string, string> = {};
          for (const s of staffData) map[s.id] = s.name;
          setStaffMap(map);
        }
      }

      const itemsByOrder: Record<string, OrderItem[]> = {};
      for (const item of itemsData || []) {
        if (!itemsByOrder[item.order_id]) itemsByOrder[item.order_id] = [];
        itemsByOrder[item.order_id].push(item);
      }

      setOrders(
        ordersList.map((o) => ({
          ...o,
          items: itemsByOrder[o.id] || [],
        }))
      );
    } else {
      setOrders([]);
    }

    setLoading(false);
  }

  function requestDeleteOrder(orderId: string) {
    const order = orders.find((o) => o.id === orderId);
    if (!order) return;
    setDeleteConfirm(null);
    setAuditAction({ type: 'void', orderId, order });
  }

  async function executeDeleteOrder(orderId: string, reason: string) {
    const order = orders.find((o) => o.id === orderId);
    if (order) {
      await writeAuditLog({
        action: 'void',
        operator: user?.display_name || '',
        operator_id: user?.account_id || '',
        store_name: settings.store_name || '',
        order_id: order.id,
        order_number: order.order_number,
        reason,
        before_value: `$${Number(order.total).toFixed(2)} (${order.status})`,
        after_value: 'VOIDED',
        diff: -Number(order.total),
      });
    }
    await supabase.from('order_items').delete().eq('order_id', orderId);
    await supabase.from('member_transactions').delete().eq('order_id', orderId);
    await supabase.from('orders').delete().eq('id', orderId);
    setExpandedOrder(null);
    await loadOrders();
  }

  async function handleSaveEdit(updated: {
    customer_name: string;
    notes: string;
    staff_id: string | null;
    tip_amount: number;
    payment_method: string;
    status: string;
  }) {
    if (!editingOrder) return;
    const oldStatus = editingOrder.status;
    const newStatus = updated.status;

    if (oldStatus === 'completed' && newStatus === 'refunded') {
      setEditingOrder(null);
      setAuditAction({ type: 'refund', orderId: editingOrder.id, order: editingOrder });
      return;
    }

    await supabase.from('orders').update(updated).eq('id', editingOrder.id);
    setEditingOrder(null);
    await loadOrders();
  }

  async function handleAuditConfirm(reason: string) {
    if (!auditAction) return;
    if (auditAction.type === 'void') {
      await executeDeleteOrder(auditAction.orderId, reason);
    } else if (auditAction.type === 'refund') {
      const order = auditAction.order;
      await writeAuditLog({
        action: 'refund',
        operator: user?.display_name || '',
        operator_id: user?.account_id || '',
        store_name: settings.store_name || '',
        order_id: order.id,
        order_number: order.order_number,
        reason,
        before_value: `$${Number(order.total).toFixed(2)} (completed)`,
        after_value: `$${Number(order.total).toFixed(2)} (refunded)`,
        diff: -Number(order.total),
      });
      await supabase.from('orders').update({ status: 'refunded' }).eq('id', order.id);
      await loadOrders();
    }
    setAuditAction(null);
  }

  const filtered = orders.filter((o) => {
    if (!search) return true;
    const q = search.toLowerCase();
    return (
      String(o.order_number).includes(q) ||
      o.customer_name.toLowerCase().includes(q) ||
      (o.staff_id && staffMap[o.staff_id]?.toLowerCase().includes(q))
    );
  });

  const totalRevenue = filtered.reduce((s, o) => s + (o.status === 'completed' ? Number(o.total) : 0), 0);

  const dateFilters = [
    { key: 'today', label: t.orders.today },
    { key: 'week', label: t.orders.last7Days },
    { key: 'month', label: t.orders.thisMonth },
    { key: 'all', label: t.orders.all },
  ];

  const dateLocale = locale === 'zh' ? 'zh-CN' : 'en-US';

  return (
    <div className="p-6 h-full flex flex-col">
      <div className="flex items-center justify-between mb-5 flex-shrink-0">
        <h2 className="text-xl font-bold text-gray-900">{t.orders.title}</h2>
        <button
          onClick={loadOrders}
          className="flex items-center gap-1.5 text-sm text-gray-500 hover:text-gray-700 transition-colors"
        >
          <RefreshCw className="w-4 h-4" />
          {t.orders.refresh}
        </button>
      </div>

      <div className="flex items-center gap-3 mb-4 flex-shrink-0">
        <div className="relative flex-1 max-w-sm">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
          <input
            type="text"
            placeholder={t.orders.searchPlaceholder}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-10 pr-4 py-2.5 bg-white border border-gray-200 rounded-xl text-sm focus:outline-none focus:border-rose-300"
          />
        </div>

        <div className="flex bg-white border border-gray-200 rounded-xl overflow-hidden">
          {dateFilters.map(({ key, label }) => (
            <button
              key={key}
              onClick={() => setDateFilter(key)}
              className={`px-4 py-2 text-sm font-medium transition-colors
                ${dateFilter === key
                  ? 'bg-rose-500 text-white'
                  : 'text-gray-600 hover:bg-gray-50'
                }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="bg-white border border-gray-200 rounded-xl px-4 py-2 text-sm">
          <span className="text-gray-500">{t.orders.totalLabel}: </span>
          <span className="font-bold text-rose-500">${totalRevenue.toFixed(2)}</span>
          <span className="text-gray-400 ml-2">({filtered.length} {t.orders.orderCount})</span>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto bg-white rounded-2xl border border-gray-100">
        {loading ? (
          <div className="flex items-center justify-center py-20">
            <div className="w-8 h-8 border-3 border-rose-200 border-t-rose-500 rounded-full animate-spin" />
          </div>
        ) : filtered.length === 0 ? (
          <div className="text-center py-20 text-gray-400">
            <Calendar className="w-12 h-12 mx-auto mb-3 text-gray-200" />
            <p>{t.orders.noOrders}</p>
          </div>
        ) : (
          <table className="w-full">
            <thead className="sticky top-0 bg-white z-10">
              <tr className="text-xs text-gray-500 border-b border-gray-100">
                <th className="text-left px-5 py-3 font-medium">{t.orders.orderNumber}</th>
                <th className="text-left px-5 py-3 font-medium">{t.orders.customer}</th>
                <th className="text-left px-5 py-3 font-medium">{t.orders.technician}</th>
                <th className="text-left px-5 py-3 font-medium">{t.orders.payment}</th>
                <th className="text-right px-5 py-3 font-medium">{t.orders.amount}</th>
                <th className="text-left px-5 py-3 font-medium">{t.orders.status}</th>
                <th className="text-right px-5 py-3 font-medium">{t.orders.time}</th>
                <th className="text-center px-3 py-3 font-medium">{t.orders.actions}</th>
                <th className="w-10"></th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((order) => (
                <OrderRow
                  key={order.id}
                  order={order}
                  staffName={order.staff_id ? staffMap[order.staff_id] : undefined}
                  paymentLabel={t.payment[order.payment_method as keyof typeof t.payment] || order.payment_method}
                  expanded={expandedOrder === order.id}
                  onToggle={() =>
                    setExpandedOrder(expandedOrder === order.id ? null : order.id)
                  }
                  dateLocale={dateLocale}
                  t={t}
                  onEdit={() => setEditingOrder(order)}
                  onDelete={() => setDeleteConfirm(order.id)}
                />
              ))}
            </tbody>
          </table>
        )}
      </div>

      {deleteConfirm && (
        <div className="fixed inset-0 bg-black/40 backdrop-blur-sm flex items-center justify-center z-50">
          <div className="bg-white rounded-2xl p-6 w-full max-w-sm shadow-xl mx-4">
            <h3 className="text-lg font-bold text-gray-900 mb-2">{t.orders.deleteOrder}</h3>
            <p className="text-sm text-gray-500 mb-5">{t.orders.confirmDelete}</p>
            <div className="flex gap-2">
              <button
                onClick={() => setDeleteConfirm(null)}
                className="flex-1 py-2.5 border border-gray-200 rounded-xl text-sm font-medium text-gray-600 hover:bg-gray-50 transition-colors"
              >
                {t.cashier.cancel}
              </button>
              <button
                onClick={() => requestDeleteOrder(deleteConfirm)}
                className="flex-1 py-2.5 bg-red-500 text-white rounded-xl text-sm font-medium hover:bg-red-600 transition-colors"
              >
                {t.orders.deleteOrder}
              </button>
            </div>
          </div>
        </div>
      )}

      {auditAction && (
        <AuditPasswordModal
          onConfirm={handleAuditConfirm}
          onCancel={() => setAuditAction(null)}
        />
      )}

      {editingOrder && (
        <EditOrderModal
          order={editingOrder}
          staffList={staffList}
          staffMap={staffMap}
          t={t}
          onClose={() => setEditingOrder(null)}
          onSave={handleSaveEdit}
        />
      )}
    </div>
  );
}

function OrderRow({
  order,
  staffName,
  paymentLabel,
  expanded,
  onToggle,
  dateLocale,
  t,
  onEdit,
  onDelete,
}: {
  order: OrderWithDetails;
  staffName?: string;
  paymentLabel: string;
  expanded: boolean;
  onToggle: () => void;
  dateLocale: string;
  t: ReturnType<typeof import('../i18n/context').useI18n>['t'];
  onEdit: () => void;
  onDelete: () => void;
}) {
  return (
    <>
      <tr
        className="border-b border-gray-50 hover:bg-gray-50 transition-colors"
      >
        <td className="px-5 py-3 text-sm font-mono text-gray-600">
          #{String(order.order_number).padStart(4, '0')}
        </td>
        <td className="px-5 py-3 text-sm text-gray-700">
          {order.customer_name || t.orders.walkIn}
        </td>
        <td className="px-5 py-3 text-sm text-gray-500">{staffName || '-'}</td>
        <td className="px-5 py-3 text-sm text-gray-500">{paymentLabel}</td>
        <td className="px-5 py-3 text-sm font-semibold text-gray-900 text-right">
          ${Number(order.total).toFixed(2)}
        </td>
        <td className="px-5 py-3">
          <span
            className={`inline-flex px-2 py-0.5 rounded-full text-xs font-medium
            ${order.status === 'completed'
              ? 'bg-green-50 text-green-700'
              : 'bg-red-50 text-red-700'
            }`}
          >
            {order.status === 'completed' ? t.orders.completed : t.orders.refunded}
          </span>
        </td>
        <td className="px-5 py-3 text-sm text-gray-400 text-right">
          {new Date(order.created_at).toLocaleString(dateLocale, {
            month: '2-digit',
            day: '2-digit',
            hour: '2-digit',
            minute: '2-digit',
          })}
        </td>
        <td className="px-3 py-3">
          <div className="flex items-center justify-center gap-1">
            <button
              onClick={(e) => { e.stopPropagation(); onEdit(); }}
              className="p-1.5 rounded-lg text-gray-400 hover:text-sky-600 hover:bg-sky-50 transition-colors"
              title={t.orders.editOrder}
            >
              <Pencil className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={(e) => { e.stopPropagation(); onDelete(); }}
              className="p-1.5 rounded-lg text-gray-400 hover:text-red-600 hover:bg-red-50 transition-colors"
              title={t.orders.deleteOrder}
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        </td>
        <td className="px-3 py-3 cursor-pointer" onClick={onToggle}>
          {expanded ? (
            <ChevronUp className="w-4 h-4 text-gray-400" />
          ) : (
            <ChevronDown className="w-4 h-4 text-gray-400" />
          )}
        </td>
      </tr>
      {expanded && (
        <tr className="bg-gray-50/50">
          <td colSpan={9} className="px-5 py-3">
            <div className="space-y-1.5">
              {order.items.map((item) => (
                <div key={item.id} className="flex justify-between text-sm">
                  <span className="text-gray-600">
                    {item.service_name} x{item.quantity}
                  </span>
                  <span className="text-gray-700 font-medium">
                    ${(Number(item.price) * item.quantity).toFixed(2)}
                  </span>
                </div>
              ))}
              {Number(order.discount) > 0 && (
                <div className="flex justify-between text-sm text-green-600 pt-1 border-t border-gray-200">
                  <span>{t.orders.discount}</span>
                  <span>-${Number(order.discount).toFixed(2)}</span>
                </div>
              )}
              {Number(order.tip_amount) > 0 && (
                <div className="flex justify-between text-sm text-amber-600 pt-1 border-t border-gray-200">
                  <span>{t.orders.tip}</span>
                  <span>${Number(order.tip_amount).toFixed(2)}</span>
                </div>
              )}
              {order.notes && (
                <p className="text-xs text-gray-400 pt-1">{t.orders.notesLabel}: {order.notes}</p>
              )}
            </div>
          </td>
        </tr>
      )}
    </>
  );
}

function EditOrderModal({
  order,
  staffList,
  staffMap,
  t,
  onClose,
  onSave,
}: {
  order: OrderWithDetails;
  staffList: Staff[];
  staffMap: Record<string, string>;
  t: ReturnType<typeof import('../i18n/context').useI18n>['t'];
  onClose: () => void;
  onSave: (updated: {
    customer_name: string;
    notes: string;
    staff_id: string | null;
    tip_amount: number;
    payment_method: string;
    status: string;
  }) => void;
}) {
  const [customerName, setCustomerName] = useState(order.customer_name);
  const [notes, setNotes] = useState(order.notes);
  const [staffId, setStaffId] = useState<string | null>(order.staff_id);
  const [tipAmount, setTipAmount] = useState(String(order.tip_amount));
  const [paymentMethod, setPaymentMethod] = useState(order.payment_method);
  const [status, setStatus] = useState(order.status);
  const [saving, setSaving] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    await onSave({
      customer_name: customerName,
      notes,
      staff_id: staffId,
      tip_amount: Number(tipAmount) || 0,
      payment_method: paymentMethod,
      status,
    });
    setSaving(false);
  }

  return (
    <div className="fixed inset-0 bg-black/40 backdrop-blur-sm flex items-center justify-center z-50">
      <div className="bg-white rounded-2xl p-6 w-full max-w-lg shadow-xl mx-4 relative max-h-[90vh] overflow-y-auto">
        <button
          onClick={onClose}
          className="absolute top-4 right-4 p-1 rounded-lg text-gray-400 hover:text-gray-600 hover:bg-gray-100 transition-colors"
        >
          <X className="w-5 h-5" />
        </button>
        <h3 className="text-lg font-bold text-gray-900 mb-1">{t.orders.editOrderTitle}</h3>
        <p className="text-sm text-gray-400 mb-5">
          #{String(order.order_number).padStart(4, '0')}
        </p>

        <div className="bg-gray-50 rounded-xl p-3 mb-4 space-y-1">
          {order.items.map((item) => (
            <div key={item.id} className="flex justify-between text-sm">
              <span className="text-gray-600">{item.service_name} x{item.quantity}</span>
              <span className="text-gray-700 font-medium">${(Number(item.price) * item.quantity).toFixed(2)}</span>
            </div>
          ))}
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-sm text-gray-600 mb-1">{t.orders.customer}</label>
            <input
              type="text"
              value={customerName}
              onChange={(e) => setCustomerName(e.target.value)}
              className="w-full px-3 py-2.5 border border-gray-200 rounded-xl text-sm focus:outline-none focus:border-rose-300"
              placeholder={t.orders.walkIn}
            />
          </div>

          <div>
            <label className="block text-sm text-gray-600 mb-1">{t.orders.technician}</label>
            <div className="flex gap-1.5 flex-wrap">
              <button
                type="button"
                onClick={() => setStaffId(null)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${
                  staffId === null
                    ? 'bg-rose-500 text-white'
                    : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                }`}
              >
                -
              </button>
              {staffList.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setStaffId(s.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${
                    staffId === s.id
                      ? 'bg-rose-500 text-white'
                      : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                  }`}
                >
                  {s.name}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-sm text-gray-600 mb-1">{t.orders.tip}</label>
              <input
                type="number"
                min="0"
                step="0.01"
                value={tipAmount}
                onChange={(e) => setTipAmount(e.target.value)}
                className="w-full px-3 py-2.5 border border-gray-200 rounded-xl text-sm focus:outline-none focus:border-rose-300"
              />
            </div>
            <div>
              <label className="block text-sm text-gray-600 mb-1">{t.orders.payment}</label>
              <select
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value)}
                className="w-full px-3 py-2.5 border border-gray-200 rounded-xl text-sm focus:outline-none focus:border-rose-300 bg-white"
              >
                <option value="cash">{t.payment.cash}</option>
                <option value="card">{t.payment.card}</option>
                <option value="giftcard">{t.payment.giftcard}</option>
                <option value="balance">{t.payment.balance}</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-sm text-gray-600 mb-1">{t.orders.status}</label>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setStatus('completed')}
                className={`flex-1 py-2 rounded-xl text-sm font-medium transition-all ${
                  status === 'completed'
                    ? 'bg-green-500 text-white'
                    : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                }`}
              >
                {t.orders.completed}
              </button>
              <button
                type="button"
                onClick={() => setStatus('refunded')}
                className={`flex-1 py-2 rounded-xl text-sm font-medium transition-all ${
                  status === 'refunded'
                    ? 'bg-red-500 text-white'
                    : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                }`}
              >
                {t.orders.refunded}
              </button>
            </div>
          </div>

          <div>
            <label className="block text-sm text-gray-600 mb-1">{t.orders.notesLabel}</label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full px-3 py-2.5 border border-gray-200 rounded-xl text-sm focus:outline-none focus:border-rose-300"
            />
          </div>

          <div className="flex gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 py-2.5 border border-gray-200 rounded-xl text-sm font-medium text-gray-600 hover:bg-gray-50 transition-colors"
            >
              {t.cashier.cancel}
            </button>
            <button
              type="submit"
              disabled={saving}
              className="flex-1 py-2.5 bg-rose-500 text-white rounded-xl text-sm font-medium hover:bg-rose-600 transition-colors disabled:opacity-60"
            >
              {saving ? t.cashier.processing : t.orders.saveChanges}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
