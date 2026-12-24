// Garmin, nachgestellt: ein kleiner Server hinter `fetch`, der Buch fuehrt. Am Ende
// zaehlt, was auf der Uhr LIEGT, nicht was wir gerufen haben. Fuer alle Tests, die ein
// Training auf die Uhr schicken; die Datenbank dahinter ist die echte (lokale).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

/** Was ein Athlet beim Verbinden freigibt. */
export const RECHTE = ["ACTIVITY_EXPORT", "HEALTH_EXPORT", "WORKOUT_IMPORT"];

/**
 * Vor dem ersten `await import("../db/index.ts")` aufrufen: Datenbank und Schluessel aus
 * .env.local, und der Garmin-Zugang der App ist eingerichtet.
 */
export function testUmgebung() {
  for (const zeile of readFileSync(new URL("../.env.local", import.meta.url), "utf8").split("\n")) {
    const i = zeile.indexOf("=");
    if (i < 0) continue;
    const name = zeile.slice(0, i).trim();
    if (name === "DATABASE_URL" || name === "ENCRYPTION_KEY") process.env[name] = zeile.slice(i + 1).trim().replace(/^"|"$/g, "");
  }
  const ziel = process.env.DATABASE_URL ?? "";
  if (!ziel.includes("@localhost") && !ziel.includes("@127.0.0.1")) {
    throw new Error("Dieser Test legt Zeilen an — er laeuft nur gegen eine lokale Datenbank.");
  }
  process.env.GARMIN_CLIENT_ID = "unsere-id";
  process.env.GARMIN_CLIENT_SECRET = "s";
}

/** Die Zeile in `connections`, wie sie nach dem Verbinden dasteht. Der Zugang heisst «zugang», wie im Server. */
export async function garminVerbindung(userId, { meta = {}, ...werte } = {}) {
  const { encrypt } = await import("../lib/vault.ts");
  return {
    userId, provider: "garmin", accessTokenEnc: encrypt("zugang"), refreshTokenEnc: encrypt("neu"), expiresAt: new Date(Date.now() + 86_400_000),
    externalId: `garmin-${userId}`, meta: { weg: "offiziell", garminRechte: RECHTE, ...meta }, ...werte,
  };
}

/** Eine Zeile aus der Zeit des Passwort-Logins: keine Marke, als Kennung die E-Mail-Adresse. */
export async function alteGarminVerbindung(userId, werte = {}) {
  const { encrypt } = await import("../lib/vault.ts");
  return { userId, provider: "garmin", accessTokenEnc: encrypt('{"sitzung":"alt"}'), externalId: "alt@example.invalid", meta: {}, ...werte };
}

const echtesFetch = globalThis.fetch;
/**
 * Eine Bibliothek (`trainings`) und ein Kalender (`termine`), dazu die Liste der Anfragen (`log`)
 * und davon die Eingriffe (`taten`): ["create", Training], ["schedule", Termin], ["unschedule", Kennung], ["delete", Kennung].
 * `stoere(name, mal, tu, rumpf)` greift vor jeder Antwort ein: gibt es eine Antwort zurueck, gilt
 * diese; `tu()` fuehrt die Anfrage aus. `terminAntwort` formt die Antwort aufs Einplanen.
 */
export function garminServer(t, { rechte = RECHTE, stoere = () => null, terminAntwort = (id) => id } = {}) {
  const g = { trainings: new Map(), termine: new Map(), log: [], taten: [], naechste: 1000 };
  t.after(() => {
    globalThis.fetch = echtesFetch;
  });
  globalThis.fetch = async (url, init = {}) => {
    const u = new URL(String(url));
    assert.equal(u.origin, "https://apis.garmin.com");
    assert.equal(init.headers.Authorization, "Bearer zugang");
    const methode = init.method ?? "GET";
    const name = `${methode} ${u.pathname.replace(/\d{2,}/, "#")}`;
    g.log.push(name);
    const rumpf = init.body ? JSON.parse(init.body) : null;
    const id = u.pathname.split("/").pop();
    if (methode === "DELETE") g.taten.push([u.pathname.includes("/schedule/") ? "unschedule" : "delete", id]);
    else if (name === "POST /workoutportal/workout/v2") g.taten.push(["create", rumpf]);
    else if (name === "POST /training-api/schedule/") g.taten.push(["schedule", rumpf]);
    const tu = () => {
      if (u.pathname.endsWith("/user/permissions")) return Response.json({ permissions: rechte });
      if (name === "POST /workoutportal/workout/v2") {
        const neu = ++g.naechste;
        g.trainings.set(String(neu), rumpf);
        return Response.json({ ...rumpf, workoutId: neu });
      }
      if (name === "POST /training-api/schedule/") {
        assert.equal(typeof rumpf.workoutId, "number");
        const neu = ++g.naechste;
        g.termine.set(String(neu), { scheduleId: neu, workoutId: rumpf.workoutId, date: rumpf.date });
        return Response.json(terminAntwort(neu));
      }
      if (u.pathname === "/training-api/schedule") return Response.json([...g.termine.values()].filter((x) => x.date >= u.searchParams.get("startDate") && x.date <= u.searchParams.get("endDate")));
      const wo = u.pathname.includes("/schedule/") ? g.termine : g.trainings;
      if (!wo.has(id)) return Response.json({ errorMessage: "not yours" }, { status: g.wegStatus ?? 404 });
      if (methode === "DELETE") return wo.delete(id), new Response(null, { status: 204 });
      return Response.json(wo.get(id));
    };
    return (await stoere(name, g.log.filter((x) => x === name).length, tu, rumpf)) ?? tu();
  };
  return g;
}

/** Was angelegt wurde, in der Reihenfolge der Anfragen. */
export const angelegt = (g) => g.taten.filter(([was]) => was === "create").map(([, training]) => training);
/** Die Reihenfolge der Eingriffe: «unschedule:78», «delete:77», «create», «schedule». */
export const reihenfolge = (g) => g.taten.map(([was, womit]) => (typeof womit === "string" ? `${was}:${womit}` : was));
/** «Zu viele Anfragen», mit einer Pause, die niemand abwartet. */
export const zuViele = () => new Response("", { status: 429, headers: { "retry-after": "600" } });
/** Garmin lehnt das Training selbst ab. */
export const abgelehnt = () => Response.json({ errorMessage: "invalid" }, { status: 400 });

/** Was im Kalender der Uhr liegt: [Datum, Titel]. */
export const aufDerUhr = (g) => [...g.termine.values()].map((x) => [x.date, g.trainings.get(String(x.workoutId))?.workoutName]);
