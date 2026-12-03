// Ingest-Endpunkt für Apple Health — da HealthKit keine Web-OAuth-API bietet,
// schickt eine iOS-Kurzbefehle-Automatisierung (siehe /verbindungen für die
// Anleitung) Gesundheitsdaten hierher, authentifiziert mit dem persönlichen
// Token aus lib/actions.ts connectAppleHealthAction().
//
// Erwarteter Body: ein Objekt ODER {"items": [Objekt, ...]}, jedes Objekt:
// { "date": "YYYY-MM-DD", "sleepHours"?: number, "restingHr"?: number,
//   "hrv"?: number, "bodyBattery"?: number,
//   "calories"?: number, "carbs"?: number, "protein"?: number, "fat"?: number }
//
// Die vier Nährwerte sind der Weg, um eine Ernährungs-App wie CRONOMETER
// anzubinden: Cronometer exportiert seine Tageswerte nach Apple Health
// (Einstellung dort: More → Connect Apps & Devices → Apple Health), der
// Kurzbefehl liest sie von dort und schickt sie hierher. Es sind TAGESSUMMEN,
// keine Einzelmahlzeiten — deshalb landen sie über upsertDailyNutrition als
// EIN Eintrag pro Tag, der die geschätzten Foto-/Chat-Einträge desselben
// Tages in der Bilanz ersetzt statt sich zu ihnen zu addieren
// (siehe lib/nutritionStore.ts).

import { after } from "next/server";
import { createHash } from "node:crypto";
import { flussAus, istAppleHealthPayload, parseAppleHealthPayload } from "@/lib/appleHealthPayload";
import { hatZyklusEinwilligung, getUserIdByExternalId, merkeAppleHealthEingang, upsertActivities, upsertDailyNutrition, upsertHealthMetrics } from "@/lib/repo";
// Zurich statt UTC: der iOS-Kurzbefehl laeuft oft frueh morgens. Zwischen
// Mitternacht und 02 Uhr Sommerzeit lieferte das UTC-Datum den VORTAG — der
// Schlafwert landete dann auf dem falschen Tag, und genau davon haengt die
// Aufwach-Erkennung des Morgen-Briefings ab.
import { dayRangeZurich, todayIsoZurich, zurichDayKey } from "@/lib/time";
import { INGEST_REGEL, pruefeUndZaehle, retryAfter } from "@/lib/rateLimit";

/** Mehr Eintraege je Anfrage nimmt der Kurzbefehl-Weg nicht an — die App (Payload-Weg) hat eigene Grenzen. */
const MAX_ITEMS = 500;

export const runtime = "nodejs";

// Token entweder aus dem Authorization-Header (bisheriger Weg) ODER aus dem
// token-Query-Parameter. Grund für die Erweiterung: in der iOS-Kurzbefehle-App
// ist das Setzen eines Headers plus JSON-Body die mit Abstand fummeligste
// Stelle der Einrichtung. Mit Token und Werten in der URL genügt EINE Aktion
// ("Inhalt der URL abrufen") ohne Header und ohne Body.
// bodyToken deckt den Fall ab, dass in der Kurzbefehle-App ALLES als
// Formular-/JSON-Feld gesetzt wird (inklusive token) — sonst käme dort ein
// 401 zurück, obwohl der Nutzer alles richtig ausgefüllt hat.
async function resolveUserId(req: Request, url: URL, bodyToken?: unknown): Promise<string | null> {
  const headerToken = req.headers.get("authorization")?.match(/^Bearer\s+(.+)$/i)?.[1];
  const token =
    headerToken ?? url.searchParams.get("token") ?? (typeof bodyToken === "string" ? bodyToken : undefined);
  if (!token) return null;
  const tokenHash = createHash("sha256").update(token.trim()).digest("hex");
  return (await getUserIdByExternalId("apple_health", tokenHash)) ?? null;
}

function numberParam(url: URL, name: string): number | null {
  const raw = url.searchParams.get(name);
  if (raw == null || raw.trim() === "") return null;
  // Kurzbefehle liefert Dezimalzahlen je nach Geräte-Sprache mit Komma.
  const value = Number(raw.replace(",", "."));
  return Number.isFinite(value) ? value : null;
}

