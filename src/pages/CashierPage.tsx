import { useState, useEffect, useCallback } from 'react';
import { supabase } from '../lib/supabase';
import ServiceGrid from '../components/cashier/ServiceGrid';
import Cart, { type DraftState } from '../components/cashier/Cart';
import { useI18n } from '../i18n/context';
import type { Service, CartItem, DraftOrder, Staff } from '../types/database';
import { PlusCircle, PauseCircle, Trash2, Play, Clock, Users, ShoppingCart, X } from 'lucide-react';

interface DraftItem {
  serviceId: string;
  serviceName: string;
  price: number;
  durationMinutes: number;
  categoryId: string | null;
  supportsCustomPrice: boolean;
  quantity: number;
  customPrice?: number;
  staffId?: string | null;
}

function getCartKey(item: CartItem): string {
  return item.customPrice !== undefined
    ? `${item.service.id}-${item.customPrice}`
    : item.service.id;
}

interface CashierPageProps {
  onActiveOrderChange?: (hasItems: boolean) => void;
  isLandscape?: boolean;
  isNarrowLandscape?: boolean;
}

export default function CashierPage({ onActiveOrderChange, isLandscape = false, isNarrowLandscape = false }: CashierPageProps) {
  const { t, locale } = useI18n();
  const [cartItems, setCartItems] = useState<CartItem[]>([]);
  const [, setRefreshKey] = useState(0);
  const [drafts, setDrafts] = useState<DraftOrder[]>([]);
  const [showDrafts, setShowDrafts] = useState(false);
  const [resumedDraft, setResumedDraft] = useState<DraftState | null>(null);
  const [staffList, setStaffList] = useState<Staff[]>([]);
  const [cartDrawerOpen, setCartDrawerOpen] = useState(false);

  useEffect(() => {
    loadDrafts();
    supabase.from('staff').select('*').order('name').then(({ data }) => {
      if (data) setStaffList(data);
    });
  }, []);

  useEffect(() => {
    onActiveOrderChange?.(cartItems.length > 0);
  }, [cartItems.length, onActiveOrderChange]);

  async function loadDrafts() {
    const { data } = await supabase
      .from('draft_orders')
      .select('*')
      .order('created_at', { ascending: false });
    if (data) setDrafts(data);
  }

  const addToCart = useCallback((service: Service, customPrice?: number) => {
    setCartItems((prev) => {
      if (customPrice !== undefined) {
        const existing = prev.find(
          (item) => item.service.id === service.id && item.customPrice === customPrice
        );
        if (existing) {
          return prev.map((item) =>
            item.service.id === service.id && item.customPrice === customPrice
              ? { ...item, quantity: item.quantity + 1 }
              : item
          );
        }
        return [...prev, { service, quantity: 1, customPrice }];
      }
      const existing = prev.find((item) => item.service.id === service.id && !item.customPrice);
      if (existing) {
        return prev.map((item) =>
          item.service.id === service.id && !item.customPrice
            ? { ...item, quantity: item.quantity + 1 }
            : item
        );
      }
      return [...prev, { service, quantity: 1 }];
    });
  }, []);

  const updateQuantity = useCallback((cartKey: string, quantity: number) => {
    setCartItems((prev) =>
      prev.map((item) =>
        getCartKey(item) === cartKey ? { ...item, quantity } : item
      )
    );
  }, []);

  const removeItem = useCallback((cartKey: string) => {
    setCartItems((prev) => prev.filter((item) => getCartKey(item) !== cartKey));
  }, []);

  const clearCart = useCallback(() => {
    setCartItems([]);
  }, []);

  const updateItemStaff = useCallback((cartKey: string, staffId: string | null) => {
    setCartItems((prev) =>
      prev.map((item) =>
        getCartKey(item) === cartKey ? { ...item, staffId } : item
      )
    );
  }, []);

  const handleOrderComplete = useCallback(() => {
    setRefreshKey((k) => k + 1);
  }, []);

  async function handleHoldOrder(draftState: DraftState) {
    const draftItems: DraftItem[] = cartItems.map((item) => ({
      serviceId: item.service.id,
      serviceName: item.service.name,
      price: item.service.price,
      durationMinutes: item.service.duration_minutes,
      categoryId: item.service.category_id,
      supportsCustomPrice: item.service.supports_custom_price,
      quantity: item.quantity,
      customPrice: item.customPrice,
      staffId: item.staffId,
    }));

    await supabase.from('draft_orders').insert({
      staff_id: draftState.staffId,
      member_id: draftState.memberId,
      customer_name: draftState.customerName,
      items: draftItems,
      discount_percent: draftState.discountPercent,
      tip_amount: Number(draftState.tipAmount) || 0,
      tip_to_staff: draftState.tipToStaff,
      payment_method: draftState.paymentMethod,
      notes: draftState.notes,
    });

    await loadDrafts();
  }

  async function handleResumeDraft(draft: DraftOrder) {
    const draftItems = draft.items as DraftItem[];

    const restoredItems: CartItem[] = draftItems.map((di) => ({
      service: {
        id: di.serviceId,
        name: di.serviceName,
        price: di.price,
        duration_minutes: di.durationMinutes,
        category_id: di.categoryId,
        is_active: true,
        supports_custom_price: di.supportsCustomPrice,
        created_at: '',
      },
      quantity: di.quantity,
      customPrice: di.customPrice,
      staffId: di.staffId,
    }));

    setCartItems(restoredItems);
    setResumedDraft({
      staffId: draft.staff_id,
      memberId: draft.member_id,
      customerName: draft.customer_name,
      discountPercent: draft.discount_percent,
      tipAmount: String(draft.tip_amount),
      tipToStaff: draft.tip_to_staff,
      paymentMethod: draft.payment_method,
      payments: [],
      notes: draft.notes,
    });

    await supabase.from('draft_orders').delete().eq('id', draft.id);
    await loadDrafts();
    setShowDrafts(false);
  }

  async function handleDeleteDraft(id: string) {
    await supabase.from('draft_orders').delete().eq('id', id);
    await loadDrafts();
  }

  function handleNewOrder() {
    setCartItems([]);
    setResumedDraft(null);
    setShowDrafts(false);
  }

  const dateLocale = locale === 'zh' ? 'zh-CN' : 'en-US';

  const cartItemCount = cartItems.reduce((s, i) => s + i.quantity, 0);
  const cartSubtotal = cartItems.reduce((s, i) => {
    const p = i.customPrice !== undefined ? i.customPrice : i.service.price;
    return s + p * i.quantity;
  }, 0);

  const hideCart = isNarrowLandscape;

  const cartElement = (
    <Cart
      items={cartItems}
      onUpdateQuantity={updateQuantity}
      onRemoveItem={removeItem}
      onClearCart={clearCart}
      onOrderComplete={() => { handleOrderComplete(); setCartDrawerOpen(false); }}
      onHoldOrder={(d) => { handleHoldOrder(d); setCartDrawerOpen(false); }}
      onUpdateItemStaff={updateItemStaff}
      resumedDraft={resumedDraft}
      onDraftConsumed={() => setResumedDraft(null)}
      isLandscape={isLandscape}
    />
  );

  return (
    <div className="h-full flex">
      <div className={`flex-1 ${isLandscape ? 'p-3' : 'p-6'} flex flex-col min-h-0`}>
        <div className={`flex items-center justify-between ${isLandscape ? 'mb-2' : 'mb-4'} flex-shrink-0`}>
          <h2 className={`font-bold text-gray-900 ${isLandscape ? 'text-base' : 'text-xl'}`}>{t.cashier.selectService}</h2>
          <div className={`flex items-center ${isLandscape ? 'gap-1.5' : 'gap-2'}`}>
            <button
              onClick={handleNewOrder}
              className={`flex items-center gap-1.5 bg-emerald-500 text-white rounded-xl font-medium hover:bg-emerald-600 transition-colors ${
                isLandscape ? 'px-2.5 py-1.5 text-xs' : 'px-3 py-2 text-sm'
              }`}
            >
              <PlusCircle className={isLandscape ? 'w-3.5 h-3.5' : 'w-4 h-4'} />
              {!isLandscape && t.cashier.newOrder}
            </button>
            <button
              onClick={() => setShowDrafts(!showDrafts)}
              className={`flex items-center gap-1.5 rounded-xl font-medium transition-colors relative ${
                isLandscape ? 'px-2.5 py-1.5 text-xs' : 'px-3 py-2 text-sm'
              } ${
                showDrafts
                  ? 'bg-amber-500 text-white'
                  : 'bg-white border border-gray-200 text-gray-600 hover:bg-gray-50'
              }`}
            >
              <PauseCircle className={isLandscape ? 'w-3.5 h-3.5' : 'w-4 h-4'} />
              {!isLandscape && t.cashier.savedOrders}
              {drafts.length > 0 && (
                <span className={`w-5 h-5 rounded-full text-xs font-bold flex items-center justify-center ${
                  showDrafts ? 'bg-white text-amber-600' : 'bg-amber-500 text-white'
                }`}>
                  {drafts.length}
                </span>
              )}
            </button>
          </div>
        </div>

        {showDrafts ? (
          <DraftsList
            drafts={drafts}
            staffList={staffList}
            t={t}
            dateLocale={dateLocale}
            onResume={handleResumeDraft}
            onDelete={handleDeleteDraft}
          />
        ) : (
          <ServiceGrid onAddToCart={addToCart} />
        )}
      </div>

      {!hideCart && cartElement}

      {hideCart && (
        <>
          <button
            onClick={() => setCartDrawerOpen(true)}
            className="fixed bottom-4 right-4 z-40 flex items-center gap-2 px-4 py-3 bg-rose-500 text-white rounded-2xl shadow-lg shadow-rose-200 hover:bg-rose-600 active:scale-95 transition-all safe-area-b safe-area-r"
            style={{ minHeight: 48 }}
          >
            <ShoppingCart className="w-5 h-5" />
            {cartItemCount > 0 && (
              <>
                <span className="w-6 h-6 rounded-full bg-white text-rose-600 text-xs font-bold flex items-center justify-center">
                  {cartItemCount}
                </span>
                <span className="text-sm font-semibold">${cartSubtotal.toFixed(0)}</span>
              </>
            )}
          </button>

          {cartDrawerOpen && (
            <div className="fixed inset-0 z-50 flex">
              <div className="absolute inset-0 bg-black/40" onClick={() => setCartDrawerOpen(false)} />
              <div className="relative ml-auto h-full w-[320px] max-w-[85vw] bg-white shadow-2xl flex flex-col">
                <button
                  onClick={() => setCartDrawerOpen(false)}
                  className="absolute top-2 right-2 z-10 p-1.5 rounded-lg text-gray-400 hover:text-gray-600 hover:bg-gray-100 transition-colors"
                >
                  <X className="w-5 h-5" />
                </button>
                {cartElement}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}

function DraftsList({
  drafts,
  staffList,
  t,
  dateLocale,
  onResume,
  onDelete,
}: {
  drafts: DraftOrder[];
  staffList: Staff[];
  t: ReturnType<typeof import('../i18n/context').useI18n>['t'];
  dateLocale: string;
  onResume: (draft: DraftOrder) => void;
  onDelete: (id: string) => void;
}) {
  const [filterStaffId, setFilterStaffId] = useState<string | null>(null);

  if (drafts.length === 0) {
    return (
      <div className="flex-1 flex items-center justify-center text-gray-300">
        <div className="text-center">
          <PauseCircle className="w-16 h-16 mx-auto mb-3 text-gray-200" />
          <p className="text-sm">{t.cashier.noSavedOrders}</p>
        </div>
      </div>
    );
  }

  const staffMap: Record<string, string> = {};
  for (const s of staffList) staffMap[s.id] = s.name;

  const draftStaffIds = [...new Set(drafts.map((d) => d.staff_id).filter(Boolean))] as string[];

  const filtered = filterStaffId
    ? drafts.filter((d) => d.staff_id === filterStaffId)
    : drafts;

  return (
    <div className="flex-1 flex flex-col min-h-0">
      {draftStaffIds.length > 0 && (
        <div className="flex items-center gap-2 pb-3 flex-shrink-0 flex-wrap">
          <Users className="w-4 h-4 text-gray-400" />
          <button
            onClick={() => setFilterStaffId(null)}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${
              filterStaffId === null
                ? 'bg-amber-500 text-white'
                : 'bg-white border border-gray-200 text-gray-600 hover:bg-gray-50'
            }`}
          >
            {t.cashier.allStaff} ({drafts.length})
          </button>
          {draftStaffIds.map((sid) => {
            const count = drafts.filter((d) => d.staff_id === sid).length;
            return (
              <button
                key={sid}
                onClick={() => setFilterStaffId(filterStaffId === sid ? null : sid)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${
                  filterStaffId === sid
                    ? 'bg-amber-500 text-white'
                    : 'bg-white border border-gray-200 text-gray-600 hover:bg-gray-50'
                }`}
              >
                {staffMap[sid] || t.cashier.noStaffAssigned} ({count})
              </button>
            );
          })}
        </div>
      )}

      <div className="flex-1 overflow-y-auto grid grid-cols-2 xl:grid-cols-3 gap-3 content-start pb-4">
        {filtered.map((draft) => {
          const items = draft.items as DraftItem[];
          const itemCount = items.reduce((s, i) => s + i.quantity, 0);
          const subtotal = items.reduce(
            (s, i) => s + (i.customPrice !== undefined ? i.customPrice : i.price) * i.quantity,
            0
          );
          const discountAmount = subtotal * (draft.discount_percent / 100);
          const total = Math.max(0, subtotal - discountAmount) + Number(draft.tip_amount);

          return (
            <div
              key={draft.id}
              className="bg-white rounded-2xl border border-amber-100 p-4 hover:border-amber-300 hover:shadow-lg hover:shadow-amber-50 transition-all duration-200"
            >
              <div className="flex items-start justify-between mb-3">
                <div>
                  {draft.customer_name && (
                    <p className="text-sm font-semibold text-gray-800">{draft.customer_name}</p>
                  )}
                  {draft.staff_id && staffMap[draft.staff_id] && (
                    <p className="text-xs text-rose-500 font-medium mt-0.5">{staffMap[draft.staff_id]}</p>
                  )}
                  <div className="flex items-center gap-1.5 text-xs text-gray-400 mt-0.5">
                    <Clock className="w-3 h-3" />
                    {new Date(draft.created_at).toLocaleString(dateLocale, {
                      month: 'short',
                      day: 'numeric',
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </div>
                </div>
                <span className="bg-amber-50 text-amber-600 text-xs font-semibold px-2 py-0.5 rounded-full">
                  {itemCount} {t.cashier.draftItems}
                </span>
              </div>

              <div className="space-y-1 mb-3">
                {items.slice(0, 3).map((item, i) => (
                  <div key={i} className="flex justify-between text-xs text-gray-500">
                    <span className="truncate mr-2">{item.serviceName} x{item.quantity}</span>
                    <span className="flex-shrink-0">
                      ${((item.customPrice !== undefined ? item.customPrice : item.price) * item.quantity).toFixed(0)}
                    </span>
                  </div>
                ))}
                {items.length > 3 && (
                  <p className="text-xs text-gray-400">+{items.length - 3} more...</p>
                )}
              </div>

              <div className="flex items-center justify-between mb-3 pt-2 border-t border-gray-100">
                <span className="text-xs text-gray-500">{t.cashier.total}</span>
                <span className="text-lg font-bold text-amber-600">${total.toFixed(2)}</span>
              </div>

              <div className="flex gap-2">
                <button
                  onClick={() => onResume(draft)}
                  className="flex-1 flex items-center justify-center gap-1.5 py-2 bg-amber-500 text-white rounded-xl text-sm font-medium hover:bg-amber-600 transition-colors"
                >
                  <Play className="w-3.5 h-3.5" />
                  {t.cashier.resumeOrder}
                </button>
                <button
                  onClick={() => onDelete(draft.id)}
                  className="px-3 py-2 border border-red-200 text-red-400 rounded-xl hover:bg-red-50 hover:text-red-600 transition-colors"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
