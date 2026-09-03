// Oura Ring API v2 (OAuth 2.0) — https://cloud.ouraring.com/docs
// App anlegen: https://cloud.ouraring.com/oauth/applications (Redirect-URI unten).
//
// WICHTIG: Wie lib/garmin.ts und lib/whoop.ts nach bestem Wissen implementiert,
// aber UNGETESTET — kein eigener Oura-Entwickler-Zugang vorhanden. Vor
// produktivem Einsatz Endpunkte/Feldnamen gegen die aktuelle Oura-API-Doku
// prüfen.

function appUrl(): string {
  return process.env.APP_URL ?? "http://localhost:3000";
}

const AUTHORIZE_URL = "https://cloud.ouraring.com/oauth/authorize";
const TOKEN_URL = "https://api.ouraring.com/oauth/token";
const API_BASE = "https://api.ouraring.com/v2";

import { todayIsoZurich } from "./time";
import { anbieterFetch, tokenFetch, apiUrl } from "./anbieterFetch";

export function ouraAuthorizeUrl(state: string): string {
  const params = new URLSearchParams({
    client_id: process.env.OURA_CLIENT_ID ?? "",
    redirect_uri: `${appUrl()}/api/connections/oura/callback`,
    response_type: "code",
    // Die Scope-Namen stammen aus Ouras OpenAPI-Spec (components.securitySchemes),
    // nicht aus der Prosa-Doku: daily, heartrate, personal, workout, session, tag,
    // spo2Daily, email.
    //
    // Vorher stand hier nur "daily heartrate" — und damit waren zwei Dinge
    // strukturell tot, ohne dass es auffiel:
    //   * /usercollection/personal_info braucht "personal". Das Gewicht konnte
    //     also nie ankommen, und das .catch() beim Abruf machte den 403
    //     unsichtbar. Grösse, Alter und Geschlecht speisen die
    //     Kalorienrechnung (lib/tdee.ts) — der Coach musste sie erfragen.
    //   * get_oura_sessions ruft /session und /enhanced_tag. Ohne "session"
    //     und "tag" konnte das Werkzeug nur "keine Sitzungen oder Notizen"
    //     antworten — von einem echten Leerbefund nicht zu unterscheiden.
    //
    // "workout" ist Vorrat: Oura ist die einzige Quelle ohne Aktivitäts-Sync,
    // und ein nachträglich ergänzter Scope würde JEDEN verbundenen Athleten
    // zur Neu-Autorisierung zwingen. Heute ist niemand verbunden — das ist der
    // einzige Zeitpunkt, an dem das nichts kostet.
    //
    // Bewusst NICHT dabei: "email" (brauchen wir nicht) und "spo2Daily"
    // (kein Leser im Code — ein Scope ohne Verwendung vergrössert nur den
    // Zustimmungsbildschirm).
    scope: "daily heartrate personal session tag workout",
    state,
  });
  return `${AUTHORIZE_URL}?${params.toString()}`;
}

type OuraTokenResponse = {
  access_token: string;
  refresh_token: string;
  expires_in: number; // Sekunden
};

export async function exchangeOuraCode(code: string): Promise<OuraTokenResponse> {
  const res = await tokenFetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "authorization_code",
      client_id: process.env.OURA_CLIENT_ID ?? "",
      client_secret: process.env.OURA_CLIENT_SECRET ?? "",
      code,
      redirect_uri: `${appUrl()}/api/connections/oura/callback`,
    }),
  });
  if (!res.ok) throw new Error(`Oura-Token-Austausch fehlgeschlagen: ${res.status}`);
  return res.json();
}

export async function refreshOuraToken(refreshToken: string): Promise<OuraTokenResponse> {
  const res = await tokenFetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "refresh_token",
      client_id: process.env.OURA_CLIENT_ID ?? "",
      client_secret: process.env.OURA_CLIENT_SECRET ?? "",
      refresh_token: refreshToken,
    }),
  });
  if (!res.ok) throw new Error(`Oura-Token-Refresh fehlgeschlagen: ${res.status}`);
  return res.json();
}

