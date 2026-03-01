import { useState, useEffect } from 'react';
import { supabase } from '../lib/supabase';
import { useI18n } from '../i18n/context';
import type { Account } from '../types/database';
import {
  Plus,
  Pencil,
  Power,
  Trash2,
  X,
  Shield,
  ShoppingCart,
  User,
} from 'lucide-react';

export default function AccountsPage() {
  const { t, locale } = useI18n();
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [editingAccount, setEditingAccount] = useState<Account | null>(null);
  const [deleteConfirm, setDeleteConfirm] = useState<string | null>(null);
  const [form, setForm] = useState({
    username: '',
    display_name: '',
    password: '',
    role: 'cashier',
  });

  const dateLocale = locale === 'zh' ? 'zh-CN' : 'en-US';

  useEffect(() => {
    loadAccounts();
  }, []);

  async function loadAccounts() {
    setLoading(true);
    const { data } = await supabase
      .from('accounts')
      .select('*')
      .order('created_at');
    if (data) setAccounts(data);
    setLoading(false);
  }

  function openAddForm() {
    setEditingAccount(null);
    setForm({ username: '', display_name: '', password: '', role: 'cashier' });
    setShowForm(true);
  }

  function openEditForm(account: Account) {
    setEditingAccount(account);
    setForm({
      username: account.username,
      display_name: account.display_name,
      password: '',
      role: account.role,
    });
    setShowForm(true);
  }

  async function handleSubmit() {
    if (!form.username.trim() || !form.display_name.trim()) return;

    if (editingAccount) {
      await supabase
        .from('accounts')
        .update({
          username: form.username,
          display_name: form.display_name,
          role: form.role,
        })
        .eq('id', editingAccount.id);

      if (form.password.trim()) {
        await supabase.rpc('update_account_password', {
          p_account_id: editingAccount.id,
          p_new_password: form.password,
        });
      }
    } else {
      if (!form.password.trim()) return;
      await supabase.rpc('create_account', {
        p_username: form.username,
        p_display_name: form.display_name,
        p_password: form.password,
        p_role: form.role,
      });
    }

    setShowForm(false);
    await loadAccounts();
  }

  async function toggleActive(account: Account) {
    await supabase
      .from('accounts')
      .update({ is_active: !account.is_active })
      .eq('id', account.id);
    await loadAccounts();
  }

  async function handleDelete(id: string) {
    const adminCount = accounts.filter((a) => a.role === 'admin' && a.is_active).length;
    const target = accounts.find((a) => a.id === id);
    if (target?.role === 'admin' && adminCount <= 1) {
      setDeleteConfirm(null);
      return;
    }

    await supabase.from('accounts').delete().eq('id', id);
    setDeleteConfirm(null);
    await loadAccounts();
  }

  if (loading) {
    return (
      <div className="h-full flex items-center justify-center">
        <div className="w-8 h-8 border-3 border-rose-200 border-t-rose-500 rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <div className="p-6 overflow-y-auto h-full">
      <div className="flex items-center justify-between mb-5">
        <h2 className="text-xl font-bold text-gray-900">{t.accounts.title}</h2>
        <button
          onClick={openAddForm}
          className="flex items-center gap-1.5 px-4 py-2 bg-rose-500 text-white rounded-xl text-sm font-medium hover:bg-rose-600 transition-colors"
        >
          <Plus className="w-4 h-4" />
          {t.accounts.addAccount}
        </button>
      </div>

      {accounts.length === 0 ? (
        <div className="bg-white rounded-2xl border border-gray-100 p-12 text-center">
          <User className="w-12 h-12 text-gray-200 mx-auto mb-3" />
          <p className="text-gray-400">{t.accounts.noAccounts}</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {accounts.map((account) => (
            <AccountCard
              key={account.id}
              account={account}
              t={t}
              dateLocale={dateLocale}
              accounts={accounts}
              onEdit={openEditForm}
              onToggleActive={toggleActive}
              onDelete={(id) => setDeleteConfirm(id)}
            />
          ))}
        </div>
      )}

      {deleteConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/40" onClick={() => setDeleteConfirm(null)} />
          <div className="relative bg-white rounded-2xl p-6 max-w-sm w-full shadow-xl">
            <p className="text-sm text-gray-700 mb-4">{t.accounts.confirmDelete}</p>
            <div className="flex gap-3 justify-end">
              <button
                onClick={() => setDeleteConfirm(null)}
                className="px-4 py-2 text-sm text-gray-600 hover:bg-gray-100 rounded-xl transition-colors"
              >
                {t.accounts.cancel}
              </button>
              <button
                onClick={() => handleDelete(deleteConfirm)}
                className="px-4 py-2 text-sm bg-red-500 text-white rounded-xl hover:bg-red-600 transition-colors"
              >
                {t.accounts.deleteAccount}
              </button>
            </div>
          </div>
        </div>
      )}

      {showForm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/40" onClick={() => setShowForm(false)} />
          <div className="relative bg-white rounded-2xl p-6 max-w-md w-full shadow-xl">
            <div className="flex items-center justify-between mb-5">
              <h3 className="font-bold text-gray-900">
                {editingAccount ? t.accounts.editAccount : t.accounts.addAccountTitle}
              </h3>
              <button onClick={() => setShowForm(false)} className="p-1 hover:bg-gray-100 rounded-lg transition-colors">
                <X className="w-5 h-5 text-gray-400" />
              </button>
            </div>
            <div className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-600 mb-1">{t.accounts.username}</label>
                <input
                  type="text"
                  value={form.username}
                  onChange={(e) => setForm({ ...form, username: e.target.value })}
                  placeholder={t.accounts.usernamePlaceholder}
                  className="w-full px-4 py-2.5 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-rose-200 focus:border-rose-400"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-600 mb-1">{t.accounts.displayName}</label>
                <input
                  type="text"
                  value={form.display_name}
                  onChange={(e) => setForm({ ...form, display_name: e.target.value })}
                  placeholder={t.accounts.displayNamePlaceholder}
                  className="w-full px-4 py-2.5 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-rose-200 focus:border-rose-400"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-600 mb-1">
                  {editingAccount ? t.accounts.newPassword : t.accounts.password}
                </label>
                <input
                  type="password"
                  value={form.password}
                  onChange={(e) => setForm({ ...form, password: e.target.value })}
                  placeholder={editingAccount ? t.accounts.newPasswordHint : t.accounts.passwordPlaceholder}
                  className="w-full px-4 py-2.5 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-rose-200 focus:border-rose-400"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-600 mb-1">{t.accounts.role}</label>
                <div className="flex gap-3">
                  <button
                    onClick={() => setForm({ ...form, role: 'admin' })}
                    className={`flex-1 flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-sm font-medium border transition-all ${
                      form.role === 'admin'
                        ? 'bg-amber-50 border-amber-300 text-amber-700'
                        : 'border-gray-200 text-gray-500 hover:bg-gray-50'
                    }`}
                  >
                    <Shield className="w-4 h-4" />
                    {t.accounts.roleAdmin}
                  </button>
                  <button
                    onClick={() => setForm({ ...form, role: 'cashier' })}
                    className={`flex-1 flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-sm font-medium border transition-all ${
                      form.role === 'cashier'
                        ? 'bg-sky-50 border-sky-300 text-sky-700'
                        : 'border-gray-200 text-gray-500 hover:bg-gray-50'
                    }`}
                  >
                    <ShoppingCart className="w-4 h-4" />
                    {t.accounts.roleCashier}
                  </button>
                </div>
              </div>
            </div>
            <div className="flex gap-3 mt-6 justify-end">
              <button
                onClick={() => setShowForm(false)}
                className="px-4 py-2 text-sm text-gray-600 hover:bg-gray-100 rounded-xl transition-colors"
              >
                {t.accounts.cancel}
              </button>
              <button
                onClick={handleSubmit}
                disabled={!form.username.trim() || !form.display_name.trim() || (!editingAccount && !form.password.trim())}
                className="px-5 py-2 text-sm bg-rose-500 text-white rounded-xl hover:bg-rose-600 transition-colors disabled:opacity-40"
              >
                {editingAccount ? t.accounts.save : t.accounts.add}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function AccountCard({
  account,
  t,
  dateLocale,
  accounts,
  onEdit,
  onToggleActive,
  onDelete,
}: {
  account: Account;
  t: ReturnType<typeof import('../i18n/context').useI18n>['t'];
  dateLocale: string;
  accounts: Account[];
  onEdit: (a: Account) => void;
  onToggleActive: (a: Account) => void;
  onDelete: (id: string) => void;
}) {
  const isAdmin = account.role === 'admin';
  const isOnlyAdmin = isAdmin && accounts.filter((a) => a.role === 'admin' && a.is_active).length <= 1;

  return (
    <div className={`bg-white rounded-2xl border p-5 transition-all duration-200 ${
      account.is_active ? 'border-gray-100 hover:border-gray-200 hover:shadow-md' : 'border-gray-100 opacity-60'
    }`}>
      <div className="flex items-start justify-between mb-4">
        <div className="flex items-center gap-3">
          <div className={`w-10 h-10 rounded-xl flex items-center justify-center ${
            isAdmin ? 'bg-amber-50' : 'bg-sky-50'
          }`}>
            {isAdmin ? (
              <Shield className="w-5 h-5 text-amber-500" />
            ) : (
              <ShoppingCart className="w-5 h-5 text-sky-500" />
            )}
          </div>
          <div>
            <p className="text-sm font-semibold text-gray-800">{account.display_name}</p>
            <p className="text-xs text-gray-400">@{account.username}</p>
          </div>
        </div>
        <span className={`px-2.5 py-0.5 rounded-full text-xs font-medium ${
          isAdmin
            ? 'bg-amber-50 text-amber-600'
            : 'bg-sky-50 text-sky-600'
        }`}>
          {isAdmin ? t.accounts.roleAdmin : t.accounts.roleCashier}
        </span>
      </div>

      <div className="space-y-2 mb-4">
        <div className="flex items-center justify-between text-xs">
          <span className="text-gray-400">{t.accounts.status}</span>
          <span className={`font-medium ${account.is_active ? 'text-emerald-500' : 'text-gray-400'}`}>
            {account.is_active ? t.accounts.active : t.accounts.inactive}
          </span>
        </div>
        <div className="flex items-center justify-between text-xs">
          <span className="text-gray-400">{t.accounts.lastLogin}</span>
          <span className="text-gray-600">
            {account.last_login
              ? new Date(account.last_login).toLocaleDateString(dateLocale, {
                  month: 'short',
                  day: 'numeric',
                  hour: '2-digit',
                  minute: '2-digit',
                })
              : t.accounts.neverLoggedIn}
          </span>
        </div>
      </div>

      <div className="flex gap-2 pt-3 border-t border-gray-100">
        <button
          onClick={() => onEdit(account)}
          className="flex-1 flex items-center justify-center gap-1.5 py-2 text-xs font-medium text-gray-600 bg-gray-50 hover:bg-gray-100 rounded-xl transition-colors"
        >
          <Pencil className="w-3.5 h-3.5" />
          {t.accounts.edit}
        </button>
        <button
          onClick={() => onToggleActive(account)}
          disabled={isOnlyAdmin && account.is_active}
          className={`flex-1 flex items-center justify-center gap-1.5 py-2 text-xs font-medium rounded-xl transition-colors ${
            account.is_active
              ? 'text-amber-600 bg-amber-50 hover:bg-amber-100'
              : 'text-emerald-600 bg-emerald-50 hover:bg-emerald-100'
          } disabled:opacity-40 disabled:cursor-not-allowed`}
        >
          <Power className="w-3.5 h-3.5" />
          {account.is_active ? t.accounts.disable : t.accounts.enable}
        </button>
        <button
          onClick={() => onDelete(account.id)}
          disabled={isOnlyAdmin}
          className="px-3 py-2 text-xs text-red-400 bg-red-50 hover:bg-red-100 rounded-xl transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
        >
          <Trash2 className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
}
