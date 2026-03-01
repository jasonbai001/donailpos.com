import { useState, useEffect } from 'react';
import { supabase } from '../lib/supabase';
import { useI18n } from '../i18n/context';
import { useAuth } from '../auth/context';
import { useStoreSettings } from '../hooks/useStoreSettings';
import { writeAuditLog } from '../utils/auditLog';
import AuditPasswordModal from '../components/AuditPasswordModal';
import type { Member, MemberTransaction } from '../types/database';
import {
  Search,
  Plus,
  X,
  Phone,
  User,
  UserCheck,
  Wallet,
  Star,
  ArrowLeft,
  ArrowUpRight,
  ArrowDownRight,
} from 'lucide-react';

type View = 'list' | 'detail';

export default function MembersPage() {
  const { t, locale } = useI18n();
  const { user } = useAuth();
  const { settings } = useStoreSettings();
  const [members, setMembers] = useState<Member[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [editingMember, setEditingMember] = useState<Member | null>(null);
  const [form, setForm] = useState({ name: '', phone: '', notes: '' });
  const [view, setView] = useState<View>('list');
  const [selectedMember, setSelectedMember] = useState<Member | null>(null);
  const [transactions, setTransactions] = useState<MemberTransaction[]>([]);
  const [showTopup, setShowTopup] = useState(false);
  const [topupForm, setTopupForm] = useState({ amount: '', bonus: '' });
  const [pendingTopup, setPendingTopup] = useState<{ amount: number; bonus: number } | null>(null);
  const [memberStats, setMemberStats] = useState<{ totalSpent: number; visitCount: number }>({
    totalSpent: 0,
    visitCount: 0,
  });

  useEffect(() => {
    loadMembers();
  }, []);

  async function loadMembers() {
    setLoading(true);
    const { data } = await supabase
      .from('members')
      .select('*')
      .order('created_at', { ascending: false });
    if (data) setMembers(data);
    setLoading(false);
  }

  async function openDetail(member: Member) {
    setSelectedMember(member);
    setView('detail');
    await loadTransactions(member.id);
    await loadMemberStats(member.id);
  }

  async function loadTransactions(memberId: string) {
    const { data } = await supabase
      .from('member_transactions')
      .select('*')
      .eq('member_id', memberId)
      .order('created_at', { ascending: false })
      .limit(50);
    if (data) setTransactions(data);
  }

  async function loadMemberStats(memberId: string) {
    const { data } = await supabase
      .from('orders')
      .select('total')
      .eq('member_id', memberId)
      .eq('status', 'completed');
    if (data) {
      setMemberStats({
        totalSpent: data.reduce((s, o) => s + Number(o.total), 0),
        visitCount: data.length,
      });
    }
  }

  function openAddForm() {
    setEditingMember(null);
    setForm({ name: '', phone: '', notes: '' });
    setShowForm(true);
  }

  function openEditForm(member: Member) {
    setEditingMember(member);
    setForm({ name: member.name, phone: member.phone, notes: member.notes });
    setShowForm(true);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (editingMember) {
      await supabase.from('members').update(form).eq('id', editingMember.id);
    } else {
      await supabase.from('members').insert(form);
    }
    setShowForm(false);
    loadMembers();
    if (selectedMember && editingMember?.id === selectedMember.id) {
      const { data } = await supabase.from('members').select('*').eq('id', selectedMember.id).maybeSingle();
      if (data) setSelectedMember(data);
    }
  }

  function handleTopup(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedMember) return;
    const amount = Number(topupForm.amount);
    const bonus = Number(topupForm.bonus) || 0;
    if (amount <= 0) return;
    setShowTopup(false);
    setPendingTopup({ amount, bonus });
  }

  async function executeTopup(reason: string) {
    if (!selectedMember || !pendingTopup) return;
    const { amount, bonus } = pendingTopup;
    const oldBalance = Number(selectedMember.balance) + Number(selectedMember.bonus_balance);
    const newBalance = Number(selectedMember.balance) + amount;
    const newBonusBalance = Number(selectedMember.bonus_balance) + bonus;
    const newTotal = newBalance + newBonusBalance;

    await supabase
      .from('members')
      .update({ balance: newBalance, bonus_balance: newBonusBalance })
      .eq('id', selectedMember.id);

    await supabase.from('member_transactions').insert({
      member_id: selectedMember.id,
      type: 'topup',
      amount: amount,
      balance_after: newTotal,
      description: bonus > 0 ? `${t.members.topup} $${amount} + ${t.members.bonusBalance} $${bonus}` : `${t.members.topup} $${amount}`,
    });

    if (bonus > 0) {
      await supabase.from('member_transactions').insert({
        member_id: selectedMember.id,
        type: 'bonus',
        amount: bonus,
        balance_after: newTotal,
        description: `${t.members.bonusBalance} $${bonus}`,
      });
    }

    await writeAuditLog({
      action: 'balance_adjustment',
      operator: user?.display_name || '',
      operator_id: user?.account_id || '',
      store_name: settings.store_name || '',
      member_id: selectedMember.id,
      member_name: selectedMember.name,
      reason,
      before_value: `$${oldBalance.toFixed(2)}`,
      after_value: `$${newTotal.toFixed(2)}`,
      diff: amount + bonus,
    });

    setTopupForm({ amount: '', bonus: '' });
    setPendingTopup(null);

    const { data: refreshed } = await supabase
      .from('members')
      .select('*')
      .eq('id', selectedMember.id)
      .maybeSingle();
    if (refreshed) setSelectedMember(refreshed);
    await loadTransactions(selectedMember.id);
    loadMembers();
  }

  const filtered = members.filter((m) => {
    if (!search) return true;
    const q = search.toLowerCase();
    return m.name.toLowerCase().includes(q) || m.phone.includes(q);
  });

  const dateLocale = locale === 'zh' ? 'zh-CN' : 'en-US';

  const txTypeLabel = (type: string) => {
    const map: Record<string, string> = {
      topup: t.members.typeTopup,
      spend: t.members.typeSpend,
      bonus: t.members.typeBonus,
      refund: t.members.typeRefund,
      points_earn: t.members.typePointsEarn,
      points_redeem: t.members.typePointsRedeem,
    };
    return map[type] || type;
  };

  const txTypeColor = (type: string) => {
    if (type === 'topup' || type === 'bonus' || type === 'refund') return 'text-emerald-600';
    if (type === 'spend') return 'text-red-500';
    return 'text-gray-600';
  };

  if (loading) {
    return (
      <div className="h-full flex items-center justify-center">
        <div className="w-8 h-8 border-3 border-rose-200 border-t-rose-500 rounded-full animate-spin" />
      </div>
    );
  }

  if (view === 'detail' && selectedMember) {
    const totalBal = Number(selectedMember.balance) + Number(selectedMember.bonus_balance);
    return (
      <div className="p-6 h-full overflow-y-auto">
        <button
          onClick={() => setView('list')}
          className="flex items-center gap-1.5 text-sm text-gray-500 hover:text-gray-700 mb-4 transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          {t.common.back}
        </button>

        <div className="grid grid-cols-3 gap-4 mb-6">
          <div className="col-span-2 bg-white rounded-2xl border border-gray-100 p-5">
            <div className="flex items-start justify-between mb-4">
              <div className="flex items-center gap-4">
                <div className="w-14 h-14 rounded-xl bg-rose-500 flex items-center justify-center text-2xl font-bold text-white">
                  {selectedMember.name.charAt(0)}
                </div>
                <div>
                  <h2 className="text-xl font-bold text-gray-900">{selectedMember.name}</h2>
                  <p className="text-sm text-gray-400 flex items-center gap-1 mt-0.5">
                    <Phone className="w-3.5 h-3.5" />
                    {selectedMember.phone}
                  </p>
                </div>
              </div>
              <button
                onClick={() => openEditForm(selectedMember)}
                className="px-3 py-1.5 border border-gray-200 rounded-lg text-sm text-gray-600 hover:bg-gray-50 transition-colors"
              >
                {t.staff.edit}
              </button>
            </div>
            {selectedMember.notes && (
              <p className="text-sm text-gray-500 bg-gray-50 rounded-lg px-3 py-2 mb-4">{selectedMember.notes}</p>
            )}
            <div className="grid grid-cols-3 gap-3">
              <div className="text-center bg-gray-50 rounded-xl p-3">
                <p className="text-xs text-gray-500 mb-1">{t.members.memberSince}</p>
                <p className="text-sm font-semibold text-gray-800">
                  {new Date(selectedMember.created_at).toLocaleDateString(dateLocale)}
                </p>
              </div>
              <div className="text-center bg-gray-50 rounded-xl p-3">
                <p className="text-xs text-gray-500 mb-1">{t.members.totalSpent}</p>
                <p className="text-sm font-semibold text-gray-800">${memberStats.totalSpent.toFixed(0)}</p>
              </div>
              <div className="text-center bg-gray-50 rounded-xl p-3">
                <p className="text-xs text-gray-500 mb-1">{t.members.visitCount}</p>
                <p className="text-sm font-semibold text-gray-800">{memberStats.visitCount}</p>
              </div>
            </div>
          </div>

          <div className="space-y-4">
            <div className="bg-white rounded-2xl border border-gray-100 p-5">
              <div className="flex items-center justify-between mb-3">
                <div className="flex items-center gap-2">
                  <Wallet className="w-5 h-5 text-emerald-500" />
                  <span className="text-sm text-gray-600">{t.members.totalBalance}</span>
                </div>
                <button
                  onClick={() => { setShowTopup(true); setTopupForm({ amount: '', bonus: '' }); }}
                  className="px-3 py-1 bg-emerald-500 text-white text-xs font-medium rounded-lg hover:bg-emerald-600 transition-colors"
                >
                  {t.members.topup}
                </button>
              </div>
              <p className="text-3xl font-bold text-gray-900 mb-2">${totalBal.toFixed(2)}</p>
              <div className="flex gap-4 text-xs text-gray-400">
                <span>{t.members.balance}: ${Number(selectedMember.balance).toFixed(2)}</span>
                <span>{t.members.bonusBalance}: ${Number(selectedMember.bonus_balance).toFixed(2)}</span>
              </div>
            </div>
            <div className="bg-white rounded-2xl border border-gray-100 p-5">
              <div className="flex items-center gap-2 mb-2">
                <Star className="w-5 h-5 text-amber-500" />
                <span className="text-sm text-gray-600">{t.members.points}</span>
              </div>
              <p className="text-3xl font-bold text-gray-900">{selectedMember.points}</p>
            </div>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-gray-100">
          <div className="px-5 py-3.5 border-b border-gray-100">
            <h3 className="font-semibold text-gray-900">{t.members.allHistory}</h3>
          </div>
          {transactions.length === 0 ? (
            <p className="text-sm text-gray-400 text-center py-12">{t.members.noTransactions}</p>
          ) : (
            <div className="divide-y divide-gray-50">
              {transactions.map((tx) => (
                <div key={tx.id} className="px-5 py-3 flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <div className={`w-8 h-8 rounded-lg flex items-center justify-center ${
                      tx.type === 'topup' || tx.type === 'bonus' ? 'bg-emerald-50' :
                      tx.type === 'spend' ? 'bg-red-50' : 'bg-gray-50'
                    }`}>
                      {tx.type === 'topup' || tx.type === 'bonus' ? (
                        <ArrowDownRight className={`w-4 h-4 ${txTypeColor(tx.type)}`} />
                      ) : (
                        <ArrowUpRight className={`w-4 h-4 ${txTypeColor(tx.type)}`} />
                      )}
                    </div>
                    <div>
                      <p className="text-sm font-medium text-gray-800">{txTypeLabel(tx.type)}</p>
                      {tx.description && <p className="text-xs text-gray-400">{tx.description}</p>}
                    </div>
                  </div>
                  <div className="text-right">
                    <p className={`text-sm font-semibold ${txTypeColor(tx.type)}`}>
                      {tx.type === 'spend' ? '-' : '+'}${Math.abs(Number(tx.amount)).toFixed(2)}
                    </p>
                    <p className="text-xs text-gray-400">
                      {new Date(tx.created_at).toLocaleString(dateLocale, {
                        month: '2-digit',
                        day: '2-digit',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {showTopup && (
          <div className="fixed inset-0 bg-black/40 backdrop-blur-sm flex items-center justify-center z-50">
            <div className="bg-white rounded-2xl p-6 w-full max-w-sm shadow-xl mx-4 relative">
              <button onClick={() => setShowTopup(false)} className="absolute top-4 right-4 p-1 rounded-lg text-gray-400 hover:text-gray-600 hover:bg-gray-100 transition-colors">
                <X className="w-5 h-5" />
              </button>
              <h3 className="text-lg font-bold text-gray-900 mb-1">{t.members.topup}</h3>
              <p className="text-sm text-gray-400 mb-4">{selectedMember.name} - {selectedMember.phone}</p>
              <form onSubmit={handleTopup} className="space-y-3">
                <div>
                  <label className="block text-sm text-gray-600 mb-1">{t.members.topupAmount}</label>
                  <input
                    type="number"
                    required
                    min="1"
                    value={topupForm.amount}
                    onChange={(e) => setTopupForm({ ...topupForm, amount: e.target.value })}
                    className="w-full px-3 py-2.5 border border-gray-200 rounded-xl text-sm focus:outline-none focus:border-rose-300"
                    placeholder="$0.00"
                    autoFocus
                  />
                </div>
                <div>
                  <label className="block text-sm text-gray-600 mb-1">{t.members.bonusAmount}</label>
                  <input
                    type="number"
                    min="0"
                    value={topupForm.bonus}
                    onChange={(e) => setTopupForm({ ...topupForm, bonus: e.target.value })}
                    className="w-full px-3 py-2.5 border border-gray-200 rounded-xl text-sm focus:outline-none focus:border-rose-300"
                    placeholder="$0.00"
                  />
                </div>
                <div className="flex gap-2 pt-2">
                  <button type="button" onClick={() => setShowTopup(false)} className="flex-1 py-2.5 border border-gray-200 rounded-xl text-sm font-medium text-gray-600 hover:bg-gray-50 transition-colors">
                    {t.members.cancel}
                  </button>
                  <button type="submit" className="flex-1 py-2.5 bg-emerald-500 text-white rounded-xl text-sm font-medium hover:bg-emerald-600 transition-colors">
                    {t.members.confirm}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {showForm && (
          <MemberFormModal
            t={t}
            form={form}
            setForm={setForm}
            editing={!!editingMember}
            onSubmit={handleSubmit}
            onClose={() => setShowForm(false)}
          />
        )}

        {pendingTopup && (
          <AuditPasswordModal
            onConfirm={executeTopup}
            onCancel={() => { setPendingTopup(null); setShowTopup(true); }}
          />
        )}
      </div>
    );
  }

  return (
    <div className="p-6 h-full flex flex-col">
      <div className="flex items-center justify-between mb-5 flex-shrink-0">
        <h2 className="text-xl font-bold text-gray-900">{t.members.title}</h2>
        <button
          onClick={openAddForm}
          className="flex items-center gap-1.5 px-4 py-2 bg-rose-500 text-white rounded-xl text-sm font-medium hover:bg-rose-600 transition-colors shadow-md shadow-rose-200"
        >
          <Plus className="w-4 h-4" />
          {t.members.addMember}
        </button>
      </div>

      <div className="relative max-w-sm mb-4 flex-shrink-0">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
        <input
          type="text"
          placeholder={t.members.searchPlaceholder}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="w-full pl-10 pr-4 py-2.5 bg-white border border-gray-200 rounded-xl text-sm focus:outline-none focus:border-rose-300"
        />
      </div>

      <div className="flex-1 overflow-y-auto">
        {filtered.length === 0 ? (
          <div className="text-center py-20 text-gray-400">
            <UserCheck className="w-12 h-12 mx-auto mb-3 text-gray-200" />
            <p className="text-sm">{t.members.noMembers}</p>
          </div>
        ) : (
          <div className="grid grid-cols-2 xl:grid-cols-3 gap-4">
            {filtered.map((member) => {
              const totalBal = Number(member.balance) + Number(member.bonus_balance);
              return (
                <button
                  key={member.id}
                  onClick={() => openDetail(member)}
                  className="bg-white rounded-2xl border border-gray-100 p-5 text-left hover:border-rose-200 hover:shadow-lg hover:shadow-rose-50 transition-all"
                >
                  <div className="flex items-center gap-3 mb-3">
                    <div className="w-10 h-10 rounded-xl bg-rose-500 flex items-center justify-center text-sm font-bold text-white">
                      {member.name.charAt(0)}
                    </div>
                    <div className="flex-1 min-w-0">
                      <h3 className="font-semibold text-gray-900 truncate">{member.name}</h3>
                      <p className="text-xs text-gray-400">{member.phone}</p>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div className="bg-gray-50 rounded-lg p-2 text-center">
                      <p className="text-xs text-gray-500">{t.members.balance}</p>
                      <p className="text-sm font-bold text-emerald-600">${totalBal.toFixed(0)}</p>
                    </div>
                    <div className="bg-gray-50 rounded-lg p-2 text-center">
                      <p className="text-xs text-gray-500">{t.members.points}</p>
                      <p className="text-sm font-bold text-amber-600">{member.points}</p>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {showForm && (
        <MemberFormModal
          t={t}
          form={form}
          setForm={setForm}
          editing={!!editingMember}
          onSubmit={handleSubmit}
          onClose={() => setShowForm(false)}
        />
      )}
    </div>
  );
}

function MemberFormModal({
  t,
  form,
  setForm,
  editing,
  onSubmit,
  onClose,
}: {
  t: ReturnType<typeof import('../i18n/context').useI18n>['t'];
  form: { name: string; phone: string; notes: string };
  setForm: (f: { name: string; phone: string; notes: string }) => void;
  editing: boolean;
  onSubmit: (e: React.FormEvent) => void;
  onClose: () => void;
}) {
  return (
    <div className="fixed inset-0 bg-black/40 backdrop-blur-sm flex items-center justify-center z-50">
      <div className="bg-white rounded-2xl p-6 w-full max-w-md shadow-xl mx-4 relative">
        <button onClick={onClose} className="absolute top-4 right-4 p-1 rounded-lg text-gray-400 hover:text-gray-600 hover:bg-gray-100 transition-colors">
          <X className="w-5 h-5" />
        </button>
        <h3 className="text-lg font-bold text-gray-900 mb-4">
          {editing ? t.members.editMember : t.members.addMemberTitle}
        </h3>
        <form onSubmit={onSubmit} className="space-y-4">
          <div>
            <label className="block text-sm text-gray-600 mb-1">{t.members.name}</label>
            <div className="relative">
              <User className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-300" />
              <input
                type="text"
                required
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                className="w-full pl-9 pr-3 py-2.5 border border-gray-200 rounded-xl text-sm focus:outline-none focus:border-rose-300"
                autoFocus
              />
            </div>
          </div>
          <div>
            <label className="block text-sm text-gray-600 mb-1">{t.members.phone}</label>
            <div className="relative">
              <Phone className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-300" />
              <input
                type="tel"
                required
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                className="w-full pl-9 pr-3 py-2.5 border border-gray-200 rounded-xl text-sm focus:outline-none focus:border-rose-300"
              />
            </div>
          </div>
          <div>
            <label className="block text-sm text-gray-600 mb-1">{t.members.notes}</label>
            <textarea
              value={form.notes}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
              rows={3}
              placeholder={t.members.notesPlaceholder}
              className="w-full px-3 py-2.5 border border-gray-200 rounded-xl text-sm focus:outline-none focus:border-rose-300 resize-none"
            />
          </div>
          <div className="flex gap-2 pt-2">
            <button type="button" onClick={onClose} className="flex-1 py-2.5 border border-gray-200 rounded-xl text-sm font-medium text-gray-600 hover:bg-gray-50 transition-colors">
              {t.members.cancel}
            </button>
            <button type="submit" className="flex-1 py-2.5 bg-rose-500 text-white rounded-xl text-sm font-medium hover:bg-rose-600 transition-colors">
              {editing ? t.members.save : t.members.add}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
