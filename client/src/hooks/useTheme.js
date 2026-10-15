import { useCallback, useEffect, useState } from "react";

const KEY = "ta_theme";

const systemPrefersDark = () =>
  typeof window !== "undefined" && window.matchMedia?.("(prefers-color-scheme: dark)").matches;

const currentTheme = () => {
  const set = document.documentElement.getAttribute("data-theme");
  if (set === "dark" || set === "light") return set;
  return systemPrefersDark() ? "dark" : "light";
};

// Light or dark. Until the user picks one, the app follows the phone or computer setting.
// A choice made with the toggle is remembered.
export function useTheme() {
  const [theme, setTheme] = useState(currentTheme);

  // Follow the system while no explicit choice has been made.
  useEffect(() => {
    const mq = window.matchMedia?.("(prefers-color-scheme: dark)");
    if (!mq) return undefined;
    const onChange = () => {
      if (!document.documentElement.getAttribute("data-theme")) setTheme(mq.matches ? "dark" : "light");
    };
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  // Keep the browser bar colour in step with the theme.
  useEffect(() => {
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", theme === "dark" ? "#14213d" : "#14213d");
  }, [theme]);

  const toggle = useCallback(() => {
    const next = theme === "dark" ? "light" : "dark";
    document.documentElement.setAttribute("data-theme", next);
    setTheme(next);
    try {
      localStorage.setItem(KEY, next);
    } catch {
      /* storage unavailable: the choice just will not be remembered */
    }
  }, [theme]);

  return { theme, toggle };
}
