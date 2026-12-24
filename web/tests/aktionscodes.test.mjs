// Aktionscodes (lib/aktionscodes.ts, lib/codeEinloesen.ts): ein Code für
// viele, gedruckt auf dem Chlauslauf-Flyer. Die Regeln, die über die Probezeit
// entscheiden, werden AUSGEFÜHRT, gegen die lokale Datenbank; die Verdrahtung
// der beiden Registrierungswege, der Weg über Google und der Flyer werden am
// Quelltext gehalten.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import vm from "node:vm";

const ENV = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
for (const zeile of ENV.split(String.fromCharCode(10))) {
  if (zeile.startsWith("DATABASE_URL=")) {
    process.env.DATABASE_URL = zeile.slice("DATABASE_URL=".length).trim().replace(/^"|"$/g, "");
  }
}
if (!(process.env.DATABASE_URL ?? "").match(/@(localhost|127\.0\.0\.1)/)) {
  throw new Error("Dieser Test legt Zeilen an — nur gegen eine lokale Datenbank.");
}
process.env.ENCRYPTION_KEY ??= "0".repeat(64);

// Alle Importe vor dem ersten Test (tests: Import-Wettlauf mit DB-Tests).
const { AKTIONSCODES, aktionscodeLage, bonusTageFuer, gueltigBisText, normalisiereAktionscode } = await import("../lib/aktionscodes.ts");
const { pruefeCode, wendeAktionscodeAn, herkunftAusAktionscode, zaehleAktionscodeAnmeldungen, abgelaufenMeldung } = await import("../lib/codeEinloesen.ts");
const { PROBEZEIT_TAGE, probezeitTageFuer } = await import("../lib/probezeit.ts");
const { kontaktAus, kanalAusKontakt } = await import("../lib/marketing/herkunft.ts");
const { legeHerkunftAn } = await import("../lib/marketing/herkunftRepo.ts");
const { erzeugeEinladung } = await import("../lib/invites.ts");
const { qrZiel } = await import("../../druck/qrZiel.mjs");
// Entschieden (Fynn, 06.11.2026), nicht aus qrZiel.mjs gelesen — sonst prüfte
// der Test die Datei gegen sich selbst.
const WEBSITE_HERKUNFT = "https://sniixx.com";
const { db } = await import("../db/index.ts");
const { users, athleteProfiles, inviteCodes, marketingHerkunft } = await import("../db/schema.ts");
const { eq } = await import("drizzle-orm");

const quelle = (pfad) => readFileSync(new URL(`../${pfad}`, import.meta.url), "utf8");
const CHLAUS = AKTIONSCODES.find((a) => a.code === "CHLAUSLAUF");
// Nach dem Stichtag der 14-Tage-Probezeit (05.11.2026) und davor.
const NACH_STICHTAG = new Date("2026-11-10T07:00:00Z");
const VOR_STICHTAG = new Date("2026-11-04T07:00:00Z");

async function konto() {
  const [u] = await db.insert(users).values({ email: `aktion-${randomUUID()}@example.invalid`, name: "Aktion" }).returning({ id: users.id });
  await db.insert(athleteProfiles).values({ userId: u.id });
  return u.id;
}
const weg = (...ids) => Promise.all(ids.map((id) => db.delete(users).where(eq(users.id, id))));
const bonusVon = async (id) => (await db.select({ b: athleteProfiles.probezeitBonusTage }).from(athleteProfiles).where(eq(athleteProfiles.userId, id)))[0].b;

// ── DIE REGELN ─────────────────────────────────────────────────────────────

test("CHLAUSLAUF steht in der Liste: 30 Tage, gültig bis 31. Januar 2027 (Fynn, 04.11.2026)", () => {
  assert.ok(CHLAUS, "der Code des Chlauslauf-Flyers fehlt");
  assert.equal(CHLAUS.gesamtTage, 30);
  assert.equal(CHLAUS.gueltigBis, "2027-01-31");
  assert.equal(gueltigBisText(CHLAUS), "31. Januar 2027");
});

test("gültig bis und mit dem letzten Tag in Zürich, nicht in UTC", () => {
  // 31.01. 23:59 in Zürich (Winterzeit, UTC+1) gilt noch …
  assert.equal(aktionscodeLage("CHLAUSLAUF", new Date("2027-01-31T22:59:00Z")).gueltig, true);
  // … um Mitternacht dort nicht mehr, obwohl es in UTC noch der 31. ist.
  assert.equal(aktionscodeLage("CHLAUSLAUF", new Date("2027-01-31T23:00:00Z")).gueltig, false);
  assert.equal(aktionscodeLage("CHLAUSLAUF", new Date("2026-12-05T10:00:00Z")).gueltig, true);
});

