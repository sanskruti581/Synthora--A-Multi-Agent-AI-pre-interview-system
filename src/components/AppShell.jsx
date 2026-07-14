import { useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { ChevronDown, Sparkles } from 'lucide-react';

function readAuthState() {
  if (typeof window === 'undefined') {
    return { isLoggedIn: false, user: null };
  }

  const token = localStorage.getItem('synthora_token');
  const user = (() => {
    try {
      return JSON.parse(localStorage.getItem('synthora_user') || 'null');
    } catch {
      return null;
    }
  })();

  return { isLoggedIn: Boolean(token), user };
}

export default function AppShell({ children }) {
  const navigate = useNavigate();
  const location = useLocation();
  const [authState, setAuthState] = useState(readAuthState);
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    setAuthState(readAuthState());
  }, [location.pathname]);

  const displayName = useMemo(() => {
    const name = authState.user?.name?.trim();
    return name ? name.split(' ')[0] : 'Profile';
  }, [authState.user]);

  function handleLogout() {
    localStorage.removeItem('synthora_token');
    localStorage.removeItem('synthora_user');
    localStorage.removeItem('synthora_profile');
    sessionStorage.clear();
    setAuthState({ isLoggedIn: false, user: null });
    setMenuOpen(false);
    navigate('/');
  }

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="sticky top-0 z-40 border-b border-slate-200/80 bg-white/85 backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
          <Link to="/" className="flex items-center gap-3">
            <div className="grid h-9 w-9 place-items-center rounded-md bg-indigo-600 shadow-lg shadow-indigo-200">
              <Sparkles className="h-5 w-5 text-white" />
            </div>
            <div>
              <p className="text-sm font-bold tracking-wide text-slate-950">Synthora</p>
              <p className="text-xs text-slate-500">AI pre-interview studio</p>
            </div>
          </Link>

          <nav className="hidden items-center gap-7 text-sm font-medium text-slate-600 lg:flex">
            <Link to="/" className="transition hover:text-indigo-600">Home</Link>
            <a href="/#about" className="transition hover:text-indigo-600">About</a>
            <a href="/#contact" className="transition hover:text-indigo-600">Contact</a>
          </nav>

          <div className="flex items-center gap-3">
            {authState.isLoggedIn ? (
              <div className="relative">
                <button type="button" onClick={() => setMenuOpen((value) => !value)} className="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-700 shadow-sm transition hover:border-indigo-200 hover:text-indigo-600">
                  <span className="grid h-7 w-7 place-items-center rounded-full bg-indigo-600 text-xs font-bold text-white">{displayName.charAt(0).toUpperCase()}</span>
                  {displayName}
                  <ChevronDown className="h-4 w-4" />
                </button>
                {menuOpen && (
                  <div className="absolute right-0 mt-2 w-44 rounded-xl border border-slate-200 bg-white p-2 shadow-xl shadow-slate-200">
                    <button type="button" onClick={() => { setMenuOpen(false); navigate('/profile'); }} className="flex w-full items-center rounded-lg px-3 py-2 text-left text-sm font-medium text-slate-700 transition hover:bg-slate-100">
                      View Profile
                    </button>
                    <button type="button" onClick={handleLogout} className="flex w-full items-center rounded-lg px-3 py-2 text-left text-sm font-medium text-slate-700 transition hover:bg-slate-100">
                      Logout
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <>
                <button type="button" onClick={() => navigate('/login')} className="rounded-md border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700 transition hover:border-indigo-200 hover:text-indigo-600">
                  Login
                </button>
                <button type="button" onClick={() => navigate('/register')} className="rounded-md bg-indigo-600 px-4 py-2 text-sm font-semibold text-white shadow-lg shadow-indigo-200 transition hover:bg-indigo-500">
                  Sign Up
                </button>
              </>
            )}
          </div>
        </div>
      </header>

      <main>{children}</main>
    </div>
  );
}
