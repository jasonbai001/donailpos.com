import { useState, useEffect, useRef } from 'react';
import { supabase } from '../../lib/supabase';
import { useI18n } from '../../i18n/context';
import { useAuth } from '../../auth/context';
import { useStoreSettings } from '../../hooks/useStoreSettings';
import { writeAuditLog } from '../../utils/auditLog';
import AuditPasswordModal from '../AuditPasswordModal';
import type { CartItem, Staff, Member, PaymentSplit } from '../../types/database';
import {
  Minus,
  Plus,
  Trash2,
  CreditCard,
  Banknote,
  Gift,
  Wallet,
  X,
  Check,
  User,
  Percent,
  Search,
  Printer,
  PauseCircle,
  Layers,
  ChevronDown,
  UserCheck,
} from 'lucide-react';

export interface DraftState {
  staffId: string | null;
  memberId: string | null;
  customerName: string;
  discountPercent: number;
  tipAmount: string;
  tipToStaff: boolean;
  paymentMethod: string;
  payments: PaymentSplit[];
  notes: string;
}

interface CartProps {
  items: CartItem[];
  onUpdateQuantity: (cartKey: string, quantity: number) => void;
  onRemoveItem: (cartKey: string) => void;
  onClearCart: () => void;
  onOrderComplete: () => void;
  onHoldOrder: (draftState: DraftState) => void;
  onUpdateItemStaff: (cartKey: string, staffId: string | null) => void;
  resumedDraft: DraftState | null;
  onDraftConsumed: () => void;
  isLandscape?: boolean;
}

const PAYMENT_METHODS = [
  { key: 'cash', icon: Banknote },
  { key: 'card', icon: CreditCard },
  { key: 'giftcard', icon: Gift },
  { key: 'balance', icon: Wallet },
] as const;

const DISCOUNT_PRESETS = [5, 10, 15, 20];

function getCartKey(item: CartItem): string {
  return item.customPrice !== undefined
    ? `${item.service.id}-${item.customPrice}`
    : item.service.id;
}

function getItemPrice(item: CartItem): number {
  return item.customPrice !== undefined ? item.customPrice : item.service.price;
}

