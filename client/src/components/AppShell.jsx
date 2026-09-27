import { Outlet } from "react-router-dom";
import AppHeader from "./AppHeader.jsx";
import BottomNav from "./BottomNav.jsx";
import { useInstallPrompt, useOnline } from "../pwa.js";

function Banners() {
  const online = useOnline();
  const install = useInstallPrompt();

  return (
    <>
      {!online && (
        <p role="status" className="bg-medium-soft px-4 py-2 text-center text-xs text-medium">
          You're offline. The app is open, but your tasks need a connection to load or save.
        </p>
      )}
      {install.visible && (
        <div role="region" aria-label="Install app" className="flex items-center gap-3 border-b border-line bg-brand-soft px-4 py-2.5 text-sm text-brand-dark">
          <p className="min-w-0 flex-1">
            {install.canInstall
              ? "Install this app for quick access from your home screen."
              : "To install: tap the Share button, then Add to Home Screen."}
          </p>
          {install.canInstall && (
            <button onClick={install.install} className="shrink-0 rounded-md bg-ink px-3 py-1.5 text-xs font-medium text-on-ink hover:bg-brand">
              Install
            </button>
          )}
          <button onClick={install.dismiss} aria-label="Dismiss" className="shrink-0 rounded-md px-2 py-1 text-xs text-brand-dark/80 hover:bg-surface/60">
            Not now
          </button>
        </div>
      )}
    </>
  );
}

// Layout for every signed-in page: top bar, page content, and the phone tab bar.
export default function AppShell() {
  return (
    <div className="min-h-dvh">
      <AppHeader />
      <Banners />
      <div className="pb-[calc(5rem+env(safe-area-inset-bottom))] md:pb-0">
        <Outlet />
      </div>
      <BottomNav />
    </div>
  );
}
