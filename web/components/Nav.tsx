"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";

const PRIMARY_LINKS = [
  { href: "/", label: "Heute", icon: IconHome },
  { href: "/coach", label: "Coach", icon: IconChat },
  { href: "/plan", label: "Plan", icon: IconCalendar },
  { href: "/verbindungen", label: "Geräte", icon: IconLink },
];

const MORE_LINKS = [
  { href: "/profil", label: "Profil" },
  { href: "/analytics", label: "Analytics" },
  { href: "/ernaehrung", label: "Ernährung" },
  { href: "/tools", label: "Tools" },
];

const DESKTOP_LINKS = [
  { href: "/", label: "Dashboard" },
  { href: "/analytics", label: "Analytics" },
  { href: "/profil", label: "Profil" },
  { href: "/coach", label: "Coach" },
  { href: "/plan", label: "Trainingsplan" },
  { href: "/ernaehrung", label: "Ernährung" },
  { href: "/tools", label: "Tools" },
  { href: "/verbindungen", label: "Verbindungen" },
];

function isActive(pathname: string, href: string) {
  return href === "/" ? pathname === "/" : pathname.startsWith(href);
}

export default function Nav({
  user,
  isAdmin = false,
}: {
  user: { name: string; email: string } | null;
  isAdmin?: boolean;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [moreOpen, setMoreOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);

  // Der Engine-Eintrag erscheint nur für Admins. Die Seite selbst prüft die
  // Rolle noch einmal serverseitig (requireAdmin) — das hier ist reine
  // Anzeige, keine Absicherung.
  const desktopLinks = isAdmin ? [...DESKTOP_LINKS, { href: "/admin", label: "Engines" }] : DESKTOP_LINKS;
  const moreLinks = isAdmin ? [...MORE_LINKS, { href: "/admin", label: "Engines" }] : MORE_LINKS;

  async function logout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/login");
    router.refresh();
  }

  return (
    <>
      <header className="sticky top-0 z-20 border-b border-surface-border bg-background/85 backdrop-blur">
        <div className="mx-auto flex max-w-5xl items-center gap-1 px-4 py-3">
          <Link href="/" className="mr-4 flex shrink-0 items-center gap-2">
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-brand text-sm font-bold text-brand-foreground font-[family-name:var(--font-display)]">
              A
            </span>
            <span className="font-[family-name:var(--font-display)] text-base font-medium tracking-tight">
              AI-Coach
            </span>
          </Link>
          {/* Die Pillen sind der bequeme Weg, wenn wirklich Platz da ist —
              NICHT mehr der einzige. Sie waren an "hidden md:flex" gebunden
              und damit unterhalb von 768 Pixeln komplett weg; der einzige
              Ersatz lag als Tab-Leiste am unteren Bildschirmrand, wo auf einem
              Laptop niemand hinschaut. Zweimal live gemeldet als "ich sehe
              kein Register mehr, um die Seiten zu wechseln".
              Deshalb steht rechts jetzt zusätzlich ein Menü-Knopf OHNE jede
              Breiten-Bedingung (siehe unten). Selbst wenn diese Zeile hier
              wegfällt, gibt es immer einen sichtbaren Weg zwischen den Seiten.
              min-w-0 lässt den Flex-Container schrumpfen und scrollen, statt
              die Kopfzeile zu sprengen. */}
          {user && (
            <nav className="hidden min-w-0 flex-1 gap-1 overflow-x-auto text-sm [scrollbar-width:thin] xl:flex">
              {desktopLinks.map((l) => (
                <Link
                  key={l.href}
                  href={l.href}
                  className={`shrink-0 rounded-full px-3 py-1.5 transition-colors ${
                    isActive(pathname, l.href)
                      ? "bg-brand/15 font-medium text-brand dark:text-emerald-400"
                      : "text-zinc-600 hover:bg-zinc-900/5 dark:text-zinc-400 dark:hover:bg-white/5"
                  }`}
                >
                  {l.label}
                </Link>
              ))}
            </nav>
          )}
          {user && (
            <div className="relative ml-auto flex shrink-0 items-center gap-2 pl-2 text-sm">
              <span className="hidden text-zinc-500 2xl:inline">{user.name}</span>
              {/* BEWUSST OHNE responsive Klasse: dieser Knopf darf bei keiner
                  Fensterbreite, keinem Zoomfaktor und auch bei kaputtem CSS
                  verschwinden. Er ist die Garantie, dass man immer von jeder
                  Seite auf jede andere kommt. Die Pillen links sind nur die
                  Abkürzung, wenn ohnehin Platz ist. */}
              <button
                onClick={() => setMenuOpen((v) => !v)}
                aria-expanded={menuOpen}
                aria-haspopup="menu"
                className="flex items-center gap-1.5 rounded-full border border-surface-border px-3 py-1.5 text-xs font-medium text-zinc-700 hover:border-brand hover:text-brand dark:text-zinc-300"
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round">
                  <path d="M4 7h16M4 12h16M4 17h16" />
                </svg>
                Menü
              </button>
              <button
                onClick={logout}
                className="rounded-full border border-surface-border px-3 py-1.5 text-xs text-zinc-600 hover:border-red-400 hover:text-red-600 dark:text-zinc-400"
              >
                Abmelden
              </button>

              {menuOpen && (
                <>
                  {/* Klick daneben schliesst — ohne das bleibt das Menü offen
                      hängen, sobald man woanders hinklickt. */}
                  <button
                    aria-label="Menü schliessen"
                    onClick={() => setMenuOpen(false)}
                    className="fixed inset-0 z-30 cursor-default"
                  />
                  <div className="absolute right-0 top-full z-40 mt-2 w-56 overflow-hidden rounded-2xl border border-surface-border bg-surface shadow-lg">
                    {desktopLinks.map((l) => (
                      <Link
                        key={l.href}
                        href={l.href}
                        onClick={() => setMenuOpen(false)}
                        className={`block px-4 py-2.5 text-sm ${
                          isActive(pathname, l.href)
                            ? "bg-brand/10 font-medium text-brand dark:text-emerald-400"
                            : "text-zinc-700 hover:bg-zinc-900/5 dark:text-zinc-300 dark:hover:bg-white/5"
                        }`}
                      >
                        {l.label}
                      </Link>
                    ))}
                  </div>
                </>
              )}
            </div>
          )}
        </div>
      </header>

      {user && (
        <nav className="fixed inset-x-0 bottom-0 z-20 border-t border-surface-border bg-surface/95 backdrop-blur sm:hidden">
          <div className="mx-auto grid max-w-5xl grid-cols-5">
            {PRIMARY_LINKS.map((l) => {
              const active = isActive(pathname, l.href);
              return (
                <Link
                  key={l.href}
                  href={l.href}
                  onClick={() => setMoreOpen(false)}
                  className={`flex flex-col items-center gap-0.5 py-2 text-[11px] ${
                    active ? "text-brand dark:text-emerald-400" : "text-zinc-500"
                  }`}
                >
                  <l.icon active={active} />
                  {l.label}
                </Link>
              );
            })}
            <button
              onClick={() => setMoreOpen((v) => !v)}
              className={`flex flex-col items-center gap-0.5 py-2 text-[11px] ${
                moreOpen || moreLinks.some((l) => isActive(pathname, l.href))
                  ? "text-brand dark:text-emerald-400"
                  : "text-zinc-500"
              }`}
            >
              <IconMore active={moreOpen} />
              Mehr
            </button>
          </div>

          {moreOpen && (
            <div className="absolute inset-x-0 bottom-full border-t border-surface-border bg-surface p-2 shadow-[0_-4px_16px_rgba(0,0,0,0.08)]">
              {moreLinks.map((l) => (
                <Link
                  key={l.href}
                  href={l.href}
                  onClick={() => setMoreOpen(false)}
                  className={`block rounded-xl px-4 py-2.5 text-sm ${
                    isActive(pathname, l.href) ? "bg-brand/10 font-medium text-brand" : "text-zinc-700 dark:text-zinc-300"
                  }`}
                >
                  {l.label}
                </Link>
              ))}
              <button
                onClick={logout}
                className="mt-1 block w-full rounded-xl px-4 py-2.5 text-left text-sm text-red-600"
              >
                Abmelden
              </button>
            </div>
          )}
        </nav>
      )}
    </>
  );
}

