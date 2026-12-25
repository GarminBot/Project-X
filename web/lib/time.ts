// Kleine Zeitzonen-Helfer, gemeinsam genutzt von allen Cron-Routen
// (app/api/cron/*) — die App ist bisher nur für den CH-Raum ausgelegt
// (siehe CLAUDE.md), alle "heute"/"welche Stunde ist es"-Entscheidungen
// laufen deshalb einheitlich über Europe/Zurich statt Server-UTC.

// Prueft eine IANA-Zeitzone und faellt bei Unsinn auf Europe/Zurich zurueck —
// ein Tippfehler auf /profil darf nie dazu fuehren, dass jede Zeitrechnung
// der App wirft.
export function zeitzoneOderZurich(tz: string | null | undefined): string {
  const raw = (tz ?? "").trim();
  if (!raw) return "Europe/Zurich";
  try {
    new Intl.DateTimeFormat("en-CA", { timeZone: raw });
    return raw;
  } catch {
    return "Europe/Zurich";
  }
}

export function todayIsoIn(tz: string | null | undefined): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: zeitzoneOderZurich(tz),
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

/**
 * Kalendertag und Uhrzeit eines BELIEBIGEN Zeitpunkts in einer Zeitzone.
 *
 * Warum das nötig wurde: `new Date(ms).getHours()` liefert die Stunde in der
 * Zeitzone des SERVERS. Auf Vercel ist das UTC — im Sommer zwei Stunden neben
 * der Schweiz. In Produktion belegt: ein Nachtende um 04:56 UTC (= 06:56
 * Zürich) wurde als 04:56 gelesen und das Morgenfenster dadurch fast eine
 * Stunde zu früh geschlossen, verglichen gegen eine Zürcher Uhrzeit. Wer
 * Ortszeit gegen Ortszeit vergleicht, muss BEIDE Seiten umrechnen.
 */
export function zonenTeile(
  d: Date | number,
  tz: string | null | undefined,
): { iso: string; hour: number; minute: number; minuten: number } {
  const zone = zeitzoneOderZurich(tz);
  const at = typeof d === "number" ? new Date(d) : d;
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: zone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(at);
  const hol = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  const hour = Number(hol("hour"));
  const minute = Number(hol("minute"));
  return {
    iso: `${hol("year")}-${hol("month")}-${hol("day")}`,
    // "24" statt "00" kommt bei manchen ICU-Versionen um Mitternacht vor.
    hour: hour % 24,
    minute,
    minuten: (hour % 24) * 60 + minute,
  };
}

export function todayIsoZurich(): string {
  return todayIsoIn("Europe/Zurich");
}

