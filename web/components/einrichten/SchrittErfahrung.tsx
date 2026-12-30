"use client";

// Schritt 4 — Erfahrung, daraus das Level.
//
// Nicht nach dem Level fragen, sondern nach Fakten — und daraus RECHNEN
// (lib/levelRule.ts, dieselbe Regel, die auch der Coach bekommt). Das war im
// Chat der sichtbarste Fehler: zehn Jahre Fussball und 20 km locker, und
// trotzdem "Einsteiger", weil das Modell die Regel nicht angewendet hat. Hier
// rechnet sie Code, der Athlet bestaetigt oder korrigiert.
//
// Elite gibt es nur ueber das Haekchen zur Laktatsteuerung — nie automatisch.

import { useEffect, useState } from "react";
import { patchProfil } from "@/lib/actions";
import { leseErfahrungsStand, speichereAufnahme, speichereGeraet } from "@/lib/einrichtenActions";
import { GROESSEN, minutenAusStunden, umgeschaltet } from "@/lib/aufnahmeFormular";
import { LEVEL_NAME } from "@/lib/einrichtenWeiter";
import { schlageLevelVor, type LevelEingaben } from "@/lib/levelRule";
import { EINHEITEN_PRO_WOCHE, ERFAHRUNG_JAHRE, PAUSE_OPTIONEN, levelSatz } from "@/lib/einrichten";
import type { Level } from "@/lib/framework";
import Navigation from "./Navigation";
import { KNOPF_LEISE, KNOPF_PRIMAER } from "./Navigation";
import { FELD, Kacheln, Pillen, Quittung, useAktion, useFeld, Vorbelegung } from "./Bausteine";

type Historie = { longestKm?: number | null; einheitenProWoche?: number | null; wochenStunden?: number | null };

function naechsteOption<T extends { id: string }>(optionen: readonly T[], wert: number | null | undefined, lies: (o: T) => number): string | null {
  if (wert == null || optionen.length === 0) return null;
  let beste = optionen[0];
  let abstand = Infinity;
  for (const o of optionen) {
    const d = Math.abs(lies(o) - wert);
    if (d < abstand) {
      abstand = d;
      beste = o;
    }
  }
  return beste.id;
}

