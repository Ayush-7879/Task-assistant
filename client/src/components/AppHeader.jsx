import { Link, NavLink, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext.jsx";
import { useTheme } from "../hooks/useTheme.js";
import NotificationBell from "./NotificationBell.jsx";
import Logo from "./Logo.jsx";
import AppSwitcher from "./AppSwitcher.jsx";
import Avatar from "./Avatar.jsx";
import CompanySwitcher from "./CompanySwitcher.jsx";

const link = ({ isActive }) =>
  `relative rounded-lg px-3 py-2 text-sm ${
    isActive
      ? "font-semibold text-ink after:absolute after:inset-x-3 after:-bottom-[13px] after:h-0.5 after:rounded-full after:bg-gold"
      : "text-muted hover:bg-canvas hover:text-ink"
  }`;

const iconBtn =
  "flex h-10 w-10 items-center justify-center rounded-xl border border-line bg-surface shadow-sm text-ink hover:bg-canvas md:h-9 md:w-9";

function ThemeToggle() {
  const { theme, toggle } = useTheme();
  const dark = theme === "dark";
  return (
    <button onClick={toggle} aria-label={dark ? "Switch to light theme" : "Switch to dark theme"} className={iconBtn}>
      {dark ? (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <circle cx="12" cy="12" r="4" />
          <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
        </svg>
      ) : (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8Z" />
        </svg>
      )}
    </button>
  );
}

// Top bar for every signed-in page. On phones it is compact (the bottom tab bar does the navigation);
// from the md breakpoint up it also shows the page links.
export default function AppHeader() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const onLogout = () => {
    logout();
    navigate("/login", { replace: true });
  };

  return (
    <header className="sticky top-0 z-30 border-b border-line bg-surface/85 pt-[env(safe-area-inset-top)] backdrop-blur-md">
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-2 px-4 py-2.5 sm:px-6 md:py-3 lg:px-8">
        <div className="flex min-w-0 items-center gap-3">
          <Logo size={36} />
          <div className="min-w-0 leading-tight">
            <p className="font-display text-base font-semibold tracking-tight text-ink">ITG Assistant</p>
            <CompanySwitcher userName={user.name} />
          </div>
        </div>

        <nav className="hidden items-center gap-1 md:flex" aria-label="Main">
          <NavLink to="/" end className={link}>Dashboard</NavLink>
          <NavLink to="/tasks" className={link}>Tasks</NavLink>
          <NavLink to="/planner" className={link}>Planner</NavLink>
          <NavLink to="/calendar" className={link}>Calendar</NavLink>
          <NavLink to="/mom" className={link}>MoM</NavLink>
          <NavLink to="/teams" className={link}>Projects</NavLink>
        </nav>

        <div className="flex shrink-0 items-center gap-2">
          <AppSwitcher />
          <ThemeToggle />
          <NotificationBell />
          <Link
            to="/profile"
            aria-label="Your profile"
            title="Your profile"
            className="shrink-0 rounded-full"
          >
            <Avatar user={user} className="h-10 w-10 text-sm md:h-9 md:w-9" />
          </Link>
          <button onClick={onLogout} aria-label="Log out" className={`${iconBtn} max-md:hidden md:w-auto md:px-3 md:text-sm`}>
            <span className="hidden md:inline">Log out</span>
            <svg className="md:hidden" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9" />
            </svg>
          </button>
        </div>
      </div>
    </header>
  );
}
