"use client";

import { useEffect, useRef } from "react";

const FOCUSABLE =
  'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * Open traps, innermost last. Only the top one handles keys, so a confirm dialog opened from
 * another dialog keeps Tab inside itself and Esc closes just that confirm, not both.
 */
const trapStack: HTMLElement[] = [];

/** The trap that owns the keyboard: the latest opened one that has no open trap inside it. */
function topTrap(): HTMLElement | undefined {
  const leaves = trapStack.filter((n) => !trapStack.some((o) => o !== n && n.contains(o)));
  return leaves[leaves.length - 1];
}

/**
 * Keeps keyboard focus inside an open dialog: focuses its first control (unless something inside
 * is already focused, e.g. an autoFocus field), wraps Tab / Shift+Tab, and returns focus to the
 * element that opened it when the dialog closes. Put the returned ref on the dialog element and
 * give that element tabIndex={-1}.
 */
export function useFocusTrap<T extends HTMLElement>(active: boolean, onEscape?: () => void) {
  const ref = useRef<T | null>(null);
  const onEscapeRef = useRef(onEscape);
  onEscapeRef.current = onEscape;

  useEffect(() => {
    if (!active) return;
    const node = ref.current;
    if (!node) return;

    const previouslyFocused = document.activeElement as HTMLElement | null;
    trapStack.push(node);
    const focusables = () => Array.from(node.querySelectorAll<HTMLElement>(FOCUSABLE));

    if (!node.contains(document.activeElement)) {
      (focusables()[0] ?? node).focus();
    }

    const onKeyDown = (e: KeyboardEvent) => {
      if (topTrap() !== node) return;
      if (e.key === "Escape" && onEscapeRef.current) {
        e.stopPropagation();
        onEscapeRef.current();
        return;
      }
      if (e.key !== "Tab") return;
      const items = focusables();
      if (items.length === 0) {
        e.preventDefault();
        node.focus();
        return;
      }
      const first = items[0];
      const last = items[items.length - 1];
      const current = document.activeElement as HTMLElement | null;
      if (!current || !node.contains(current)) {
        e.preventDefault();
        first.focus();
      } else if (e.shiftKey && current === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && current === last) {
        e.preventDefault();
        first.focus();
      }
    };

    document.addEventListener("keydown", onKeyDown, true);
    return () => {
      document.removeEventListener("keydown", onKeyDown, true);
      const at = trapStack.indexOf(node);
      if (at !== -1) trapStack.splice(at, 1);
      if (previouslyFocused && document.contains(previouslyFocused)) previouslyFocused.focus();
    };
  }, [active]);

  return ref;
}
