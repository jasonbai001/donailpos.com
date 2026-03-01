import { useState } from 'react';
import { useI18n } from '../i18n/context';
import { verifyAuditPassword } from '../utils/auditLog';
import { ShieldAlert, X } from 'lucide-react';

interface AuditPasswordModalProps {
  onConfirm: (reason: string) => void;
  onCancel: () => void;
  requireReason?: boolean;
}

export default function AuditPasswordModal({ onConfirm, onCancel, requireReason = true }: AuditPasswordModalProps) {
  const { t } = useI18n();
  const [password, setPassword] = useState('');
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [reasonError, setReasonError] = useState('');

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setReasonError('');

    if (!verifyAuditPassword(password)) {
      setError(t.audit.passwordError);
      return;
    }

    if (requireReason && !reason.trim()) {
      setReasonError(t.audit.reasonRequired);
      return;
    }

    onConfirm(reason.trim());
  }

  return (
    <div className="fixed inset-0 bg-black/40 backdrop-blur-sm flex items-center justify-center z-[70]">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-sm mx-4 overflow-hidden">
        <div className="p-6">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-amber-50 flex items-center justify-center">
                <ShieldAlert className="w-5 h-5 text-amber-500" />
              </div>
              <div>
                <h3 className="text-lg font-bold text-gray-900">{t.audit.passwordRequired}</h3>
                <p className="text-xs text-gray-400">{t.audit.passwordHint}</p>
              </div>
            </div>
            <button
              onClick={onCancel}
              className="p-1.5 rounded-lg text-gray-400 hover:text-gray-600 hover:bg-gray-100 transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <form onSubmit={handleSubmit} className="space-y-3">
            <div>
              <input
                type="password"
                value={password}
                onChange={(e) => { setPassword(e.target.value); setError(''); }}
                placeholder={t.audit.passwordPlaceholder}
                className={`w-full px-4 py-3 border rounded-xl text-sm focus:outline-none transition-colors ${
                  error ? 'border-red-300 focus:border-red-400' : 'border-gray-200 focus:border-amber-300'
                }`}
                autoFocus
              />
              {error && <p className="text-xs text-red-500 mt-1 ml-1">{error}</p>}
            </div>

            {requireReason && (
              <div>
                <textarea
                  value={reason}
                  onChange={(e) => { setReason(e.target.value); setReasonError(''); }}
                  placeholder={t.audit.reasonPlaceholder}
                  rows={2}
                  className={`w-full px-4 py-3 border rounded-xl text-sm focus:outline-none resize-none transition-colors ${
                    reasonError ? 'border-red-300 focus:border-red-400' : 'border-gray-200 focus:border-amber-300'
                  }`}
                />
                {reasonError && <p className="text-xs text-red-500 mt-1 ml-1">{reasonError}</p>}
              </div>
            )}

            <div className="flex gap-2 pt-1">
              <button
                type="button"
                onClick={onCancel}
                className="flex-1 py-2.5 border border-gray-200 rounded-xl text-sm font-medium text-gray-600 hover:bg-gray-50 transition-colors"
              >
                {t.audit.cancel}
              </button>
              <button
                type="submit"
                className="flex-1 py-2.5 bg-amber-500 text-white rounded-xl text-sm font-medium hover:bg-amber-600 transition-colors"
              >
                {t.audit.confirm}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
