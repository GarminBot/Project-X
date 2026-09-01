/**
 * Die Tagesachse aus dem Klartext-Entwurf, auf echte Daten gesetzt.
 *
 * DER KERNGEDANKE: ein Tag hat drei Arten von Zeit, und die dritte wird sonst
 * nirgends gezeigt. Belegt (fremde Termine), geplant/gemacht (Training) — und
 * RUHIG. Die Stille ist keine Luecke im Bild, sondern ein Messwert mit einer
 * Zahl. Genau das unterscheidet die Achse von einer Terminliste.
 *
 * ZWEI GEOMETRIEN, EINE WAHRHEIT: auf dem Desktop liegt der Tag waagrecht, auf
 * dem Handy steht er senkrecht. Es ist nicht zweimal etwas anderes, sondern
 * dasselbe um 90 Grad gedreht — die Abstaende kommen in BEIDEN Richtungen aus
 * der tatsaechlichen Dauer.
 *
 * MASCHINENLESBAR: die Liste steht IMMER im DOM, auf dem Desktop nur fuer
 * Vorleser und andere Programme (sm:sr-only). Die Grafik ist aria-hidden und
 * traegt keine Auskunft, die nicht auch als Text dasteht. Wer diese Seite
 * ohne Augen liest, verliert nichts.
 */

export type AchsenBlock = {
  art: "gemacht" | "geplant" | "belegt";
  /** Dezimalstunden, z.B. 18.5 fuer 18:30 */
  von: number;
  bis: number;
  titel: string;
  detail?: string | null;
  /**
   * true, wenn die Uhrzeit NICHT feststeht (geplante Einheit hat nur einen
   * Tagesabschnitt, keine Startzeit). Solche Bloecke werden gestrichelt
   * gezeichnet und im Text als "vormittags"/"nachmittags" benannt, damit die
   * Achse keine Genauigkeit behauptet, die es nicht gibt.
   */
  unscharf?: boolean;
};

export type AchsenStille = {
  von: number;
  bis: number;
  /** kurz, fuer die Achse: "4 Std ruhig" */
  label: string;
};

