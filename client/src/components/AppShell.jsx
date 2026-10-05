import { Link, Outlet, useLocation } from "react-router-dom";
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
            <button onClick={install.install} className="shrink-0 rounded-md bg-brand px-3 py-1.5 text-xs font-medium text-on-brand hover:bg-brand-dark">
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

// Floating shortcut to the assistant, in the bottom corner of every page except the chat itself.
// On phones it sits on the left, above the tab bar, because the Tasks page keeps its "New task"
// button on the right.
function AssistantButton() {
  const { pathname } = useLocation();
  if (pathname === "/chat") return null;
  return (
    <Link
      to="/chat"
      aria-label="Open the assistant"
      title="Assistant"
      className="fixed bottom-[calc(5.5rem+env(safe-area-inset-bottom))] left-4 z-30 flex h-14 w-14 items-center justify-center rounded-full bg-brand text-on-brand shadow-lg ring-1 ring-black/5 hover:bg-brand-dark active:opacity-90 md:bottom-6 md:left-auto md:right-6"
    >
      <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.4A8 8 0 1 1 21 12Z" />
      </svg>
    </Link>
  );
}

// Layout for every signed-in page: top bar, page content, and the phone tab bar.
export default function AppShell() {
  // Leave room under the page for the floating assistant button (the chat page has none).
  const onChat = useLocation().pathname === "/chat";
  return (
    <div className="min-h-dvh">
      <AppHeader />
      <Banners />
      <div className={`pb-[calc(5rem+env(safe-area-inset-bottom))] ${onChat ? "md:pb-0" : "md:pb-20"}`}>
        <Outlet />
      </div>
      <AssistantButton />
      <BottomNav />
    </div>
  );
}
