import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { ArrowUp, Moon, Sun } from "lucide-react";

export type Theme = "light" | "dark";

type ThemeContextValue = {
  theme: Theme;
  toggleTheme: () => void;
};

const ThemeContext = createContext<ThemeContextValue>({
  theme: "light",
  toggleTheme: () => {},
});

function readInitialTheme(): Theme {
  if (typeof window === "undefined") return "light";
  try {
    const saved = window.localStorage.getItem("seis-theme");
    if (saved === "dark" || saved === "light") return saved;
  } catch {
    // Ignore storage errors in restricted browsing contexts.
  }
  return "light";
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setTheme] = useState<Theme>(readInitialTheme);

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", theme === "dark" ? "#141310" : "#F8F6F0");
    try {
      window.localStorage.setItem("seis-theme", theme);
    } catch {
      // Ignore storage errors.
    }
  }, [theme]);

  const toggleTheme = () => setTheme((current) => (current === "light" ? "dark" : "light"));

  return (
    <ThemeContext.Provider value={{ theme, toggleTheme }}>
      {children}
    </ThemeContext.Provider>
  );
}

// eslint-disable-next-line react-refresh/only-export-components
export const useTheme = () => useContext(ThemeContext);

export function ThemeToggle({ className = "" }: { className?: string }) {
  const { theme, toggleTheme } = useTheme();
  const isDark = theme === "dark";
  return (
    <button
      type="button"
      className={`theme-toggle${className ? ` ${className}` : ""}`}
      onClick={toggleTheme}
      aria-label={isDark ? "Switch to light theme" : "Switch to dark theme"}
      aria-pressed={isDark}
      title={isDark ? "Switch to light mode" : "Switch to dark mode"}
    >
      <span className="theme-toggle-icon" aria-hidden="true">
        {isDark ? <Sun size={18} /> : <Moon size={18} />}
      </span>
    </button>
  );
}

export function BackToTop() {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const onScroll = () => setVisible(window.scrollY > 240);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  function scrollToTop() {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    window.scrollTo({ top: 0, behavior: reduce ? "auto" : "smooth" });
  }

  return (
    <button
      type="button"
      className={`back-to-top${visible ? " is-visible" : ""}`}
      onClick={scrollToTop}
      aria-label="Back to top"
      title="Back to top"
      tabIndex={visible ? 0 : -1}
      aria-hidden={!visible}
    >
      <ArrowUp size={18} aria-hidden="true" />
    </button>
  );
}

// Lightweight scroll-reveal observer for cards, stat strips, and action grids.
// Respects prefers-reduced-motion and handles async-rendered below-the-fold items cleanly.
// eslint-disable-next-line react-refresh/only-export-components
export function useScrollReveal(key: string) {
  useEffect(() => {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const selector = ".stat-strip, .action-grid, .numbered-card, main .card";

    if (reduce || typeof IntersectionObserver === "undefined") {
      document.querySelectorAll<HTMLElement>(selector).forEach((el) => el.removeAttribute("data-reveal"));
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            (entry.target as HTMLElement).setAttribute("data-reveal", "visible");
            observer.unobserve(entry.target);
          }
        }
      },
      { rootMargin: "0px 0px -20px 0px", threshold: 0.05 }
    );

    const register = () => {
      const vh = window.innerHeight || 900;
      document.querySelectorAll<HTMLElement>(selector).forEach((el) => {
        if (el.hasAttribute("data-reveal")) return;
        const rect = el.getBoundingClientRect();
        if (rect.top < vh * 0.96) {
          el.setAttribute("data-reveal", "visible");
        } else {
          el.setAttribute("data-reveal", "pending");
          observer.observe(el);
        }
      });
    };

    register();
    const main = document.querySelector("main");
    const mutation =
      main && typeof MutationObserver !== "undefined" ? new MutationObserver(() => register()) : null;
    mutation?.observe(main!, { childList: true, subtree: true });

    return () => {
      mutation?.disconnect();
      observer.disconnect();
    };
  }, [key]);
}