test("getippt wie auch immer: klein, mit Leerzeichen oder Bindestrich", () => {
  for (const eingabe of ["chlauslauf", " Chlauslauf ", "CHLAUS-LAUF", "chlaus lauf"]) {
    assert.equal(aktionscodeLage(eingabe, NACH_STICHTAG)?.aktion.code, "CHLAUSLAUF", eingabe);
  }
  assert.equal(aktionscodeLage("ABCDEFGH", NACH_STICHTAG), null, "ein Einladungscode ist kein Aktionscode");
  assert.equal(aktionscodeLage("", NACH_STICHTAG), null);
});

test("die Probezeit INSGESAMT bleibt 30 — 16 Tage dazu bei 14, nichts beim Bestand mit 30", () => {
  assert.equal(PROBEZEIT_TAGE, 14, "die Probezeit hat sich geändert — der Bonus folgt ihr, die 30 bleiben");
  assert.equal(bonusTageFuer(CHLAUS, 14), 16);
  assert.equal(probezeitTageFuer({ registriertAm: NACH_STICHTAG, bonusTage: bonusTageFuer(CHLAUS, 14) }), 30);
  assert.equal(bonusTageFuer(CHLAUS, 30), 0, "wer vor dem Stichtag registriert ist, hat die 30 schon");
  assert.equal(bonusTageFuer(CHLAUS, 45), 0, "nie negativ");
});

test("jeder Aktionscode: gedruckte Form, mehr Tage als die Probezeit, eine Kampagne, die zählt", () => {
  const codes = new Set();
  for (const a of AKTIONSCODES) {
    assert.equal(a.code, normalisiereAktionscode(a.code), `${a.code}: so, wie er eingetippt ankommt`);
    assert.ok(!codes.has(a.code), `${a.code} doppelt`);
    codes.add(a.code);
    assert.ok(a.gesamtTage > PROBEZEIT_TAGE, `${a.code}: ${a.gesamtTage} Tage sind kein Angebot`);
    assert.match(a.gueltigBis, /^\d{4}-\d{2}-\d{2}$/);
    const kanal = kanalAusKontakt(kontaktAus(new URLSearchParams(a.kampagne), NACH_STICHTAG));
    assert.ok(kanal, `${a.code}: die Kampagne landet in keinem Kanal`);
    // Nie mit einem Einladungscode zu verwechseln: die haben 8 Zeichen ohne
    // I, L, O, 0 und 1 (lib/invites.ts) — sonst würde pruefeCode eine
    // Einladung als Aktion lesen.
    assert.ok(a.code.length !== 8 || /[ILO01]/.test(a.code), `${a.code} sieht aus wie ein Einladungscode`);
  }
});

test("ein abgelaufener Code sagt, bis wann er galt — und wie es ohne geht", () => {
  const meldung = abgelaufenMeldung(CHLAUS);
  assert.match(meldung, /CHLAUSLAUF/);
  assert.match(meldung, /31\. Januar 2027/);
  assert.match(meldung, /ohne Code/);
});

// ── GEGEN DIE DATENBANK ────────────────────────────────────────────────────

test("pruefeCode: kein Code, Aktionscode, Einladung (eingelöst), Unsinn, abgelaufen", async () => {
  assert.deepEqual(await pruefeCode("", NACH_STICHTAG), { art: "keiner" });
  assert.deepEqual(await pruefeCode(undefined, NACH_STICHTAG), { art: "keiner" });
  const aktion = await pruefeCode("chlauslauf", NACH_STICHTAG);
  assert.equal(aktion.art, "aktion");
  assert.equal(aktion.aktion.code, "CHLAUSLAUF");
  assert.equal((await pruefeCode("chlauslauf", new Date("2027-02-01T08:00:00Z"))).art, "abgelaufen");
  assert.equal((await pruefeCode(`X${randomUUID().slice(0, 7)}`, NACH_STICHTAG)).art, "ungueltig");

  const werber = await konto();
  try {
    const code = await erzeugeEinladung(werber, "Aktionscode-Test", "admin");
    const einladung = await pruefeCode(code.toLowerCase(), NACH_STICHTAG);
    assert.equal(einladung.art, "einladung");
    assert.equal(einladung.daten.code, code);
    const [zeile] = await db.select({ am: inviteCodes.usedAt }).from(inviteCodes).where(eq(inviteCodes.code, code));
    assert.ok(zeile.am, "pruefeCode muss die Einladung einlösen — atomar, wie vorher in der Route");
    assert.equal((await pruefeCode(code, NACH_STICHTAG)).art, "ungueltig", "eine Einladung gilt genau einmal");
  } finally {
    await db.delete(inviteCodes).where(eq(inviteCodes.createdBy, werber));
    await weg(werber);
  }
});