export default function SchrittErfahrung({
  jahre,
  level,
  historie,
  nennung,
  distanzOptionen,
  pauseWochen,
  umfang,
  geraete,
}: {
  /** trainingAgeYears, falls schon gesetzt. */
  jahre: number | null;
  /** Die Pause, die er hier schon genannt hat (Fundamentphase aus der Einrichtung) — sonst null. */
  pauseWochen: number | null;
  /** Das gespeicherte Level, falls dieser Schritt schon erledigt war — sonst null. */
  level: Level | null;
  historie: Historie;
  /** Garmin als Quelle der Historie (lib/garminNennung.ts), sonst null. */
  nennung: string | null;
  distanzOptionen: { id: string; label: string; km: number }[];
  /** Je Sportart die genannten Stunden, nur ohne Aufzeichnungen — sonst leer (lib/aufnahme.ts). */
  umfang: { id: string; name: string; stunden: string }[];
  /** Was das Geraet zeigt, nur wo die Aufzeichnungen es nicht sagen. */
  geraete: { sport: "rad" | "lauf"; name: string; werte: string[] }[];
}) {
  const umfangF = useFeld<Record<string, string>>(
    Object.fromEntries(umfang.map((u) => [u.id, u.stunden])),
    (w) => {
      const minuten = Object.fromEntries(Object.entries(w).flatMap(([id, t]) => (minutenAusStunden(t) == null ? [] : [[id, minutenAusStunden(t)!]])));
      return Object.keys(minuten).length > 0 ? speichereAufnahme({ umfangMinuten: minuten }) : Promise.resolve({ ok: true });
    },
    { gleich: (a, b) => JSON.stringify(a) === JSON.stringify(b) },
  );
  const [zeigt, setZeigt] = useState<Record<string, string[]>>(Object.fromEntries(geraete.map((g) => [g.sport, g.werte])));
  const geraetQ = useAktion();
  const [jahreId, setJahreId] = useState<string | null>(naechsteOption(ERFAHRUNG_JAHRE, jahre, (o) => o.jahre));
  const [distanzId, setDistanzId] = useState<string | null>(naechsteOption(distanzOptionen, historie.longestKm, (o) => o.km));
  const [einheitenId, setEinheitenId] = useState<string | null>(
    naechsteOption(EINHEITEN_PRO_WOCHE, historie.einheitenProWoche, (o) => o.wert),
  );
  const [pauseId, setPauseId] = useState<string | null>(
    pauseWochen == null ? (level != null ? "0" : null) : naechsteOption(PAUSE_OPTIONEN, pauseWochen, (o) => o.wochen),
  );
  const [laktat, setLaktat] = useState(level === "elite");
  const [selbst, setSelbst] = useState<Level | null>(null);
  const [anders, setAnders] = useState(false);
  const [bestaetigt, setBestaetigt] = useState<Level | null>(level);
  // Das gespeicherte Level, solange niemand die Fragen neu beantwortet — es
  // traegt "Weiter" und den Kasten unten (Browser-Pruefung 01.12.2026).
  const [gespeichertesLevel, setGespeichertesLevel] = useState<Level | null>(level);
  const q = useAktion();

  // Kam die Seite ohne Level (der Browser stellt sie nach "Zurück" aus seinem
  // Verlauf wieder her, mit den Angaben vom ersten Besuch), fragt sie einmal
  // nach. Vorbelegt wird nur, was gespeichert ist; nichts wird geraten.
  useEffect(() => {
    if (level != null) return;
    let aktiv = true;
    leseErfahrungsStand()
      .then((s) => {
        if (!aktiv || !s.level) return;
        setGespeichertesLevel(s.level);
        setBestaetigt((b) => b ?? s.level);
        setJahreId((j) => j ?? naechsteOption(ERFAHRUNG_JAHRE, s.jahre, (o) => o.jahre));
        setPauseId((p) => p ?? (s.pauseWochen == null ? "0" : naechsteOption(PAUSE_OPTIONEN, s.pauseWochen, (o) => o.wochen)));
      })
      .catch(() => {});
    return () => {
      aktiv = false;
    };
  }, [level]);

  const eingaben: LevelEingaben = {
    jahre: ERFAHRUNG_JAHRE.find((o) => o.id === jahreId)?.jahre ?? null,
    longestKm: distanzOptionen.find((o) => o.id === distanzId)?.km ?? historie.longestKm ?? null,
    einheitenProWoche: EINHEITEN_PRO_WOCHE.find((o) => o.id === einheitenId)?.wert ?? historie.einheitenProWoche ?? null,
    wochenStunden: historie.wochenStunden ?? null,
    laktatGesteuert: laktat,
    selbstEingestuft: selbst,
    pauseWochen: PAUSE_OPTIONEN.find((o) => o.id === pauseId)?.wochen ?? null,
  };
  // Die Pause zaehlt nur bei Trainingsjahren: ein Neuling hat keinen Wiedereinstieg.
  const fragePause = eingaben.jahre != null && eingaben.jahre >= 1;
  const vorschlag = schlageLevelVor(eingaben);
  const satz = levelSatz(vorschlag.level, eingaben);
  const genug =
    jahreId != null && (einheitenId != null || distanzId != null || historie.einheitenProWoche != null) && (!fragePause || pauseId != null);

  // Jede Aenderung an den Eingaben hebt eine Bestaetigung auf — sonst stuende
  // ein Level, das zu anderen Angaben gehoert.
  const aendere = (setzer: () => void) => {
    setzer();
    setBestaetigt(null);
    setGespeichertesLevel(null);
  };

  function bestaetige() {
    const l = vorschlag.level;
    const j = eingaben.jahre;
    q.fuehreAus(
      async () => {
        const r1 = await patchProfil("level", l);
        if (!r1.ok) return r1;
        if (j != null) {
          const r2 = await patchProfil("trainingAgeYears", String(j));
          if (!r2.ok) return r2;
        }
        // Ab 12 Wochen Pause beginnt die Fundamentphase (Wiedereinstieg); "Nein" nimmt
        // nur zurueck, was diese Frage selbst gesetzt hat (lib/actions.ts).
        const r3 = await patchProfil("wiedereinstiegPauseWochen", String(fragePause ? (eingaben.pauseWochen ?? 0) : 0));
        if (!r3.ok) return r3;
        return { ok: true };
      },
      (ok) => {
        if (ok) setBestaetigt(l);
      },
    );
  }

  const hatHistorie = historie.longestKm != null || historie.einheitenProWoche != null;

  return (
    <div className="space-y-6">
      {hatHistorie ? (
        <Vorbelegung nennung={nennung}>
          der letzten 8 Wochen{historie.einheitenProWoche != null ? ` rund ${historie.einheitenProWoche} Einheiten pro Woche` : ""}
          {historie.longestKm != null ? `, längste Einheit ${historie.longestKm} km` : ""}. Die Vorauswahl unten stammt daraus — prüf
          sie kurz.
        </Vorbelegung>
      ) : null}

      <Kacheln
        label="Seit wann trainierst du regelmässig? Fussball oder eine andere Sportart zählen voll mit."
        spalten={3}
        optionen={ERFAHRUNG_JAHRE.map((o) => ({ id: o.id, name: o.label }))}
        wert={jahreId}
        onWahl={(id) => aendere(() => setJahreId(id))}
      />

      {distanzOptionen.length > 0 ? (
        <Kacheln
          label="Welche Distanz schaffst du sicher am Stück?"
          spalten={3}
          optionen={distanzOptionen.map((o) => ({ id: o.id, name: o.label }))}
          wert={distanzId}
          onWahl={(id) => aendere(() => setDistanzId(id))}
        />
      ) : null}

      {fragePause ? (
        <Kacheln
          label="Steigst du gerade nach einer längeren Trainingspause wieder ein?"
          spalten={2}
          optionen={PAUSE_OPTIONEN.map((o) => ({ id: o.id, name: o.label }))}
          wert={pauseId}
          onWahl={(id) => aendere(() => setPauseId(id))}
          hinweis="Nach drei Monaten oder mehr starten wir mit einer Fundamentphase: vorsichtig aufbauen, bis du wieder sicher im Training stehst — dann gilt das normale Training."
        />
      ) : null}

      <Kacheln
        label="Wie viele Einheiten pro Woche, im Schnitt?"
        spalten={2}
        optionen={EINHEITEN_PRO_WOCHE.map((o) => ({ id: o.id, name: o.label }))}
        wert={einheitenId}
        onWahl={(id) => aendere(() => setEinheitenId(id))}
      />

      {umfang.length > 0 ? (
        <div>
          <div className="mb-1.5 flex flex-wrap items-baseline justify-between gap-x-3">
            <span className="text-[12.5px] text-muted">Wie viele Stunden pro Woche waren es in den letzten vier Wochen etwa?</span>
            <Quittung zustand={umfangF.zustand} text={umfangF.fehler} />
          </div>
          <div className="flex flex-wrap gap-3">
            {umfang.map((u) => (
              <label key={u.id} className="flex items-center gap-2 text-[13.5px] text-ink">
                {u.name}
                <input
                  value={umfangF.wert[u.id] ?? ""}
                  onChange={(e) => umfangF.setze({ ...umfangF.jetzt(), [u.id]: e.target.value })}
                  inputMode="decimal"
                  placeholder="0"
                  className={`${FELD} w-16 py-1 text-center text-[13px]`}
                />
                <span className="text-muted">h</span>
              </label>
            ))}
          </div>
          <p className="mt-2 max-w-[80ch] text-[11.5px] leading-snug text-faint">Dein Plan beginnt dort, wo du jetzt stehst. Ohne Angabe beginnt er mit wenig.</p>
        </div>
      ) : null}

      {geraete.map((g) => (
        <Pillen
          key={g.sport}
          label={`Was siehst du ${g.name} auf der Uhr oder am Computer?`}
          optionen={GROESSEN[g.sport]}
          werte={zeigt[g.sport] ?? []}
          onUmschalten={(id) => {
            const neu = umgeschaltet(zeigt[g.sport] ?? [], id);
            setZeigt({ ...zeigt, [g.sport]: neu });
            geraetQ.fuehreAus(() => speichereGeraet(g.sport, neu));
          }}
          quittung={<Quittung zustand={geraetQ.zustand} text={geraetQ.fehler} />}
        />
      ))}

      <label className="flex items-start gap-2 text-[13px] text-muted">
        <input
          type="checkbox"
          checked={laktat}
          onChange={(e) => aendere(() => setLaktat(e.target.checked))}
          className="mt-0.5"
        />
        <span>
          Ich trainiere laktatgesteuert nach einem Stufentest.
          <span className="block text-[11.5px] text-faint">Nur dann kommt die Elite-Steuerung in Frage — sie setzt eine Laktatmessung voraus.</span>
        </span>
      </label>

      {genug ? (
        <div className="rounded-2xl bg-surface border border-hairline px-4 py-4">
          <p className="text-[11px] font-medium uppercase tracking-[0.06em] text-faint">Dein Level</p>
          <p className="mt-2 max-w-[70ch] text-[14.5px] leading-snug text-ink">{satz}</p>
          {vorschlag.fehlend.length > 0 ? (
            <p className="mt-2 text-[11.5px] text-faint">Sicherer wäre die Einstufung mit: {vorschlag.fehlend.join(", ")}.</p>
          ) : null}
          <div className="mt-4 flex flex-wrap items-center gap-3">
            {bestaetigt === vorschlag.level ? (
              <span className="text-[13px] text-muted">Bestätigt.</span>
            ) : (
              <button type="button" onClick={bestaetige} className={KNOPF_PRIMAER}>
                Passt so
              </button>
            )}
            {!anders ? (
              <button type="button" onClick={() => setAnders(true)} className={KNOPF_LEISE}>
                Stimmt nicht
              </button>
            ) : null}
            <Quittung zustand={q.zustand} text={q.fehler} />
          </div>
          {anders ? (
            <div className="mt-4">
              <Kacheln
                label="Wie würdest du dich einordnen?"
                spalten={3}
                optionen={[
                  { id: "einsteiger", name: "Einsteiger" },
                  { id: "amateur", name: "Amateur" },
                  ...(laktat ? [{ id: "elite", name: "Elite" }] : []),
                ]}
                wert={selbst}
                onWahl={(id) => aendere(() => setSelbst(id as Level))}
                hinweis="Deine Einordnung gilt — die Regel passt sich an. Nur Elite braucht die Laktatsteuerung."
              />
            </div>
          ) : null}
        </div>
      ) : gespeichertesLevel ? (
        <div className="rounded-2xl bg-surface border border-hairline px-4 py-4">
          <p className="text-[11px] font-medium uppercase tracking-[0.06em] text-faint">Dein Level</p>
          <p className="mt-2 text-[14.5px] leading-snug text-ink">
            Gespeichert: {LEVEL_NAME[gespeichertesLevel]}. Willst du es neu rechnen lassen, beantworte die Fragen oben neu.
          </p>
        </div>
      ) : (
        <p className="text-[12.5px] text-faint">Beantworte die Fragen oben, dann rechnen wir dein Level.</p>
      )}

      <Navigation schritt="erfahrung" blockiert={bestaetigt ? null : "Bestätige zuerst dein Level."} />
    </div>
  );
}
