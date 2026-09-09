// Was ein Passwort taugen muss — die EINE Regel, fuer Browser und Server.
//
// ── WARUM DIESES MODUL OHNE IMPORTE AUSKOMMT ───────────────────────────────
// Die Live-Ansicht laeuft im Browser, die Pruefung auf dem Server. Beide
// muessen dieselbe Funktion benutzen, sonst zeigt die Oberflaeche gruen und
// der Server lehnt trotzdem ab — genau die Sorte Widerspruch, an der dieses
// Projekt schon mehrfach Zeit verloren hat. `lib/passwordReset.ts` zieht
// node:crypto und die Datenbank mit und kann deshalb nicht in eine Client-
// Komponente; dasselbe Muster wie lib/oeffentlichePfade.ts neben proxy.ts:
// die Regel liegt dort, wo beide Seiten sie lesen koennen.
//
// ── DIE REGEL STAND VORHER AN VIER STELLEN ─────────────────────────────────
//   app/api/auth/signup/route.ts   z.string().min(8)
//   lib/passwordReset.ts           PASSWORT_MIN_LAENGE = 8   (zweimal geprueft)
//   components/LoginFormular.tsx   minLength={8}
//   components/KontoPanel.tsx      minLength={8}
// Vier Zahlen, die auseinanderlaufen koennen, ohne dass ein Test das merkt.
//
// ── WARUM KEINE ERZWUNGENEN ZEICHENKLASSEN ─────────────────────────────────
// NIST SP 800-63B raet ausdruecklich davon ab: die Pflicht "Gross, Klein,
// Ziffer, Sonderzeichen" erzeugt vorhersehbare Passwoerter ("Passwort1!") und
// nervt, ohne zu schuetzen. Was wirklich zaehlt, ist LAENGE und dass das
// Passwort nicht auf einer Liste steht. Genau danach ist unten geprueft.
//
// ── GEMESSEN AM 09.09.2026 ─────────────────────────────────────────────────
// Die Supabase-Instanz selbst prueft NICHTS: ueber die Admin-API ging sogar
// "Ab1!" (vier Zeichen) durch, ebenso "Password123!". Es gibt dort weder eine
// Mindestlaenge noch den Leak-Abgleich (HaveIBeenPwned). Diese Datei ist damit
// die einzige Stelle im ganzen Weg, die ueberhaupt etwas verlangt — wird im
// Supabase-Dashboard spaeter doch eine Policy gesetzt, meldet legeKontoAn
// deren Text jetzt woertlich weiter, statt ihn zu verschlucken.

/**
 * Pflicht-Mindestlaenge.
 *
 * Von 8 auf 10 erhoeht: NIST nennt 8 als absolute Untergrenze, fuer neue
 * Systeme gelten 10-12 als Stand der Technik. BESTEHENDE Passwoerter sind
 * davon unberuehrt — geprueft wird nur beim SETZEN, niemand wird ausgesperrt.
 */
export const PASSWORT_MIN_LAENGE = 10;

/** Ab hier gilt die Laenge als komfortabel — Empfehlung, keine Pflicht. */
export const PASSWORT_GUT_LAENGE = 14;

/** Obergrenze, damit ein Formular kein Megabyte durchreicht. */
export const PASSWORT_MAX_LAENGE = 200;

/**
 * Allerwelts-Passwoerter. Bewusst kurz gehalten (Bundle-Groesse) und auf die
 * STAEMME beschraenkt — Anhaengsel wie "123", "!" oder "2024" schneidet
 * `stamm()` unten ohnehin ab, und Leetspeak wird zurueckuebersetzt. Damit
 * faellt "P4ssw0rt2024!" ueber denselben Eintrag wie "passwort".
 */
const ALLERWELTS = [
  "passwort", "password", "passwort", "kennwort", "geheim", "secret",
  "qwertz", "qwerty", "azerty", "asdfgh", "yxcvbn", "wasd",
  "willkommen", "welcome", "hallo", "hello", "test", "demo", "admin",
  "administrator", "benutzer", "user", "gast", "guest", "root", "login",
  "sommer", "winter", "fruehling", "herbst", "summer", "winter",
  "monkey", "dragon", "fussball", "football", "baseball", "hockey",
  "schatz", "liebe", "love", "iloveyou", "sonnenschein", "sunshine",
  "letmein", "trustno", "starwars", "superman", "batman", "pokemon",
  "michael", "jennifer", "thomas", "andreas", "daniel", "sandra",
  "schweiz", "switzerland", "zuerich", "bern", "basel",
  "abcdef", "abcabc", "aaaaaa", "111111", "123123", "654321",
  "master", "shadow", "ninja", "computer", "internet", "google",
  "coach", "training", "sniixx", "laufen", "velo", "sport", "fitness",
];

/** Zeichenreihen, aus denen eine Folge stammen kann. */
const REIHEN = [
  "abcdefghijklmnopqrstuvwxyz",
  "0123456789",
  "qwertzuiopasdfghjklyxcvbnm",
  "qwertyuiopasdfghjklzxcvbnm",
];

