import type { ReactNode } from 'react';
import { Moon, Sun } from 'lucide-react';
import { Link } from 'react-router-dom';
import { usePreferences } from '../../context/PreferencesContext';

export interface AuthLayoutProps {
  title: string;
  subtitle: string;
  children: ReactNode;
}

export function AuthLayout({ title, subtitle, children }: AuthLayoutProps) {
  const { preferences, setTheme } = usePreferences();
  const isDark = preferences.theme === 'dark';

  const handleToggleTheme = () => {
    void setTheme(isDark ? 'light' : 'dark').catch(() => {
      // Handled inside PreferencesContext
    });
  };

  return (
    <div className="min-h-screen flex flex-col lg:flex-row bg-[#F5F5F0] text-[#15232D] dark:bg-[#0D161D] dark:text-[#F1F5F8] transition-colors duration-150">
      {/* Brand & Trust Panel */}
      <aside className="lg:w-[44%] bg-[#15232D] text-white px-6 py-8 sm:px-10 lg:p-12 flex flex-col justify-between gap-10 border-b lg:border-b-0 lg:border-r border-[#1E3240]">
        <div>
          <Link
            to="/login"
            className="inline-flex items-center gap-3 focus-visible:outline-2 focus-visible:outline-[#C5E3D2] rounded-[8px]"
          >
            <span
              aria-hidden="true"
              className="w-9 h-9 rounded-[10px] bg-[#1E3240] border border-[#2B4456] flex items-center justify-center shrink-0"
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
            <span className="font-display text-xl font-semibold tracking-[-0.02em] text-white">
              Arthly
            </span>
          </Link>

          <div className="mt-10 lg:mt-16 max-w-md">
            <p className="text-[13px] font-semibold tracking-[0.02em] text-[#C5E3D2] mb-3">
              Personal Finance Platform
            </p>
            <h1 className="font-display text-3xl sm:text-4xl font-semibold tracking-[-0.02em] leading-[1.18] text-white">
              Disciplined clarity for every account and goal.
            </h1>
            <p className="mt-4 text-[15px] sm:text-base text-[#D6E0E8] leading-relaxed">
              Track monthly cash flow, set category spending limits, and fund long-term reserves in
              one calm workspace.
            </p>
          </div>
        </div>

        <div className="hidden lg:grid grid-cols-1 gap-5 pt-8 border-t border-[#1E3240] text-sm text-[#D6E0E8]">
          <div>
            <p className="font-semibold text-white">Private account isolation</p>
            <p className="text-[13px] text-[#C4D2DC] mt-1 leading-relaxed">
              Every session is cryptographically verified and scoped exclusively to your UID.
            </p>
          </div>
          <div>
            <p className="font-semibold text-white">Zero plaintext credentials</p>
            <p className="text-[13px] text-[#C4D2DC] mt-1 leading-relaxed">
              Passwords are salted, hashed, and verified on auth servers—never exposed to APIs.
            </p>
          </div>
        </div>
      </aside>

      {/* Authentication Card */}
      <main className="flex-1 flex items-center justify-center p-5 sm:p-10 relative">
        <div className="w-full max-w-[440px] bg-white border border-[#E2E3DC] dark:bg-[#13202A] dark:border-[#233442] rounded-[18px] shadow-[0_1px_2px_rgba(21,35,45,0.04)] dark:shadow-[0_12px_32px_rgba(0,0,0,0.35)] p-6 sm:p-8">
          <div className="flex items-start justify-between gap-3 mb-6">
            <div>
              <h2 className="font-display text-2xl font-semibold tracking-[-0.02em] text-[#15232D] dark:text-[#F1F5F8]">
                {title}
              </h2>
              <p className="mt-1.5 text-sm text-[#334155] dark:text-[#CAD6E0] leading-relaxed">{subtitle}</p>
            </div>
            <button
              type="button"
              onClick={handleToggleTheme}
              aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
              title={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
              className="inline-flex items-center justify-center w-9 h-9 rounded-[9px] border border-[#E2E3DC] bg-[#F5F5F0] text-[#15232D] hover:bg-[#ECECE5] dark:border-[#233442] dark:bg-[#0F1922] dark:text-[#F1F5F8] dark:hover:bg-[#1A2B37] transition-colors shrink-0 cursor-pointer"
            >
              {isDark ? (
                <Sun className="w-4 h-4 text-[#D6B77A]" aria-hidden="true" />
              ) : (
                <Moon className="w-4 h-4" aria-hidden="true" />
              )}
            </button>
          </div>
          {children}
        </div>
      </main>
    </div>
  );
}
