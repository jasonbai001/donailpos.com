import { useState, useEffect } from 'react';
import { useI18n } from '../i18n/context';
import { useStoreSettings } from '../hooks/useStoreSettings';
import { Sparkles, Save, Check, ImageIcon, X, Palette } from 'lucide-react';

export default function SettingsPage() {
  const { t } = useI18n();
  const { settings, loading, updateSettings } = useStoreSettings();

  const [storeName, setStoreName] = useState('');
  const [storeSubtitle, setStoreSubtitle] = useState('');
  const [logoUrl, setLogoUrl] = useState('');
  const [themeColor, setThemeColor] = useState('rose');
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [logoError, setLogoError] = useState(false);

  useEffect(() => {
    setStoreName(settings.store_name);
    setStoreSubtitle(settings.store_subtitle);
    setLogoUrl(settings.logo_url);
    setThemeColor(settings.theme_color || 'rose');
  }, [settings]);

  async function handleSave() {
    setSaving(true);
    setSaved(false);
    await updateSettings({
      store_name: storeName,
      store_subtitle: storeSubtitle,
      logo_url: logoUrl,
      theme_color: themeColor,
    });
    setSaving(false);
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  }

  const colorOptions = [
    { key: 'rose', label: t.settings.colorRose, color: 'bg-rose-500', preview: 'bg-rose-50' },
    { key: 'blue', label: t.settings.colorBlue, color: 'bg-blue-500', preview: 'bg-blue-50' },
    { key: 'emerald', label: t.settings.colorEmerald, color: 'bg-emerald-500', preview: 'bg-emerald-50' },
    { key: 'amber', label: t.settings.colorAmber, color: 'bg-amber-500', preview: 'bg-amber-50' },
    { key: 'purple', label: t.settings.colorPurple, color: 'bg-purple-500', preview: 'bg-purple-50' },
  ];

  if (loading) {
    return (
      <div className="h-full flex items-center justify-center">
        <div className="w-8 h-8 border-3 border-rose-200 border-t-rose-500 rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <div className="p-6 overflow-y-auto h-full">
      <div className="max-w-2xl mx-auto">
        <h2 className="text-xl font-bold text-gray-900 mb-6">{t.settings.title}</h2>

        <div className="bg-white rounded-2xl border border-gray-100 divide-y divide-gray-100">
          <div className="p-6">
            <h3 className="font-semibold text-gray-800 mb-5">{t.settings.storeInfo}</h3>

            <div className="space-y-5">
              <div className="flex items-start gap-6">
                <div className="flex-shrink-0">
                  <p className="text-sm font-medium text-gray-600 mb-2">{t.settings.logoPreview}</p>
                  <div className="w-20 h-20 rounded-2xl border-2 border-dashed border-gray-200 flex items-center justify-center overflow-hidden bg-gray-50">
                    {logoUrl && !logoError ? (
                      <img
                        src={logoUrl}
                        alt="Logo"
                        className="w-full h-full object-cover rounded-2xl"
                        onError={() => setLogoError(true)}
                      />
                    ) : (
                      <div className="w-full h-full bg-rose-500 rounded-xl flex items-center justify-center">
                        <Sparkles className="w-8 h-8 text-white" />
                      </div>
                    )}
                  </div>
                  {logoUrl && (
                    <button
                      onClick={() => { setLogoUrl(''); setLogoError(false); }}
                      className="mt-2 text-xs text-gray-400 hover:text-rose-500 flex items-center gap-1 transition-colors"
                    >
                      <X className="w-3 h-3" />
                      {t.settings.useDefaultLogo}
                    </button>
                  )}
                </div>

                <div className="flex-1 space-y-4">
                  <div>
                    <label className="block text-sm font-medium text-gray-600 mb-1.5">{t.settings.storeName}</label>
                    <input
                      type="text"
                      value={storeName}
                      onChange={(e) => setStoreName(e.target.value)}
                      className="w-full px-4 py-2.5 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-rose-200 focus:border-rose-400 transition-all"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-600 mb-1.5">{t.settings.storeSubtitle}</label>
                    <input
                      type="text"
                      value={storeSubtitle}
                      onChange={(e) => setStoreSubtitle(e.target.value)}
                      className="w-full px-4 py-2.5 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-rose-200 focus:border-rose-400 transition-all"
                    />
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-600 mb-1.5">
                  <span className="flex items-center gap-1.5">
                    <ImageIcon className="w-4 h-4 text-gray-400" />
                    {t.settings.logoUrl}
                  </span>
                </label>
                <input
                  type="text"
                  value={logoUrl}
                  onChange={(e) => { setLogoUrl(e.target.value); setLogoError(false); }}
                  placeholder="https://example.com/logo.png"
                  className="w-full px-4 py-2.5 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-rose-200 focus:border-rose-400 transition-all"
                />
                <p className="mt-1.5 text-xs text-gray-400">{t.settings.logoHelp}</p>
                {logoError && (
                  <p className="mt-1 text-xs text-red-500">{t.settings.noLogo}</p>
                )}
              </div>
            </div>
          </div>

          <div className="p-6 border-t border-gray-100">
            <h3 className="font-semibold text-gray-800 mb-5 flex items-center gap-2">
              <Palette className="w-5 h-5 text-gray-500" />
              {t.settings.appearance}
            </h3>

            <div className="space-y-3">
              <div>
                <label className="block text-sm font-medium text-gray-600 mb-2">{t.settings.themeColor}</label>
                <p className="text-xs text-gray-400 mb-3">{t.settings.themeColorHelp}</p>
                <div className="grid grid-cols-5 gap-3">
                  {colorOptions.map((option) => (
                    <button
                      key={option.key}
                      onClick={() => setThemeColor(option.key)}
                      className={`relative flex flex-col items-center gap-2 p-3 rounded-xl border-2 transition-all duration-200 ${
                        themeColor === option.key
                          ? `${option.color} border-transparent`
                          : 'bg-white border-gray-200 hover:border-gray-300'
                      }`}
                    >
                      <div className={`w-10 h-10 rounded-lg ${option.color} shadow-lg`} />
                      <span className={`text-xs font-medium ${
                        themeColor === option.key ? 'text-white' : 'text-gray-600'
                      }`}>
                        {option.label}
                      </span>
                      {themeColor === option.key && (
                        <div className="absolute top-2 right-2">
                          <Check className="w-4 h-4 text-white" />
                        </div>
                      )}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>

          <div className="p-6 bg-gray-50/50 rounded-b-2xl">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="w-10 h-10 rounded-xl overflow-hidden flex-shrink-0">
                  {logoUrl && !logoError ? (
                    <img src={logoUrl} alt="" className="w-full h-full object-cover" onError={() => setLogoError(true)} />
                  ) : (
                    <div className="w-full h-full bg-rose-500 flex items-center justify-center">
                      <Sparkles className="w-5 h-5 text-white" />
                    </div>
                  )}
                </div>
                <div>
                  <p className="text-sm font-bold text-gray-800">{storeName || '---'}</p>
                  <p className="text-xs text-gray-400">{storeSubtitle || '---'}</p>
                </div>
              </div>

              <button
                onClick={handleSave}
                disabled={saving}
                className={`flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-medium transition-all duration-200 ${
                  saved
                    ? 'bg-emerald-500 text-white'
                    : 'bg-rose-500 text-white hover:bg-rose-600 active:scale-95'
                } disabled:opacity-50`}
              >
                {saved ? (
                  <>
                    <Check className="w-4 h-4" />
                    {t.settings.saved}
                  </>
                ) : (
                  <>
                    <Save className="w-4 h-4" />
                    {saving ? t.settings.saving : t.settings.save}
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
