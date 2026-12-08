"use client";

import { useEffect, useState, type ReactNode } from "react";
import { motion, type HTMLMotionProps } from "framer-motion";
import { Moon, Sun } from "lucide-react";

export const BONSAI_EASE = [0.22, 1, 0.36, 1] as const;

interface RevealProps extends HTMLMotionProps<"div"> {
  children: ReactNode;
  delay?: number;
  y?: number;
}

export function Reveal({
  children,
  delay = 0,
  y = 18,
  className,
  ...rest
}: RevealProps) {
  return (
    <motion.div
      initial={{ opacity: 0, y }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.18 }}
      transition={{ duration: 0.65, delay, ease: BONSAI_EASE }}
      className={className}
      {...rest}
    >
      {children}
    </motion.div>
  );
}

export function BotanicalDivider({
  kanji,
  className = "",
}: {
  kanji?: string;
  className?: string;
}) {
  return (
    <div
      className={`mx-auto flex max-w-[1120px] items-center gap-4 px-5 ${className}`}
      aria-hidden="true"
    >
      <div className="h-px flex-1 bg-border" />
      <div className="flex items-center gap-2 text-muted">
        <svg
          width="18"
          height="18"
          viewBox="0 0 24 24"
          fill="none"
          className="text-accent opacity-80"
        >
          <path
            d="M12 20V11M12 11C12 7.5 14.8 4.5 19 4C18.5 8.2 15.5 11 12 11ZM12 14C12 10.8 9.4 8.2 5.5 7.8C6 11.6 8.6 14 12 14Z"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
        {kanji ? (
          <span className="font-serif text-[13px] tracking-[0.22em] opacity-70">
            {kanji}
          </span>
        ) : null}
      </div>
      <div className="h-px flex-1 bg-border" />
    </div>
  );
}

export function ThemeToggle({ onDark = false }: { onDark?: boolean }) {
  const [theme, setTheme] = useState<"light" | "dark">("light");
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
    const current = document.documentElement.getAttribute("data-theme");
    if (current === "dark" || current === "light") {
      setTheme(current);
    }
  }, []);

  const toggle = () => {
    const next = theme === "dark" ? "light" : "dark";
    setTheme(next);
    document.documentElement.setAttribute("data-theme", next);
    try {
      localStorage.setItem("bonsai-marketing-theme", next);
    } catch {
      // Ignore storage failures
    }
  };

  return (
    <button
      type="button"
      onClick={toggle}
      aria-label={
        mounted
          ? theme === "dark"
            ? "Switch to light mode"
            : "Switch to dark mode"
          : "Toggle color theme"
      }
      className={`inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-full border transition-colors duration-200 ${
        onDark
          ? "border-white/15 bg-white/5 text-white/80 hover:bg-white/12 hover:text-white"
          : "border-border bg-surface text-secondary hover:border-border-strong hover:text-foreground"
      }`}
    >
      {mounted && theme === "dark" ? (
        <Sun className="h-4 w-4" strokeWidth={1.8} />
      ) : (
        <Moon className="h-4 w-4" strokeWidth={1.8} />
      )}
    </button>
  );
}