type OuraReadinessDay = { day: string; score?: number };
type OuraSleepDoc = {
  day: string;
  // "long_sleep" = die Nacht, daneben "late_nap"/"early_nap"/"rest"/"deleted".
  // Ohne diese Unterscheidung ueberschrieb ein Mittagsschlaf die Nacht, weil
  // Oura mehrere Dokumente pro Tag liefert und die Map den letzten gewinnen
  // liess. WHOOP, Polar und Suunto filtern Nickerchen bereits aus.
  type?: string;
  total_sleep_duration?: number;
  average_hrv?: number;
  average_heart_rate?: number;
  lowest_heart_rate?: number;
  // Ende der Nacht — daran haengt die Aufwach-Erkennung ("seit X Minuten
  // wach"). Ohne diesen Wert faellt ein Oura-Athlet auf die schwaechere
  // Stabilitaets-Naeherung zurueck.
  bedtime_end?: string;
};
type OuraPersonalInfo = { weight?: number };

async function ouraGet<T>(path: string, accessToken: string): Promise<T> {
  const res = await anbieterFetch(apiUrl(API_BASE, path), { headers: { Authorization: `Bearer ${accessToken}` } });
  if (!res.ok) throw new Error(`Oura-Abruf fehlgeschlagen (${path}): ${res.status}`);
  return res.json();
}

