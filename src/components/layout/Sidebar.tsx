import { useEffect } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import {
  ArrowLeftRight,
  BarChart3,
  Bell,
  FileDown,
  LayoutDashboard,
  LogOut,
  PiggyBank,
  Settings,
  Target,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useNotifications } from '../../context/NotificationsContext';

export interface SidebarProps {
  mobileOpen: boolean;
  onClose: () => void;
}

const NAV_ITEMS = [
  { to: '/', label: 'Overview', icon: LayoutDashboard, end: true },
  { to: '/transactions', label: 'Transactions', icon: ArrowLeftRight, end: false },
  { to: '/budgets', label: 'Budgets', icon: PiggyBank, end: false },
  { to: '/goals', label: 'Savings Goals', icon: Target, end: false },
  { to: '/analytics', label: 'Analytics', icon: BarChart3, end: false },
  { to: '/history', label: 'History & Exports', icon: FileDown, end: false },
  { to: '/notifications', label: 'Notifications', icon: Bell, end: false },
  { to: '/settings', label: 'Profile & Settings', icon: Settings, end: false },
] as const;

export function Sidebar({ mobileOpen, onClose }: SidebarProps) {
  const { user, profile, logout } = useAuth();
  const { unreadCount } = useNotifications();
  const navigate = useNavigate();

  const displayName = profile?.name ?? user?.displayName ?? user?.email?.split('@')[0] ?? 'Arthly Member';
  const email = profile?.email ?? user?.email ?? '';
  const initials = displayName
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('') || 'AM';

  const handleLogout = async () => {
    await logout();
    onClose();
    navigate('/login', { replace: true });
  };

  useEffect(() => {
    if (!mobileOpen) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [mobileOpen, onClose]);

  return (
    <>
      {mobileOpen ? (
        <div
          className="fixed inset-0 z-40 bg-[#15232D]/45 lg:hidden"
          onClick={onClose}
          aria-hidden="true"
        />
      ) : null}

      <aside
        aria-label="Sidebar"
        className={[
          'fixed inset-y-0 left-0 z-50 w-[260px] bg-[#15232D] text-white flex flex-col justify-between',
          'border-r border-[#1E3240] transition-transform duration-200 ease-[cubic-bezier(0.16,1,0.3,1)]',
          'lg:sticky lg:top-0 lg:h-screen lg:translate-x-0 lg:shrink-0 lg:visible print:hidden',
          mobileOpen ? 'translate-x-0 visible' : '-translate-x-full invisible',
        ].join(' ')}
      >
        <div className="flex flex-col">
          <div className="h-[68px] px-5 flex items-center justify-between border-b border-[#1E3240]">
            <NavLink
              to="/"
              onClick={onClose}
              className="flex items-center gap-3 focus-visible:outline-2 focus-visible:outline-[#C5E3D2] rounded-[8px]"
            >
              <span
                aria-hidden="true"
                className="w-8 h-8 rounded-[9px] bg-[#1E3240] border border-[#2B4456] flex items-center justify-center shrink-0"
              >
                <svg
                  width="18"
                  height="18"
                  viewBox="0 0 18 18"
                  fill="none"
                  xmlns="http://www.w3.org/2000/svg"
                >
                  <rect x="2.5" y="9.5" width="3.5" height="6" rx="1" fill="#C5E3D2" />
                  <rect x="7.25" y="5.5" width="3.5" height="10" rx="1" fill="#D6B77A" />
                  <rect x="12" y="2.5" width="3.5" height="13" rx="1" fill="#FFFFFF" />
                </svg>
              </span>
              <span className="font-display text-lg font-semibold tracking-[-0.02em] text-white whitespace-nowrap">
                Arthly
              </span>
            </NavLink>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close navigation menu"
              className="lg:hidden inline-flex items-center justify-center w-10 h-10 rounded-[8px] text-[#D0DCE5] hover:text-white hover:bg-[#1E3240] cursor-pointer"
            >
              <X className="w-5 h-5" aria-hidden="true" />
            </button>
          </div>

          <nav aria-label="Main navigation" className="px-3 py-5 flex flex-col gap-1">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  onClick={onClose}
                  className={({ isActive }) =>
                    [
                      'flex items-center gap-3 px-3.5 min-h-[42px] rounded-[10px] text-sm font-medium',
                      'transition-colors duration-150 whitespace-nowrap',
                      'focus-visible:outline-2 focus-visible:outline-[#C5E3D2]',
                      isActive
                        ? 'bg-[#1E3240] text-white'
                        : 'text-[#D6E0E8] hover:bg-[#1A2B37] hover:text-white',
                    ].join(' ')
                  }
                >
                  {({ isActive }) => (
                    <>
                      <Icon
                        className={[
                          'w-[18px] h-[18px] shrink-0',
                          isActive ? 'text-[#C5E3D2]' : 'text-[#B4C5D1]',
                        ].join(' ')}
                        aria-hidden="true"
                      />
                      <span className="flex-1">{item.label}</span>
                      {item.to === '/notifications' && unreadCount > 0 ? (
                        <span className="font-mono tabular-nums text-xs font-semibold px-1.5 py-0.5 rounded-[5px] bg-[#C5E3D2] text-[#15232D]">
                          {unreadCount > 99 ? '99+' : unreadCount}
                        </span>
                      ) : null}
                    </>
                  )}
                </NavLink>
              );
            })}
          </nav>
        </div>

        <div className="p-4 border-t border-[#1E3240] flex flex-col gap-2">
          <NavLink
            to="/settings"
            onClick={onClose}
            className="flex items-center gap-3 p-2.5 rounded-[10px] hover:bg-[#1E3240] transition-colors focus-visible:outline-2 focus-visible:outline-[#C5E3D2]"
          >
            <span
              aria-hidden="true"
              className="w-9 h-9 rounded-[9px] bg-[#C5E3D2] text-[#15232D] font-display text-xs font-bold flex items-center justify-center shrink-0"
            >
              {initials}
            </span>
            <div className="min-w-0">
              <p className="text-sm font-semibold text-white truncate">{displayName}</p>
              <p className="text-xs text-[#C4D2DC] truncate">{email || 'Personal Ledger'}</p>
            </div>
          </NavLink>

          <button
            type="button"
            onClick={handleLogout}
            className="flex items-center gap-3 px-3 min-h-[38px] rounded-[10px] text-[13px] font-medium text-[#D6E0E8] hover:bg-[#1E3240] hover:text-white transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-[#C5E3D2]"
          >
            <LogOut className="w-4 h-4 text-[#B4C5D1] shrink-0" aria-hidden="true" />
            <span>Sign out</span>
          </button>
        </div>
      </aside>
    </>
  );
}
