// Ingest-Endpunkt für Apple Health — da HealthKit keine Web-OAuth-API bietet,
// schickt eine iOS-Kurzbefehle-Automatisierung (siehe /verbindungen für die
// Anleitung) Gesundheitsdaten hierher, authentifiziert mit dem persönlichen
// Token aus lib/actions.ts connectAppleHealthAction().
//
// Erwarteter Body: ein Objekt ODER {"items": [Objekt, ...]}, jedes Objekt:
// { "date": "YYYY-MM-DD", "sleepHours"?: number, "restingHr"?: number,
//   "hrv"?: number, "bodyBattery"?: number }

import { createHash } from "node:crypto";
import { getUserIdByExternalId, upsertHealthMetrics } from "@/lib/repo";
// Zurich statt UTC: der iOS-Kurzbefehl laeuft oft frueh morgens. Zwischen
// Mitternacht und 02 Uhr Sommerzeit lieferte das UTC-Datum den VORTAG — der
// Schlafwert landete dann auf dem falschen Tag, und genau davon haengt die
// Aufwach-Erkennung des Morgen-Briefings ab.
import { todayIsoZurich } from "@/lib/time";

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

// GET-Variante für die Kurzbefehle-Automatisierung: alle Werte als
// Query-Parameter, kein Header, kein Body. Beispiel:
//   .../ingest?token=XXX&date=2026-07-26&sleepHours=7.5&restingHr=48
export async function GET(req: Request) {
  const url = new URL(req.url);
  const userId = await resolveUserId(req, url);
  if (!userId) return Response.json({ error: "Ungültiges oder fehlendes Token." }, { status: 401 });

  // Ohne Datum: heutiges Datum annehmen — die Automatisierung läuft morgens
  // für die vergangene Nacht, und ein fehlendes Datum soll den Nutzer nicht
  // mit einem Fehler zurücklassen.
  const date = url.searchParams.get("date")?.trim() || todayIsoZurich();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return Response.json({ error: "date muss YYYY-MM-DD sein." }, { status: 400 });
  }

  const item = {
    date,
    sleepHours: numberParam(url, "sleepHours"),
    restingHr: numberParam(url, "restingHr"),
    hrv: numberParam(url, "hrv"),
    bodyBattery: numberParam(url, "bodyBattery"),
  };
  if (item.sleepHours == null && item.restingHr == null && item.hrv == null && item.bodyBattery == null) {
    // BEWUSST kein Fehler: genau so sieht der erste Testlauf aus, wenn die
    // Platzhalter (SCHLAF/RUHEPULS/HRV) noch nicht durch Variablen ersetzt
    // sind. Der Nutzer soll dabei bestätigt bekommen, dass Adresse und Token
    // stimmen — und getrennt davon sehen, dass nur noch die Werte fehlen. Eine
    // rote Fehlermeldung an dieser Stelle war der Grund, warum die Einrichtung
    // als "kompliziert" empfunden wurde.
    return Response.json({
      ok: true,
      saved: 0,
      date,
      hinweis:
        "Verbindung steht — es kam nur noch kein Messwert an. Ersetze im Kurzbefehl die Platzhalter SCHLAF/RUHEPULS/HRV durch die jeweilige Gesundheits-Variable.",
    });
  }

  await upsertHealthMetrics(userId, "Apple Health", [item]);
  return Response.json({ ok: true, saved: 1, date, gespeichert: item });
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

  const raw = Array.isArray((body as { items?: unknown })?.items) ? (body as { items: unknown[] }).items : [body];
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
      return {
        date,
        // Werte tolerant lesen: Kurzbefehle schickt Zahlen je nach Aktion als
        // Text, teils mit Komma als Dezimaltrennzeichen oder mit Einheit.
        sleepHours: toNumber(x.sleepHours),
        restingHr: toNumber(x.restingHr),
        hrv: toNumber(x.hrv),
        bodyBattery: toNumber(x.bodyBattery),
      };
    })
    .filter((i) => i.sleepHours != null || i.restingHr != null || i.hrv != null || i.bodyBattery != null);

  if (items.length === 0) {
    return Response.json(
      { error: "Kein verwertbarer Messwert erhalten (sleepHours, restingHr, hrv oder bodyBattery)." },
      { status: 400 },
    );
  }

  await upsertHealthMetrics(userId, "Apple Health", items);

  return Response.json({ ok: true, saved: items.length, empfangen: items });
}
