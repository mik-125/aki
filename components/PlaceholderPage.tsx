import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { navItems } from "../lib/nav";

type PlaceholderPageProps = {
  href: (typeof navItems)[number]["href"];
  children: ReactNode;
};

export default function PlaceholderPage({ href, children }: PlaceholderPageProps) {
  const page = navItems.find((item) => item.href === href);
  if (!page) notFound();

  return (
    <>
      <div className="aki-hero rounded-[1.75rem] px-6 py-8 text-white sm:px-10 sm:py-11">
        <h1 className="text-4xl leading-tight font-black tracking-tight sm:text-5xl">{page.label}</h1>
        <p className="mt-2 text-base leading-relaxed text-[#ffe6df] sm:text-lg">{page.description}</p>
      </div>

      <section className="mt-4 rounded-2xl border border-line bg-white p-5 sm:mt-6 sm:p-7" aria-labelledby="coming-soon">
        <h2 id="coming-soon" className="mb-5 inline-flex items-center gap-2 rounded-full bg-maroon-soft px-3 py-1.5 text-sm font-semibold text-maroon-dark">
          <span aria-hidden="true" className="size-1.5 rounded-full bg-maroon" />
          Coming soon
        </h2>
        {children}
      </section>
    </>
  );
}