export function uhrzeit(std: number): string {
  const h = Math.floor(std);
  const m = Math.round((std - h) * 60);
  if (m === 60) return `${String(h + 1).padStart(2, "0")}:00`;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

export function dauerText(minuten: number): string {
  const m = Math.round(minuten);
  if (m < 60) return `${m} Min`;
  const h = Math.floor(m / 60);
  const rest = m % 60;
  // Die Restminuten brauchen ihre Einheit: "1 Std 4" liest sich wie ein
  // abgeschnittener Satz, nicht wie eine Dauer.
  return rest === 0 ? `${h} Std` : `${h} Std ${rest} Min`;
}

const ART_WORT: Record<AchsenBlock["art"], string> = {
  gemacht: "absolviert",
  geplant: "geplant",
  belegt: "belegt",
};

function tageszeitWort(std: number): string {
  if (std < 11) return "vormittags";
  if (std < 14) return "mittags";
  if (std < 18) return "nachmittags";
  return "abends";
}

export default function TagesAchse({
  von,
  bis,
  jetzt,
  bloecke,
  stille,
  nachtBis,
}: {
  von: number;
  bis: number;
  /** Dezimalstunden. null, wenn die Uhrzeit ausserhalb des Fensters liegt. */
  jetzt: number | null;
  bloecke: AchsenBlock[];
  stille: AchsenStille[];
  /** Ende der Nacht laut Geraet, falls bekannt und im Fenster. */
  nachtBis?: number | null;
}) {
  const spanne = Math.max(1, bis - von);
  const pct = (h: number) => ((h - von) / spanne) * 100;
  const breite = (a: number, b: number) => ((b - a) / spanne) * 100;

  const sortiert = [...bloecke].sort((a, b) => a.von - b.von);

  const stunden: number[] = [];
  for (let h = Math.ceil(von); h <= Math.floor(bis); h++) stunden.push(h);

  // Ein gemeinsamer, chronologischer Strom aus Bloecken und Stille — das ist
  // die Reihenfolge, in der ein Mensch (und ein Vorleser) den Tag liest.
  type Eintrag =
    | { typ: "block"; von: number; bis: number; b: AchsenBlock }
    | { typ: "stille"; von: number; bis: number; s: AchsenStille }
    | { typ: "jetzt"; von: number; bis: number };

  const strom: Eintrag[] = [
    ...sortiert.map((b): Eintrag => ({ typ: "block", von: b.von, bis: b.bis, b })),
    ...stille.map((s): Eintrag => ({ typ: "stille", von: s.von, bis: s.bis, s })),
    ...(jetzt != null ? [{ typ: "jetzt", von: jetzt, bis: jetzt } as Eintrag] : []),
  ].sort((a, b) => a.von - b.von || (a.typ === "jetzt" ? -1 : 1));

  return (
    <section aria-labelledby="tagesachse-titel" className="rise rise-2">
      <div className="mb-2.5 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 id="tagesachse-titel" className="text-[11px] font-medium uppercase tracking-[0.11em] text-faint">
          Dein Tag, {uhrzeit(von)} bis {uhrzeit(bis)}
        </h2>
        <p className="text-[11px] text-faint">Belegt, ruhig und geplant: drei Arten von Zeit</p>
      </div>

      {/* ── DER TAG ALS TEXT ────────────────────────────────────────────────
          Auf dem Handy die eigentliche Darstellung, auf dem Desktop dieselben
          Fakten fuer Vorleser und andere Programme. */}
      <div className="sm:sr-only">
        {strom.length === 0 ? (
          <p className="text-sm text-muted">
            Für heute ist nichts eingetragen, weder ein Training noch ein Termin.
          </p>
        ) : (
          <ol className="relative flex h-[22rem] flex-col sm:h-auto">
            <li aria-hidden="true" className="pointer-events-none absolute bottom-1 left-[4.25rem] top-1 w-px bg-hairline" />
            {strom.map((e, i) => {
              const anteil = Math.max(0.05, e.bis - e.von);

              if (e.typ === "jetzt") {
                return (
                  <li key={`jetzt-${i}`} className="relative flex shrink-0 items-center gap-4 py-1">
                    <span className="tnum w-16 shrink-0 text-right font-mono text-[11px] font-medium leading-tight text-ink">
                      jetzt
                      <br />
                      {uhrzeit(e.von)}
                    </span>
                    <span aria-hidden="true" className="absolute left-[3.9rem] h-[7px] w-[7px] rounded-full bg-ink" />
                    <span className="text-sm text-muted">Hier stehst du gerade.</span>
                  </li>
                );
              }

              if (e.typ === "stille") {
                return (
                  <li
                    key={`ruhig-${i}`}
                    style={{ flexGrow: anteil }}
                    className="relative flex min-h-[2.75rem] shrink items-center gap-4"
                  >
                    <span className="w-16 shrink-0" />
                    <span className="tnum font-mono text-[11px] uppercase tracking-[0.06em] text-faint">{e.s.label}</span>
                  </li>
                );
              }

              const b = e.b;
              return (
                <li key={`b-${i}`} className="relative flex shrink-0 items-start gap-4 py-1">
                  <span className="tnum w-16 shrink-0 pt-0.5 text-right font-mono text-[11px] text-faint">
                    {b.unscharf ? tageszeitWort(b.von) : uhrzeit(b.von)}
                  </span>
                  <span
                    aria-hidden="true"
                    className={[
                      "absolute left-[4.25rem] mt-[0.55rem] h-px w-2 -translate-x-px",
                      b.art === "belegt" ? "bg-tick" : "bg-brand",
                    ].join(" ")}
                  />
                  <span className="min-w-0">
                    <span className="block text-sm font-medium text-ink">{b.titel}</span>
                    <span className="block text-xs text-muted">
                      {ART_WORT[b.art]}
                      {b.bis > b.von ? `, ${dauerText((b.bis - b.von) * 60)}` : ""}
                      {b.detail ? ` — ${b.detail}` : ""}
                    </span>
                  </span>
                </li>
              );
            })}
          </ol>
        )}
      </div>

      {/* ── DER TAG ALS ACHSE ───────────────────────────────────────────────
          Erst ab sm, und ausdruecklich ohne eigene Auskunft: alles hier steht
          oben schon als Text. */}
      <div aria-hidden="true" className="hidden sm:block">
        <div className="relative h-[9.5rem]">
          {stunden.map((h) => (
            <span key={`g${h}`} style={{ left: `${pct(h)}%` }} className="absolute top-[3.4rem] h-[3.6rem] w-px bg-hairline" />
          ))}

          {nachtBis != null && nachtBis > von && (
            <span className="absolute left-0 top-[2.4rem] whitespace-nowrap text-[11px] text-faint">
              Nacht bis {uhrzeit(nachtBis)}
            </span>
          )}

          {/* Die Beschriftung faellt weg, wenn die Strecke zu schmal ist. Ein
              Wort, das ueber seinen eigenen Balken hinausragt, ueberschreibt
              den naechsten — und die Zahl steht ohnehin oben im Text. */}
          {stille.map((s, i) => {
            const w = breite(s.von, s.bis);
            return (
              <span
                key={`s${i}`}
                style={{ left: `${pct(s.von)}%`, width: `${w}%` }}
                className="absolute top-[5.35rem] flex h-[1.5rem] items-center gap-2 overflow-hidden border-x border-tick text-[11px] text-faint"
              >
                <span className="h-px flex-1 bg-tick" />
                {w >= 14 && <span className="tnum shrink-0 whitespace-nowrap font-mono">{s.label}</span>}
                <span className="h-px flex-1 bg-tick" />
              </span>
            );
          })}

          {/* Der Titel steht IM Block, nicht darueber. Nebeneinander liegende
              Bloecke hatten sonst ihre Beschriftungen uebereinander gestapelt:
              "Morgenlauf Uetliberg", "Longrun" und "Team-Workshop" lagen im
              selben Zentimeter und waren zusammen unlesbar. */}
          {/* ZWEI SPUREN. Fremde Zeit oben, Training unten — sonst lagen ein
              Termin und die geplante Einheit, die hineinragt, uebereinander,
              und beide waren unlesbar. Die Ueberschneidung IST die Aussage:
              sie muss sichtbar bleiben, nicht sich selbst verdecken. */}
          {sortiert.map((b, i) => {
            const w = Math.max(0.8, breite(b.von, b.bis));
            const belegt = b.art === "belegt";
            return (
              <span
                key={`b${i}`}
                style={{ left: `${pct(b.von)}%`, width: `${w}%` }}
                className={[
                  "absolute flex items-center overflow-hidden whitespace-nowrap rounded-[3px] px-1.5 text-[11px] font-medium",
                  belegt
                    ? "top-[3.55rem] h-[1.35rem] border border-hairline bg-[repeating-linear-gradient(45deg,var(--rule)_0_1px,transparent_1px_5px)] text-muted"
                    : b.art === "gemacht"
                      ? "top-[5.35rem] h-[1.5rem] bg-brand text-[color:var(--brand-foreground)]"
                      : "top-[5.35rem] h-[1.5rem] border border-dashed border-brand text-brand",
                ].join(" ")}
              >
                {w >= 6 ? b.titel : ""}
              </span>
            );
          })}

          {jetzt != null && (
            <>
              <span style={{ left: `${pct(jetzt)}%` }} className="absolute top-[1.85rem] h-[5.4rem] w-[1.5px] bg-ink" />
              <span style={{ left: `${pct(jetzt)}%` }} className="absolute top-[1.85rem] -ml-[3px] h-[7px] w-[7px] rounded-full bg-ink" />
              <span
                style={{ left: `${pct(jetzt)}%` }}
                className="tnum absolute top-[0.75rem] -translate-x-full whitespace-nowrap pr-2 font-mono text-[11px] text-ink"
              >
                jetzt {uhrzeit(jetzt)}
              </span>
            </>
          )}

          <div className="absolute left-0 right-0 top-[7.1rem] border-t border-rule">
            {stunden.map((h) => (
              <span key={`t${h}`}>
                <span
                  style={{ left: `${pct(h)}%` }}
                  className={`absolute top-0 w-px ${h % 2 === 0 ? "h-[5px] bg-tick" : "h-[3px] bg-hairline"}`}
                />
                {h % 2 === 0 && (
                  <span
                    style={{ left: `${pct(h)}%` }}
                    className="tnum absolute top-[8px] -translate-x-1/2 font-mono text-[10px] text-faint"
                  >
                    {uhrzeit(h)}
                  </span>
                )}
              </span>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