function IconHome({ active }: { active: boolean }) {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={active ? 2.4 : 1.8} strokeLinecap="round" strokeLinejoin="round">
      <path d="M3 11.5 12 4l9 7.5" />
      <path d="M5.5 10v9a1 1 0 0 0 1 1H9a1 1 0 0 0 1-1v-4a1 1 0 0 1 1-1h2a1 1 0 0 1 1 1v4a1 1 0 0 0 1 1h2.5a1 1 0 0 0 1-1v-9" />
    </svg>
  );
}
function IconChat({ active }: { active: boolean }) {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={active ? 2.4 : 1.8} strokeLinecap="round" strokeLinejoin="round">
      <path d="M4 5h16v11H8l-4 4V5Z" />
    </svg>
  );
}
function IconCalendar({ active }: { active: boolean }) {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={active ? 2.4 : 1.8} strokeLinecap="round" strokeLinejoin="round">
      <rect x="4" y="5.5" width="16" height="14" rx="2" />
      <path d="M4 10h16M8 3.5v3M16 3.5v3" />
    </svg>
  );
}
function IconLink({ active }: { active: boolean }) {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={active ? 2.4 : 1.8} strokeLinecap="round" strokeLinejoin="round">
      <path d="M9 15 15 9" />
      <path d="M8.5 6.5 10 5a4 4 0 1 1 5.5 5.8L14 12" />
      <path d="M15.5 17.5 14 19a4 4 0 1 1-5.5-5.8L10 12" />
    </svg>
  );
}
function IconMore({ active }: { active: boolean }) {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={active ? 2.4 : 1.8} strokeLinecap="round" strokeLinejoin="round">
      <circle cx="5" cy="12" r="1.4" fill="currentColor" stroke="none" />
      <circle cx="12" cy="12" r="1.4" fill="currentColor" stroke="none" />
      <circle cx="19" cy="12" r="1.4" fill="currentColor" stroke="none" />
    </svg>
  );
}
