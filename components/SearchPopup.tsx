"use client";

import { useEffect, useState, type ReactNode, type RefObject, type CSSProperties } from "react";
import { createPortal } from "react-dom";

/** A single popup surface shared by marketplace searches and location pickers.
 * Rendering outside hero/scroll containers prevents clipped menus and legacy
 * primary-button styles from leaking into the options.
 */
export default function SearchPopup({ anchorRef, panelRef, darkMode, children, kind = "query" }: {
  anchorRef: RefObject<HTMLElement | null>;
  panelRef: RefObject<HTMLDivElement | null>;
  darkMode: boolean;
  children: ReactNode;
  kind?: "query" | "location";
}) {
  const [position, setPosition] = useState<CSSProperties | null>(null);
  useEffect(() => {
    let frame = 0;
    const measure = () => {
      window.cancelAnimationFrame(frame);
      frame = window.requestAnimationFrame(() => {
        const rect = anchorRef.current?.getBoundingClientRect();
        if (!rect) return;
        const viewport = window.visualViewport;
        const top = viewport?.offsetTop ?? 0;
        const left = viewport?.offsetLeft ?? 0;
        const right = left + (viewport?.width ?? window.innerWidth);
        const bottom = top + (viewport?.height ?? window.innerHeight);
        if (rect.bottom < top || rect.top > bottom) { setPosition(null); return; }
        const below = bottom - rect.bottom - 14;
        const above = rect.top - top - 14;
        const useAbove = below < 170 && above > below;
        const room = Math.floor(useAbove ? above : below);
        if (room < 46) { setPosition(null); return; }
        const width = Math.min(rect.width, right - left - 16);
        const x = Math.max(left + 8, Math.min(rect.left, right - width - 8));
        setPosition({
          left: x, width,
          top: useAbove ? rect.top - 6 : rect.bottom + 6,
          transform: useAbove ? "translateY(-100%)" : undefined,
          maxHeight: Math.min(238, room),
        });
      });
    };
    measure();
    window.addEventListener("resize", measure);
    window.addEventListener("scroll", measure, true);
    window.visualViewport?.addEventListener("resize", measure);
    window.visualViewport?.addEventListener("scroll", measure);
    const observer = typeof ResizeObserver !== "undefined" ? new ResizeObserver(measure) : null;
    if (anchorRef.current) observer?.observe(anchorRef.current);
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener("resize", measure);
      window.removeEventListener("scroll", measure, true);
      window.visualViewport?.removeEventListener("resize", measure);
      window.visualViewport?.removeEventListener("scroll", measure);
      observer?.disconnect();
    };
  }, [anchorRef]);

  return position ? createPortal(
    <div ref={panelRef} data-ll-search-popup={kind} data-theme={darkMode ? "dark" : "light"} style={position}>
      {children}
    </div>,
    document.body,
  ) : null;
}
