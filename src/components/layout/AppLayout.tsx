import { useState } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { AddTransactionModal } from '../modals/AddTransactionModal';
import { Sidebar } from './Sidebar';
import { TopBar } from './TopBar';

const ROUTE_TITLES: Record<string, string> = {
  '/': 'Overview',
  '/transactions': 'Transactions',
  '/budgets': 'Budgets',
  '/goals': 'Savings Goals',
  '/analytics': 'Analytics & Reports',
  '/history': 'History & Exports',
  '/notifications': 'Notifications & Reminders',
  '/settings': 'Profile & Settings',
};

export function AppLayout() {
  const location = useLocation();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [transactionModalOpen, setTransactionModalOpen] = useState(false);

  const sectionTitle = ROUTE_TITLES[location.pathname] ?? 'Overview';

  return (
    <div className="min-h-screen flex bg-[#F5F5F0] text-[#15232D] dark:bg-[#0D161D] dark:text-[#F1F5F8] transition-colors duration-150">
      <Sidebar mobileOpen={mobileMenuOpen} onClose={() => setMobileMenuOpen(false)} />

      <div className="flex-1 min-w-0 flex flex-col">
        <TopBar
          sectionTitle={sectionTitle}
          onOpenMobileMenu={() => setMobileMenuOpen(true)}
          onOpenNewTransaction={() => setTransactionModalOpen(true)}
        />

        <main className="flex-1 px-4 sm:px-6 lg:px-8 py-6 sm:py-8">
          <div className="max-w-[1200px] mx-auto">
            <Outlet context={{ openTransactionModal: () => setTransactionModalOpen(true) }} />
          </div>
        </main>
      </div>

      <AddTransactionModal
        open={transactionModalOpen}
        onClose={() => setTransactionModalOpen(false)}
      />
    </div>
  );
}