// Tagessumme aus einer Ernährungs-App (Cronometer). Nur speichern, wenn
// wenigstens ein Wert dabei ist — ein Kurzbefehl, der nur Schlafdaten
// schickt, soll keine Null-Bilanz anlegen, die die echte Bilanz überdeckt.
async function speichereTagesbilanz(
  userId: string,
  date: string,
  n: { calories: number | null; carbs: number | null; protein: number | null; fat: number | null },
): Promise<boolean> {
  if (n.calories == null && n.carbs == null && n.protein == null && n.fat == null) return false;
  const { start, end } = dayRangeZurich(date);
  await upsertDailyNutrition(userId, "Cronometer", start, end, {
    calories: n.calories ?? 0,
    carbs: n.carbs ?? 0,
    protein: n.protein ?? 0,
    fat: n.fat ?? 0,
  });
  return true;
}

// GET-Variante für die Kurzbefehle-Automatisierung: alle Werte als
// Query-Parameter, kein Header, kein Body. Beispiel:
//   .../ingest?token=XXX&date=2026-07-26&sleepHours=7.5&restingHr=48
export async function GET(req: Request) {
  const url = new URL(req.url);
  const userId = await resolveUserId(req, url);
  if (!userId) return Response.json({ error: "Ungültiges oder fehlendes Token." }, { status: 401 });
  const drossel = await pruefeUndZaehle("ingest", userId, INGEST_REGEL);
  if (!drossel.erlaubt) {
    return Response.json(
      { error: "Zu viele Anfragen in kurzer Zeit — kurz warten." },
      { status: 429, headers: retryAfter(drossel.sperreSekunden) },
    );
  }

  // Ohne Datum: heutiges Datum annehmen — die Automatisierung läuft morgens
  // für die vergangene Nacht, und ein fehlendes Datum soll den Nutzer nicht
  // mit einem Fehler zurücklassen.
  const date = url.searchParams.get("date")?.trim() || todayIsoZurich();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return Response.json({ error: "date muss YYYY-MM-DD sein." }, { status: 400 });
  }

  // Schlafphasen in STUNDEN, wie sleepHours (der Kurzbefehl rechnet per
  // "Masseinheit umwandeln" ohnehin in Stunden). Gespeichert werden Minuten,
  // in denselben Feldnamen wie bei Garmin/Polar/WHOOP (lib/garminSleep.ts) —
  // damit rendert lib/coach.ts sie ohne Sonderfall. Apples "Kernschlaf"
  // entspricht dem Leichtschlaf der anderen Anbieter.
  const phaseMin = (name: string): number | null => {
    const h = numberParam(url, name);
    return h == null || h < 0 || h > 24 ? null : Math.round(h * 60);
  };
  const phasen = {
    tiefMin: phaseMin("sleepDeepHours"),
    remMin: phaseMin("sleepRemHours"),
    leichtMin: phaseMin("sleepCoreHours"),
    wachMin: phaseMin("sleepAwakeHours"),
  };
  const hatPhasen = Object.values(phasen).some((v) => v != null);

  const stepsRoh = numberParam(url, "steps");
  const item = {
    date,
    sleepHours: numberParam(url, "sleepHours"),
    ...(hatPhasen ? { sleepDetail: phasen } : {}),
    restingHr: numberParam(url, "restingHr"),
    hrv: numberParam(url, "hrv"),
    bodyBattery: numberParam(url, "bodyBattery"),
    // Der fertige "AI-Coach Sync"-Kurzbefehl schickt auch das Gewicht — die
    // App-Payload-Route nimmt es laengst an, nur die GET-Variante kannte es
    // nicht: der Wert waere kommentarlos verworfen worden.
    weightKg: numberParam(url, "weightKg"),
    // Schritte fuer die Alltagsaktivitaet im Tagesenergiebedarf (lib/tdee.ts),
    // VO2max als Apples "Cardio Fitness"-Schaetzung fuer den Coach-Kontext.
    steps: stepsRoh == null ? null : Math.round(stepsRoh),
    vo2max: numberParam(url, "vo2max"),
  };
  // ── ZYKLUSDATEN GEHOEREN NICHT IN EINE URL ───────────────────────────────
  //
  // Dieser Weg traegt ALLES im Query-String — die Werte UND das Token. Das ist
  // fuer Trainingsdaten ein bewusster Handel gegen eine einfache Einrichtung
  // (der Kurzbefehl braucht damit eine einzige Aktion). Fuer eine besondere
  // Kategorie nach Art. 9 DSGVO ist er falsch: Query-Strings landen in
  // Vercels Zugriffsprotokollen, in jedem Zwischenproxy und in Referrern —
  // und das Token daneben hat weder Ablauf noch Rotationsweg.
  //
  // Deshalb hier ausdruecklich ABGELEHNT statt still ignoriert. Der Athlet
  // erfaehrt, welcher Weg stattdessen gilt; ein kommentarlos verschluckter
  // Wert waere von einem kaputten Parser nicht zu unterscheiden.
  if (url.searchParams.get("menstrualFlow") || url.searchParams.get("zyklus")) {
    return Response.json(
      {
        error:
          "Zyklusdaten nehmen wir über diesen Weg nicht an — im Adressfeld stehen sie in Server-Protokollen und Zwischenstationen. Schick sie stattdessen als POST mit JSON-Text ({\"token\":\"…\",\"date\":\"…\",\"menstrualFlow\":\"mittel\"}), oder sag es dem Coach einfach im Chat.",
      },
      { status: 400 },
    );
  }

  const nutrition = {
    calories: numberParam(url, "calories"),
    carbs: numberParam(url, "carbs"),
    protein: numberParam(url, "protein"),
    fat: numberParam(url, "fat"),
  };
  const nutritionSaved = await speichereTagesbilanz(userId, date, nutrition);

  if (
    item.sleepHours == null &&
    item.restingHr == null &&
    item.hrv == null &&
    item.bodyBattery == null &&
    item.weightKg == null &&
    item.steps == null &&
    item.vo2max == null &&
    !hatPhasen &&
    !nutritionSaved
  ) {
    // BEWUSST kein Fehler: genau so sieht der erste Testlauf aus, wenn die
    // Platzhalter (SCHLAF/RUHEPULS/HRV) noch nicht durch Variablen ersetzt
    // sind. Der Nutzer soll dabei bestätigt bekommen, dass Adresse und Token
    // stimmen — und getrennt davon sehen, dass nur noch die Werte fehlen. Eine
    // rote Fehlermeldung an dieser Stelle war der Grund, warum die Einrichtung
    // als "kompliziert" empfunden wurde.
    await merkeAppleHealthEingang(userId, { at: new Date().toISOString(), ergebnis: "ohne werte" });
    {
    return Response.json({
      ok: true,
      saved: 0,
      date,
      hinweis:
        "Verbindung steht — es kam nur noch kein Messwert an. Ersetze im Kurzbefehl die Platzhalter SCHLAF/RUHEPULS/HRV durch die jeweilige Gesundheits-Variable.",
    });
    }
  }

  const hatMesswert =
    item.sleepHours != null ||
    item.restingHr != null ||
    item.hrv != null ||
    item.bodyBattery != null ||
    item.weightKg != null ||
    item.steps != null ||
    item.vo2max != null ||
    hatPhasen;
  // Unplausible Felder verwirft upsertHealthMetrics einzeln (lib/healthLimits.ts)
  // und meldet sie zurueck. Sie gehoeren in die Antwort: die Metrik-Bezeichner
  // der Export-Apps sind nicht verbindlich dokumentiert, und eine Schlafdauer,
  // die als 444 statt 7.4 ankommt, ist genau der Fall, den der Einrichtende
  // sehen muss — sonst sieht "ok: true" nach Erfolg aus.
  const verworfen = hatMesswert ? await upsertHealthMetrics(userId, "Apple Health", [item]) : [];
  await merkeAppleHealthEingang(userId, {
    at: new Date().toISOString(),
    ergebnis: hatMesswert || nutritionSaved ? "gespeichert" : "ohne werte",
    gespeichert: (hatMesswert ? 1 : 0) + (nutritionSaved ? 1 : 0),
  });
  return Response.json({
    ok: true,
    saved: (hatMesswert ? 1 : 0) + (nutritionSaved ? 1 : 0),
    date,
    gespeichert: item,
    ...(verworfen.length > 0
      ? { verworfen: verworfen.map((v) => `${v.feld}=${v.wert} (erwartet ${v.grenze})`) }
      : {}),
    ...(nutritionSaved ? { ernaehrung: nutrition } : {}),
  });
}

