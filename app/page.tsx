import Link from "next/link";
import { navItems } from "../lib/nav";

const shortcutIcons = {
  "/connector": "M8 3v4m8-4v4M6 7h12v3a6 6 0 0 1-6 6h0a6 6 0 0 1-6-6V7Zm6 9v5",
  "/vacancy": "M4 21h16M6 21V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v17m-8 0V7l5-2v16m-3-7h.01",
  "/map-3d": "m12 3 8 4.5v9L12 21l-8-4.5v-9L12 3Zm-8 4.5 8 4.5 8-4.5M12 12v9",
} satisfies Record<(typeof navItems)[number]["href"], string>;

export default function HomePage() {
  return (
    <>
      <section className="aki-hero relative isolate overflow-hidden rounded-[1.75rem] px-6 pt-8 pb-24 text-white sm:min-h-80 sm:px-11 sm:py-10">
        <div aria-hidden="true" className="aki-door-art pointer-events-none absolute -right-16 -bottom-23 h-72 w-80 sm:-right-18 sm:-bottom-40 sm:h-128 sm:w-140" />
        <div aria-hidden="true" className="pointer-events-none absolute right-6 bottom-5 h-24 w-27 text-[#ffceb4] sm:right-13 sm:bottom-7 sm:h-65 sm:w-69">
          <div className="absolute inset-x-0 bottom-0 h-px bg-current opacity-40" />
          <div className="absolute inset-y-0 left-[23%] w-[55%] rounded-t-lg border-2 border-current bg-maroon-dark/85 sm:rounded-t-2xl sm:border-3" />
          <div className="absolute inset-y-0 left-[23%] w-[41%] origin-left skew-y-[-12deg] rounded-tl-lg rounded-r-sm bg-linear-to-br from-[#ffc5a7] to-[#ca6778] sm:rounded-tl-2xl">
            <div className="absolute top-1/2 right-[18%] size-1.5 rounded-full bg-maroon-dark sm:size-3" />
          </div>
        </div>

        <div className="relative">
          <h1 className="flex flex-wrap items-baseline gap-x-3 text-[clamp(3.65rem,14vw,7.5rem)] leading-[.95] font-black tracking-[-.06em] sm:gap-x-5">
            <span>AKI</span>
            <span lang="ja" className="text-[.38em] leading-tight font-bold tracking-tight text-[#ffceb4]">空き</span>
          </h1>
          <p className="mt-4 max-w-60 text-sm leading-relaxed font-medium text-[#ffe6df] sm:max-w-xs sm:text-lg">
            Find a free study room at Waseda University.
          </p>
        </div>
      </section>

      <ul className="mt-4 grid gap-2.5 sm:mt-6 sm:grid-cols-3 sm:gap-3">
        {navItems.map(({ label, href, description }) => (
          <li key={href}>
            <Link
              href={href}
              className="group grid h-full grid-cols-[auto_1fr_auto] items-center gap-3 rounded-2xl border border-line bg-white p-3.5 transition-colors hover:border-maroon/40 hover:bg-maroon-soft/35 sm:min-h-43 sm:grid-cols-[1fr_auto] sm:grid-rows-[auto_1fr] sm:items-start sm:gap-y-4 sm:p-5"
            >
              <span aria-hidden="true" className="grid size-11 place-items-center rounded-[.9rem] bg-maroon-soft text-maroon sm:size-12">
                <svg viewBox="0 0 24 24" fill="none" className="size-5" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round">
                  <path d={shortcutIcons[href]} />
                </svg>
              </span>
              <div className="sm:col-span-2 sm:row-start-2">
                <h2 className="text-base leading-tight font-bold tracking-tight sm:text-lg">{label}</h2>
                <p className="mt-1 text-pretty text-sm leading-snug text-muted">{description}</p>
              </div>
              <span aria-hidden="true" className="grid size-7 place-items-center rounded-full text-maroon group-hover:bg-maroon-soft sm:col-start-2 sm:row-start-1">
                <svg viewBox="0 0 16 16" fill="none" className="size-4">
                  <path d="M3.5 8h9m-4-4 4 4-4 4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}
