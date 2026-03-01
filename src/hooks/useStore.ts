import { useState, useCallback } from 'react';

type Page = 'cashier' | 'orders' | 'services' | 'staff' | 'dashboard' | 'members' | 'reports' | 'booking' | 'settings' | 'accounts' | 'auditLog';

export function useNavigation() {
  const [currentPage, setCurrentPage] = useState<Page>('cashier');
  const navigate = useCallback((page: Page) => setCurrentPage(page), []);
  return { currentPage, navigate };
}