export async function fetchOuraDailyMetrics(accessToken: string, sinceIso: string) {
  // Zurich statt UTC: sonst fragt der Sync zwischen Mitternacht und 02 Uhr
  // Sommerzeit den Vortag als Endedatum ab und laesst den heutigen Tag aus.
  const todayIso = todayIsoZurich();
  // Best effort, aber NICHT stumm: ein 403 hiesse "Scope fehlt", und das
  // gehoert ins Log — sonst sieht es aus wie ein Leerbefund (genau der
  // Fehler, der das Gewicht hier monatelang unsichtbar gemacht hat).
  const bestEffort = (was: string) => (err: unknown) => {
    console.warn(`Oura: ${was} nicht abrufbar:`, err instanceof Error ? err.message : err);
    return null;
  };
  const [readiness, sleep, person, aktivitaet, vo2] = await Promise.all([
    ouraGet<{ data: OuraReadinessDay[] }>(`/usercollection/daily_readiness?start_date=${sinceIso}&end_date=${todayIso}`, accessToken),
    ouraGet<{ data: OuraSleepDoc[] }>(`/usercollection/sleep?start_date=${sinceIso}&end_date=${todayIso}`, accessToken),
    // Gewicht ist eine Momentaufnahme, kein Tageswert — best effort, ein
    // Fehler hier darf Schlaf und Erholung nicht mitreissen.
    ouraGet<OuraPersonalInfo>(`/usercollection/personal_info`, accessToken).catch(bestEffort("personal_info")),
    // Schritte und VO2max, damit die Zahlenreihe auf dem Dashboard bei jedem
    // Geraet dasselbe zeigt. Beide Routen liegen laut OpenAPI 1.37 unter dem
    // Scope "daily" ("Daily summaries of sleep, activity and readiness"),
    // den wir seit jeher anfordern — kein Athlet muss neu autorisieren.
    // Feldnamen aus der Spezifikation: daily_activity.steps, vO2_max.vo2_max,
    // beide mit `day`.
    ouraGet<{ data: OuraDailyActivity[] }>(`/usercollection/daily_activity?start_date=${sinceIso}&end_date=${todayIso}`, accessToken).catch(
      bestEffort("daily_activity"),
    ),
    ouraGet<{ data: OuraVo2Max[] }>(`/usercollection/vO2_max?start_date=${sinceIso}&end_date=${todayIso}`, accessToken).catch(bestEffort("vO2_max")),
  ]);

  const stepsByDate = new Map<string, number>();
  for (const a of aktivitaet?.data ?? []) {
    if (typeof a?.day !== "string" || typeof a.steps !== "number" || !Number.isFinite(a.steps) || a.steps < 0) continue;
    // Mehrere Dokumente an einem Tag: der hoechste Stand ist der spaeteste.
    stepsByDate.set(a.day, Math.max(stepsByDate.get(a.day) ?? 0, Math.round(a.steps)));
  }
  const vo2ByDate = new Map<string, number>();
  for (const v of vo2?.data ?? []) {
    if (typeof v?.day !== "string" || typeof v.vo2_max !== "number" || !Number.isFinite(v.vo2_max) || v.vo2_max <= 0) continue;
    vo2ByDate.set(v.day, Math.round(v.vo2_max * 10) / 10);
  }

  // NUR die Nacht, nicht jedes Schlafdokument. Oura liefert pro Tag mehrere
  // (Nickerchen, kurze Ruhephasen); die alte Map liess schlicht den letzten
  // gewinnen — ein Mittagsschlaf ueberschrieb damit die Nacht.
  const istNacht = (s: OuraSleepDoc) => !s.type || s.type === "long_sleep" || s.type === "sleep";
  const sleepByDate = new Map<string, OuraSleepDoc>();
  for (const s of sleep.data ?? []) {
    if (!istNacht(s)) continue;
    const vorhanden = sleepByDate.get(s.day);
    // Bei mehreren Nacht-Dokumenten die laengste nehmen statt der letzten.
    if (!vorhanden || (s.total_sleep_duration ?? 0) > (vorhanden.total_sleep_duration ?? 0)) {
      sleepByDate.set(s.day, s);
    }
  }

  // ITERIEREN UEBER BEIDE QUELLEN, nicht nur ueber Readiness.
  //
  // Vorher lief die Schleife allein ueber die Readiness-Tage. Lag fuer einen
  // Tag ein Schlafdokument vor, aber kein Readiness-Score, wurden Schlaf,
  // Ruhepuls UND HRV dieses Tages ersatzlos verworfen — Daten, die Oura
  // geliefert hat und die in der Datenbank nie ankamen.
  const readinessByDate = new Map((readiness.data ?? []).map((r) => [r.day, r]));
  // Auch Tage, die NUR Schritte oder eine VO2max tragen: heute hat meist
  // noch keine fertige Nacht, aber schon einen Schrittzaehler.
  const tage = [...new Set([...readinessByDate.keys(), ...sleepByDate.keys(), ...stepsByDate.keys(), ...vo2ByDate.keys()])].sort();

  const weightKg =
    person?.weight != null && person.weight > 20 && person.weight < 300
      ? Math.round(person.weight * 10) / 10
      : null;

  return tage.map((tag, i) => {
    const s = sleepByDate.get(tag);
    const r = readinessByDate.get(tag);
    const ende = s?.bedtime_end ? Date.parse(s.bedtime_end) : NaN;
    return {
      date: tag,
      sleepHours: s?.total_sleep_duration != null ? Math.round((s.total_sleep_duration / 3600) * 10) / 10 : null,
      restingHr: s?.lowest_heart_rate != null ? Math.round(s.lowest_heart_rate) : s?.average_heart_rate != null ? Math.round(s.average_heart_rate) : null,
      hrv: s?.average_hrv ?? null,
      bodyBattery: r?.score ?? null,
      sleepEndAt: Number.isFinite(ende) ? new Date(ende) : null,
      // Nur auf den neuesten Tag legen: Oura fuehrt das Gewicht als aktuellen
      // Profilwert, nicht als Messreihe — es auf jeden Tag zu schreiben waere
      // eine erfundene Historie.
      weightKg: i === tage.length - 1 ? weightKg : null,
      steps: stepsByDate.get(tag) ?? null,
      vo2max: vo2ByDate.get(tag) ?? null,
    };
  });
}

type OuraDailyActivity = { day: string; steps?: number | null };
type OuraVo2Max = { day: string; vo2_max?: number | null };

/** Roher Abruf fuer die Live-Werkzeuge (Phase 10) — ueber denselben Helfer wie der Sync. */
export async function ouraRawGet<T>(pfad: string, accessToken: string): Promise<T> {
  return ouraGet<T>(pfad, accessToken);
}