// "Jetzt" als Satzbaustein fuer den Coach-Kontext: Wochentag, Datum, Uhrzeit
// und Zone in einem — damit der Coach einschaetzen kann, ob eine heutige
// Einheit schon stattgefunden hat oder noch bevorsteht.
export function jetztText(tz: string | null | undefined): string {
  const zone = zeitzoneOderZurich(tz);
  const teile = new Intl.DateTimeFormat("de-CH", {
    timeZone: zone,
    weekday: "short",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(new Date());
  const t = (typ: string) => teile.find((x) => x.type === typ)?.value ?? "";
  return `${t("weekday")}, ${t("day")}.${t("month")}.${t("year")}, ${t("hour")}:${t("minute")} Uhr (${zone})`;
}

// formatToParts() statt format()+Number(): auf aktuellen Node/ICU-Versionen
// hängt de-CH ein Literal " Uhr" an ("19 Uhr"), das Number("19 Uhr") zu NaN
// macht (gefunden beim Schreiben dieser Datei — betraf bisher auch das
// Morgen-Briefing, dessen Uhrzeit-Fallback dadurch de facto IMMER sofort
// sendete statt die Wunschzeit zu respektieren, da NaN < irgendwas stets
// false ist). formatToParts() greift gezielt das "hour"-Segment heraus,
// unabhängig von Locale-Dekoration drumherum.
export function currentHourZurich(): number {
  return currentTimeZurich().hour;
}

// Stunde UND Minute — Wunschzeiten wie "07:30" brauchen Minutengenauigkeit
// (frueher zaehlte nur die Stunde, "07:30" wirkte wie "07:00").
export function currentTimeZurich(): { hour: number; minute: number } {
  return currentTimeIn("Europe/Zurich");
}

export function currentTimeIn(tz: string | null | undefined): { hour: number; minute: number } {
  const parts = new Intl.DateTimeFormat("de-CH", {
    timeZone: zeitzoneOderZurich(tz),
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(new Date());
  return {
    hour: Number(parts.find((p) => p.type === "hour")?.value ?? "0"),
    minute: Number(parts.find((p) => p.type === "minute")?.value ?? "0"),
  };
}

// Start/Ende des heutigen Kalendertags in Europe/Zurich, als UTC-Instants —
// für Abfragen gegen timestamp-Spalten (z.B. meals.createdAt), die selbst
// keine Zeitzone im Datum tragen wie activities.date (ISO-Text).
export function todayRangeZurich(): { start: Date; end: Date } {
  return dayRangeZurich(todayIsoZurich());
}

// Kalendertag eines beliebigen Zeitpunkts in Europe/Zurich — damit eine
// Mahlzeit um 23:30 auf dem richtigen Tag landet und nicht per UTC auf dem
// nächsten.
export function zurichDayKey(d: Date): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Zurich", year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
}

// Die letzten n Kalendertage in Europe/Zurich (ältester zuerst, heute zuletzt)
// plus die passenden UTC-Instants für eine DB-Abfrage. Die Tagesliste entsteht
// über reine Datums-Arithmetik (Date.UTC auf Jahr/Monat/Tag), NICHT über
// "minus n × 24 Stunden": an den beiden Zeitumstellungen im Jahr ist ein
// Kalendertag 23 bzw. 25 Stunden lang, und die 24-Stunden-Variante hätte dort
// einen Tag übersprungen und einen doppelt gezählt.
export function lastDaysZurich(n: number): { days: string[]; start: Date; end: Date } {
  const [y, m, d] = todayIsoZurich().split("-").map(Number);
  const days: string[] = [];
  for (let i = n - 1; i >= 0; i--) {
    days.push(new Date(Date.UTC(y, m - 1, d - i)).toISOString().slice(0, 10));
  }
  return { days, start: dayRangeZurich(days[0]).start, end: dayRangeZurich(days[days.length - 1]).end };
}

// Ein Datum um n Tage verschieben — über reine Datums-Arithmetik, aus
// demselben Grund wie bei lastDaysZurich. Die verbreitete Kurzfassung
// `new Date(); d.setDate(d.getDate() + n); d.toISOString().slice(0, 10)` ist
// gleich doppelt falsch: sie rechnet in der Server-Zeitzone und schneidet
// dann UTC ab — in der Schweizer Sommerzeit liefert sie zwischen Mitternacht
// und 02 Uhr den Vortag.
export function shiftIsoDate(iso: string, days: number): string {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

/** Kalendertage zwischen zwei ISO-Daten, reine Datums-Arithmetik (keine Zeitzone, keine Umstellung). */
export function tageZwischenIso(von: string, bis: string): number {
  const utc = (s: string) => {
    const [y, m, d] = s.split("-").map(Number);
    return Date.UTC(y, m - 1, d);
  };
  return Math.round((utc(bis) - utc(von)) / 86_400_000);
}

// Wochentag-Kürzel (Mo/Di/…) zu einem ISO-Datum. Ohne das landete in
// planned_workouts.day bei fehlender Angabe das ganze ISO-Datum.
const WOCHENTAGE = ["So", "Mo", "Di", "Mi", "Do", "Fr", "Sa"] as const;
export function weekdayShortZurich(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  return WOCHENTAGE[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
}

/** Wann etwas geschrieben wurde, in seiner Ortszeit: «heute 07:40», «gestern 21:20», «Mo 21.12. 08:00». */
export function wannText(am: Date, jetzt: Date, tz: string | null | undefined): string {
  const heute = zonenTeile(jetzt, tz).iso;
  const t = zonenTeile(am, tz);
  const uhr = `${String(t.hour).padStart(2, "0")}:${String(t.minute).padStart(2, "0")}`;
  if (t.iso === heute) return `heute ${uhr}`;
  if (t.iso === shiftIsoDate(heute, -1)) return `gestern ${uhr}`;
  return `${weekdayShortZurich(t.iso)} ${t.iso.slice(8, 10)}.${t.iso.slice(5, 7)}. ${uhr}`;
}

/**
 * Der Montag der Kalenderwoche, in der `iso` liegt. Eine Woche ist Montag bis
 * Sonntag — auch dort, wo der Coach Trainingswochen vergleicht.
 *
 * Entscheid Fynn, 07.11.2026: "immer von montag bis sonntag ist eine woche
 * und dann diese woche mit der vorherigen vergleichen". Vorher verglichen
 * Wochensprung, Wochensummen und "Diese Woche bisher" die letzten sieben
 * Tage mit den sieben davor. Lag der Long Run einmal am Sonntag und eine
 * Woche spaeter am Samstag, standen am Samstag beide im Fenster: Erich las
 * "+89 % Volumen gegenueber der Vorwoche", obwohl er von Montag bis Samstag
 * so viel trainiert hatte wie zwei Wochen vorher. Am Samstag davor hatte das
 * Fenster gar keinen Long Run, und die Woche sah 22 % zu leicht aus.
 *
 * Reine Datums-Arithmetik ohne Zeitzone: `iso` ist schon der Ortstag.
 */
export function wochenMontag(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  const tag = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  // getUTCDay: 0 = Sonntag. Der Montag liegt (tag + 6) % 7 Tage zurueck.
  return shiftIsoDate(iso, -((tag + 6) % 7));
}

export function dayRangeZurich(iso: string): { start: Date; end: Date } {
  // Europe/Zurich ist UTC+1 (Winter) oder UTC+2 (Sommer) — anstatt den Offset
  // selbst zu berechnen, nutzen wir denselben Intl-Formatter rückwärts: ein
  // um Mitternacht UTC konstruiertes Datum in Zurich-Feldern ausgelesen und
  // die Differenz als Offset verwendet.
  const utcMidnight = new Date(`${iso}T00:00:00.000Z`);
  const zurichAtUtcMidnight = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Zurich",
    hour: "2-digit",
    hour12: false,
  }).format(utcMidnight);
  const offsetHours = Number(zurichAtUtcMidnight) <= 12 ? Number(zurichAtUtcMidnight) : Number(zurichAtUtcMidnight) - 24;
  const start = new Date(utcMidnight.getTime() - offsetHours * 3600_000);
  const end = new Date(start.getTime() + 24 * 3600_000);
  return { start, end };
}

/**
 * Die Uhrzeit aus einem Zeitstempel — TEXTLICH, bewusst ohne `new Date()`.
 *
 * Alle Schreiber von activities.startedAt legen die ORTSZEIT ab: Garmin
 * `startTimeLocal` ("2026-08-30 07:42:11"), Strava `start_date_local` — und
 * Stravas Fassung traegt ein "Z" am Ende, obwohl es keine UTC-Zeit ist. Wer
 * das durch `new Date()` schickt und formatiert, verschiebt jede Strava-Zeile
 * um den Zonenversatz: aus einem Lauf um 07:42 wird einer um 09:42.
 *
 * Die Ziffern in der Zeichenkette SIND die Ortszeit, also werden genau sie
 * gelesen. Passt nichts, gibt es keine Uhrzeit — nie eine geratene.
 */
export function ortszeitAusStempel(roh: string | null | undefined): string | null {
  if (!roh) return null;
  const m = /\d{4}-\d{2}-\d{2}[T ](\d{2}):(\d{2})/.exec(roh);
  return m ? `${m[1]}:${m[2]}` : null;
}

/**
 * "19:30" an einem Tag zu "YYYY-MM-DD 19:30:00" — die Ortszeit-Form, in der
 * Garmin startTimeLocal liefert und die der Zeitstrahl (lib/tagesachse.ts,
 * stundeAusZeitstempel) liest. Null bei allem, was keine Uhrzeit ist.
 */
export function startedAtAusUhrzeit(dateIso: string, uhrzeit: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateIso)) return null;
  const m = /^\s*(\d{1,2})[:.](\d{2})\s*(?:uhr)?\s*$/i.exec(uhrzeit);
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h > 23 || min > 59) return null;
  return `${dateIso} ${String(h).padStart(2, "0")}:${String(min).padStart(2, "0")}:00`;
}

