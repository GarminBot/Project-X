import Knopf from "@/components/Knopf";
import Markdown from "@/components/Markdown";
import { inhalt } from "@/lib/inhalte";

/**
 * Die persoenliche Einrichtung: wer nicht allein einrichten will, fragt ein
 * Gespraech an (Wunsch des Inhabers, 18.10.2026). Die Anfrage ist eine Mail an
 * die Kontaktadresse (content/kontakt.md) mit festem Betreff — kein Formular,
 * kein Skript, kein Dienst eines Dritten.
 */
export function einrichtungAdresse(): string {
  const mail = inhalt("kontakt.md").kopf.mail?.trim();
  const betreff = inhalt("start/einrichtung.md").kopf.betreff?.trim();
  if (!mail || !betreff) throw new Error("Persönliche Einrichtung: Mail (content/kontakt.md) oder Betreff (content/start/einrichtung.md) fehlt.");
  return `mailto:${mail}?subject=${encodeURIComponent(betreff)}`;
}

export default function Einrichtung({ className = "", zeile = false }: { className?: string; zeile?: boolean }) {
  const { kopf, text } = inhalt("start/einrichtung.md");
  // Auf der Startseite EINE Zeile mit Knopf (01.12.2026), die Langfassung steht auf /ueber.
  if (zeile) {
    return (
      <div id="einrichtung" className={`hebe flex flex-wrap items-center gap-x-6 gap-y-3 border-t border-linie pt-5 ${className}`}>
        <p className="min-w-0 flex-[1_1_22rem] text-[15px] leading-[1.5] text-grau">
          <strong className="font-bold text-tinte">{kopf.titel}</strong> {kopf.kurz}
        </p>
        <Knopf href={einrichtungAdresse()} art="leise">
          {kopf.knopf || "Gespräch anfragen"}
        </Knopf>
      </div>
    );
  }
  return (
    <div className={`hebe grid gap-6 rounded-[16px] border border-linie bg-papier p-6 sm:p-8 md:grid-cols-[minmax(0,1fr)_auto] md:items-center md:gap-10 ${className}`}>
      <div>
        <h3 className="text-[24px] font-extrabold leading-[1.1] tracking-[-0.02em] text-tinte sm:text-[28px]">{kopf.titel}</h3>
        <div className="mt-3 max-w-[62ch] [&_p]:text-[16px]">
          <Markdown text={text} />
        </div>
      </div>
      <Knopf href={einrichtungAdresse()} art="leise">
        {kopf.knopf || "Gespräch anfragen"}
      </Knopf>
    </div>
  );
}
