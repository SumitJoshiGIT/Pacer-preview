"use client";

import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";

// Must match app/globals.css's `[data-slot="sidebar-container"] { top: ... }`
// rule (in rem, so it stays a plain number here too) — that's the other half
// of this bar's height contract: the dashboard sidebar reads the same value
// via the `data-nav-hidden` attribute this component sets on <html>.
const NAV_HEIGHT_REM = 3.5;
const HIDE_THRESHOLD_PX = 4;

// Sticky, not fixed: nav is the first element in <body>, so its reserved
// flow space already starts at the viewport top — sticky behaves exactly
// like fixed here, but (unlike fixed) still reserves layout space, which is
// what lets collapsing its own height actually pull page content up instead
// of just sliding the bar off over a static gap.
export function AutoHideNav({ children }: { children: ReactNode }) {
  const [hidden, setHidden] = useState(false);
  const lastY = useRef(0);

  useEffect(() => {
    const prefersReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    lastY.current = window.scrollY;
    let ticking = false;

    function apply(nextHidden: boolean) {
      setHidden(nextHidden);
      // The dashboard sidebar (components/ui/sidebar.tsx) is `fixed`,
      // outside this component's tree entirely, and offsets itself below
      // this bar via a plain CSS rule keyed on this attribute — see
      // app/globals.css. A DOM attribute is the simplest way to coordinate
      // two fixed-position elements that don't share a React parent.
      document.documentElement.dataset.navHidden = nextHidden ? "true" : "false";
    }

    function onScroll() {
      const currentY = window.scrollY;
      if (currentY < NAV_HEIGHT_REM * 16) {
        apply(false);
      } else if (currentY > lastY.current + HIDE_THRESHOLD_PX) {
        apply(true);
      } else if (currentY < lastY.current - HIDE_THRESHOLD_PX) {
        apply(false);
      }
      lastY.current = currentY;
      ticking = false;
    }

    if (prefersReducedMotion) return;

    function onScrollThrottled() {
      if (!ticking) {
        requestAnimationFrame(onScroll);
        ticking = true;
      }
    }

    window.addEventListener("scroll", onScrollThrottled, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScrollThrottled);
      document.documentElement.dataset.navHidden = "false";
    };
  }, []);

  return (
    <nav
      className="sticky top-0 z-20 overflow-hidden border-b border-border bg-background/80 backdrop-blur-sm"
      style={{
        height: hidden ? 0 : `${NAV_HEIGHT_REM}rem`,
        borderBottomWidth: hidden ? 0 : 1,
        transition: "height 220ms ease, border-bottom-width 220ms ease",
      }}
    >
      <div className="flex h-14 shrink-0 items-center justify-between px-8">{children}</div>
    </nav>
  );
}
