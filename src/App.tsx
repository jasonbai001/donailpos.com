import { useState, useCallback, useRef } from 'react';
import { useNavigation } from './hooks/useStore';
import { useAuth } from './auth/context';
import { useI18n } from './i18n/context';
import { useLandscape } from './hooks/useLandscape';
import LoginPage from './auth/LoginPage';
import Sidebar from './components/Sidebar';
import CashierPage from './pages/CashierPage';
import DashboardPage from './pages/DashboardPage';
import OrdersPage from './pages/OrdersPage';
import ServicesPage from './pages/ServicesPage';
import StaffPage from './pages/StaffPage';
import MembersPage from './pages/MembersPage';
import ReportsPage from './pages/ReportsPage';
import BookingPage from './pages/BookingPage';
import SettingsPage from './pages/SettingsPage';
import AuditLogPage from './pages/AuditLogPage';
import { AlertTriangle, ArrowLeft } from 'lucide-react';

function App() {
  const { user, loading } = useAuth();
  const { t } = useI18n();
  const { isLandscape, isNarrowLandscape } = useLandscape();
  const { currentPage, navigate } = useNavigation();
  const [sidebarCollapsed, setSidebarCollapsed] = useState(() => {
    try {
      return localStorage.getItem('sidebar_collapsed') === 'true';
    } catch {
      return false;
    }
  });
  const [showNavGuard, setShowNavGuard] = useState(false);
  const hasActiveOrderRef = useRef(false);

  const effectiveCollapsed = isLandscape || sidebarCollapsed;

  const handleToggleSidebar = useCallback(() => {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      try { localStorage.setItem('sidebar_collapsed', String(next)); } catch {}
      return next;
    });
  }, []);

  const handleActiveOrderChange = useCallback((hasItems: boolean) => {
    hasActiveOrderRef.current = hasItems;
  }, []);

  const guardedNavigate = useCallback((page: string) => {
    if (currentPage === 'cashier' && page !== 'cashier' && hasActiveOrderRef.current) {
      setShowNavGuard(true);
      return;
    }
    navigate(page as Parameters<typeof navigate>[0]);
  }, [currentPage, navigate]);

  const handleCheckinToCashier = useCallback((_appointmentId: string) => {
    navigate('cashier');
  }, [navigate]);

  if (loading) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="w-10 h-10 border-3 border-rose-200 border-t-rose-500 rounded-full animate-spin" />
      </div>
    );
  }

  if (!user) {
    return <LoginPage />;
  }

  const pages: Record<string, React.ReactNode> = {
    cashier: <CashierPage onActiveOrderChange={handleActiveOrderChange} isLandscape={isLandscape} isNarrowLandscape={isNarrowLandscape} />,
    dashboard: <DashboardPage />,
    orders: <OrdersPage />,
    services: <ServicesPage />,
    staff: <StaffPage />,
    members: <MembersPage />,
    reports: <ReportsPage />,
    booking: <BookingPage onNavigateToCashier={handleCheckinToCashier} />,
    auditLog: <AuditLogPage />,
    settings: <SettingsPage />,
  };

  return (
    <div className="min-h-screen bg-gray-50">
      <Sidebar
        currentPage={currentPage}
        onNavigate={guardedNavigate}
        collapsed={effectiveCollapsed}
        onToggleCollapse={handleToggleSidebar}
        isLandscape={isLandscape}
      />
      <main
        className={`h-screen overflow-hidden transition-all duration-300 ease-in-out safe-area-r ${
          isLandscape ? 'ml-[60px]' : effectiveCollapsed ? 'ml-[68px]' : 'ml-64'
        }`}
      >
        {pages[currentPage]}
      </main>

      {showNavGuard && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm">
          <div
            className="bg-white rounded-2xl shadow-2xl w-full max-w-sm mx-4 overflow-hidden animate-in"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-6 text-center">
              <div className="w-14 h-14 rounded-full bg-amber-50 flex items-center justify-center mx-auto mb-4">
                <AlertTriangle className="w-7 h-7 text-amber-500" />
              </div>
              <h3 className="text-lg font-bold text-gray-900 mb-2">
                {t.cashier.unsavedOrderTitle}
              </h3>
              <p className="text-sm text-gray-500 leading-relaxed">
                {t.cashier.unsavedOrderMessage}
              </p>
            </div>
            <div className="px-6 pb-6">
              <button
                onClick={() => setShowNavGuard(false)}
                className="w-full py-3 bg-rose-500 hover:bg-rose-600 text-white font-semibold rounded-xl transition-all duration-200 flex items-center justify-center gap-2 active:scale-[0.98]"
              >
                <ArrowLeft className="w-4 h-4" />
                {t.cashier.goBack}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default App;
