import { useEffect, useRef, useState } from 'react';
import { Bell, Menu, Moon, Plus, Sun } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useNotifications } from '../../context/NotificationsContext';
import { usePreferences } from '../../context/PreferencesContext';
import { formatNotificationTimestamp } from '../../utils/notifications';
import { Button } from '../ui';

export interface TopBarProps {
  sectionTitle: string;
  onOpenMobileMenu: () => void;
  onOpenNewTransaction: () => void;
}

export function TopBar({
  sectionTitle,
  onOpenMobileMenu,
  onOpenNewTransaction,
}: TopBarProps) {
  const { notifications, unreadCount, markAsRead, markAllAsRead } = useNotifications();
  const { preferences, setTheme } = usePreferences();
  const [popoverOpen, setPopoverOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const previewItems = notifications.slice(0, 5);
  const isDark = preferences.theme === 'dark';

  useEffect(() => {
    if (!popoverOpen) return;

    const handleClickOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setPopoverOpen(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setPopoverOpen(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [popoverOpen]);

  const handleToggleTheme = () => {
    void setTheme(isDark ? 'light' : 'dark').catch(() => {
      // Handled inside PreferencesContext
    });
  };

  return (
    <header className="sticky top-0 z-30 h-[68px] bg-white border-b border-[#E2E3DC] dark:bg-[#13202A] dark:border-[#233442] px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4 transition-colors duration-150 print:hidden">
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          aria-label="Open navigation menu"
          className="lg:hidden inline-flex items-center justify-center w-11 h-11 -ml-2 rounded-[10px] text-[#15232D] hover:bg-[#F5F5F0] dark:text-[#F1F5F8] dark:hover:bg-[#1A2B37] transition-colors cursor-pointer shrink-0 focus-visible:outline-2 focus-visible:outline-[#15232D] dark:focus-visible:outline-[#C5E3D2]"
        >
          <Menu className="w-5 h-5" aria-hidden="true" />
        </button>

        <div className="flex items-center gap-2 text-sm min-w-0">
          <span className="hidden sm:inline text-[#334155] dark:text-[#A6B5C1] whitespace-nowrap font-medium">
            Workspace
          </span>
          <span className="hidden sm:inline text-[#334155] dark:text-[#2F4455]" aria-hidden="true">
            /
          </span>
          <h1 className="font-display text-base sm:text-lg font-semibold text-[#15232D] dark:text-[#F1F5F8] truncate">
            {sectionTitle}
          </h1>
        </div>
      </div>

      <div className="flex items-center gap-2.5 sm:gap-3 shrink-0">
        <button
          type="button"
          onClick={handleToggleTheme}
          aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
          title={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
          className="inline-flex items-center justify-center w-10 h-10 rounded-[10px] border border-[#E2E3DC] bg-white text-[#15232D] hover:bg-[#F5F5F0] dark:border-[#233442] dark:bg-[#0F1922] dark:text-[#F1F5F8] dark:hover:bg-[#1A2B37] transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-[#15232D] dark:focus-visible:outline-[#C5E3D2]"
        >
          {isDark ? (
            <Sun className="w-4 h-4 text-[#D6B77A]" aria-hidden="true" />
          ) : (
            <Moon className="w-4 h-4" aria-hidden="true" />
          )}
        </button>

        <div ref={containerRef} className="relative">
          <button
            type="button"
            aria-label={
              unreadCount > 0
                ? `Notifications (${unreadCount} unread)`
                : 'Notifications'
            }
            aria-expanded={popoverOpen}
            aria-haspopup="dialog"
            onClick={() => setPopoverOpen((prev) => !prev)}
            className="relative inline-flex items-center justify-center w-10 h-10 rounded-[10px] border border-[#E2E3DC] bg-white text-[#15232D] hover:bg-[#F5F5F0] dark:border-[#233442] dark:bg-[#0F1922] dark:text-[#F1F5F8] dark:hover:bg-[#1A2B37] transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-[#15232D] dark:focus-visible:outline-[#C5E3D2]"
          >
            <Bell className="w-4 h-4" aria-hidden="true" />
            {unreadCount > 0 ? (
              <span
                aria-hidden="true"
                className="absolute -top-1.5 -right-1.5 min-w-[19px] h-[19px] px-1 rounded-[5px] bg-[#15232D] text-white dark:bg-[#C5E3D2] dark:text-[#15232D] font-mono tabular-nums text-[11px] font-semibold flex items-center justify-center leading-none"
              >
                {unreadCount > 99 ? '99+' : unreadCount}
              </span>
            ) : null}
          </button>

          {popoverOpen ? (
            <div
              role="dialog"
              aria-label="Recent notifications"
              className="fixed sm:absolute right-4 left-4 sm:left-auto sm:right-0 top-[74px] sm:top-[48px] sm:w-[360px] rounded-[16px] border border-[#E2E3DC] bg-white dark:border-[#233442] dark:bg-[#13202A] shadow-[0_12px_32px_rgba(21,35,45,0.12)] dark:shadow-[0_16px_40px_rgba(0,0,0,0.45)] z-40 overflow-hidden"
            >
              <div className="px-4 py-3 border-b border-[#E2E3DC] dark:border-[#233442] flex items-center justify-between gap-2">
                <div>
                  <p className="font-display text-sm font-semibold text-[#15232D] dark:text-[#F1F5F8]">
                    Notifications
                  </p>
                  <p className="text-xs font-mono tabular-nums text-[#334155] dark:text-[#A6B5C1]">
                    {unreadCount} unread
                  </p>
                </div>
                {unreadCount > 0 ? (
                  <button
                    type="button"
                    onClick={() => void markAllAsRead()}
                    className="text-xs font-semibold text-[#164A31] dark:text-[#A6D9BE] hover:underline cursor-pointer"
                  >
                    Mark all read
                  </button>
                ) : null}
              </div>

              {previewItems.length === 0 ? (
                <div className="p-6 text-center">
                  <p className="text-sm font-semibold text-[#15232D] dark:text-[#F1F5F8]">
                    No notifications yet
                  </p>
                  <p className="mt-1 text-xs text-[#334155] dark:text-[#A6B5C1] leading-relaxed">
                    Budget alerts, savings milestones, and monthly reminders appear here.
                  </p>
                </div>
              ) : (
                <ul className="max-h-[300px] overflow-y-auto divide-y divide-[#E2E3DC] dark:divide-[#233442]">
                  {previewItems.map((item) => (
                    <li
                      key={item.id}
                      className={[
                        'px-4 py-3 text-left transition-colors',
                        !item.isRead
                          ? 'bg-[#EEF7F2]/45 dark:bg-[#142B22]/70'
                          : 'bg-white dark:bg-[#13202A]',
                      ].join(' ')}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-[13px] font-semibold text-[#15232D] dark:text-[#F1F5F8] leading-snug">
                          {item.title}
                        </p>
                        {!item.isRead ? (
                          <button
                            type="button"
                            onClick={() => void markAsRead(item.id)}
                            className="text-xs font-semibold text-[#164A31] dark:text-[#A6D9BE] hover:underline shrink-0 cursor-pointer"
                          >
                            Read
                          </button>
                        ) : null}
                      </div>
                      <p className="mt-1 text-xs text-[#334155] dark:text-[#CAD6E0] leading-relaxed line-clamp-2">
                        {item.message}
                      </p>
                      <p className="mt-1.5 text-xs font-mono tabular-nums text-[#334155] dark:text-[#A6B5C1]">
                        {formatNotificationTimestamp(item.createdAt)}
                      </p>
                    </li>
                  ))}
                </ul>
              )}

              <div className="px-4 py-2.5 border-t border-[#E2E3DC] bg-[#F5F5F0]/60 dark:border-[#233442] dark:bg-[#0F1922] flex items-center justify-between">
                <Link
                  to="/notifications"
                  onClick={() => setPopoverOpen(false)}
                  className="text-xs font-semibold text-[#15232D] dark:text-[#F1F5F8] hover:underline"
                >
                  View all notifications
                </Link>
                <button
                  type="button"
                  onClick={() => setPopoverOpen(false)}
                  className="text-xs font-medium text-[#334155] hover:text-[#15232D] dark:text-[#A6B5C1] dark:hover:text-[#F1F5F8] cursor-pointer"
                >
                  Close
                </button>
              </div>
            </div>
          ) : null}
        </div>

        <Button
          variant="primary"
          size="md"
          leftIcon={<Plus className="w-4 h-4" aria-hidden="true" />}
          onClick={onOpenNewTransaction}
        >
          <span className="hidden sm:inline">Record Transaction</span>
          <span className="sm:hidden">Add</span>
        </Button>
      </div>
    </header>
  );
}
