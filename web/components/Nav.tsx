"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";

const links = [
  { href: "/", label: "Dashboard" },
  { href: "/profil", label: "Profil" },
  { href: "/coach", label: "Coach" },
  { href: "/plan", label: "Trainingsplan" },
  { href: "/ernaehrung", label: "Ernährung" },
  { href: "/tools", label: "Tools" },
  { href: "/verbindungen", label: "Verbindungen" },
];

export default function Nav({ user }: { user: { name: string; email: string } | null }) {
  const pathname = usePathname();
  const router = useRouter();

  async function logout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/login");
    router.refresh();
  }

  return (
    <header className="sticky top-0 z-10 border-b border-zinc-200 bg-white/80 backdrop-blur dark:border-zinc-800 dark:bg-zinc-950/80">
      <div className="mx-auto flex max-w-5xl items-center gap-1 overflow-x-auto px-4 py-3">
        <Link href="/" className="mr-4 flex shrink-0 items-center gap-2 font-semibold tracking-tight">
          <span className="flex h-7 w-7 items-center justify-center rounded-full bg-emerald-500 text-sm text-white">
            AI
          </span>
          Coach
        </Link>
        {user && (
          <nav className="flex gap-1 text-sm">
            {links.map((l) => {
              const active = l.href === "/" ? pathname === "/" : pathname.startsWith(l.href);
              return (
                <Link
                  key={l.href}
                  href={l.href}
                  className={`shrink-0 rounded-full px-3 py-1.5 transition-colors ${
                    active
                      ? "bg-emerald-500/15 font-medium text-emerald-700 dark:text-emerald-400"
                      : "text-zinc-600 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-800"
                  }`}
                >
                  {l.label}
                </Link>
              );
            })}
          </nav>
        )}
        {user && (
          <div className="ml-auto flex shrink-0 items-center gap-2 pl-2 text-sm">
            <span className="hidden text-zinc-500 sm:inline">{user.name}</span>
            <button
              onClick={logout}
              className="rounded-full border border-zinc-300 px-3 py-1.5 text-xs text-zinc-600 hover:border-red-400 hover:text-red-600 dark:border-zinc-700 dark:text-zinc-400"
            >
              Abmelden
            </button>
          </div>
        )}
      </div>
    </header>
  );
}
