/**
 * Zeigt, was gesetzt ist — nie, was drinsteht.
 *
 * Server-Komponente ohne Zustand: die Befunde kommen fertig geprueft aus
 * lib/umgebung.ts, hier wird nur gerendert. Werte erreichen diese Datei per
 * Konstruktion gar nicht.
 */

import type { Befund, Querbezug } from "@/lib/umgebung";

const STUFEN_TEXT: Record<string, string> = {
  pflicht: "Pflicht",
  kanal: "Kanal",
  feinjustierung: "Feinjustierung",
};

function Zeile({ b }: { b: Befund }) {
  const schlimm = b.urteil === "fehlt" && b.stufe === "pflicht";
  const zeichen = b.urteil === "ok" ? "✓" : b.urteil === "form" ? "⚠" : schlimm ? "✕" : "–";
  const farbe =
    b.urteil === "ok"
      ? "text-emerald-700 dark:text-emerald-400"
      : b.urteil === "form" || schlimm
        ? "text-rose-600 dark:text-rose-400"
        : "text-faint";

  return (
    <div className="flex gap-3 border-b border-hairline py-2 last:border-b-0">
      <span className={`w-4 shrink-0 text-[13px] ${farbe}`} aria-hidden="true">
        {zeichen}
      </span>
      <div className="min-w-0 flex-1">
        <p className="font-[family-name:var(--font-mono)] text-[12.5px] text-ink [overflow-wrap:anywhere]">
          {b.name}
          <span className="ml-2 font-[family-name:inherit] text-[11px] text-faint">{STUFEN_TEXT[b.stufe]}</span>
        </p>
        {b.urteil === "form" && (
          <p className="mt-0.5 text-[12px] text-rose-500">Form stimmt nicht: {b.formfehler}</p>
        )}
        {b.urteil !== "ok" && <p className="mt-0.5 text-[12px] text-muted">{b.folge}</p>}
      </div>
    </div>
  );
}

export default function UmgebungPanel({
  befunde,
  quer,
  nurProbleme,
}: {
  befunde: Befund[];
  quer: Querbezug[];
  /** Alles Gruene ausblenden — die Vorgabe, weil nur Abweichungen zaehlen. */
  nurProbleme: boolean;
}) {
  const probleme = befunde.filter((b) => b.urteil !== "ok");
  // "Handlungsbedarf" ist enger als "nicht ok": ein Anbieter, den niemand
  // eingerichtet hat, ist eine Entscheidung, kein Fehler. Wuerde er hier
  // stehen, verschwaenden die zwei echten Luecken in zwoelf Zeilen Rauschen —
  // genau das macht eine Pruefung wertlos.
  const handlung = probleme.filter((b) => b.urteil === "form" || b.stufe === "pflicht");
  const gezeigt = nurProbleme ? handlung : befunde;
  const gruppen = [...new Set(gezeigt.map((b) => b.gruppe))];

  const pflichtLuecken = probleme.filter((b) => b.stufe === "pflicht" && b.urteil === "fehlt").length;
  const formfehler = probleme.filter((b) => b.urteil === "form").length;
  const kanaeleAus = probleme.filter((b) => b.stufe === "kanal" && b.urteil === "fehlt").length;
  const querProbleme = quer.filter((q) => !q.ok);

  return (
    <div className="space-y-4 text-[13.5px]">
      {/* Querbezüge zuerst: sie sind das, was eine blosse Liste nicht sieht. */}
      {quer.map((q) => (
        <p
          key={q.titel}
          className={`border-l-2 pl-3 text-[12.5px] text-ink ${q.ok ? "border-emerald-500" : "border-rose-500"}`}
        >
          <span className="font-medium">
            {q.ok ? "✓" : "⚠️"} {q.titel}
          </span>
          <br />
          {q.text}
        </p>
      ))}

      {/* Bilanz in einem Satz. */}
      <p className="text-[12.5px] text-muted">
        {pflichtLuecken === 0 && formfehler === 0 && querProbleme.length === 0 ? (
          <>Alles Nötige ist gesetzt und hat die erwartete Form. </>
        ) : (
          <>
            {pflichtLuecken > 0 && (
              <span className="text-rose-500">
                {pflichtLuecken} Pflichtwert{pflichtLuecken === 1 ? "" : "e"} fehl
                {pflichtLuecken === 1 ? "t" : "en"}.{" "}
              </span>
            )}
            {formfehler > 0 && (
              <span className="text-rose-500">
                {formfehler} Wert{formfehler === 1 ? "" : "e"} {formfehler === 1 ? "hat" : "haben"} nicht die
                erwartete Form.{" "}
              </span>
            )}
          </>
        )}
        {kanaeleAus > 0 && (
          <>
            {kanaeleAus === 1 ? "Ein Anbieter oder Kanal ist" : `${kanaeleAus} Anbieter oder Kanäle sind`} nicht
            eingerichtet — das kann gewollt sein.
          </>
        )}
      </p>

      {gezeigt.length === 0 ? (
        <p className="text-[12.5px] text-muted">Nichts zu tun.</p>
      ) : (
        gruppen.map((g) => (
          <div key={g}>
            <p className="mb-1 text-[11px] uppercase tracking-[0.06em] text-faint">{g}</p>
            {gezeigt
              .filter((b) => b.gruppe === g)
              .map((b) => (
                <Zeile key={b.name} b={b} />
              ))}
          </div>
        ))
      )}

      <p className="text-[11.5px] text-muted">
        Gelesen im laufenden Prozess — von aussen sind diese Werte nicht einsehbar, und im Vercel-Dashboard sieht man
        zwar die Namen, aber nicht, ob der Inhalt zu dem passt, was der Code erwartet.{" "}
        <span className="text-ink">Werte werden hier nie angezeigt</span>, auch nicht gekürzt: was einmal auf einer
        Seite stand, steht danach im Browserverlauf und im Bildschirmfoto.
      </p>
    </div>
  );
}