/** Leetspeak zurueck, damit "P4ssw0rt" wie "passwort" behandelt wird. */
function entleet(text: string): string {
  return text
    .toLowerCase()
    .replace(/[4@]/g, "a")
    .replace(/[3€]/g, "e")
    .replace(/[1!|]/g, "i")
    .replace(/0/g, "o")
    .replace(/[5$]/g, "s")
    .replace(/7/g, "t")
    .replace(/8/g, "b")
    .replace(/ä/g, "ae")
    .replace(/ö/g, "oe")
    .replace(/ü/g, "ue")
    .replace(/ß/g, "ss");
}

/** Ziffern und Satzzeichen an den Raendern weg. */
function kern(text: string): string {
  return text.replace(/^[^a-zäöüß]+/, "").replace(/[^a-zäöüß]+$/, "");
}

/**
 * Die Wortstaemme, auf die ein Passwort hinauslaufen kann.
 *
 * ── DIE REIHENFOLGE IST DER GANZE WITZ ─────────────────────────────────────
 * Erst ABSCHNEIDEN, dann entleeten. Andersherum macht die Leetspeak-Regel aus
 * den angehaengten Ziffern Buchstaben ("passwort123" -> "passworti2e"), und
 * genau das Anhaengsel, das man loswerden wollte, klebt fest. Erst gemessen,
 * dann gemerkt: der Test "Allerwelts-Passwoerter fallen durch" fiel deshalb
 * ausgerechnet ueber "passwort123".
 *
 * Zurueckgegeben werden mehrere Kandidaten, weil beide Wege vorkommen:
 * "Sommer2024!" braucht nur das Abschneiden, "P4ssw0rt2024" beides.
 */
function staemme(passwort: string): string[] {
  const klein = passwort.toLowerCase();
  const abgeschnitten = kern(klein);
  return [
    ...new Set([
      klein,
      abgeschnitten,
      entleet(klein),
      kern(entleet(klein)),
      // "p4ssw0rt2024" -> abschneiden -> "p4ssw0rt" -> entleeten -> "passwort"
      entleet(abgeschnitten),
      kern(entleet(abgeschnitten)),
    ]),
  ].filter(Boolean);
}

/** Steckt dieses kurze Stueck in einer der Reihen — vorwaerts oder rueckwaerts? */
function inReihe(stueck: string): boolean {
  return REIHEN.some((r) => r.includes(stueck) || [...r].reverse().join("").includes(stueck));
}

/**
 * Besteht das Passwort aus auf- oder absteigenden Reihen?
 *
 * Zwei Stufen, und die zweite kam erst durch einen Testfehlschlag dazu:
 * "0123456789ab" steckt in KEINER einzelnen Reihe (es haengt die Ziffern- an
 * die Buchstabenreihe), ist aber offensichtlich eine Folge. Deshalb wird
 * zusaetzlich der ANTEIL der Dreier-Fenster gemessen, die aus einer Reihe
 * stammen. 80 % faengt aneinandergehaengte Folgen und laesst ein Passwort mit
 * einer zufaelligen "123" darin ("Schwalbenflug1234": 2 von 15) in Ruhe.
 */
function istFolge(text: string): boolean {
  const k = text.toLowerCase();
  if (k.length < 4) return false;
  if (inReihe(k) || inReihe(entleet(text))) return true;
  if (k.length < 6) return false;
  let treffer = 0;
  const fenster = k.length - 2;
  for (let i = 0; i + 3 <= k.length; i++) if (inReihe(k.slice(i, i + 3))) treffer++;
  return treffer / fenster >= 0.8;
}

/** Nur ein einziges Zeichen, beliebig oft? Oder ein kurzes Muster wiederholt? */
function istWiederholung(text: string): boolean {
  const k = text.toLowerCase();
  if (k.length < 4) return false;
  if (new Set(k).size === 1) return true;
  // "abcabcabc", "1212121212": ein Baustein bis vier Zeichen, der alles fuellt.
  for (let n = 1; n <= 4 && n * 2 <= k.length; n++) {
    if (k.length % n !== 0) continue;
    const block = k.slice(0, n);
    if (k === block.repeat(k.length / n)) return true;
  }
  return false;
}

/**
 * Steckt ein persoenliches Stueck im Passwort?
 *
 * Geprueft werden der Teil der E-Mail vor dem @ und jedes Namensstueck ab vier
 * Zeichen — kuerzere waeren Zufallstreffer ("Mia" steckt in "Miami").
 */
function enthaeltPersoenliches(passwort: string, email?: string, name?: string): boolean {
  const k = entleet(passwort);
  const teile: string[] = [];
  const vorAt = (email ?? "").split("@")[0] ?? "";
  if (vorAt) teile.push(...vorAt.split(/[^a-zA-Z0-9]+/));
  if (name) teile.push(...name.split(/\s+/));
  return teile.map(entleet).some((t) => t.length >= 4 && k.includes(t));
}

export type PasswortPunkt = {
  /** Stabiler Schluessel — die Oberflaeche haengt daran, nicht am Text. */
  id: "laenge" | "trivial" | "persoenlich" | "lang" | "vielfalt";
  /** Was dasteht, wenn der Punkt NOCH NICHT erfuellt ist. */
  text: string;
  erfuellt: boolean;
  /** false = Empfehlung; sie blockiert nichts. */
  pflicht: boolean;
};

