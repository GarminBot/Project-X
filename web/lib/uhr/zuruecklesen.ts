// Steht bei Garmin, was wir geschickt haben? (R-135, 24.12.2026)
//
// Bis dahin galt ein Training als "auf der Uhr", sobald Garmin es angenommen
// hatte. Angenommen heisst nicht gleich gespeichert: ein Athlet las auf der Uhr
// andere Werte als im Plan, und der Coach bestaetigte sie trotzdem. Jetzt wird
// das Training nach dem Senden gelesen und mit der Nutzlast verglichen: Zahl der
// Schritte, Dauer und Strecke, dann Schritt fuer Schritt Laenge und Zielbereich.
//
// ── DREI ANTWORTEN, NICHT ZWEI ─────────────────────────────────────────────
// `stimmt: null` heisst "nicht verstanden". Dann wird nichts bestaetigt, aber
// auch keine Abweichung behauptet: Garmin darf die Form seiner Antwort aendern,
// ohne dass der Coach jedem Athleten einen Fehler meldet.
//
// Gelesen wird die Form der Training API (lib/uhr/garminTraining.ts). Der alte
// Weg mit Passwort kennt kein Zuruecklesen, er faellt im Januar 2027 weg.
//
// REINE FUNKTIONEN: kein Netz, keine Datenbank.

type Ziel = { art: "puls" | "watt" | "tempo"; von: number; bis: number };
type Schritt = { mal: number; art: "zeit" | "strecke" | "wdh" | "offen"; wert: number; ziel: Ziel | null };

export type Abgleich = { stimmt: true } | { stimmt: false; unterschiede: string[] } | { stimmt: null };

type Obj = Record<string, unknown>;
const istObj = (v: unknown): v is Obj => Boolean(v) && typeof v === "object" && !Array.isArray(v);
const zahl = (v: unknown): number | null => (v != null && v !== "" && Number.isFinite(Number(v)) ? Number(v) : null);

const LAENGE: Record<string, Schritt["art"]> = {
  TIME: "zeit",
  FIXED_REST: "zeit",
  // Die Abgangszeit beim Schwimmen (lib/uhr/garminTraining.ts mitAbgang).
  FIXED_REPETITION: "zeit",
  DISTANCE: "strecke",
  REPS: "wdh",
  OPEN: "offen",
};
const ZIEL: Record<string, Ziel["art"]> = { HEART_RATE: "puls", POWER: "watt", PACE: "tempo", SPEED: "tempo", PACE_ZONE: "tempo" };

function zielAus(s: Obj): Ziel | null {
  // Im Becken steht das Tempo als zweites Ziel, das erste bleibt dort leer.
  for (const vor of ["target", "secondaryTarget"]) {
    const art = ZIEL[String(s[`${vor}Type`] ?? "")];
    const u = zahl(s[`${vor}ValueLow`]);
    if (!art || u == null) continue;
    const o = zahl(s[`${vor}ValueHigh`]) ?? u;
    return { art, von: Math.min(u, o), bis: Math.max(u, o) };
  }
  return null;
}

/** Die Schritte einer Nutzlast oder Antwort, Bloecke aufgeloest. null: die Form ist nicht die bekannte. */
function schritteAus(training: unknown): Schritt[] | null {
  if (!istObj(training) || !Array.isArray(training.segments)) return null;
  const out: Schritt[] = [];
  const lies = (liste: unknown, mal: number): boolean => {
    if (!Array.isArray(liste)) return false;
    return liste.every((s) => {
      if (!istObj(s)) return false;
      if (Array.isArray(s.steps)) {
        const runden = zahl(s.repeatValue);
        return runden != null && lies(s.steps, mal * runden);
      }
      const art = LAENGE[String(s.durationType ?? "")];
      const wert = zahl(s.durationValue);
      if (!art || (art !== "offen" && wert == null)) return false;
      out.push({ mal, art, wert: art === "offen" ? 0 : wert!, ziel: zielAus(s) });
      return true;
    });
  };
  return training.segments.every((t) => istObj(t) && lies(t.steps, 1)) ? out : null;
}

const summe = (liste: readonly Schritt[], art: Schritt["art"]) => liste.reduce((n, s) => n + (s.art === art ? s.mal * s.wert : 0), 0);
/** Garmin rundet; ein Prozent (mindestens die feste Grenze) ist dieselbe Einheit. */
const gleich = (a: number, b: number, fest: number, anteil = 0.01) => Math.abs(a - b) <= Math.max(fest, Math.abs(b) * anteil);

