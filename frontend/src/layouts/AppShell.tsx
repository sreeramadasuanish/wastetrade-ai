import { trapTab } from '../components/keyboard';
import { DecisionProvider } from '../context/DecisionDialog';
import { VoiceShell } from '../components/VoiceShell';
import { ReadingProvider } from '../context/ReadingContext';
import { activityStore } from '../services/calendarActivity';
import { useSyncExternalStore, useEffect, useRef, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { ArrowLeftRight, Building2, ClipboardList, Handshake, Home, LayoutDashboard, LogOut, Menu, Package, ShieldCheck, Sparkles, Store, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { BrandLogo, Button } from '../components';

function CalendarNotices() {
  const notices = useSyncExternalStore(activityStore.subscribe, activityStore.get);
  return <aside aria-live="polite" aria-atomic="true" aria-label="Market updates"
    className="min-w-0 flex-1 overflow-hidden empty:hidden">
    {notices.length>0 && <div className="flex items-center gap-1 rounded-xl bg-mint px-2 text-sm">
      <div className="max-h-12 flex-1 overflow-y-auto" tabIndex={0} aria-label="Market updates list">
        {notices.map(item=><NavLink key={item.key} to={item.href}
          className="flex min-h-11 items-center text-forest underline">{item.text} · {item.ids.length}</NavLink>)}
      </div>
      <Button variant="ghost" onClick={activityStore.dismiss}>Dismiss</Button>
    </div>}
  </aside>;
}

interface NavItem {
  to: string;
  label: string;
  icon: typeof Home;
}

const primaryNav: NavItem[] = [
  { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/', label: 'Home', icon: Home },
  { to: '/marketplace', label: 'Marketplace', icon: Store },
  { to: '/listings', label: 'My Listings', icon: Package },
  { to: '/requirements', label: 'Requirements', icon: ClipboardList },
  { to: '/matches', label: 'Matches', icon: Sparkles },
  { to: '/offers', label: 'Offers', icon: ArrowLeftRight },
  { to: '/deals', label: 'Deals', icon: Handshake },
  { to: '/profile', label: 'Profile', icon: Building2 },
];

const pageTitles: Record<string, string> = {
  '/dashboard': 'Dashboard',
  '/': 'Home',
  '/marketplace': 'Marketplace',
  '/listings': 'My Listings',
  '/listings/new': 'Create Listing',
  '/requirements': 'Requirements',
  '/requirements/new': 'Create Requirement',
  '/matches': 'Matches',
  '/offers': 'Offers',
  '/deals': 'Deals',
  '/admin': 'Administration',
  '/profile': 'Profile',
};

export function AppShell() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const drawer = useRef<HTMLDialogElement>(null);
  const location = useLocation();
  const currentTitle = pageTitles[location.pathname] ?? 'WasteTrade AI';

  useEffect(() => {
    setDrawerOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    if (!drawerOpen) return;
    const dialog=drawer.current!;
    const desktop=window.matchMedia('(min-width:1024px)');
    const resize=()=>{if(desktop.matches)setDrawerOpen(false);};
    desktop.addEventListener('change',resize);
    dialog.showModal();
    return ()=>{
      desktop.removeEventListener('change',resize);
      dialog.close();
      menuButtonRef.current?.focus({preventScroll:true});
    };
  }, [drawerOpen]);

  const closeDrawer = () => {
    setDrawerOpen(false);
  };

  const handleSignOut = () => {
    if (window.dispatchEvent(new CustomEvent('wt:before-sign-out', { cancelable:true, detail:finishSignOut }))) void finishSignOut();
  };

  const finishSignOut = async () => {
    setSigningOut(true);
    try {
      await logout();
      navigate('/login', { replace: true });
    } finally {
      setSigningOut(false);
    }
  };

  const visibleNav =
    user?.role === 'ADMIN'
      ? [...primaryNav, { to: '/admin', label: 'Admin', icon: ShieldCheck }]
      : primaryNav;

  const renderNavLinks = () => (
    <nav aria-label="Main navigation" className="flex flex-1 flex-col justify-between px-3 py-4">
      <div className="flex flex-col gap-1">
        {visibleNav.map(({ to, label, icon: Icon }) => (
          <NavLink
            key={to}
            to={to}
            end={to === '/'}
            className={({ isActive }) =>
              `flex min-h-[44px] items-center gap-2.5 rounded-[10px] px-3 py-2 text-sm font-medium transition-colors ${
                isActive
                  ? 'bg-mint text-forest'
                  : 'text-secondary hover:bg-canvas hover:text-ink'
              }`
            }
          >
            <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{label}</span>
          </NavLink>
        ))}
      </div>

      <div className="border-t border-border-subtle pt-4">
        {user && (
          <div className="mb-3 px-2">
            <p className="truncate text-sm font-medium text-ink">{user.name}</p>
            <p className="truncate text-xs text-secondary">{user.businessName}</p>
          </div>
        )}
        <Button
          variant="ghost"
          isLoading={signingOut}
          onClick={() => void handleSignOut()}
          icon={<LogOut className="h-4 w-4" />}
          className="w-full justify-start"
        >
          Sign out
        </Button>
      </div>
    </nav>
  );

  return (
    <div className="min-h-screen bg-canvas text-ink">
      {/* Desktop sidebar */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-[240px] flex-col overflow-y-auto border-r border-border-subtle bg-white lg:flex">
        <div className="flex h-[64px] items-center gap-2.5 border-b border-border-subtle px-5">
          <BrandLogo className="h-9 w-9" />
          <span className="text-base font-semibold tracking-tight text-forest">
            WasteTrade AI
          </span>
        </div>
        {renderNavLinks()}
      </aside>

      {/* Mobile / tablet drawer */}
      {drawerOpen && (
        <dialog ref={drawer} className="fixed inset-0 m-0 h-dvh max-h-none w-full max-w-none bg-transparent text-ink backdrop:bg-ink/40 lg:hidden"
          aria-label="Navigation menu" onCancel={event=>{event.preventDefault();closeDrawer();}}
          onKeyDown={trapTab}>
          <div
            className="absolute inset-0"
            onClick={closeDrawer}
            aria-hidden="true"
          />
          <aside
            className="relative flex h-full w-[272px] max-w-[85vw] flex-col border-r border-border-subtle bg-white shadow-xl"
          >
            <div className="flex h-[64px] items-center justify-between border-b border-border-subtle px-4">
              <div className="flex items-center gap-2.5">
                <BrandLogo className="h-8 w-8" />
                <span className="text-base font-semibold tracking-tight text-forest">
                  WasteTrade AI
                </span>
              </div>
              <button
                type="button"
                onClick={closeDrawer}
                aria-label="Close navigation menu"
                className="inline-flex h-11 w-11 items-center justify-center rounded-lg text-secondary hover:bg-canvas hover:text-ink cursor-pointer"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>
            <div className="flex flex-1 flex-col overflow-y-auto">{renderNavLinks()}</div>
          </aside>
        </dialog>
      )}

      {/* Main layout column */}
      <div className="flex min-h-screen flex-col lg:pl-[240px]">
        <header className="group sticky top-0 z-20 flex h-[64px] items-center justify-between gap-4 border-b border-border-subtle bg-white px-4 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <button
              ref={menuButtonRef}
              type="button"
              onClick={() => setDrawerOpen(true)}
              aria-label="Open navigation menu"
              className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-ink hover:bg-canvas lg:hidden cursor-pointer"
            >
              <Menu className="h-5 w-5" aria-hidden="true" />
            </button>
            <div className="flex items-center gap-2 lg:hidden group-has-[aside:not(:empty)]:hidden">
              <BrandLogo className="h-8 w-8" />
              <span className="text-sm font-semibold tracking-tight text-forest sm:text-base">
                WasteTrade AI
              </span>
            </div>
            <span className="hidden text-sm font-medium text-secondary lg:inline">
              {currentTitle}
            </span>
          </div>

          <CalendarNotices />
          {user && (
            <NavLink
              to="/profile"
              className="hidden max-w-[30%] items-center gap-2 rounded-lg px-2.5 py-1.5 text-sm font-medium text-ink hover:bg-canvas sm:inline-flex"
            >
              <Building2 className="h-4 w-4 text-forest" aria-hidden="true" />
              <span className="max-w-[200px] truncate">{user.businessName}</span>
            </NavLink>
          )}
        </header>

        <main className="mx-auto w-full max-w-[1200px] flex-1 px-4 pt-6 pb-24 sm:px-6 lg:pt-8">
          <ReadingProvider key={user?.businessId+'/'+user?.id}><DecisionProvider><VoiceShell><Outlet /></VoiceShell></DecisionProvider></ReadingProvider>
        </main>
      </div>
    </div>
  );
}