export default function Cart({
  items,
  onUpdateQuantity,
  onRemoveItem,
  onClearCart,
  onOrderComplete,
  onHoldOrder,
  onUpdateItemStaff,
  resumedDraft,
  onDraftConsumed,
  isLandscape = false,
}: CartProps) {
  const { t, locale } = useI18n();
  const { user } = useAuth();
  const { settings } = useStoreSettings();
  const [staffList, setStaffList] = useState<Staff[]>([]);
  const [selectedStaff, setSelectedStaff] = useState<string | null>(null);
  const [selectedPayment, setSelectedPayment] = useState('cash');
  const [isMixedPayment, setIsMixedPayment] = useState(false);
  const [payments, setPayments] = useState<PaymentSplit[]>([]);
  const [discountPercent, setDiscountPercent] = useState(0);
  const [customPercentInput, setCustomPercentInput] = useState('');
  const [showCustomPercent, setShowCustomPercent] = useState(false);
  const [customerName, setCustomerName] = useState('');
  const [notes, setNotes] = useState('');
  const [tipAmount, setTipAmount] = useState('');
  const [tipToStaff, setTipToStaff] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [showSuccess, setShowSuccess] = useState(false);
  const [memberPhone, setMemberPhone] = useState('');
  const [selectedMember, setSelectedMember] = useState<Member | null>(null);
  const [memberSearching, setMemberSearching] = useState(false);
  const [receipt, setReceipt] = useState<ReceiptData | null>(null);
  const [holdSuccess, setHoldSuccess] = useState(false);
  const [staffPickerItem, setStaffPickerItem] = useState<string | null>(null);
  const [auditPending, setAuditPending] = useState<{ type: 'discount'; value: number } | { type: 'custom_discount'; value: number } | null>(null);
  const receiptRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    supabase
      .from('staff')
      .select('*')
      .eq('is_active', true)
      .order('name')
      .then(({ data }) => {
        if (data) setStaffList(data);
      });
  }, []);

  useEffect(() => {
    if (resumedDraft) {
      setSelectedStaff(resumedDraft.staffId);
      setCustomerName(resumedDraft.customerName);
      setDiscountPercent(resumedDraft.discountPercent);
      setTipAmount(resumedDraft.tipAmount);
      setTipToStaff(resumedDraft.tipToStaff);
      setSelectedPayment(resumedDraft.paymentMethod);
      setNotes(resumedDraft.notes);
      if (resumedDraft.payments && resumedDraft.payments.length > 0) {
        setPayments(resumedDraft.payments);
        setIsMixedPayment(true);
      }
      if (resumedDraft.memberId) {
        supabase
          .from('members')
          .select('*')
          .eq('id', resumedDraft.memberId)
          .maybeSingle()
          .then(({ data }) => {
            if (data) setSelectedMember(data);
          });
      }
      onDraftConsumed();
    }
  }, [resumedDraft]);

  useEffect(() => {
    if (selectedMember && selectedPayment !== 'balance') {
      setSelectedPayment('balance');
    }
  }, [selectedMember]);

  const subtotal = items.reduce((sum, item) => sum + getItemPrice(item) * item.quantity, 0);
  const discountAmount = subtotal * (discountPercent / 100);
  const tip = Number(tipAmount) || 0;
  const orderTotal = Math.max(0, subtotal - discountAmount);
  const total = orderTotal + tip;

  const totalPaid = isMixedPayment
    ? payments.reduce((sum, p) => sum + p.amount, 0)
    : 0;
  const remaining = isMixedPayment ? Math.max(0, total - totalPaid) : 0;
  const changeAmount = isMixedPayment ? Math.max(0, totalPaid - total) : 0;

  async function searchMember() {
    if (!memberPhone.trim()) return;
    setMemberSearching(true);
    const { data } = await supabase
      .from('members')
      .select('*')
      .eq('phone', memberPhone.trim())
      .eq('is_active', true)
      .maybeSingle();
    if (data) {
      setSelectedMember(data);
      setCustomerName(data.name);
    }
    setMemberSearching(false);
  }

  async function handleCheckout() {
    if (items.length === 0) return;
    if (isMixedPayment && totalPaid < total) return;
    setSubmitting(true);

    if (selectedMember) {
      const balancePayment = isMixedPayment
        ? payments.filter((p) => p.method === 'balance').reduce((s, p) => s + p.amount, 0)
        : selectedPayment === 'balance' ? orderTotal : 0;

      if (balancePayment > 0) {
        const memberTotal = Number(selectedMember.balance) + Number(selectedMember.bonus_balance);
        if (memberTotal < balancePayment) {
          setSubmitting(false);
          return;
        }
        let rem = balancePayment;
        let newBonus = Number(selectedMember.bonus_balance);
        let newBalance = Number(selectedMember.balance);
        if (newBonus >= rem) {
          newBonus -= rem;
        } else {
          rem -= newBonus;
          newBonus = 0;
          newBalance -= rem;
        }
        await supabase
          .from('members')
          .update({ balance: newBalance, bonus_balance: newBonus })
          .eq('id', selectedMember.id);

        const points = Math.floor(balancePayment * 10);
        await supabase
          .from('members')
          .update({ points: Number(selectedMember.points) + points })
          .eq('id', selectedMember.id);
      }
    }

    const paymentMethod = isMixedPayment ? 'mixed' : selectedPayment;
    const paymentDetails = isMixedPayment
      ? { splits: payments }
      : {};

    const { data: order, error: orderError } = await supabase
      .from('orders')
      .insert({
        staff_id: selectedStaff,
        member_id: selectedMember?.id || null,
        customer_name: customerName || (selectedMember?.name ?? ''),
        subtotal,
        discount: discountAmount,
        tip_amount: tip,
        tip_to_staff: tipToStaff,
        total: orderTotal + tip,
        payment_method: paymentMethod,
        payment_details: paymentDetails,
        notes,
      })
      .select()
      .maybeSingle();

    if (orderError || !order) {
      setSubmitting(false);
      return;
    }

    const orderItems = items.map((item) => ({
      order_id: order.id,
      service_id: item.service.id,
      service_name: item.service.name,
      price: getItemPrice(item),
      quantity: item.quantity,
      staff_id: item.staffId || selectedStaff,
    }));

    await supabase.from('order_items').insert(orderItems);

    if (selectedMember) {
      await supabase.from('member_transactions').insert({
        member_id: selectedMember.id,
        type: 'spend',
        amount: orderTotal,
        balance_after: Number(selectedMember.balance) + Number(selectedMember.bonus_balance) - orderTotal,
        order_id: order.id,
        description: `#${String(order.order_number).padStart(4, '0')}`,
      });
    }

    const receiptPaymentLabel = isMixedPayment
      ? payments.map((p) => `${paymentLabel(p.method)} $${p.amount.toFixed(2)}`).join(' + ')
      : paymentLabel(selectedPayment);

    setReceipt({
      orderNumber: order.order_number,
      items: items.map((i) => ({
        name: i.service.name,
        qty: i.quantity,
        price: getItemPrice(i),
        staffName: staffList.find((s) => s.id === (i.staffId || selectedStaff))?.name,
      })),
      subtotal,
      discount: discountAmount,
      tip,
      total: orderTotal + tip,
      payment: receiptPaymentLabel,
      change: changeAmount,
      date: new Date().toLocaleString(locale === 'zh' ? 'zh-CN' : 'en-US'),
      staffName: staffList.find((s) => s.id === selectedStaff)?.name,
      customerName: customerName || selectedMember?.name,
    });

    setSubmitting(false);
    setShowSuccess(true);
    setTimeout(() => setShowSuccess(false), 1500);
  }

  function resetForm() {
    onClearCart();
    setDiscountPercent(0);
    setCustomPercentInput('');
    setShowCustomPercent(false);
    setCustomerName('');
    setNotes('');
    setTipAmount('');
    setTipToStaff(true);
    setSelectedStaff(null);
    setSelectedMember(null);
    setMemberPhone('');
    setReceipt(null);
    setIsMixedPayment(false);
    setPayments([]);
    setSelectedPayment('cash');
    setStaffPickerItem(null);
    onOrderComplete();
  }

  function handlePresetDiscount(pct: number) {
    if (discountPercent === pct) {
      setDiscountPercent(0);
      setShowCustomPercent(false);
      setCustomPercentInput('');
      return;
    }
    setAuditPending({ type: 'discount', value: pct });
  }

  function handleCustomPercentConfirm() {
    const val = Number(customPercentInput);
    if (val > 0 && val <= 100) {
      setAuditPending({ type: 'custom_discount', value: val });
    }
    setShowCustomPercent(false);
  }

  async function handleAuditConfirm(reason: string) {
    if (!auditPending) return;
    const currentSubtotal = items.reduce((sum, item) => sum + getItemPrice(item) * item.quantity, 0);
    const oldDiscount = currentSubtotal * (discountPercent / 100);
    const newDiscount = currentSubtotal * (auditPending.value / 100);
    await writeAuditLog({
      action: auditPending.type === 'discount' ? 'discount' : 'custom_discount',
      operator: user?.display_name || '',
      operator_id: user?.account_id || '',
      store_name: settings.store_name || '',
      reason,
      before_value: `${discountPercent}% ($${oldDiscount.toFixed(2)})`,
      after_value: `${auditPending.value}% ($${newDiscount.toFixed(2)})`,
      diff: -(newDiscount - oldDiscount),
    });
    setDiscountPercent(auditPending.value);
    setShowCustomPercent(false);
    setCustomPercentInput('');
    setAuditPending(null);
  }

  function handleHoldOrder() {
    if (items.length === 0) return;
    onHoldOrder({
      staffId: selectedStaff,
      memberId: selectedMember?.id || null,
      customerName,
      discountPercent,
      tipAmount,
      tipToStaff,
      paymentMethod: isMixedPayment ? 'mixed' : selectedPayment,
      payments: isMixedPayment ? payments : [],
      notes,
    });
    resetForm();
    setHoldSuccess(true);
    setTimeout(() => setHoldSuccess(false), 1500);
  }

  function addPaymentSplit(method: string) {
    const existingTotal = payments.reduce((s, p) => s + p.amount, 0);
    const defaultAmount = Math.max(0, +(total - existingTotal).toFixed(2));
    setPayments([...payments, { method, amount: defaultAmount }]);
  }

  function updatePaymentAmount(index: number, amount: number) {
    setPayments(payments.map((p, i) => (i === index ? { ...p, amount: Math.max(0, amount) } : p)));
  }

  function removePaymentSplit(index: number) {
    setPayments(payments.filter((_, i) => i !== index));
  }

  function toggleMixedPayment() {
    if (!isMixedPayment) {
      setIsMixedPayment(true);
      setPayments([{ method: selectedPayment, amount: total }]);
    } else {
      setIsMixedPayment(false);
      setPayments([]);
    }
  }

  function handlePrintReceipt() {
    if (!receiptRef.current) return;
    const printWindow = window.open('', '_blank', 'width=400,height=600');
    if (!printWindow) return;
    printWindow.document.write(`
      <html><head><title>Receipt</title>
      <style>body{font-family:monospace;padding:20px;font-size:12px}
      .center{text-align:center}.bold{font-weight:bold}
      .line{border-top:1px dashed #000;margin:8px 0}
      .row{display:flex;justify-content:space-between}
      </style></head><body>${receiptRef.current.innerHTML}
      <script>window.print();window.close();</script></body></html>
    `);
    printWindow.document.close();
  }

  const paymentLabel = (key: string) => t.payment[key as keyof typeof t.payment] || key;

  if (receipt) {
    return (
      <div className={`${isLandscape ? 'w-72' : 'w-96'} bg-white border-l border-gray-200 flex flex-col h-full`}>
        <div className={`${isLandscape ? 'px-3 py-2' : 'p-4'} border-b border-gray-100 flex items-center justify-between`}>
          <h2 className={`font-bold text-gray-900 ${isLandscape ? 'text-sm' : ''}`}>{t.cashier.receipt}</h2>
          <button onClick={resetForm} className="text-xs text-gray-400 hover:text-gray-600 transition-colors">
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto p-4">
          <div ref={receiptRef} className="bg-gray-50 rounded-xl p-5 text-sm font-mono">
            <div className="text-center mb-3">
              <p className="font-bold text-base">{t.app.title}</p>
              <p className="text-xs text-gray-500">{receipt.date}</p>
            </div>
            <div className="border-t border-dashed border-gray-300 my-3" />
            <p className="text-xs text-gray-500">{t.cashier.orderNo}: #{String(receipt.orderNumber).padStart(4, '0')}</p>
            {receipt.staffName && <p className="text-xs text-gray-500">{t.cashier.technician}: {receipt.staffName}</p>}
            {receipt.customerName && <p className="text-xs text-gray-500">{t.dashboard.customer}: {receipt.customerName}</p>}
            <div className="border-t border-dashed border-gray-300 my-3" />
            {receipt.items.map((item, i) => (
              <div key={i} className="mb-1">
                <div className="flex justify-between text-xs">
                  <span>{item.name} x{item.qty}</span>
                  <span>${(item.price * item.qty).toFixed(2)}</span>
                </div>
                {item.staffName && item.staffName !== receipt.staffName && (
                  <p className="text-xs text-gray-400 ml-2">{t.cashier.technician}: {item.staffName}</p>
                )}
              </div>
            ))}
            <div className="border-t border-dashed border-gray-300 my-3" />
            <div className="flex justify-between text-xs">
              <span>{t.cashier.subtotal}</span>
              <span>${receipt.subtotal.toFixed(2)}</span>
            </div>
            {receipt.discount > 0 && (
              <div className="flex justify-between text-xs text-green-600">
                <span>{t.cashier.discountLabel}</span>
                <span>-${receipt.discount.toFixed(2)}</span>
              </div>
            )}
            {receipt.tip > 0 && (
              <div className="flex justify-between text-xs">
                <span>{t.cashier.tip}</span>
                <span>${receipt.tip.toFixed(2)}</span>
              </div>
            )}
            <div className="border-t border-dashed border-gray-300 my-3" />
            <div className="flex justify-between font-bold">
              <span>{t.cashier.total}</span>
              <span>${receipt.total.toFixed(2)}</span>
            </div>
            <p className="text-xs text-gray-500 mt-1">{receipt.payment}</p>
            {receipt.change > 0 && (
              <div className="flex justify-between text-xs text-amber-600 mt-1">
                <span>{t.cashier.change}</span>
                <span>${receipt.change.toFixed(2)}</span>
              </div>
            )}
            <div className="border-t border-dashed border-gray-300 my-3" />
            <p className="text-center text-xs text-gray-500">{t.cashier.thankYou}</p>
          </div>
        </div>
        <div className="p-4 border-t border-gray-100 space-y-2">
          <button
            onClick={handlePrintReceipt}
            className="w-full py-2.5 bg-gray-900 text-white font-medium rounded-xl text-sm flex items-center justify-center gap-2 hover:bg-gray-800 transition-colors"
          >
            <Printer className="w-4 h-4" />
            {t.cashier.printReceipt}
          </button>
          <button
            onClick={resetForm}
            className="w-full py-2.5 border border-gray-200 text-gray-600 font-medium rounded-xl text-sm hover:bg-gray-50 transition-colors"
          >
            {t.common.close}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className={`${isLandscape ? 'w-72' : 'w-96'} bg-white border-l border-gray-200 flex flex-col h-full`}>
      <div className={`${isLandscape ? 'px-3 py-2' : 'p-4'} border-b border-gray-100 flex items-center justify-between`}>
        <h2 className={`font-bold text-gray-900 ${isLandscape ? 'text-sm' : ''}`}>{t.cashier.currentOrder}</h2>
        {items.length > 0 && (
          <button
            onClick={onClearCart}
            className="text-xs text-gray-400 hover:text-red-500 transition-colors flex items-center gap-1"
          >
            <X className="w-3.5 h-3.5" />
            {t.cashier.clear}
          </button>
        )}
      </div>

      <div className={`flex-1 overflow-y-auto ${isLandscape ? 'p-2 space-y-1.5' : 'p-4 space-y-2'}`} style={isLandscape ? { WebkitOverflowScrolling: 'touch' } : undefined}>
        {items.length === 0 ? (
          <div className={`text-center text-gray-300 ${isLandscape ? 'py-6' : 'py-16'}`}>
            {!isLandscape && <ShoppingCartEmpty />}
            <p className={`${isLandscape ? '' : 'mt-3'} text-sm`}>{t.cashier.emptyCart}</p>
          </div>
        ) : (
          items.map((item) => {
            const key = getCartKey(item);
            const price = getItemPrice(item);
            const itemStaff = staffList.find((s) => s.id === item.staffId);
            const isPickerOpen = staffPickerItem === key;

            return (
              <div key={key} className={`bg-gray-50 group ${isLandscape ? 'rounded-lg p-2' : 'rounded-xl p-3'}`}>
                <div className="flex items-center gap-3">
                  <div className="flex-1 min-w-0">
                    <p className={`font-medium text-gray-800 truncate ${isLandscape ? 'text-xs' : 'text-sm'}`}>{item.service.name}</p>
                    <p className={`text-rose-500 font-semibold ${isLandscape ? 'text-xs' : 'text-sm'}`}>${price}</p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      onClick={() =>
                        item.quantity === 1 ? onRemoveItem(key) : onUpdateQuantity(key, item.quantity - 1)
                      }
                      className={`${isLandscape ? 'w-6 h-6' : 'w-7 h-7'} rounded-lg bg-white border border-gray-200 flex items-center justify-center hover:border-rose-300 transition-colors`}
                    >
                      {item.quantity === 1 ? (
                        <Trash2 className="w-3.5 h-3.5 text-red-400" />
                      ) : (
                        <Minus className="w-3.5 h-3.5 text-gray-500" />
                      )}
                    </button>
                    <span className={`w-6 text-center font-semibold text-gray-700 ${isLandscape ? 'text-xs' : 'text-sm'}`}>{item.quantity}</span>
                    <button
                      onClick={() => onUpdateQuantity(key, item.quantity + 1)}
                      className={`${isLandscape ? 'w-6 h-6' : 'w-7 h-7'} rounded-lg bg-white border border-gray-200 flex items-center justify-center hover:border-rose-300 transition-colors`}
                    >
                      <Plus className="w-3.5 h-3.5 text-gray-500" />
                    </button>
                  </div>
                </div>
                <div className="mt-1.5 flex items-center">
                  <button
                    onClick={() => setStaffPickerItem(isPickerOpen ? null : key)}
                    className={`flex items-center gap-1 px-2 py-0.5 rounded-md text-xs transition-all ${
                      item.staffId
                        ? 'bg-sky-50 text-sky-600 border border-sky-200'
                        : 'text-gray-400 hover:text-gray-600 hover:bg-gray-100'
                    }`}
                  >
                    <UserCheck className="w-3 h-3" />
                    {itemStaff ? itemStaff.name : t.cashier.inheritDefault}
                    <ChevronDown className={`w-3 h-3 transition-transform ${isPickerOpen ? 'rotate-180' : ''}`} />
                  </button>
                </div>
                {isPickerOpen && (
                  <div className="mt-1.5 flex gap-1 flex-wrap">
                    <button
                      onClick={() => { onUpdateItemStaff(key, null); setStaffPickerItem(null); }}
                      className={`px-2 py-1 rounded-md text-xs font-medium transition-all ${
                        !item.staffId ? 'bg-gray-700 text-white' : 'bg-white border border-gray-200 text-gray-500 hover:bg-gray-50'
                      }`}
                    >
                      {t.cashier.inheritDefault}
                    </button>
                    {staffList.map((s) => (
                      <button
                        key={s.id}
                        onClick={() => { onUpdateItemStaff(key, s.id); setStaffPickerItem(null); }}
                        className={`px-2 py-1 rounded-md text-xs font-medium transition-all ${
                          item.staffId === s.id ? 'bg-sky-500 text-white' : 'bg-white border border-gray-200 text-gray-500 hover:bg-gray-50'
                        }`}
                      >
                        {s.name}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {items.length > 0 && (
        <div className={`border-t border-gray-100 ${isLandscape ? 'p-2 space-y-2' : 'p-4 space-y-3'} overflow-y-auto max-h-[60vh] safe-area-b`} style={isLandscape ? { WebkitOverflowScrolling: 'touch' } : undefined}>
          <div className="flex gap-2">
            <div className="flex-1 relative">
              <User className="absolute left-2.5 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-300" />
              <input
                type="text"
                placeholder={t.cashier.customerName}
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                className="w-full pl-8 pr-3 py-2 text-sm border border-gray-200 rounded-lg focus:outline-none focus:border-rose-300"
              />
            </div>
          </div>

          <div className="bg-gray-50 rounded-lg p-2.5">
            <label className="text-xs text-gray-500 mb-1.5 block">{t.cashier.memberLookup}</label>
            <div className="flex gap-1.5">
              <div className="flex-1 relative">
                <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-gray-300" />
                <input
                  type="tel"
                  placeholder={t.cashier.phonePlaceholder}
                  value={memberPhone}
                  onChange={(e) => setMemberPhone(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && searchMember()}
                  className="w-full pl-8 pr-3 py-1.5 text-sm border border-gray-200 rounded-lg focus:outline-none focus:border-rose-300 bg-white"
                />
              </div>
              <button
                onClick={searchMember}
                disabled={memberSearching}
                className="px-3 py-1.5 bg-rose-500 text-white text-xs font-medium rounded-lg hover:bg-rose-600 transition-colors disabled:opacity-40"
              >
                {t.cashier.search}
              </button>
            </div>
            {selectedMember && (
              <div className="mt-2 bg-white rounded-lg p-2.5 flex items-center justify-between">
                <div>
                  <p className="text-sm font-medium text-gray-800">{selectedMember.name}</p>
                  <div className="flex gap-3 text-xs text-gray-500 mt-0.5">
                    <span>{t.cashier.memberBalance}: ${(Number(selectedMember.balance) + Number(selectedMember.bonus_balance)).toFixed(2)}</span>
                    <span>{t.cashier.memberPoints}: {selectedMember.points}</span>
                  </div>
                </div>
                <button
                  onClick={() => { setSelectedMember(null); setMemberPhone(''); }}
                  className="text-xs text-red-400 hover:text-red-600"
                >
                  {t.cashier.removeMember}
                </button>
              </div>
            )}
          </div>

          <div>
            <label className="text-xs text-gray-500 mb-1.5 block">{t.cashier.technician}</label>
            <div className="flex gap-1.5 flex-wrap">
              {staffList.map((s) => (
                <button
                  key={s.id}
                  onClick={() => setSelectedStaff(selectedStaff === s.id ? null : s.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${
                    selectedStaff === s.id
                      ? 'bg-rose-500 text-white'
                      : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                  }`}
                >
                  {s.name}
                </button>
              ))}
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-xs text-gray-500">{t.cashier.paymentMethod}</label>
              <button
                onClick={toggleMixedPayment}
                className={`flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-medium transition-all ${
                  isMixedPayment
                    ? 'bg-teal-500 text-white'
                    : 'text-gray-400 hover:text-gray-600 hover:bg-gray-100'
                }`}
              >
                <Layers className="w-3 h-3" />
                {t.cashier.mixedPayment}
              </button>
            </div>

            {!isMixedPayment ? (
              <div className="grid grid-cols-4 gap-1.5">
                {PAYMENT_METHODS.map(({ key, icon: Icon }) => (
                  <button
                    key={key}
                    onClick={() => setSelectedPayment(key)}
                    disabled={key === 'balance' && !selectedMember}
                    className={`flex flex-col items-center gap-1 py-2 rounded-lg text-xs font-medium transition-all ${
                      selectedPayment === key
                        ? 'bg-rose-500 text-white'
                        : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                    } ${key === 'balance' && !selectedMember ? 'opacity-40 cursor-not-allowed' : ''}`}
                  >
                    <Icon className="w-4 h-4" />
                    {paymentLabel(key)}
                  </button>
                ))}
              </div>
            ) : (
              <div className="space-y-2">
                {payments.map((p, idx) => {
                  const Icon = PAYMENT_METHODS.find((m) => m.key === p.method)?.icon || Banknote;
                  return (
                    <div key={idx} className="flex items-center gap-2 bg-gray-50 rounded-lg p-2">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <Icon className="w-3.5 h-3.5 text-gray-400 flex-shrink-0" />
                        <span className="text-xs font-medium text-gray-600 truncate">{paymentLabel(p.method)}</span>
                      </div>
                      <div className="flex-1 relative">
                        <span className="absolute left-2 top-1/2 -translate-y-1/2 text-xs text-gray-400">$</span>
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          value={p.amount || ''}
                          onChange={(e) => updatePaymentAmount(idx, Number(e.target.value))}
                          className="w-full pl-5 pr-2 py-1 text-sm font-semibold border border-gray-200 rounded-md focus:outline-none focus:border-teal-300 bg-white"
                        />
                      </div>
                      <button
                        onClick={() => removePaymentSplit(idx)}
                        className="p-1 text-gray-300 hover:text-red-500 transition-colors"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  );
                })}
                <div className="flex gap-1 flex-wrap">
                  {PAYMENT_METHODS.map(({ key, icon: Icon }) => (
                    <button
                      key={key}
                      onClick={() => addPaymentSplit(key)}
                      disabled={key === 'balance' && !selectedMember}
                      className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-white border border-dashed border-gray-300 text-gray-500 hover:border-teal-400 hover:text-teal-600 transition-all disabled:opacity-40 disabled:cursor-not-allowed"
                    >
                      <Plus className="w-3 h-3" />
                      <Icon className="w-3 h-3" />
                      {paymentLabel(key)}
                    </button>
                  ))}
                </div>
                <div className="bg-teal-50 rounded-lg p-2.5 space-y-1">
                  <div className="flex justify-between text-xs">
                    <span className="text-gray-500">{t.cashier.paid}</span>
                    <span className="font-semibold text-teal-700">${totalPaid.toFixed(2)}</span>
                  </div>
                  {remaining > 0 && (
                    <div className="flex justify-between text-xs">
                      <span className="text-red-500">{t.cashier.unpaid}</span>
                      <span className="font-semibold text-red-500">${remaining.toFixed(2)}</span>
                    </div>
                  )}
                  {changeAmount > 0 && (
                    <div className="flex justify-between text-xs">
                      <span className="text-amber-600">{t.cashier.change}</span>
                      <span className="font-semibold text-amber-600">${changeAmount.toFixed(2)}</span>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>

          <div>
            <label className="text-xs text-gray-500 mb-1.5 block">{t.cashier.discount}</label>
            <div className="flex gap-1.5 flex-wrap">
              {DISCOUNT_PRESETS.map((pct) => (
                <button
                  key={pct}
                  onClick={() => handlePresetDiscount(pct)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${
                    discountPercent === pct && !showCustomPercent
                      ? 'bg-green-500 text-white'
                      : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                  }`}
                >
                  {pct}% {t.cashier.discountOff}
                </button>
              ))}
              <button
                onClick={() => {
                  setShowCustomPercent(!showCustomPercent);
                  if (!showCustomPercent) {
                    setCustomPercentInput(
                      discountPercent > 0 && !DISCOUNT_PRESETS.includes(discountPercent)
                        ? String(discountPercent)
                        : ''
                    );
                  }
                }}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all flex items-center gap-1 ${
                  showCustomPercent || (discountPercent > 0 && !DISCOUNT_PRESETS.includes(discountPercent))
                    ? 'bg-green-500 text-white'
                    : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                }`}
              >
                <Percent className="w-3 h-3" />
                {t.cashier.customDiscount}
              </button>
            </div>
            {showCustomPercent && (
              <div className="flex items-center gap-2 mt-2">
                <div className="relative flex-1">
                  <input
                    type="number"
                    min="1"
                    max="100"
                    value={customPercentInput}
                    onChange={(e) => setCustomPercentInput(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && handleCustomPercentConfirm()}
                    placeholder={t.cashier.discountPercent}
                    className="w-full px-3 py-1.5 text-sm border border-gray-200 rounded-lg focus:outline-none focus:border-green-300 pr-8"
                    autoFocus
                  />
                  <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-sm text-gray-400">%</span>
                </div>
                <button
                  onClick={handleCustomPercentConfirm}
                  disabled={!customPercentInput || Number(customPercentInput) <= 0 || Number(customPercentInput) > 100}
                  className="px-3 py-1.5 bg-green-500 text-white rounded-lg text-xs font-medium hover:bg-green-600 transition-colors disabled:opacity-40"
                >
                  {t.cashier.confirm}
                </button>
              </div>
            )}
          </div>

          <div>
            <label className="text-xs text-gray-500 mb-1.5 block">{t.cashier.tip}</label>
            <div className="flex items-center gap-2">
              <input
                type="number"
                min="0"
                step="0.01"
                placeholder={t.cashier.tipPlaceholder}
                value={tipAmount}
                onChange={(e) => setTipAmount(e.target.value)}
                className="flex-1 px-3 py-1.5 text-sm border border-gray-200 rounded-lg focus:outline-none focus:border-rose-300"
              />
              <label className="flex items-center gap-1.5 text-xs text-gray-500 cursor-pointer whitespace-nowrap">
                <input
                  type="checkbox"
                  checked={tipToStaff}
                  onChange={(e) => setTipToStaff(e.target.checked)}
                  className="w-3.5 h-3.5 rounded border-gray-300 text-rose-500 focus:ring-rose-400"
                />
                {t.cashier.tipToStaff}
              </label>
            </div>
          </div>

          <input
            type="text"
            placeholder={t.cashier.notes}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            className="w-full px-3 py-2 text-sm border border-gray-200 rounded-lg focus:outline-none focus:border-rose-300"
          />

          <div className="pt-2 border-t border-gray-100 space-y-1">
            <div className="flex justify-between text-sm text-gray-500">
              <span>{t.cashier.subtotal}</span>
              <span>${subtotal.toFixed(2)}</span>
            </div>
            {discountPercent > 0 && (
              <div className="flex justify-between text-sm text-green-600">
                <span>{t.cashier.discountLabel} ({discountPercent}%)</span>
                <span>-${discountAmount.toFixed(2)}</span>
              </div>
            )}
            {tip > 0 && (
              <div className="flex justify-between text-sm text-gray-500">
                <span>{t.cashier.tip}</span>
                <span>${tip.toFixed(2)}</span>
              </div>
            )}
            <div className="flex justify-between text-lg font-bold text-gray-900 pt-1">
              <span>{t.cashier.total}</span>
              <span className="text-rose-500">${total.toFixed(2)}</span>
            </div>
            {isMixedPayment && remaining > 0 && (
              <p className="text-xs text-red-500 flex items-center gap-1">
                {t.cashier.insufficientPayment} (${remaining.toFixed(2)})
              </p>
            )}
          </div>

          <div className="flex gap-2">
            <button
              onClick={handleHoldOrder}
              className={`flex-shrink-0 border border-amber-300 text-amber-600 font-medium rounded-xl transition-all duration-200 hover:bg-amber-50 active:scale-[0.98] flex items-center gap-1.5 ${
                isLandscape ? 'px-3 py-2 text-xs' : 'px-4 py-3'
              }`}
              style={{ minHeight: isLandscape ? 44 : undefined }}
            >
              <PauseCircle className="w-4 h-4" />
              {!isLandscape && t.cashier.holdOrder}
            </button>
            <button
              onClick={handleCheckout}
              disabled={submitting || (isMixedPayment && totalPaid < total)}
              className={`flex-1 bg-rose-500 hover:bg-rose-600 text-white font-bold rounded-xl transition-all duration-200 shadow-lg shadow-rose-200 active:scale-[0.98] disabled:opacity-60 ${
                isLandscape ? 'py-2 text-sm' : 'py-3'
              }`}
              style={{ minHeight: isLandscape ? 44 : undefined }}
            >
              {submitting ? t.cashier.processing : `${t.cashier.checkout} $${total.toFixed(2)}`}
            </button>
          </div>
        </div>
      )}

      {showSuccess && (
        <div className="absolute inset-0 bg-white/90 backdrop-blur-sm flex items-center justify-center z-50">
          <div className="text-center animate-bounce-in">
            <div className="w-16 h-16 bg-green-500 rounded-full flex items-center justify-center mx-auto mb-3">
              <Check className="w-8 h-8 text-white" />
            </div>
            <p className="text-lg font-bold text-gray-900">{t.cashier.paymentSuccess}</p>
            <p className="text-sm text-gray-500">${total.toFixed(2)}</p>
          </div>
        </div>
      )}

      {holdSuccess && (
        <div className="absolute inset-0 bg-white/90 backdrop-blur-sm flex items-center justify-center z-50">
          <div className="text-center animate-bounce-in">
            <div className="w-16 h-16 bg-amber-500 rounded-full flex items-center justify-center mx-auto mb-3">
              <PauseCircle className="w-8 h-8 text-white" />
            </div>
            <p className="text-lg font-bold text-gray-900">{t.cashier.draftSaved}</p>
          </div>
        </div>
      )}

      {auditPending && (
        <AuditPasswordModal
          onConfirm={handleAuditConfirm}
          onCancel={() => setAuditPending(null)}
        />
      )}
    </div>
  );
}

interface ReceiptData {
  orderNumber: number;
  items: { name: string; qty: number; price: number; staffName?: string }[];
  subtotal: number;
  discount: number;
  tip: number;
  total: number;
  payment: string;
  change: number;
  date: string;
  staffName?: string;
  customerName?: string;
}

function ShoppingCartEmpty() {
  return (
    <svg className="w-16 h-16 mx-auto text-gray-200" fill="none" viewBox="0 0 24 24" stroke="currentColor">
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={1.5}
        d="M3 3h2l.4 2M7 13h10l4-8H5.4M7 13L5.4 5M7 13l-2.293 2.293c-.63.63-.184 1.707.707 1.707H17m0 0a2 2 0 100 4 2 2 0 000-4zm-8 2a2 2 0 100 4 2 2 0 000-4z"
      />
    </svg>
  );
}