const minuten = (s: number) => {
  const [m, sek] = [Math.floor(Math.round(s) / 60), Math.round(s) % 60];
  return `${m}:${String(sek).padStart(2, "0")} Min`;
};
const strecke = (m: number) => (m >= 1000 ? `${Math.round(m / 10) / 100} km` : `${Math.round(m)} m`);
const laenge = (s: Schritt) => (s.art === "zeit" ? minuten(s.wert) : s.art === "strecke" ? strecke(s.wert) : s.art === "wdh" ? `${s.wert} Wdh.` : "bis zum Tastendruck");
/** Tempo steht bei Garmin in m/s, gelesen wird es in min/km. */
const pace = (mps: number) => {
  const s = Math.round(1000 / mps);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};
const zielText = (z: Ziel | null) =>
  z == null ? "ohne Ziel" : z.art === "tempo" ? `${pace(z.bis)}–${pace(z.von)}/km` : `${Math.round(z.von)}–${Math.round(z.bis)} ${z.art === "puls" ? "Puls" : "Watt"}`;

const gleichesZiel = (a: Ziel | null, b: Ziel | null) =>
  a == null || b == null ? a === b : a.art === b.art && gleich(a.von, b.von, 0, 0.02) && gleich(a.bis, b.bis, 0, 0.02);

/** So viele Unterschiede stehen in einer Meldung: genug, um zu sehen, was nicht stimmt. */
const HOECHSTENS = 3;

/** Vergleicht, was Garmin gespeichert hat, mit dem, was wir geschickt haben. */
export function vergleicheUhr(gesendet: unknown, gelesen: unknown): Abgleich {
  const [soll, ist] = [schritteAus(gesendet), schritteAus(gelesen)];
  if (!soll || !ist || soll.length === 0) return { stimmt: null };
  const u: string[] = [];
  if (soll.length !== ist.length) u.push(`${ist.length} statt ${soll.length} Schritte`);
  const [zSoll, zIst] = [summe(soll, "zeit"), summe(ist, "zeit")];
  if (!gleich(zIst, zSoll, 5)) u.push(`${minuten(zIst)} statt ${minuten(zSoll)}`);
  const [mSoll, mIst] = [summe(soll, "strecke"), summe(ist, "strecke")];
  if (!gleich(mIst, mSoll, 10)) u.push(`${strecke(mIst)} statt ${strecke(mSoll)}`);
  if (soll.length === ist.length) {
    for (const [i, s] of soll.entries()) {
      const j = ist[i];
      const nr = `Schritt ${i + 1}`;
      if (s.mal !== j.mal) u.push(`${nr}: ${j.mal}× statt ${s.mal}×`);
      if (s.art !== j.art || !gleich(j.wert, s.wert, s.art === "wdh" ? 0 : 1)) u.push(`${nr}: ${laenge(j)} statt ${laenge(s)}`);
      if (!gleichesZiel(j.ziel, s.ziel)) u.push(`${nr}: ${zielText(j.ziel)} statt ${zielText(s.ziel)}`);
    }
  }
  return u.length > 0 ? { stimmt: false, unterschiede: u.slice(0, HOECHSTENS) } : { stimmt: true };
}

// ── Was die Zeile darueber weiss ───────────────────────────────────────────
//
// Die Abweichung steht in planned_workouts.watch_push_error, neben dem Status "pushed": das Training
// liegt dort, nur nicht so, wie es soll. Der Vorsatz trennt sie von einem gescheiterten Entfernen, das
// dasselbe Feld nutzt.

const VORSATZ = "Garmin zeigt andere Werte: ";
export const abweichungsText = (unterschiede: readonly string[]): string => `${VORSATZ}${unterschiede.join("; ")}`;

type UhrZustand = { watchStatus?: string | null; watchPushError?: string | null };

/** Was auf der Uhr anders steht als im Plan. null: nichts bekannt. */
export function uhrAbweichung(w: UhrZustand): string | null {
  return w.watchStatus === "pushed" && w.watchPushError?.startsWith(VORSATZ) ? w.watchPushError.slice(VORSATZ.length) : null;
}

/** Der Uhr-Status in wenigen Worten (Startseite). null: nichts zu sagen. */
export function uhrMarke(w: UhrZustand): string | null {
  if (uhrAbweichung(w)) return "Andere Werte auf der Uhr";
  if (w.watchStatus === "pushed") return "Liegt auf der Uhr";
  if (w.watchStatus === "pending_approval") return "Bereit für die Uhr";
  return w.watchStatus === "push_failed" ? "Uhr-Push fehlgeschlagen" : null;
}