// Zahl aus einem beliebigen Wert lesen — Kurzbefehle liefert je nach
// Geräte-Sprache "7,4" statt "7.4", und bei Health-Aggregaten manchmal
// Zusätze wie "7,4 Std.". Ein leeres Feld (keine Daten in der Nacht) darf
// nicht zu einem Fehler führen, sondern zu "kein Wert".
function toNumber(value: unknown): number | null {
  if (value == null) return null;
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  const match = String(value).replace(",", ".").match(/-?\d+(\.\d+)?/);
  if (!match) return null;
  const n = Number(match[0]);
  return Number.isFinite(n) ? n : null;
}

// Payload einer Export-App speichern. Gibt bewusst zurueck, WAS erkannt und
// was ignoriert wurde: die App zeigt die Antwort an, damit sieht der Athlet
// selbst, ob er in der App die richtigen Metriken ausgewaehlt hat — ohne dass
// jemand in Server-Logs schauen muss.
async function verarbeiteAppPayload(userId: string, body: unknown): Promise<Response> {
  const { tage, workouts, erkannt, ignoriert } = parseAppleHealthPayload(body);

  // ── ART.-9-RIEGEL ────────────────────────────────────────────────────────
  //
  // Ohne ausdrueckliche Einwilligung werden Zyklusdaten VERWORFEN, nicht
  // gespeichert-und-ausgeblendet. Der Unterschied ist der ganze Punkt: eine
  // besondere Kategorie ohne Rechtsgrundlage zu speichern ist der Verstoss,
  // sie nicht anzuzeigen aendert daran nichts.
  //
  // Der Parser liest sie trotzdem — er soll nicht je nach Kontostand anders
  // arbeiten (schwer zu pruefen). Verworfen wird HIER, an genau einer Stelle.
  const zyklusErlaubt = await hatZyklusEinwilligung(userId);
  let zyklusVerworfen = 0;
  if (!zyklusErlaubt) {
    for (const t of tage) {
      if (t.menstrualFlow != null) {
        t.menstrualFlow = null;
        zyklusVerworfen++;
      }
    }
  }

  const messwerte = tage.filter(
    (t) =>
      t.menstrualFlow != null ||
      t.sleepHours != null ||
      t.sleepDetail != null ||
      t.restingHr != null ||
      t.hrv != null ||
      t.weightKg != null ||
      t.steps != null ||
      t.vo2max != null,
  );
  // Auch hier die verworfenen Felder melden — und zwar besonders hier: das ist
  // der Weg der Export-App, also der BEVORZUGTE. Sein Rohwert-Verhalten war
  // ueberhaupt der Grund fuer die Plausibilitaetsgrenzen (siehe
  // lib/appleHealthPayload.ts: bei fehlender Einheit kommt der Rohwert), und
  // ausgerechnet er verwarf die Rueckmeldung. Der Athlet sah "ok: true,
  // saved: 1" fuer einen Tag, dessen Schlafwert verworfen wurde.
  const verworfen =
    messwerte.length > 0
      ? await upsertHealthMetrics(
          userId,
          "Apple Health",
          messwerte.map((t) => ({
            date: t.date,
            sleepHours: t.sleepHours,
            sleepEndAt: t.sleepEndAt,
            sleepDetail: t.sleepDetail,
            restingHr: t.restingHr,
            hrv: t.hrv,
            weightKg: t.weightKg,
            steps: t.steps,
            vo2max: t.vo2max,
            menstrualFlow: t.menstrualFlow,
          })),
        )
      : [];

  let bilanzen = 0;
  for (const t of tage) {
    if (await speichereTagesbilanz(userId, t.date, t)) bilanzen++;
  }

  if (workouts.length > 0) {
    await upsertActivities(
      userId,
      workouts.map((w) => ({
        externalId: w.externalId,
        // Ortszeit, nicht UTC: dieselbe Route rechnet die Gesundheitsdaten
        // bewusst zonenrichtig (siehe Kommentar oben), die Trainings liefen
        // aber ueber toISOString(). Ein Training zwischen 00:00 und 02:00
        // landete damit auf dem VORTAG — es gruppiert dann nicht mehr mit der
        // Strava-Kopie (die Duplikat-Erkennung verlangt dasselbe Datum) und
        // faellt frueher aus dem Rueckblickfenster der Rueckmeldung.
        date: zurichDayKey(w.startedAt),
        title: w.name,
        type: w.name,
        distanceKm: w.distanceKm ?? 0,
        durationMin: w.durationMin,
        avgHr: w.avgHr,
        avgPaceMinPerKm: w.distanceKm && w.distanceKm > 0 ? w.durationMin / w.distanceKm : null,
        source: "Apple Health",
      })),
    );
  }

  const gesamt = messwerte.length + bilanzen + workouts.length;
  await merkeAppleHealthEingang(userId, {
    at: new Date().toISOString(),
    ergebnis: gesamt > 0 ? "gespeichert" : "ohne werte",
    gespeichert: gesamt,
    erkannt: erkannt.slice(0, 20),
    ignoriert: ignoriert.slice(0, 20),
  });

  // ── Apple Health hat keinen Pull-Sync — also muss der Push selbst anstossen ──
  //
  // Bis hierher schrieb diese Route Trainings und Gesundheitsdaten in die
  // Datenbank und war danach fertig. Fuer ein Konto mit NUR Apple Health hiess
  // das: nie eine Rueckmeldung nach dem Training, nie ein Naehrstoff-Hinweis.
  // Grund: `syncAllProviders` arbeitet die proaktiven Schritte nur ab, wenn es
  // mindestens eine pull-synchronisierbare Verbindung gab (`attemptedAny`), und
  // die Cron-Routen holen ihre Nutzerliste ueber `getUserIdsWithSyncableConnections`,
  // in der `apple_health` bewusst fehlt. Beides ist fuer sich richtig — die
  // Luecke war, dass der EINGANG selbst nichts ausloeste. Genau wie beim
  // Strava- und WHOOP-Webhook stoesst er das jetzt an.
  if (gesamt > 0) {
    try {
      const { dispatchProactiveCheck } = await import("@/lib/proactive");
      dispatchProactiveCheck(userId);
    } catch (err) {
      // Der Eingang selbst ist bereits gespeichert — ein fehlgeschlagener
      // Anstoss darf ihn nie als Fehler erscheinen lassen.
      console.error(`Apple Health: proaktiver Anstoss fuer ${userId} fehlgeschlagen:`, err);
    }
  }

  // ── Die Rueckmeldung nach dem Training braucht einen EIGENEN Aufruf ──
  //
  // Der Anstoss oben fuehrt zu runDueProactiveWork, und die Funktion ruft
  // sendPostWorkoutFeedback an KEINER Stelle auf — sie deckt Morgengruss,
  // Gesundheitsalarm, Naehrstoff-Hinweis und geplante Nachrichten ab. Der
  // Kommentar darueber versprach also etwas, das nicht eintrat: ein Konto mit
  // NUR Apple Health bekam weiterhin nie eine Rueckmeldung nach dem Training.
  //
  // Genau wie der Strava- und der WHOOP-Webhook ruft der Eingang sie deshalb
  // selbst auf — und nur, wenn tatsaechlich Trainings dabei waren. Kommen nur
  // Gesundheits- oder Naehrwerte, gibt es nichts einzuordnen.
  if (workouts.length > 0) {
    after(async () => {
      try {
        const { sendPostWorkoutFeedback } = await import("@/lib/sync");
        await sendPostWorkoutFeedback(userId);
      } catch (err) {
        console.error(`Apple Health: Rueckmeldung nach dem Training fuer ${userId} fehlgeschlagen:`, err);
      }
    });
  }
  return Response.json({
    ok: true,
    saved: gesamt,
    tage: messwerte.length,
    ernaehrungstage: bilanzen,
    trainings: workouts.length,
    erkannt,
    // Kein Fehler — nur der Hinweis, dass diese Metriken für uns keine
    // Bedeutung haben. In der App abwählen spart Übertragungsvolumen.
    ignoriert: ignoriert.slice(0, 40),
    ...(verworfen.length > 0
      ? { verworfen: verworfen.map((v) => `${v.feld}=${v.wert} (erwartet ${v.grenze})`) }
      : {}),
    // Ausdruecklich melden statt still zu schlucken: der Athlet hat die
    // Zyklus-Automatisierung in der App eingerichtet und wuesste sonst nie,
    // warum nichts ankommt. Ohne diesen Satz sieht ein wirksamer Riegel genau
    // aus wie ein kaputter Parser.
    ...(zyklusVerworfen > 0
      ? {
          zyklusVerworfen,
          zyklusHinweis:
            "Zyklusdaten kamen an, wurden aber NICHT gespeichert — dafür fehlt deine ausdrückliche Einwilligung. Du kannst sie in Sniixx unter «Mehr» → «Profil» → «Zyklusdaten» erteilen.",
        }
      : {}),
    ...(messwerte.length === 0 && bilanzen === 0 && workouts.length === 0
      ? {
          hinweis:
            "Verbindung steht, es kam aber kein für uns verwertbarer Wert an. Wähle in der App mindestens Sleep Analysis, Resting Heart Rate, Heart Rate Variability (und für Ernährung: Dietary Energy, Carbohydrates, Protein, Total Fat).",
        }
      : {}),
  });
}

