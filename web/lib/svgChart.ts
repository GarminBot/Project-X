/**
 * Reine Rechenhelfer fuer die handgezeichneten SVG-Diagramme der Analyse-
 * Seite. Keine Abhaengigkeiten, kein DOM — damit sie in Tests ohne Browser
 * laufen und in Server- wie Client-Komponenten dasselbe ergeben.
 *
 * Die Diagramme selbst (components/analytics/klartext/*) sprechen die Sprache
 * des Trainingsbogens: Linien und Balken in den Tokens der Seite, Zahlen
 * nur an den Enden, eine Zeile Erklaerung unter dem Bild statt einer
 * schwebenden Karte.
 */

export type Punkt = { x: number; y: number };

/** Wie ein Wert gelesen wird — auf Achsen, in Detailzeilen, in Tabellen. */
export type Format = "zahl" | "eine" | "pace" | "stunden" | "prozent" | "dauer";

export function formatWert(v: number | null | undefined, f: Format = "zahl"): string {
  if (v == null || !Number.isFinite(v)) return "—";
  switch (f) {
    case "pace": {
      const min = Math.floor(v);
      let sek = Math.round((v - min) * 60);
      let m = min;
      if (sek === 60) {
        sek = 0;
        m += 1;
      }
      return `${m}:${String(sek).padStart(2, "0")}`;
    }
    case "dauer": {
      // Sekunden als "1:23:45" bzw. "23:45" — Wettkampfprognosen, Bestzeiten.
      // Dieselbe Schreibweise wie formatDauer in lib/garminMetrics.ts, das
      // seit dem 15.09.2026 hierher delegiert: eine Implementierung.
      const s = Math.max(0, Math.round(v));
      const h = Math.floor(s / 3600);
      const m = Math.floor((s % 3600) / 60);
      const rest = s % 60;
      const zwei = (n: number) => String(n).padStart(2, "0");
      return h > 0 ? `${h}:${zwei(m)}:${zwei(rest)}` : `${m}:${zwei(rest)}`;
    }
    case "eine":
      return (Math.round(v * 10) / 10).toLocaleString("de-CH", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
    case "stunden":
      return `${(Math.round(v * 10) / 10).toLocaleString("de-CH", { minimumFractionDigits: 1, maximumFractionDigits: 1 })} h`;
    case "prozent":
      return `${Math.round(v)} %`;
    default: {
      // Math.round(-0.3) ist -0, und das schreibt sich als "-0" — auf einer
      // Achse steht dann eine Null mit Vorzeichen.
      const r = Math.round(v);
      return (r === 0 ? 0 : r).toLocaleString("de-CH");
    }
  }
}

/** Linearer Massstab: Wert -> Pixel. Bei leerer Spanne landet alles in der Mitte. */
export function massstab(min: number, max: number, von: number, bis: number): (wert: number) => number {
  const spanne = max - min;
  if (!(spanne > 0)) return () => (von + bis) / 2;
  return (wert) => von + ((wert - min) / spanne) * (bis - von);
}

/**
 * "Schoene" Achsenschritte (1, 2, 2.5, 5 x 10^k), hoechstens `anzahl` + 1
 * Striche, die Grenzen nach aussen gerundet. Liefert die Werte, an denen
 * eine Beschriftung stehen darf.
 */
export function netteTicks(min: number, max: number, anzahl = 4): number[] {
  if (!Number.isFinite(min) || !Number.isFinite(max)) return [];
  if (max < min) [min, max] = [max, min];
  // Eine Spanne unterhalb der Gleitkomma-Aufloesung IST ein konstanter Wert.
  // Gefunden am 20.09.2026: min 28.6, max 28.600000000000005 — die Spanne war
  // ein Rundungsrest aus lauter 0.1er-Summen, `schritt` wurde 1e-15, und bei
  // 28.6 aendert `v += 1e-15` den Wert nicht mehr (Aufloesung dort 6.35e-15).
  // Die Schleife kam nie voran und fuellte das Array, bis "Invalid array
  // length" flog — und mit ihm die ganze Seite.
  if (max - min <= Math.max(Math.abs(min), Math.abs(max)) * 1e-9) return [min];
  const roh = (max - min) / Math.max(1, anzahl);
  const zehner = Math.pow(10, Math.floor(Math.log10(roh)));
  const rest = roh / zehner;
  const schritt = (rest <= 1 ? 1 : rest <= 2 ? 2 : rest <= 2.5 ? 2.5 : rest <= 5 ? 5 : 10) * zehner;
  const start = Math.ceil(min / schritt) * schritt;
  const ticks: number[] = [];
  // Der Riegel ist das Netz unter der Regel oben: kommt eine Kombination doch
  // einmal nicht voran, bricht die Achse mit zu wenigen Strichen ab, statt die
  // Seite mitzureissen. `anzahl` + 1 ist das Soll, 64 also weit darueber.
  for (let v = start; v <= max + schritt * 1e-9 && ticks.length < 64; v += schritt) ticks.push(Math.round(v / schritt) * schritt);
  return ticks.map((t) => Math.round(t * 1e6) / 1e6);
}

/**
 * Achsenschritte fuer ZEITEN in Sekunden: 1, 2, 5, 10, 15, 30 Sekunden, dann
 * 1, 2, 5, 10, 15, 30 Minuten, dann Stunden — die 1-2-5-Schritte von
 * netteTicks ergeben bei einer Marathon-Prognose "3:55:50, 3:56:40", was
 * niemand liest. Hoechstens `anzahl` + 1 Striche — beide Grenzen zaehlen mit,
 * dieselbe Formulierung wie bei netteTicks zwei Bloecke darueber.
 */
export function netteZeitTicks(min: number, max: number, anzahl = 4): number[] {
  if (!Number.isFinite(min) || !Number.isFinite(max)) return [];
  if (max < min) [min, max] = [max, min];
  if (max === min) return [min];
  const schritte = [1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 900, 1800, 3600, 7200, 10800, 21600];
  const roh = (max - min) / Math.max(1, anzahl);
  const schritt = schritte.find((s) => s >= roh) ?? 21600 * Math.ceil(roh / 21600);
  const start = Math.ceil(min / schritt) * schritt;
  const ticks: number[] = [];
  for (let v = start; v <= max + 1e-9; v += schritt) ticks.push(v);
  return ticks;
}

/** Spanne mit Luft nach aussen, auf den naechsten Tick gerundet — damit eine Linie nicht am Rand klebt. */
export function spanne(werte: (number | null | undefined)[], luft = 0.08, mindestens?: [number, number]): [number, number] {
  const z = werte.filter((v): v is number => v != null && Number.isFinite(v));
  if (z.length === 0) return mindestens ?? [0, 1];
  let min = Math.min(...z);
  let max = Math.max(...z);
  if (mindestens) {
    min = Math.min(min, mindestens[0]);
    max = Math.max(max, mindestens[1]);
  }
  if (max === min) {
    const d = Math.abs(max) * 0.1 || 1;
    return [min - d, max + d];
  }
  const d = (max - min) * luft;
  return [min - d, max + d];
}

/** Gerader Linienpfad; null unterbricht die Linie, statt sie ueber die Luecke zu ziehen. */
export function pfad(punkte: (Punkt | null)[]): string {
  let s = "";
  let neu = true;
  for (const p of punkte) {
    if (!p) {
      neu = true;
      continue;
    }
    s += `${neu ? "M" : "L"}${r(p.x)} ${r(p.y)} `;
    neu = false;
  }
  return s.trim();
}

/**
 * Weicher Pfad (Catmull-Rom als kubische Bezier). Luecken (null) trennen
 * die Segmente; ein einzelner Punkt zwischen Luecken wird ein Punkt, keine
 * Linie.
 */
export function glatterPfad(punkte: (Punkt | null)[]): string {
  const segmente: Punkt[][] = [];
  let aktuell: Punkt[] = [];
  for (const p of punkte) {
    if (!p) {
      if (aktuell.length) segmente.push(aktuell);
      aktuell = [];
    } else aktuell.push(p);
  }
  if (aktuell.length) segmente.push(aktuell);
  return segmente
    .map((seg) => {
      if (seg.length === 1) return `M${r(seg[0].x)} ${r(seg[0].y)}`;
      let s = `M${r(seg[0].x)} ${r(seg[0].y)}`;
      for (let i = 0; i < seg.length - 1; i++) {
        const p0 = seg[Math.max(0, i - 1)];
        const p1 = seg[i];
        const p2 = seg[i + 1];
        const p3 = seg[Math.min(seg.length - 1, i + 2)];
        const c1x = p1.x + (p2.x - p0.x) / 6;
        const c1y = p1.y + (p2.y - p0.y) / 6;
        const c2x = p2.x - (p3.x - p1.x) / 6;
        const c2y = p2.y - (p3.y - p1.y) / 6;
        s += ` C${r(c1x)} ${r(c1y)} ${r(c2x)} ${r(c2y)} ${r(p2.x)} ${r(p2.y)}`;
      }
      return s;
    })
    .join(" ");
}

/** Gleitender Mittelwert ueber `fenster` Werte (zentriert), Luecken werden uebersprungen. */
export function glaetten(werte: (number | null)[], fenster = 7): (number | null)[] {
  const halb = Math.floor(fenster / 2);
  return werte.map((_, i) => {
    let summe = 0;
    let n = 0;
    for (let j = Math.max(0, i - halb); j <= Math.min(werte.length - 1, i + halb); j++) {
      const v = werte[j];
      if (v != null && Number.isFinite(v)) {
        summe += v;
        n++;
      }
    }
    return n > 0 ? summe / n : null;
  });
}

/** Exponentiell gewichteter Trend ueber vorhandene Werte; Luecken bleiben Luecken. */
export function trend(werte: (number | null)[], alpha = 0.25): (number | null)[] {
  let stand: number | null = null;
  return werte.map((v) => {
    if (v == null || !Number.isFinite(v)) return null;
    stand = stand == null ? v : stand + alpha * (v - stand);
    return Math.round(stand * 100) / 100;
  });
}

const MONATE = ["Jan", "Feb", "Mär", "Apr", "Mai", "Jun", "Jul", "Aug", "Sep", "Okt", "Nov", "Dez"];

/** "3. Sep" — kurz genug fuer eine Achse. */
export function datumKurz(iso: string): string {
  const [, m, t] = iso.split("-");
  return `${Number(t)}. ${MONATE[Number(m) - 1] ?? m}`;
}

/** "03.09." — fuer Tabellen und Detailzeilen. */
export function datumPunkt(iso: string): string {
  const [, m, t] = iso.split("-");
  return `${t}.${m}.`;
}

/**
 * Welche Tage eine Achsen-Beschriftung bekommen: hoechstens `maxLabels`,
 * gleichmaessig verteilt, aber auf ganze Tage gesetzt — der erste und der
 * letzte Tag sind immer dabei, wenn Platz ist.
 */
export function achsenTage(tage: string[], maxLabels = 7): { index: number; label: string }[] {
  const n = tage.length;
  if (n === 0) return [];
  if (n <= maxLabels) return tage.map((t, index) => ({ index, label: datumKurz(t) }));
  const schritt = Math.ceil((n - 1) / (maxLabels - 1));
  const out: { index: number; label: string }[] = [];
  for (let i = 0; i < n; i += schritt) out.push({ index: i, label: datumKurz(tage[i]) });
  const letzter = n - 1;
  if (out[out.length - 1].index !== letzter) {
    // Der letzte Tag verdraengt einen zu nahen Nachbarn, statt daneben zu kleben.
    if (letzter - out[out.length - 1].index < schritt / 2) out.pop();
    out.push({ index: letzter, label: datumKurz(tage[letzter]) });
  }
  return out;
}

/**
 * Beschriftungen auseinanderschieben: liegen zwei Werte im Bild naeher als
 * `abstand` beieinander, ruecken sie auf Abstand — die Reihenfolge bleibt,
 * und alles bleibt zwischen `min` und `max`. Fuer Marker-Werte und Linien-
 * Enden, die sonst uebereinander stuenden (Fitness 44 auf Ermuedung 46).
 */
export function entzerre(ys: (number | null)[], abstand: number, min: number, max: number): (number | null)[] {
  const idx = ys.map((y, i) => (y == null || !Number.isFinite(y) ? null : i)).filter((i): i is number => i != null);
  if (idx.length === 0) return ys.slice();
  const sortiert = idx.slice().sort((a, b) => (ys[a] as number) - (ys[b] as number));
  const neu = sortiert.map((i) => ys[i] as number);
  // Von oben nach unten schieben, dann von unten wieder hoch, falls der Rand
  // reisst — zweimal reicht, weil die Reihenfolge fest ist.
  for (let k = 1; k < neu.length; k++) neu[k] = Math.max(neu[k], neu[k - 1] + abstand);
  const ueber = neu[neu.length - 1] - max;
  if (ueber > 0) for (let k = 0; k < neu.length; k++) neu[k] -= ueber;
  for (let k = neu.length - 2; k >= 0; k--) neu[k] = Math.min(neu[k], neu[k + 1] - abstand);
  const unter = min - neu[0];
  if (unter > 0) for (let k = 0; k < neu.length; k++) neu[k] += unter;
  const out: (number | null)[] = ys.map(() => null);
  sortiert.forEach((i, k) => {
    out[i] = Math.round(neu[k] * 10) / 10;
  });
  return out;
}

/**
 * Gestapelte Balken: je Reihe die Basis (Summe der Reihen darunter) und die
 * Tagessummen — Luecken (null) zaehlen als 0, ein Tag ohne jeden Wert bleibt
 * null. Reine Rechnung, damit das Bild nur noch zeichnet.
 */
export function stapleWerte(reihen: (number | null)[][]): { basis: number[][]; summen: (number | null)[] } {
  const n = Math.max(0, ...reihen.map((r) => r.length));
  const basis: number[][] = reihen.map(() => new Array(n).fill(0));
  const summen: (number | null)[] = new Array(n).fill(null);
  for (let i = 0; i < n; i++) {
    let stand = 0;
    let hat = false;
    reihen.forEach((r, k) => {
      basis[k][i] = stand;
      const v = r[i];
      if (v != null && Number.isFinite(v)) {
        stand += v;
        hat = true;
      }
    });
    summen[i] = hat ? Math.round(stand * 1000) / 1000 : null;
  }
  return { basis, summen };
}

function r(n: number): number {
  return Math.round(n * 10) / 10;
}
