import {
  ShoppingCart,
  ClipboardList,
  Scissors,
  Users,
  LayoutDashboard,
  Sparkles,
  Globe,
  UserCheck,
  BarChart3,
  CalendarDays,
  Settings,
  LogOut,
  Shield,
  ShieldAlert,
  PanelLeftClose,
  PanelLeftOpen,
} from 'lucide-react';
import { useI18n } from '../i18n/context';
import { useStoreSettings } from '../hooks/useStoreSettings';
import { useAuth } from '../auth/context';

type Page = 'cashier' | 'orders' | 'services' | 'staff' | 'dashboard' | 'members' | 'reports' | 'booking' | 'settings' | 'auditLog';

interface SidebarProps {
  currentPage: Page;
  onNavigate: (page: Page) => void;
  collapsed: boolean;
  onToggleCollapse: () => void;
  isLandscape?: boolean;
}

const navIcons: Record<Page, React.ElementType> = {
  cashier: ShoppingCart,
  dashboard: LayoutDashboard,
  booking: CalendarDays,
  orders: ClipboardList,
  members: UserCheck,
  services: Scissors,
  staff: Users,
  reports: BarChart3,
  auditLog: ShieldAlert,
  settings: Settings,
};

const navOrder: Page[] = ['cashier', 'dashboard', 'booking', 'orders', 'members', 'services', 'staff', 'reports'];
const systemNav: Page[] = ['auditLog', 'settings'];

