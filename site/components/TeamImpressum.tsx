import Link from "next/link";
import TeamFoto from "./TeamFoto";
import { inhalt } from "@/lib/inhalte";
import { abschnitte } from "@/lib/kopf";
import { teamAus } from "@/lib/team";
import { teamFotoDa } from "@/lib/teamFoto";

/**
 * Die Menschen hinter Sniixx im Impressum, unter dem Titel und vor dem
 * Rechtstext (Wunsch des Inhabers, 18.10.2026: „unsere bilder … so wie auch
 * im impressum"). Foto, Name und Rolle aus content/team.md; beim Inhaber
 * zuerst die Rolle laut Impressum (Feld `rechtlich`), damit niemand den
 * Mitgründer für den Vertragspartner hält — das bleibt Sniixx Intelligence,
 * so steht es im Text darunter.
 *
 * Der Rechtstext selbst ist die Datei der App (web/content/impressum.md) und
 * bleibt unberührt; die Fotos stehen nur auf der Website.
 */
export default function TeamImpressum() {
  const mitglieder = teamAus(abschnitte(inhalt("team.md").text).teile, teamFotoDa);
  if (mitglieder.length === 0) return null;
  return (
    <section aria-label="Die Menschen hinter Sniixx" className="mt-8 max-w-[62ch]">
      <ul className="grid gap-3 sm:grid-cols-2">
        {mitglieder.map((m) => (
          <li key={m.name} className="flex items-center gap-4 rounded-[16px] border border-linie bg-papier p-4">
            {m.foto ? (
              <TeamFoto name={m.foto} variante="quadrat" sizes="72px" alt={`${m.name}, ${m.rechtlich ?? m.rolle}`} laden="eager" className="h-[72px] w-[72px] shrink-0 rounded-full" />
            ) : (
              <div aria-hidden className="flex h-[72px] w-[72px] shrink-0 items-center justify-center rounded-full bg-toenung text-[24px] font-extrabold text-tinte">
                {m.initialen}
              </div>
            )}
            <div>
              <p className="text-[17px] font-extrabold leading-[1.2] text-tinte">{m.name}</p>
              <p className="mt-0.5 text-[14px] text-grau">{[m.rechtlich, m.rolle].filter(Boolean).join(", ")}</p>
            </div>
          </li>
        ))}
      </ul>
      <p className="mt-3 text-[14px] text-grau">
        Mehr zu den beiden unter{" "}
        <Link href="/ueber" className="link text-akzent">
          Über uns
        </Link>
        .
      </p>
    </section>
  );
}