test("wendeAktionscodeAn: ein neues Konto bekommt 16 Tage dazu, ein Bestandskonto nichts", async () => {
  const neu = await konto();
  const alt = await konto();
  try {
    assert.equal(await wendeAktionscodeAn(neu, CHLAUS, NACH_STICHTAG), 16);
    assert.equal(await bonusVon(neu), 16);
    assert.equal(await wendeAktionscodeAn(alt, CHLAUS, VOR_STICHTAG), 0);
    assert.equal(await bonusVon(alt), 0, "vor dem Stichtag gelten ohnehin 30 Tage");
  } finally {
    await weg(neu, alt);
  }
});

test("wer den Code eintippt statt zu scannen, zählt zur Kampagne des Flyers", async () => {
  const id = await konto();
  try {
    const vorher = (await zaehleAktionscodeAnmeldungen()).get("CHLAUSLAUF");
    await legeHerkunftAn({ userId: id, herkunft: herkunftAusAktionscode(CHLAUS, NACH_STICHTAG), empfohlen: false, einwilligung: false, jetzt: NACH_STICHTAG });
    const [h] = await db.select().from(marketingHerkunft).where(eq(marketingHerkunft.userId, id));
    assert.equal(h.kanal, "runclub");
    assert.equal(h.kampagne, "flyer-chlauslauf-niederrohrdorf");
    assert.equal((await zaehleAktionscodeAnmeldungen()).get("CHLAUSLAUF"), vorher + 1, "/admin zählt die Anmeldung");
  } finally {
    await weg(id);
  }
});

test("erst gegoogelt, dann den Code eingetippt: der Kanal bleibt Google, /admin zählt ihn trotzdem (09.12.2026)", async () => {
  // So kam am 09.12.2026 das erste Chlauslauf-Konto: das Cookie brachte die
  // Google-Suche mit, die Kampagne des Flyers fehlte, der Zähler blieb bei 0.
  const google = { am: NACH_STICHTAG.toISOString(), seite: "/", verweis: "www.google.com" };
  const mitCode = await konto();
  const ohneCode = await konto();
  try {
    const vorher = (await zaehleAktionscodeAnmeldungen()).get("CHLAUSLAUF");
    await legeHerkunftAn({ userId: mitCode, herkunft: { erster: google, letzter: google }, empfohlen: false, aktionscode: CHLAUS.code, einwilligung: false, jetzt: NACH_STICHTAG });
    await legeHerkunftAn({ userId: ohneCode, herkunft: { erster: google, letzter: google }, empfohlen: false, einwilligung: false, jetzt: NACH_STICHTAG });
    const [h] = await db.select().from(marketingHerkunft).where(eq(marketingHerkunft.userId, mitCode));
    assert.equal(h.kanal, "google-suche", "der Code ändert die Herkunft nicht");
    assert.equal(h.kampagne, null);
    assert.equal(h.aktionscode, "CHLAUSLAUF");
    const [o] = await db.select().from(marketingHerkunft).where(eq(marketingHerkunft.userId, ohneCode));
    assert.equal(o.aktionscode, null);
    assert.equal((await zaehleAktionscodeAnmeldungen()).get("CHLAUSLAUF"), vorher + 1, "nur das Konto mit dem Code zählt");
  } finally {
    await weg(mitCode, ohneCode);
  }
});

test("über den Flyer UND mit dem Code: das Konto zählt einmal, nicht zweimal", async () => {
  const id = await konto();
  try {
    const vorher = (await zaehleAktionscodeAnmeldungen()).get("CHLAUSLAUF");
    await legeHerkunftAn({ userId: id, herkunft: herkunftAusAktionscode(CHLAUS, NACH_STICHTAG), empfohlen: false, aktionscode: CHLAUS.code, einwilligung: false, jetzt: NACH_STICHTAG });
    assert.equal((await zaehleAktionscodeAnmeldungen()).get("CHLAUSLAUF"), vorher + 1);
  } finally {
    await weg(id);
  }
});

// ── VERDRAHTUNG ────────────────────────────────────────────────────────────

