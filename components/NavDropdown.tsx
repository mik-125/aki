"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import { navItems } from "../lib/nav";

export default function NavDropdown() {
  const pathname = usePathname();
  const listId = useId();
  const [isOpen, setIsOpen] = useState(false);
  const navRef = useRef<HTMLElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!isOpen) return;

    function closeOnOutsidePress(event: PointerEvent) {
      if (event.target instanceof Node && !navRef.current?.contains(event.target)) {
        setIsOpen(false);
      }
    }

    document.addEventListener("pointerdown", closeOnOutsidePress);
    return () => document.removeEventListener("pointerdown", closeOnOutsidePress);
  }, [isOpen]);

  return (
    <nav
      ref={navRef}
      aria-label="Main navigation"
      className="relative shrink-0"
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setIsOpen(false);
      }}
      onKeyDown={(event) => {
        if (event.key !== "Escape" || !isOpen) return;
        event.preventDefault();
        setIsOpen(false);
        buttonRef.current?.focus();
      }}
    >
      <button
        ref={buttonRef}
        type="button"
        aria-expanded={isOpen}
        aria-controls={listId}
        onClick={() => setIsOpen((open) => !open)}
        className="flex min-h-11 cursor-pointer items-center gap-2 rounded-full border border-line bg-white px-4 text-sm font-semibold hover:bg-maroon-soft aria-expanded:bg-maroon-soft"
      >
        Menu
        <svg aria-hidden="true" viewBox="0 0 16 16" fill="none" className={`size-4 ${isOpen ? "rotate-180" : ""}`}>
          <path d="m4 6 4 4 4-4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
      <ul id={listId} hidden={!isOpen} className="absolute top-full right-0 z-10 mt-2 w-48 rounded-2xl border border-line bg-white p-1.5 shadow-lg">
        {navItems.map(({ label, href }) => (
          <li key={href}>
            <Link
              href={href}
              aria-current={pathname === href ? "page" : undefined}
              onNavigate={() => setIsOpen(false)}
              className="flex min-h-11 items-center rounded-xl px-3 text-sm hover:bg-paper aria-[current=page]:bg-maroon-soft aria-[current=page]:font-semibold aria-[current=page]:text-maroon-dark"
            >
              {label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
