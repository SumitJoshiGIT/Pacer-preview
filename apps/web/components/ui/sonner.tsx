"use client";

import type { CSSProperties } from "react";
import { Toaster as Sonner, type ToasterProps } from "sonner";

// No next-themes here — this app is dark-only (see globals.css's :root),
// so theme is hardcoded rather than read from a provider that doesn't
// exist. --normal-* map sonner's own CSS variables onto this app's design
// tokens instead of sonner's defaults, so a toast reads as part of this UI
// rather than a visibly bolted-on library default.
export function Toaster({ ...props }: ToasterProps) {
  return (
    <Sonner
      theme="dark"
      className="toaster group"
      position="bottom-right"
      style={
        {
          "--normal-bg": "var(--popover)",
          "--normal-text": "var(--popover-foreground)",
          "--normal-border": "var(--border)",
        } as CSSProperties
      }
      {...props}
    />
  );
}
