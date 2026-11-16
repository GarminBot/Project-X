// Der Satz über einer Seite, die ohne Coach den Stand bis zum Ende des Syncs
// zeigt (lib/sichtgrenze.ts). Ohne Grenze zeigt er nichts.

import Link from "next/link";
import { Hinweis } from "@/components/dashboard/Bausteine";
import { sichtSatz, type Sicht } from "@/lib/sichtgrenze";

export function SichtHinweis({ sicht }: { sicht: Sicht }) {
  const satz = sichtSatz(sicht);
  if (!satz) return null;
  return (
    <Hinweis art="info">
      {satz}{" "}
      <Link href="/abo" className="text-ink underline decoration-dotted underline-offset-4">
        Zum Abo
      </Link>
    </Hinweis>
  );
}
