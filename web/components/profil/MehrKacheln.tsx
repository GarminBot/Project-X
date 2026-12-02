import Link from "next/link";
import NavSymbol from "@/components/NavSymbol";
import { UNTER_PROFIL } from "@/lib/appMenue";
import { darfRunclubsSehen } from "@/lib/runclubSichtbarkeit";

/**
 * Die Kacheln oben auf /profil, dem Punkt «Mehr» — alles, was nicht in der
 * Leiste steht.
 *
 * Seit dem 02.12.2026 gibt es kein Menü mehr (components/Nav.tsx): fünf Punkte
 * stehen in der Leiste, der Rest hier, wie bei TikTok und Instagram hinter dem
 * Profil. Die Liste kommt aus lib/appMenue.ts (UNTER_PROFIL) — dieselbe, aus
 * der der Coach seine Wege nennt (lib/appWegweiser.ts); hier steht kein
 * eigener Name.
 *
 * Runclubs und Admin hängen an der Rolle wie vorher im Menü: Runclubs am
 * Schalter in lib/runclubSichtbarkeit.ts, Admin am Admin-Zugang. Beide Seiten
 * prüfen das selbst noch einmal — das hier ist Anzeige, keine Absicherung.
 */
export default function MehrKacheln({ admin }: { admin: boolean }) {
  const kacheln = [
    ...UNTER_PROFIL,
    ...(darfRunclubsSehen(admin) ? [{ href: "/runclubs", label: "Runclubs" }] : []),
    ...(admin ? [{ href: "/admin", label: "Admin" }] : []),
  ];
  return (
    <nav aria-label="Weitere Seiten">
      <ul className="grid grid-cols-3 gap-2 sm:grid-cols-6">
        {kacheln.map((k) => (
          <li key={k.href}>
            <Link
              href={k.href}
              className="flex h-full min-h-[4.75rem] flex-col items-center justify-center gap-1.5 rounded-2xl border border-surface-border bg-surface px-1.5 py-3 text-center text-[12.5px] font-medium leading-tight text-ink transition-transform duration-150 ease-out hover:bg-surface-2 active:scale-[0.97]"
            >
              <NavSymbol href={k.href} className="h-[22px] w-[22px] text-muted" />
              {k.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