export type PasswortPruefung = {
  /** Alle PFLICHT-Punkte erfuellt? Empfehlungen zaehlen hier nicht mit. */
  ok: boolean;
  punkte: PasswortPunkt[];
  /** Der erste offene Pflichtpunkt als Satz — fuer Server-Antworten. */
  fehler: string | null;
};

/**
 * Prueft ein Passwort und sagt PUNKT FUER PUNKT, was fehlt.
 *
 * Die Punkte kommen immer vollstaendig und in derselben Reihenfolge zurueck,
 * auch die erfuellten: die Live-Ansicht soll zeigen, was schon stimmt, nicht
 * nur was fehlt. Deshalb gibt es keine Abbruchbedingung mitten in der Liste.
 *
 * @param kontext E-Mail und Name des Athleten, soweit bekannt — nur fuer den
 *                Persoenlich-Punkt. Fehlen sie, entfaellt die Pruefung
 *                stillschweigend statt zu raten.
 */
export function pruefePasswort(
  passwort: string,
  kontext?: { email?: string | null; name?: string | null },
): PasswortPruefung {
  // Zeichen zaehlen, nicht UTF-16-Einheiten: ein Emoji ist ein Zeichen.
  const zeichen = [...passwort].length;
  const kandidaten = staemme(passwort);

  const trivial =
    zeichen > 0 &&
    (kandidaten.some((s) => ALLERWELTS.includes(s)) ||
      // Netz fuer "passwort!!" und "sommerx": ein Listenwort plus hoechstens
      // zwei Zeichen ist immer noch dasselbe Passwort.
      kandidaten.some((s) => ALLERWELTS.some((w) => w.length >= 5 && s.startsWith(w) && s.length - w.length <= 2)) ||
      istFolge(passwort) ||
      istWiederholung(passwort));

  const persoenlich =
    zeichen > 0 && enthaeltPersoenliches(passwort, kontext?.email ?? undefined, kontext?.name ?? undefined);

  const klassen =
    (/[a-zäöü]/.test(passwort) ? 1 : 0) +
    (/[A-ZÄÖÜ]/.test(passwort) ? 1 : 0) +
    (/[0-9]/.test(passwort) ? 1 : 0) +
    (/[^a-zA-ZäöüÄÖÜ0-9]/.test(passwort) ? 1 : 0);

  const punkte: PasswortPunkt[] = [
    {
      id: "laenge",
      text: `mindestens ${PASSWORT_MIN_LAENGE} Zeichen${zeichen > 0 ? ` — du hast ${zeichen}` : ""}`,
      erfuellt: zeichen >= PASSWORT_MIN_LAENGE && zeichen <= PASSWORT_MAX_LAENGE,
      pflicht: true,
    },
    {
      id: "trivial",
      text: "kein Allerwelts-Passwort und keine Tastaturfolge",
      erfuellt: !trivial,
      pflicht: true,
    },
    {
      id: "persoenlich",
      text: "enthält weder deinen Namen noch deine E-Mail-Adresse",
      erfuellt: !persoenlich,
      pflicht: true,
    },
    {
      id: "lang",
      text: `empfohlen: ${PASSWORT_GUT_LAENGE} Zeichen oder mehr`,
      erfuellt: zeichen >= PASSWORT_GUT_LAENGE,
      pflicht: false,
    },
    {
      id: "vielfalt",
      text: "empfohlen: Gross- und Kleinbuchstaben, Ziffern oder Zeichen mischen",
      erfuellt: klassen >= 3,
      pflicht: false,
    },
  ];

  const offen = punkte.find((p) => p.pflicht && !p.erfuellt);
  return {
    ok: !offen,
    punkte,
    fehler: offen ? satzZu(offen) : null,
  };
}

/** Der Punkt als ganzer Satz — fuer Antworten, die keine Liste rendern koennen. */
function satzZu(p: PasswortPunkt): string {
  switch (p.id) {
    case "laenge":
      return `Das Passwort braucht mindestens ${PASSWORT_MIN_LAENGE} Zeichen.`;
    case "trivial":
      return "Dieses Passwort ist zu leicht zu raten — nimm keine Tastaturfolge und kein Allerwelts-Wort.";
    case "persoenlich":
      return "Das Passwort darf deinen Namen oder deine E-Mail-Adresse nicht enthalten.";
    default:
      return "Das Passwort erfüllt die Anforderungen noch nicht.";
  }
}

/**
 * Erkennt eine Passwort-Beschwerde von Supabase.
 *
 * Heute lehnt die Instanz nichts ab (gemessen, siehe Kopf). Wird im Dashboard
 * spaeter eine Policy gesetzt, kommt der Grund von dort — und der gehoert dem
 * Athleten gezeigt statt hinter "Registrierung fehlgeschlagen" zu verschwinden.
 */
export function istPasswortFehler(meldung: string | undefined | null): boolean {
  if (!meldung) return false;
  return /password/i.test(meldung) || /weak_password/i.test(meldung);
}