export default function Sidebar({ currentPage, onNavigate, collapsed, onToggleCollapse, isLandscape }: SidebarProps) {
  const { t, locale, setLocale } = useI18n();
  const { settings } = useStoreSettings();
  const { user, logout } = useAuth();

  const sidebarWidth = isLandscape ? 'w-[60px]' : collapsed ? 'w-[68px]' : 'w-64';

  return (
    <aside
      className={`fixed left-0 top-0 bottom-0 bg-white border-r border-gray-200 flex flex-col z-30 transition-all duration-300 ease-in-out safe-area-l
        ${sidebarWidth}`}
    >
      <div className={`${isLandscape ? 'h-10' : 'h-16'} flex items-center border-b border-gray-100 ${collapsed ? 'px-3 justify-center' : 'px-6 gap-3'}`}>
        <div className="w-9 h-9 rounded-xl overflow-hidden flex-shrink-0">
          {settings.logo_url ? (
            <img
              src={settings.logo_url}
              alt=""
              className="w-full h-full object-cover"
              onError={(e) => {
                const target = e.currentTarget;
                target.style.display = 'none';
                target.parentElement!.classList.add('bg-rose-500');
                target.parentElement!.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m12 3-1.912 5.813a2 2 0 0 1-1.275 1.275L3 12l5.813 1.912a2 2 0 0 1 1.275 1.275L12 21l1.912-5.813a2 2 0 0 1 1.275-1.275L21 12l-5.813-1.912a2 2 0 0 1-1.275-1.275L12 3Z"/><path d="M5 3v4"/><path d="M19 17v4"/><path d="M3 5h4"/><path d="M17 19h4"/></svg>';
              }}
            />
          ) : (
            <div className="w-full h-full bg-rose-500 flex items-center justify-center">
              <Sparkles className="w-5 h-5 text-white" />
            </div>
          )}
        </div>
        {!collapsed && (
          <div className="min-w-0">
            <h1 className="text-lg font-bold text-gray-900 leading-tight truncate">{settings.store_name}</h1>
            <p className="text-xs text-gray-400 truncate">{settings.store_subtitle}</p>
          </div>
        )}
      </div>

      <nav className={`flex-1 ${isLandscape ? 'py-1 space-y-0' : 'py-4 space-y-0.5'} overflow-y-auto ${collapsed ? 'px-2' : 'px-3'}`}>
        {navOrder.map((page) => {
          const Icon = navIcons[page];
          const label = t.nav[page];
          const isActive = currentPage === page;
          return (
            <button
              key={page}
              onClick={() => onNavigate(page)}
              title={collapsed ? label : undefined}
              className={`w-full flex items-center rounded-xl text-sm font-medium transition-all duration-200
                ${collapsed ? 'justify-center px-0' : 'gap-3 px-3'}
                ${isLandscape ? 'py-1.5' : 'py-2.5'}
                ${isActive
                  ? 'bg-rose-50 text-rose-600 shadow-sm'
                  : 'text-gray-600 hover:bg-gray-50 hover:text-gray-900'
                }`}
            >
              <Icon className={`${isLandscape ? 'w-4 h-4' : 'w-5 h-5'} flex-shrink-0 ${isActive ? 'text-rose-500' : 'text-gray-400'}`} />
              {!collapsed && label}
            </button>
          );
        })}

        <div className={`pt-3 mt-3 border-t border-gray-100`}>
          {systemNav.map((page) => {
            const Icon = navIcons[page];
            const label = t.nav[page];
            const isActive = currentPage === page;
            return (
              <button
                key={page}
                onClick={() => onNavigate(page)}
                title={collapsed ? label : undefined}
                className={`w-full flex items-center rounded-xl text-sm font-medium transition-all duration-200
                  ${collapsed ? 'justify-center px-0' : 'gap-3 px-3'}
                  ${isLandscape ? 'py-1.5' : 'py-2.5'}
                  ${isActive
                    ? 'bg-rose-50 text-rose-600 shadow-sm'
                    : 'text-gray-600 hover:bg-gray-50 hover:text-gray-900'
                  }`}
              >
                <Icon className={`${isLandscape ? 'w-4 h-4' : 'w-5 h-5'} flex-shrink-0 ${isActive ? 'text-rose-500' : 'text-gray-400'}`} />
                {!collapsed && label}
              </button>
            );
          })}
        </div>
      </nav>

      <div className={`border-t border-gray-100 ${isLandscape ? 'py-1 px-2' : ''}`}>
        {isLandscape ? (
          <div className="flex flex-col items-center gap-1">
            <button
              onClick={() => setLocale(locale === 'zh' ? 'en' : 'zh')}
              title={locale === 'zh' ? 'EN' : '中'}
              className="p-1.5 rounded-lg text-gray-400 hover:text-gray-600 hover:bg-gray-50 transition-colors"
            >
              <Globe className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={logout}
              title={t.login.logout}
              className="p-1.5 rounded-lg text-red-400 hover:text-red-500 hover:bg-red-50 transition-colors"
            >
              <LogOut className="w-3.5 h-3.5" />
            </button>
          </div>
        ) : (
        <>
        <button
          onClick={onToggleCollapse}
          className={`w-full flex items-center py-2.5 text-gray-400 hover:text-gray-600 hover:bg-gray-50 transition-colors
            ${collapsed ? 'justify-center px-2' : 'gap-3 px-6'}`}
          title={collapsed ? t.sidebar.expand : t.sidebar.collapse}
        >
          {collapsed ? (
            <PanelLeftOpen className="w-4.5 h-4.5" />
          ) : (
            <>
              <PanelLeftClose className="w-4.5 h-4.5" />
              <span className="text-xs font-medium">{t.sidebar.collapse}</span>
            </>
          )}
        </button>

        <div className={`p-4 pt-2 space-y-2 ${collapsed ? 'px-2' : ''}`}>
          {user && !collapsed && (
            <div className="flex items-center gap-2.5 px-3 py-2">
              <div className="w-8 h-8 rounded-lg bg-gray-100 flex items-center justify-center flex-shrink-0">
                {user.role === 'admin' ? (
                  <Shield className="w-4 h-4 text-amber-500" />
                ) : (
                  <ShoppingCart className="w-4 h-4 text-sky-500" />
                )}
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium text-gray-800 truncate">{user.display_name}</p>
                <p className="text-xs text-gray-400 truncate">@{user.username}</p>
              </div>
            </div>
          )}

          {user && collapsed && (
            <div className="flex justify-center py-1">
              <div className="w-8 h-8 rounded-lg bg-gray-100 flex items-center justify-center" title={user.display_name}>
                {user.role === 'admin' ? (
                  <Shield className="w-4 h-4 text-amber-500" />
                ) : (
                  <ShoppingCart className="w-4 h-4 text-sky-500" />
                )}
              </div>
            </div>
          )}

          {collapsed ? (
            <div className="flex flex-col gap-1.5">
              <button
                onClick={() => setLocale(locale === 'zh' ? 'en' : 'zh')}
                title={locale === 'zh' ? 'EN' : '中'}
                className="flex items-center justify-center p-2 rounded-xl text-xs font-medium text-gray-600 bg-gray-50 hover:bg-gray-100 transition-colors"
              >
                <Globe className="w-4 h-4 text-gray-400" />
              </button>
              <button
                onClick={logout}
                title={t.login.logout}
                className="flex items-center justify-center p-2 rounded-xl text-xs font-medium text-red-500 bg-red-50 hover:bg-red-100 transition-colors"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          ) : (
            <div className="flex gap-2">
              <button
                onClick={() => setLocale(locale === 'zh' ? 'en' : 'zh')}
                className="flex-1 flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium text-gray-600 bg-gray-50 hover:bg-gray-100 transition-colors"
              >
                <Globe className="w-3.5 h-3.5 text-gray-400" />
                {locale === 'zh' ? 'EN' : '中'}
              </button>
              <button
                onClick={logout}
                className="flex-1 flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium text-red-500 bg-red-50 hover:bg-red-100 transition-colors"
              >
                <LogOut className="w-3.5 h-3.5" />
                {t.login.logout}
              </button>
            </div>
          )}
        </div>
        </>
        )}
      </div>
    </aside>
  );
}
