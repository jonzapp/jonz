"use client";

import { useEffect, useState } from "react";

/**
 * "In this article": each section's heading, linking to it. Beside the
 * article on a laptop it stays in view and marks the section being read;
 * a phone shows it once, under the lead.
 */
export function Contents({ title, sections, beside = false }: { title: string; sections: { id: string; heading: string }[]; beside?: boolean }) {
  const [on, setOn] = useState(sections[0]?.id ?? "");
  useEffect(() => {
    if (!beside) return;
    const seen = new Map<string, boolean>();
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) seen.set(entry.target.id, entry.isIntersecting);
        const first = sections.find((s) => seen.get(s.id));
        if (first) setOn(first.id);
      },
      { rootMargin: "0px 0px -60% 0px" },
    );
    for (const s of sections) {
      const heading = document.getElementById(s.id);
      if (heading) observer.observe(heading);
    }
    return () => observer.disconnect();
  }, [beside, sections]);
  if (sections.length < 2) return null;
  return (
    <nav className={`toc${beside ? "" : " tocin"}`} aria-label={title}>
      <h2>{title}</h2>
      {sections.map((s) => (
        <a key={s.id} href={`#${s.id}`} className={beside && s.id === on ? "on" : undefined} aria-current={beside && s.id === on ? "location" : undefined}>
          {s.heading}
        </a>
      ))}
    </nav>
  );
}
