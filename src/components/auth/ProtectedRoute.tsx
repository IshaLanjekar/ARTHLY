import type { ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';

function AuthLoadingScreen() {
  return (
    <div className="min-h-screen bg-[#F5F5F0] dark:bg-[#0D161D] flex flex-col items-center justify-center p-6">
      <div className="flex items-center gap-3">
        <span
          aria-hidden="true"
          className="w-9 h-9 rounded-[10px] bg-[#15232D] border border-transparent dark:border-[#233442] flex items-center justify-center"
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
        <span className="font-display text-lg font-semibold text-[#15232D] dark:text-[#F1F5F8]">Arthly</span>
      </div>
      <p className="mt-3 text-sm text-[#334155] dark:text-[#CAD6E0]">Verifying your session...</p>
    </div>
  );
}

export function ProtectedRoute({ children }: { children: ReactNode }) {
  const { user, authReady } = useAuth();
  const location = useLocation();

  if (!authReady) {
    return <AuthLoadingScreen />;
  }

  if (!user) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  return <>{children}</>;
}

export function PublicOnlyRoute({ children }: { children: ReactNode }) {
  const { user, authReady } = useAuth();

  if (!authReady) {
    return <AuthLoadingScreen />;
  }

  if (user) {
    return <Navigate to="/" replace />;
  }

  return <>{children}</>;
}