/**
 * Ortszeit-Angabe des Modells in einen absoluten Zeitpunkt umrechnen.
 *
 * WARUM NICHT `new Date(text)`: das interpretiert "2026-08-15T17:00" als
 * SERVERZEIT, und der Server laeuft auf Vercel in UTC. Ein Athlet in Zurich
 * bekaeme seine 17-Uhr-Erinnerung im Sommer um 19 Uhr. Dieselbe Fehlerklasse,
 * die in diesem Projekt schon die Morgennachricht und den Fallback-Plan
 * getroffen hat.
 *
 * Verfahren: einmal als UTC lesen, den Versatz der Zielzone zu diesem Zeitpunkt
 * bestimmen und gegenrechnen. Der Versatz wird AM ERGEBNIS geprueft, damit die
 * Umstellungstage stimmen.
 */
export function ortszeitZuDate(lokal: string, zone: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{1,2}):(\d{2})$/.exec(lokal.trim());
  if (!m) return null;
  const jahr = Number(m[1]);
  const monat = Number(m[2]);
  const tag = Number(m[3]);
  const stunde = Number(m[4]);
  const minute = Number(m[5]);

  // BEREICHE PRUEFEN, nicht nur die Form. Date.UTC rollt ueber: aus
  // "2026-13-45T99:99" wuerde klaglos der 18.02.2027 — ein Datum, das niemand
  // gemeint hat, und die Erinnerung landet ein halbes Jahr daneben. Das Muster
  // allein reicht also nicht.
  if (monat < 1 || monat > 12 || tag < 1 || tag > 31 || stunde > 23 || minute > 59) return null;

  const alsUtc = Date.UTC(jahr, monat - 1, tag, stunde, minute);
  if (!Number.isFinite(alsUtc)) return null;
  // Ueberlauf am Monatsende abfangen (31. Februar): Date.UTC verschiebt still.
  const probe = new Date(alsUtc);
  if (probe.getUTCMonth() !== monat - 1 || probe.getUTCDate() !== tag) return null;

  const versatz = (zeitpunkt: number): number => {
    const teile = new Intl.DateTimeFormat("en-CA", {
      timeZone: zone,
      year: "numeric", month: "2-digit", day: "2-digit",
      hour: "2-digit", minute: "2-digit", hour12: false,
    }).formatToParts(new Date(zeitpunkt));
    const g = (t: string) => Number(teile.find((p) => p.type === t)?.value);
    const alsZone = Date.UTC(g("year"), g("month") - 1, g("day"), g("hour") % 24, g("minute"));
    return alsZone - zeitpunkt;
  };

  // Zweimal: der erste Durchgang schaetzt den Versatz am falschen Zeitpunkt,
  // der zweite korrigiert ihn am tatsaechlichen Ergebnis.
  let ergebnis = alsUtc - versatz(alsUtc);
  ergebnis = alsUtc - versatz(ergebnis);
  const d = new Date(ergebnis);
  return Number.isNaN(d.getTime()) ? null : d;
}
