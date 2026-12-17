import { Menu, X } from 'lucide-react';
import { useState } from 'react';
import type { UserProfile } from '../types/nwu';

export type ActiveRoute = 'landing' | 'repository' | 'student' | 'supervisor' | 'admin' | 'about';

interface NavbarProps {
  activeRoute: ActiveRoute;
  onNavigate: (route: ActiveRoute) => void;
  user: UserProfile | null;
  onOpenAuth: (defaultMode?: 'login' | 'register-student' | 'register-supervisor') => void;
  onSignOut: () => void;
}

export function Navbar({
  activeRoute,
  onNavigate,
  user,
  onOpenAuth,
  onSignOut,
}: NavbarProps) {
  const [mobileOpen, setMobileOpen] = useState(false);

  const navItems: Array<{ id: ActiveRoute; label: string }> = [
    { id: 'repository', label: 'Explore Research' },
    { id: 'student', label: 'Student Workspace' },
    { id: 'supervisor', label: 'Supervisor Workspace' },
    ...(user?.role === 'admin' ? [{ id: 'admin' as ActiveRoute, label: 'Admin Console' }] : []),
    { id: 'about', label: 'About' },
  ];

  const handleNav = (id: ActiveRoute) => {
    onNavigate(id);
    setMobileOpen(false);
  };

  return (
    <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-sm border-b border-slate-200">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-8">
        {/* Zone 1: Single text element wordmark */}
        <button
          type="button"
          onClick={() => handleNav('landing')}
          className="font-display text-lg font-bold tracking-tight text-emerald-950 whitespace-nowrap shrink-0 hover:text-emerald-800 transition-colors cursor-pointer"
        >
          NWU Research Hub
        </button>

        {/* Zone 2: Concise single-line text links */}
        <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600">
          {navItems.map((item) => {
            const isActive = activeRoute === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNav(item.id)}
                className={`py-1 whitespace-nowrap shrink-0 border-b-2 transition-colors cursor-pointer ${
                  isActive
                    ? 'border-emerald-800 text-emerald-950 font-semibold'
                    : 'border-transparent hover:text-emerald-900 hover:border-emerald-300'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Single primary action */}
        <div className="hidden md:flex items-center shrink-0">
          {user ? (
            <div className="flex items-center gap-3">
              <span className="text-xs text-slate-600 max-w-[160px] truncate">
                {user.fullName} · {user.role.charAt(0).toUpperCase() + user.role.slice(1)}
              </span>
              <button
                type="button"
                onClick={onSignOut}
                className="px-4 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Sign Out
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => onOpenAuth('login')}
              className="px-4 py-2 text-xs font-semibold text-white bg-emerald-900 hover:bg-emerald-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Sign In
            </button>
          )}
        </div>

        {/* Mobile menu trigger */}
        <button
          type="button"
          onClick={() => setMobileOpen((prev) => !prev)}
          aria-label="Toggle navigation menu"
          className="md:hidden p-2 text-slate-700 hover:text-emerald-900 rounded-lg min-h-[44px] min-w-[44px] flex items-center justify-center"
        >
          {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
        </button>
      </div>

      {mobileOpen && (
        <div className="md:hidden border-t border-slate-200 bg-white px-4 py-4 space-y-2">
          {navItems.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => handleNav(item.id)}
              className={`block w-full text-left px-3 py-2.5 rounded-lg text-sm font-medium ${
                activeRoute === item.id
                  ? 'bg-emerald-50 text-emerald-950 font-semibold'
                  : 'text-slate-700 hover:bg-slate-50'
              }`}
            >
              {item.label}
            </button>
          ))}
          <div className="pt-2 border-t border-slate-100">
            {user ? (
              <div className="flex items-center justify-between gap-2 px-3 py-2">
                <span className="text-xs text-slate-600 truncate">
                  {user.fullName} ({user.role})
                </span>
                <button
                  type="button"
                  onClick={() => {
                    onSignOut();
                    setMobileOpen(false);
                  }}
                  className="px-3 py-1.5 text-xs font-medium bg-slate-100 text-slate-800 rounded-md"
                >
                  Sign Out
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => {
                  onOpenAuth('login');
                  setMobileOpen(false);
                }}
                className="w-full py-2.5 text-sm font-semibold text-white bg-emerald-900 rounded-lg"
              >
                Sign In / Register
              </button>
            )}
          </div>
        </div>
      )}
    </header>
  );
}