export async function POST(req: Request) {
  const url = new URL(req.url);

  // Drei Eingabeformen, damit in der Kurzbefehle-App JEDE der drei
  // naheliegenden Einstellungen funktioniert: "Anfragetext: JSON",
  // "Anfragetext: Formular" und (über die GET-Variante oben) reine
  // URL-Parameter. Die Formular-Variante ist die mit Abstand einfachste,
  // weil dort jedes Feld eine eigene Zeile hat, in die sich eine Variable
  // per Fingertipp einsetzen lässt — statt sie mitten in einen langen
  // URL-Text schieben zu müssen.
  //
  // Der Body wird VOR der Token-Prüfung gelesen, weil das Token dort stehen
  // darf (siehe resolveUserId). Das ist unbedenklich: bis zur Prüfung
  // passiert nichts ausser Parsen.
  const contentType = req.headers.get("content-type") ?? "";
  let body: unknown;
  if (contentType.includes("application/x-www-form-urlencoded") || contentType.includes("multipart/form-data")) {
    const form = await req.formData();
    const date = String(form.get("date") ?? "").trim() || todayIsoZurich();
    body = {
      date,
      token: form.get("token"),
      sleepHours: toNumber(form.get("sleepHours")),
      restingHr: toNumber(form.get("restingHr")),
      hrv: toNumber(form.get("hrv")),
      bodyBattery: toNumber(form.get("bodyBattery")),
      weightKg: toNumber(form.get("weightKg")),
      steps: toNumber(form.get("steps")),
      vo2max: toNumber(form.get("vo2max")),
      calories: toNumber(form.get("calories")),
      carbs: toNumber(form.get("carbs")),
      protein: toNumber(form.get("protein")),
      fat: toNumber(form.get("fat")),
    };
  } else {
    try {
      body = await req.json();
    } catch {
      return Response.json({ error: "Ungültiges JSON." }, { status: 400 });
    }
  }

  const bodyToken = (body as { token?: unknown })?.token;
  const userId = await resolveUserId(req, url, bodyToken);
  if (!userId) {
    return Response.json({ error: "Ungültiges oder fehlendes Token." }, { status: 401 });
  }
  // Der Endpunkt hat ein eigenes Token statt einer Sitzung — ein geleaktes
  // Token darf trotzdem nicht unbegrenzt schreiben. 120 Anfragen in 10 Minuten
  // reichen jeder Export-App reichlich (sie schickt ein Bündel je Sync).
  const drossel = await pruefeUndZaehle("ingest", userId, INGEST_REGEL);
  if (!drossel.erlaubt) {
    return Response.json(
      { error: "Zu viele Anfragen in kurzer Zeit — kurz warten." },
      { status: 429, headers: retryAfter(drossel.sperreSekunden) },
    );
  }

  // Bevorzugter Weg: eine Export-App aus dem App Store schickt ihr eigenes
  // Format ({data:{metrics,workouts}}). Dann muss der Athlet nichts zuordnen —
  // kein Kurzbefehl, keine Feldnamen. Siehe lib/appleHealthPayload.ts.
  if (istAppleHealthPayload(body)) return verarbeiteAppPayload(userId, body);

  const raw = Array.isArray((body as { items?: unknown })?.items) ? (body as { items: unknown[] }).items : [body];
  if (raw.length > MAX_ITEMS) {
    return Response.json(
      { error: `Höchstens ${MAX_ITEMS} Einträge je Anfrage — teile den Versand auf.` },
      { status: 413 },
    );
  }
  // Fehlendes Datum heisst "heute" statt Fehler: die Automatisierung läuft
  // morgens für die vergangene Nacht, und ein vergessenes Datumsfeld soll den
  // Nutzer nicht mit einer Fehlermeldung zurücklassen (gleiche Regel wie in
  // der GET-Variante).
  const items = raw
    .filter((x): x is Record<string, unknown> => Boolean(x) && typeof x === "object")
    .map((x) => {
      const date = typeof x.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(x.date.trim())
        ? x.date.trim()
        : todayIsoZurich();
      const steps = toNumber(x.steps);
      return {
        date,
        // Werte tolerant lesen: Kurzbefehle schickt Zahlen je nach Aktion als
        // Text, teils mit Komma als Dezimaltrennzeichen oder mit Einheit.
        sleepHours: toNumber(x.sleepHours),
        restingHr: toNumber(x.restingHr),
        hrv: toNumber(x.hrv),
        bodyBattery: toNumber(x.bodyBattery),
        weightKg: toNumber(x.weightKg),
        steps: steps == null ? null : Math.round(steps),
        vo2max: toNumber(x.vo2max),
        // Kategorial, nicht numerisch: der Kurzbefehl liefert "Light"/"Medium"/
        // "Heavy" aus der Zyklus-Kategorie. flussAus deutet Text und verwirft
        // Zahlen — HealthKit und Health Connect zaehlen gegensaetzlich.
        menstrualFlow: flussAus(x.menstrualFlow ?? x.zyklus),
        calories: toNumber(x.calories),
        carbs: toNumber(x.carbs),
        protein: toNumber(x.protein),
        fat: toNumber(x.fat),
      };
    })
    .filter(
      (i) =>
        i.sleepHours != null ||
        i.restingHr != null ||
        i.hrv != null ||
        i.bodyBattery != null ||
        i.weightKg != null ||
        i.steps != null ||
        i.vo2max != null ||
        i.menstrualFlow != null ||
        i.calories != null ||
        i.carbs != null ||
        i.protein != null ||
        i.fat != null,
    );

  if (items.length === 0) {
    // Auch der Fehlschlag wird protokolliert: von aussen sieht "Anfrage kam an,
    // enthielt aber nichts" sonst genauso aus wie "nie etwas geschickt".
    await merkeAppleHealthEingang(userId, { at: new Date().toISOString(), ergebnis: "unlesbar" });
    return Response.json(
      { error: "Kein verwertbarer Wert erhalten (sleepHours, restingHr, hrv, bodyBattery oder calories/carbs/protein/fat)." },
      { status: 400 },
    );
  }

  // Messwerte und Tagesbilanz getrennt speichern: die Naehrwerte gehoeren in
  // die meals-Tabelle (als EIN Tageseintrag), nicht zu den Gesundheitsdaten.
  // Derselbe Art.-9-Riegel wie im App-Payload-Pfad. Er MUSS hier stehen und
  // nicht nur dort: ein zweiter Schreibweg ohne Pruefung waere ein Loch neben
  // der verriegelten Tuer — und genau diese Sorte vergessener Zweitpfad ist in
  // diesem Projekt schon mehrfach teuer geworden.
  const zyklusErlaubt = await hatZyklusEinwilligung(userId);
  let zyklusVerworfen = 0;
  if (!zyklusErlaubt) {
    for (const i of items) {
      if (i.menstrualFlow != null) {
        i.menstrualFlow = null;
        zyklusVerworfen++;
      }
    }
  }

  const messwerte = items.filter(
    (i) =>
      i.sleepHours != null ||
      i.restingHr != null ||
      i.hrv != null ||
      i.bodyBattery != null ||
      i.weightKg != null ||
      i.steps != null ||
      i.vo2max != null ||
      i.menstrualFlow != null,
  );
  const verworfen = messwerte.length > 0 ? await upsertHealthMetrics(userId, "Apple Health", messwerte) : [];

  let bilanzen = 0;
  for (const i of items) {
    if (await speichereTagesbilanz(userId, i.date, i)) bilanzen++;
  }

  return Response.json({
    ok: true,
    saved: messwerte.length + bilanzen,
    empfangen: items,
    ...(verworfen.length > 0
      ? { verworfen: verworfen.map((v) => `${v.feld}=${v.wert} (erwartet ${v.grenze})`) }
      : {}),
    ...(zyklusVerworfen > 0
      ? {
          zyklusVerworfen,
          zyklusHinweis:
            "Zyklusdaten kamen an, wurden aber NICHT gespeichert — dafür fehlt deine ausdrückliche Einwilligung. Du kannst sie in Sniixx unter «Mehr» → «Profil» → «Zyklusdaten» erteilen.",
        }
      : {}),
  });
}
