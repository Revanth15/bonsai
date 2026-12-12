"use client";

import { useEffect, useState } from "react";

export interface ArticleSectionLink {
  id: string;
  label: string;
}

interface ArticleTocProps {
  sections: ReadonlyArray<ArticleSectionLink>;
}

export function ArticleToc({ sections }: ArticleTocProps) {
  const [activeId, setActiveId] = useState<string>(sections[0]?.id ?? "");

  useEffect(() => {
    if (sections.length === 0) return;

    let rafId = 0;

    const updateActiveSection = () => {
      rafId = 0;
      const offset = 140;

      // If near the bottom of the page, highlight the last section
      const scrolledToBottom =
        window.innerHeight + window.scrollY >=
        document.documentElement.scrollHeight - 48;
      if (scrolledToBottom) {
        setActiveId(sections[sections.length - 1].id);
        return;
      }

      let currentId = sections[0].id;
      for (const section of sections) {
        const el = document.getElementById(section.id);
        if (!el) continue;
        if (el.getBoundingClientRect().top <= offset) {
          currentId = section.id;
        } else {
          break;
        }
      }

      setActiveId(currentId);
    };

    const handleScroll = () => {
      if (rafId === 0) {
        rafId = window.requestAnimationFrame(updateActiveSection);
      }
    };

    updateActiveSection();
    window.addEventListener("scroll", handleScroll, { passive: true });
    window.addEventListener("resize", handleScroll, { passive: true });

    return () => {
      window.removeEventListener("scroll", handleScroll);
      window.removeEventListener("resize", handleScroll);
      if (rafId !== 0) {
        window.cancelAnimationFrame(rafId);
      }
    };
  }, [sections]);

  if (sections.length === 0) return null;

  return (
    <nav
      aria-label="On this page"
      className="rounded-2xl border border-border bg-surface p-5 shadow-xs"
    >
      <p className="m-0 font-mono text-[11px] font-semibold tracking-[0.12em] text-muted uppercase">
        On this page
      </p>
      <ul className="mt-3 list-none space-y-1 border-l border-border p-0 text-[13px] leading-snug">
        {sections.map((section) => {
          const isActive = section.id === activeId;
          return (
            <li key={section.id} className="relative">
              <a
                href={`#${section.id}`}
                onClick={() => setActiveId(section.id)}
                aria-current={isActive ? "location" : undefined}
                className={`-ml-px block rounded-r-lg border-l-2 py-1.5 pr-2.5 pl-3.5 no-underline transition-all duration-150 ${
                  isActive
                    ? "border-accent bg-accent-soft/70 font-semibold text-accent-text"
                    : "border-transparent text-secondary hover:border-border-strong hover:text-foreground"
                }`}
              >
                {section.label}
              </a>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