test("beide Registrierungswege: Code prüfen VOR dem Anlegen, Bonus DANACH, Herkunft mit Ersatz", () => {
  for (const [datei, anlegen] of [
    ["app/api/auth/signup/route.ts", "db.insert(users)"],
    ["lib/willkommenAction.ts", "db.insert(users)"],
  ]) {
    const t = quelle(datei);
    const pruefen = t.indexOf("pruefeCode(");
    const angelegt = t.indexOf(anlegen);
    const bonus = t.indexOf("wendeAktionscodeAn(");
    assert.ok(pruefen > 0 && angelegt > pruefen, `${datei}: der Code muss VOR dem Anlegen geprüft werden`);
    assert.ok(bonus > angelegt, `${datei}: der Bonus eines Aktionscodes fehlt oder kommt vor dem Konto`);
    assert.match(t, /herkunftAusAktionscode\(aktion\)/, `${datei}: ohne Cookie fehlt die Kampagne des Codes`);
    assert.match(t, /aktionscode: aktion\?\.code \?\? null/, `${datei}: der eingelöste Code fehlt in der Herkunft — /admin zählt ihn dann nicht`);
    assert.match(t, /abgelaufenMeldung\(/, `${datei}: ein abgelaufener Code sagt nicht, bis wann er galt`);
  }
});

test("der Code kommt über Google mit: Knopf → Route → Cookie → /willkommen → gelöscht", () => {
  assert.match(quelle("components/LoginFormular.tsx"), /\/api\/auth\/google\?code=\$\{encodeURIComponent\(/);
  const route = quelle("app/api/auth/google/route.ts");
  assert.match(route, /searchParams\.get\("code"\)/);
  assert.match(route, /\.set\(CODE_COOKIE,/);
  assert.match(route, /httpOnly: true/);
  assert.match(quelle("app/willkommen/page.tsx"), /get\(CODE_COOKIE\)/);
  assert.match(quelle("components/WillkommenForm.tsx"), /defaultValue=\{codeVorgabe/);
  assert.match(quelle("lib/willkommenAction.ts"), /\.delete\(CODE_COOKIE\)/);
});

test("/login mit Aktionscode sagt die Tage insgesamt, nicht „30 Tage extra“", () => {
  assert.match(quelle("app/login/page.tsx"), /aktionsTage=\{aktion\?\.gueltig \? aktion\.aktion\.gesamtTage : null\}/);
  assert.match(quelle("components/LoginFormular.tsx"), /du testest \$\{aktionsTage\} Tage gratis/);
});

test("der Flyer druckt nur, was in der Liste steht", () => {
  const entwuerfe = JSON.parse(readFileSync(new URL("../../druck/flyer-a5/entwuerfe.json", import.meta.url), "utf8"));
  const mitCode = entwuerfe.filter((e) => e.texte?.aktionscode);
  assert.ok(mitCode.length > 0, "kein Flyer trägt einen Aktionscode — ist der Chlauslauf-Flyer weg?");
  for (const e of mitCode) {
    const a = AKTIONSCODES.find((x) => x.code === e.texte.aktionscode);
    assert.ok(a, `${e.id}: Aktionscode ${e.texte.aktionscode} steht nicht in lib/aktionscodes.ts`);
    assert.equal(`flyer-${e.ort}`, a.kampagne.utm_campaign, `${e.id}: QR-Kampagne und Code passen nicht zusammen`);
    for (const k of ["aktion_tage", "aktion_bis"]) assert.equal(e.texte[k], undefined, `${e.id}: ${k} kommt aus der Liste, nicht aus entwuerfe.json`);
  }
});

// ── VOM FLYER IN DIE REGISTRIERUNG ─────────────────────────────────────────
//
// Der QR-Code führt auf die Website (Fynn, 06.11.2026), nicht direkt in die
// App. Nachgespielt mit den echten Teilen: die Adresse aus druck/qrZiel.mjs,
// das Skript der Website (site/public/bewegung.js) in einer nachgebauten
// Seite, dann was /login (aktionscodeLage) und proxy.ts (kontaktAus) lesen.

const BEWEGUNG = readFileSync(new URL("../../site/public/bewegung.js", import.meta.url), "utf8");
const APP = "https://app.sniixx.com";
const ENTWUERFE = JSON.parse(readFileSync(new URL("../../druck/flyer-a5/entwuerfe.json", import.meta.url), "utf8"));
// Der Tag des Chlauslaufs; fest, sonst kippt der Test, sobald der Code abläuft.
const AM_LAUF = new Date("2026-12-05T10:00:00Z");

/** Der Knopf „Kostenlos testen“ der Website, nachdem bewegung.js auf der gescannten Adresse lief. */
function knopfNachScan(adresse, { hinweis = null } = {}) {
  const ziel = new URL(adresse);
  const knopf = { href: `${APP}/login?neu=1`, host: "app.sniixx.com" };
  const speicher = (start) => {
    const m = new Map(Object.entries(start));
    return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => void m.set(k, String(v)), removeItem: (k) => void m.delete(k) };
  };
  const seite = {
    document: {
      referrer: "",
      documentElement: { getAttribute: (n) => (n === "data-app" ? APP : null), classList: { add() {} } },
      querySelectorAll: (sel) => (sel === "a[href]" ? [knopf] : []),
      getElementById: () => null,
    },
    location: { search: ziel.search, pathname: ziel.pathname, host: ziel.host },
    localStorage: speicher(hinweis ? { sx_hinweis: hinweis } : {}),
    sessionStorage: speicher({}),
    URL,
    URLSearchParams,
  };
  // Ohne IntersectionObserver steigt das Skript nach dem Hinweis aus.
  seite.window = seite;
  vm.runInNewContext(BEWEGUNG, seite);
  return new URL(knopf.href);
}

test("Scan → Website → „Kostenlos testen“: der Code steht im Feld, mit den Tagen des Flyers und der Kampagne des Verteilorts", () => {
  const mitCode = ENTWUERFE.filter((e) => e.texte?.aktionscode);
  assert.ok(mitCode.length > 0);
  for (const e of mitCode) {
    const a = AKTIONSCODES.find((x) => x.code === e.texte.aktionscode);
    const qr = qrZiel(e.ort, a);
    assert.equal(qr.origin, WEBSITE_HERKUNFT, `${e.id}: der QR-Code führt nicht auf die Website`);
    const knopf = knopfNachScan(qr.href);
    assert.equal(`${knopf.origin}${knopf.pathname}`, `${APP}/login`);
    assert.equal(knopf.searchParams.get("neu"), "1", "der Knopf startet nicht mehr in der Registrierung");
    // Was /login liest (app/login/page.tsx): der Code im Feld, die Tage im Hinweis.
    const lage = aktionscodeLage(knopf.searchParams.get("einladung") ?? "", AM_LAUF);
    assert.equal(lage?.aktion.code, a.code, `${e.id}: der Code kommt nicht in der Registrierung an`);
    assert.equal(lage.gueltig, true);
    assert.equal(lage.aktion.gesamtTage, a.gesamtTage);
    // Was proxy.ts liest: die Kampagne des Verteilorts, im Kanal Runclub/Verein.
    const k = kontaktAus(knopf.searchParams, AM_LAUF);
    assert.equal(k?.kampagne, `flyer-${e.ort}`);
    assert.equal(kanalAusKontakt(k), "runclub");
  }
});

test("nach „Nicht merken“ geht weder Code noch Kampagne mit — dafür steht der Code auf der Rückseite", () => {
  for (const e of ENTWUERFE.filter((x) => x.texte?.aktionscode)) {
    const a = AKTIONSCODES.find((x) => x.code === e.texte.aktionscode);
    assert.equal(knopfNachScan(qrZiel(e.ort, a).href, { hinweis: "nein" }).href, `${APP}/login?neu=1`);
    const hinten = readFileSync(new URL(`../../druck/flyer-a5/${e.rueckseite ?? "rueckseite.html"}`, import.meta.url), "utf8");
    assert.match(hinten, /class="aktionscode">\{\{aktionscode\}\}</, `${e.id}: der Code steht nicht mehr auf der Rückseite — wer „Nicht merken“ wählt, kann ihn nicht abtippen`);
  }
});

test("ohne Aktionscode führt der QR-Code ebenso auf die Website, ohne Code", () => {
  const qr = qrZiel("social-run-bern");
  assert.equal(qr.origin, WEBSITE_HERKUNFT);
  assert.equal(qr.searchParams.get("einladung"), null);
  assert.equal(qr.searchParams.get("utm_campaign"), "flyer-social-run-bern");
  assert.throws(() => qrZiel("chlauslauf-niederrohrdorf", { ...CHLAUS, kampagne: { ...CHLAUS.kampagne, utm_campaign: "flyer-anderswo" } }), /gehört zur Kampagne/);
});

test("AGB und Datenschutz sagen, was ein Aktionscode tut — mit den Werten aus dem Code", async () => {
  const agb = quelle("content/agb.md");
  assert.match(agb, /Aktionscode eingegeben[^\n]*so viele Tage, wie der Code verspricht/, "die AGB nennen nur 14 Tage — ein Code gibt mehr");
  const ds = quelle("content/datenschutz.md");
  // Was bewegung.js weiterreicht, nennt die Datenschutzerklärung beim Namen.
  assert.ok(BEWEGUNG.includes('q.get("einladung")'), "bewegung.js reicht den Code unter einem anderen Namen weiter");
  assert.match(ds, /Aktions- oder Einladungscode \(`einladung`[^\n]*„Nicht merken“ ebenfalls nicht/);
  assert.match(ds, /Gibst du einen Aktionscode ein und fehlen Kampagnen-Angaben, hält Sniixx die Kampagne fest/);
  // Das Cookie über Google (lib/codeCookie.ts): Dauer im Text = Dauer im Code.
  const { CODE_COOKIE_SEKUNDEN } = await import("../lib/codeCookie.ts");
  const dauer = { 3600: "höchstens eine Stunde" }[CODE_COOKIE_SEKUNDEN];
  assert.ok(dauer, `CODE_COOKIE_SEKUNDEN ist ${CODE_COOKIE_SEKUNDEN} — Datenschutzerklärung („Technisches“) und diesen Test nachziehen`);
  assert.ok(ds.includes(`Aktionscode, den du vor einer Anmeldung mit Google eingetragen hast, bis zu deiner Registrierung (${dauer})`), `die Datenschutzerklärung nennt für das Code-Cookie nicht „${dauer}“`);
});

test("wendeAktionscodeAn: scheitert das Schreiben, einmal wiederholen, dann Alarm an den Betreiber — nie still 14 Tage", async () => {
  // Ein Aussetzer: beim zweiten Versuch klappt es, kein Alarm.
  let versuche = 0;
  const alarme = [];
  const alarm = async (art, text) => (alarme.push({ art, text }), true);
  const einmalWeg = async () => {
    versuche += 1;
    if (versuche === 1) throw new Error("connection terminated");
  };
  assert.equal(await wendeAktionscodeAn("konto-a", CHLAUS, NACH_STICHTAG, { schreibe: einmalWeg, alarm }), 16);
  assert.equal(versuche, 2, "kein zweiter Versuch");
  assert.equal(alarme.length, 0);

  // Zweimal weg: Alarm mit Konto und Code, die Funktion wirft trotzdem nicht.
  const immerWeg = async () => {
    throw new Error("connection terminated");
  };
  assert.equal(await wendeAktionscodeAn("konto-b", CHLAUS, NACH_STICHTAG, { schreibe: immerWeg, alarm }), 0);
  assert.equal(alarme.length, 1, "der Betreiber erfaehrt es nicht");
  assert.match(alarme[0].art, /konto-b/, "je Konto eine eigene Art, sonst schluckt die Tagessperre den zweiten Fall");
  assert.match(alarme[0].text, /konto-b/);
  assert.match(alarme[0].text, new RegExp(CHLAUS.code));

  // Auch ein scheiternder Alarm laesst die Registrierung stehen.
  const kaputt = async () => {
    throw new Error("telegram weg");
  };
  assert.equal(await wendeAktionscodeAn("konto-c", CHLAUS, NACH_STICHTAG, { schreibe: immerWeg, alarm: kaputt }), 0);
});

test("Datenschutzerklärung nennt beide Namen des Codes in der Adresse; der Stand wechselt nur mit neuen Daten", async () => {
  const ds = readFileSync(new URL("../content/datenschutz.md", import.meta.url), "utf8");
  // Die Website reicht den Code auf Folgeseiten als `aktion` weiter (Website-Bauer, 01.12.2026).
  assert.match(ds, /Aktions- oder Einladungscode \(`einladung`, auf weiteren Seiten der Website `aktion`, etwa im QR-Code eines Flyers\)/);
  // Der Code in der Adresse war eine Praezisierung und keine neue Verarbeitung: der Stand (daran
  // haengt die gespeicherte Fassung, lib/einwilligung.ts) blieb. Neu gesetzt wurde er am 24.12.2026,
  // weil Garmin seither weitere Gesundheitsdaten schickt (Abschnitt „Daten von Garmin“).
  const { standAus } = await import("../lib/einwilligung.ts");
  assert.equal(standAus(ds), "2026-12-24");
  assert.match(ds, /^## Daten von Garmin$/m);
});
