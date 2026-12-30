// Die Schnellantworten im Messenger (lib/engines/quickReply.ts): was ohne
// Modell beantwortet wird — und vor allem, was NICHT.
//
// Rein: kein Netz, keine Datenbank. Der Athletenzustand ist von Hand gebaut.
import { test } from "node:test";
import assert from "node:assert/strict";

const { schnellAntwort, istSchnellKandidat, fragtNach } = await import("../lib/engines/quickReply.ts");

/** Der kleinste Zustand, den die Regeln lesen. */
function zustand(teil = {}) {
  return { activities: [], healthDays: [], ...teil };
}

// ── Quittung oder Antwort? ──────────────────────────────────────────────────

test("ein „ja“ auf eine Frage des Coachs ist die Antwort, keine Quittung", () => {
  // Der echte Fall vom 24.09.2026: das Essplan-Angebot endet mit Knoepfen,
  // der Athlet tippt „Ja" — und bekam ein 👍, der Coach sah es nie.
  const angebot =
    "Willst du das? Dann sag einfach **ja** — ich schicke ihn dir jeweils am Montagmorgen.\n\n[[antworten: Ja, montags | Ja, an einem anderen Tag | Nein, danke]]";
  assert.equal(schnellAntwort("Ja", zustand(), angebot), null);
  // 26.08.2026: eine blanke Frage ohne Knoepfe.
  assert.equal(schnellAntwort("Ja", zustand(), "Soll ich dir jetzt die **Bestzeit auf \"Letzte Brücke\"** holen?"), null);
  assert.equal(schnellAntwort("ok", zustand(), "Passt dir 18 Uhr? Sonst schiebe ich es auf morgen früh."), null);
});

test("nach einer Aussage bleibt es die Quittung", () => {
  const aussage = "Gut gemacht heute — morgen steht der Longrun an. Schlaf gut.";
  assert.deepEqual(schnellAntwort("danke", zustand(), aussage), { art: "quittung", text: "👍" });
  assert.deepEqual(schnellAntwort("👍", zustand(), aussage), { art: "quittung", text: "👍" });
  // Ohne bekannte letzte Nachricht (neuer Chat) ebenso.
  assert.deepEqual(schnellAntwort("ok", zustand(), ""), { art: "quittung", text: "👍" });
});

test("fragtNach: Knoepfe, ein Fragezeichen am Ende — und ein Fragezeichen weit oben zaehlt nicht", () => {
  assert.equal(fragtNach("[[vorschlaege: Sub-3 | Erster Halbmarathon]]"), true);
  assert.equal(fragtNach("Wie lief es?"), true);
  assert.equal(fragtNach("Wie lief es?\n\n[[antworten: Gut | Zaeh]]"), true);
  assert.equal(fragtNach("Morgen: Longrun 90 Min. Trink genug."), false);
  // Eine rhetorische Frage im ersten Absatz, danach 200 Zeichen Aussage.
  assert.equal(fragtNach(`Warum so locker? ${"Weil die Woche lang war und die Beine es brauchen. ".repeat(4)}`), false);
  assert.equal(fragtNach(""), false);
});

test("Gegenprobe: ohne die Frage-Pruefung waere das „ja“ verschluckt", () => {
  // Beweist, dass der Test oben den Fehler unterscheiden kann: dieselbe
  // Nachricht ist fuer die Textpruefung weiterhin ein Kandidat — erst der
  // Zusammenhang macht sie zur Antwort.
  assert.equal(istSchnellKandidat("Ja"), true);
  assert.deepEqual(schnellAntwort("Ja", zustand(), "Alles klar, bis morgen."), { art: "quittung", text: "👍" });
});

// ── Kurzbefehle (25.09.2026) ────────────────────────────────────────────────
//
// /heute, /morgen, /woche, /status, /essplan, /hilfe stehen im Telegram-Menue
// jedes verknuepften Chats und werden hier ohne Modell beantwortet — aus dem
// Plan der Aufloesung (state.sicht) und dem Essplan, den der Aufrufer laedt.

const { leseKurzbefehl, KURZBEFEHLE, hilfeText } = await import("../lib/engines/quickReply.ts");
const { planTagFakten } = await import("../lib/planRender.ts");

const HEUTE = "2026-09-25"; // ein Freitag

function tag(date, day, teil) {
  return { date, day, title: "", detail: "", status: "geplant", startTime: null, herkunft: "coach", wettkaempfe: [], gemeinsam: [], grob: false, ...teil };
}
const block = (buchstabe, titel, teil = {}) => ({ buchstabe, titel, runden: null, vorgabe: null, text: null, zeilen: [], pause: null, ...teil });
const zeile = (name, vorgabe, hinweis = null) => ({ name, vorgabe, hinweis, schluessel: null, video: null, suche: null });

/** Ein Plan, der alles zeigt: Ruhetag, Doppeltag mit Aufbau, Wettkampf, Verabredung, leere Tage. */
function planZustand(profil = {}) {
  return zustand({
    today: HEUTE,
    profile: { essplanVersandtag: null, essplanSpur: null, ...profil },
    readiness: { hasData: true, score: 72, label: "gut" },
    load: { ctl: 41, atl: 45, tsb: -4 },
    acwr: 1.1,
    overload: { level: "ok" },
    sicht: {
      tage: [
        tag("2026-09-25", "Fr", { title: "Ruhetag", detail: "Auf Wunsch freigehalten.", durationMin: 0, sessionTyp: "ruhe" }),
        tag("2026-09-26", "Sa", {
          slot: "am",
          startTime: "07:30",
          title: "Lockere Einheit (LIT)",
          detail: "55 Min locker, nach dem Match.",
          durationMin: 55,
          sessionTyp: "z1z2",
          watchStatus: "pushed",
          aufbau: {
            kurz: "Ruhig laufen, Puls tief.",
            uebungen: false,
            bloecke: [block("A", "Einlaufen", { vorgabe: "10 Min · Puls 130-140" }), block("B", "Dauerlauf", { vorgabe: "40 Min · Pace 6:15-6:35" })],
          },
        }),
        tag("2026-09-26", "Sa", {
          slot: "pm",
          title: "Krafttraining",
          detail: "40 Min Kraft, Verletzungsschutz.",
          durationMin: 40,
          sessionTyp: "kraft",
          aufbau: {
            kurz: null,
            uebungen: true,
            bloecke: [
              block("A", "Kniebeuge", { runden: "3 Sätze", zeilen: [zeile("Kniebeuge", "5 Wdh. · 60 kg", "Knie über den Fussspitzen")], pause: "2 Min Pause zwischen den Sätzen" }),
              block("B", "Zirkel", { runden: "3 Runden", zeilen: [zeile("Liegestütz", "10 Wdh."), zeile("Plank", "45 Sek")], pause: "1:30 Min Pause nach jeder Runde" }),
            ],
          },
        }),
        tag("2026-09-27", "So", {
          title: "Rennen 10 km",
          detail: "Rennen.",
          durationMin: 60,
          sessionTyp: "wettkampf",
          wettkaempfe: [{ raceId: "r1", name: "Stadtlauf Aarau", priority: "B", kind: "wettkampf" }],
        }),
        tag("2026-09-30", "Mi", {
          title: "Lockerer Dauerlauf",
          detail: "Zu zweit.",
          durationMin: 60,
          sessionTyp: "z1z2",
          gemeinsam: [{ art: "partner", mit: "Robin", titel: "", startTime: "17:15", dauerMin: 60, typ: "locker", status: "offen", eingetragen: true }],
        }),
        tag("2026-10-05", "Mo", { title: "Longrun", detail: "Nicht mehr in dieser Woche.", durationMin: 90, sessionTyp: "z1z2", grob: true }),
      ],
    },
  });
}

const antwort = (text, st = planZustand(), zusatz = {}) => schnellAntwort(text, st, "", zusatz);

/** Was nur fuer das Modell geschrieben ist, darf ein Athlet nie lesen. */
function ohneModellsprache(text) {
  for (const verboten of ["z1z2", "[geplant]", "[heute]", "⚑", "GEMEINSAM", "WETTKAMPF an diesem Tag", "[auf der Uhr]"]) {
    assert.ok(!text.includes(verboten), `"${verboten}" gehoert in den Coach-Kontext, nicht in die Nachricht:\n${text}`);
  }
}

test("leseKurzbefehl: genau die Befehle, gross oder klein, mit @Botname — Text dahinter ist eine Frage", () => {
  assert.equal(leseKurzbefehl("/heute"), "heute");
  assert.equal(leseKurzbefehl(" /Woche "), "woche");
  assert.equal(leseKurzbefehl("/essplan@SniixxCoachBot"), "essplan");
  assert.equal(leseKurzbefehl("/kalibrieren"), "kalibrieren");
  assert.equal(leseKurzbefehl("/heute bitte kürzer"), null);
  assert.equal(leseKurzbefehl("heute"), null);
  assert.equal(leseKurzbefehl("/start"), null, "/start beantwortet lib/telegram.ts selbst");
  assert.equal(istSchnellKandidat("/morgen@SniixxCoachBot"), true);
  assert.equal(istSchnellKandidat("/morgen: was, wenn es regnet?"), false);
});

test("/heute: der Tag mit Titel und dem Text des Coachs, wenn es keinen Aufbau gibt", () => {
  const a = antwort("/heute");
  assert.equal(a.art, "heute");
  assert.match(a.text, /^\*\*Heute, Fr 25\.09\.\*\*/);
  assert.match(a.text, /\*\*Ruhetag\*\*\nAuf Wunsch freigehalten\./, "ohne Aufbau steht der Text des Coachs da — und keine Kennzahl «Ruhetag» zweimal");
  // Ein Verweis — in Telegram ein Knopf, im Web-Chat ein Link (Etappe 2).
  assert.match(a.text, /\[\[link: Plan mit Videos öffnen \| \/plan\]\]$/);
  ohneModellsprache(a.text);
});

test("/morgen: Doppeltag, beide Einheiten mit Aufbau wie auf /plan — der Fliesstext bleibt dann weg", () => {
  const a = antwort("/morgen");
  assert.equal(a.art, "morgen");
  assert.match(a.text, /^\*\*Morgen, Sa 26\.09\.\*\*/);
  assert.match(
    a.text,
    /\*\*Morgens um 07:30: Lockere Einheit \(LIT\)\*\*\n55 Min, Grundlage · auf der Uhr\nRuhig laufen, Puls tief\.\nA {2}Einlaufen — 10 Min · Puls 130-140\nB {2}Dauerlauf — 40 Min · Pace 6:15-6:35/,
  );
  assert.match(a.text, /\*\*Abends: Krafttraining\*\*\n40 Min\n/, "«Kraft» steckt schon im Titel");
  assert.match(a.text, /A {2}Kniebeuge — 3 Sätze · 5 Wdh\. · 60 kg\n {5}Knie über den Fussspitzen\n {5}2 Min Pause zwischen den Sätzen/);
  assert.match(a.text, /B {2}Zirkel — 3 Runden\n {5}· Liegestütz: 10 Wdh\.\n {5}· Plank: 45 Sek\n {5}1:30 Min Pause nach jeder Runde/);
  assert.ok(!a.text.includes("55 Min locker, nach dem Match."), "mit Aufbau steht der Fliesstext auf /plan, nicht hier");
  ohneModellsprache(a.text);
});

test("/woche: sieben Tage, je eine Zeile, die zweite Einheit mit «+», leere Tage ausdruecklich", () => {
  const a = antwort("/woche");
  assert.equal(a.art, "woche");
  const zeilen = a.text.split("\n");
  assert.equal(zeilen[0], "**Deine nächsten 7 Tage**");
  assert.deepEqual(zeilen.slice(1, 10), [
    "**Fr 25.09.** Ruhetag",
    "**Sa 26.09.** morgens um 07:30: Lockere Einheit (LIT) · 55 Min, Grundlage",
    "+ abends: Krafttraining · 40 Min",
    "**So 27.09.** Rennen 10 km · 60 Min, Wettkampf — Wettkampf: Stadtlauf Aarau (Prio B)",
    "**Mo 28.09.** nichts geplant",
    "**Di 29.09.** nichts geplant",
    "**Mi 30.09.** Lockerer Dauerlauf · 60 Min, Grundlage — Mit Robin (um 17:15, 60 Min, locker)",
    "**Do 01.10.** nichts geplant",
    "",
  ]);
  assert.ok(!a.text.includes("Longrun"), "Tag 10 gehoert nicht in die naechsten 7 Tage");
  ohneModellsprache(a.text);
});

test("dieselben Fakten wie Seite und Kontext: Titel, Dauer, Art, Wettkampf, gemeinsame Termine", () => {
  // Wie tests/planGleichheit.test.mjs — aus der Aufloesung, nicht aus dem Text.
  // Rennen und Partner heissen bewusst ANDERS als die Einheit: sonst stuende
  // der Name ueber den Titel da, und ein fehlender Termin fiele nicht auf.
  const st = planZustand();
  const woche = antwort("/woche", st).text;
  const lang = antwort("/heute", st).text + antwort("/morgen", st).text;
  for (const p of st.sicht.tage.filter((t) => !t.grob)) {
    const f = planTagFakten(p);
    assert.ok(woche.includes(p.title), `${p.date}: Titel fehlt in /woche`);
    if (f.dauerMin) assert.ok(woche.includes(`${f.dauerMin} Min`), `${p.date}: Dauer fehlt in /woche`);
    if (f.typLabel) assert.ok(woche.toLowerCase().includes(f.typLabel.toLowerCase()), `${p.date}: Art fehlt in /woche`);
    for (const r of p.wettkaempfe) assert.ok(woche.includes(r.name), `${p.date}: Wettkampf fehlt`);
    for (const g of p.gemeinsam) assert.ok(woche.includes(g.mit), `${p.date}: gemeinsamer Termin fehlt`);
    if (p.date <= "2026-09-26") {
      assert.ok(lang.includes(p.title), `${p.date}: Titel fehlt in /heute oder /morgen`);
      if (f.dauerMin) assert.ok(lang.includes(`${f.dauerMin} Min`), `${p.date}: Dauer fehlt in /heute oder /morgen`);
    }
  }
});

test("/morgen ohne Einheit sagt es, statt leer zu antworten", () => {
  const st = planZustand();
  st.sicht.tage = st.sicht.tage.filter((t) => t.date !== "2026-09-26");
  assert.match(antwort("/morgen", st).text, /^\*\*Morgen, Sa 26\.09\.\*\*\nNichts geplant\./);
});

test("/plan (nicht im Menue) bleibt: heute und morgen, je eine Zeile", () => {
  const a = antwort("/plan");
  assert.equal(a.art, "plan");
  assert.deepEqual(a.text.split("\n"), [
    "**Das steht an**",
    "**Fr 25.09.** Ruhetag",
    "**Sa 26.09.** morgens um 07:30: Lockere Einheit (LIT) · 55 Min, Grundlage",
    "+ abends: Krafttraining · 40 Min",
  ]);
});

test("/status bleibt, wie er war", () => {
  assert.deepEqual(antwort("/status"), { art: "status", text: "Erholung 72/100 (gut) · Form -4, Fitness 41 · Belastungsverhältnis 1.1" });
  // Kommen die Zahlen von einer Garmin-Uhr, steht das darunter (lib/coachQuelle.ts).
  const mitUhr = { ...planZustand(), healthDays: [{ source: "Garmin", hrv: 62 }] };
  assert.match(antwort("/status", mitUhr).text, /Belastungsverhältnis 1\.1\n\n\[\[quelle: Garmin-Geräten\]\]$/);
});

test("/hilfe nennt jeden Befehl aus dem Menue und /kalibrieren — aber nicht die Altlasten /plan und /help", () => {
  const a = antwort("/hilfe");
  assert.equal(a.art, "hilfe");
  for (const b of KURZBEFEHLE.filter((b) => b.befehl !== "hilfe")) assert.ok(a.text.includes(`/${b.befehl} — ${b.menue}`), `/${b.befehl} fehlt in /hilfe`);
  assert.match(a.text, /\/kalibrieren — Referenzmass für Essensfotos zurücksetzen/);
  assert.ok(!/\/plan —|\/help —/.test(a.text));
  assert.equal(a.text, hilfeText());
  assert.deepEqual(antwort("/help"), a, "/help ist dasselbe wie /hilfe");
});

test("/kalibrieren setzt das Referenzmass zurueck — die Tat macht der Aufrufer", () => {
  const a = antwort("/kalibrieren");
  assert.equal(a.art, "kalibrieren");
  assert.equal(a.referenzmassZuruecksetzen, true);
  assert.match(a.text, /Referenzmass zurückgesetzt/);
});

// ── /essplan ────────────────────────────────────────────────────────────────

function essplan(start = "2026-09-21") {
  return {
    start,
    erstelltAm: new Date("2026-09-21T08:00:00Z"),
    inhalt: {
      tage: [
        {
          datum: HEUTE,
          fokus: "Ruhetag: weniger Kohlenhydrate, genug Protein.",
          mahlzeiten: [
            { art: "fruehstueck", gericht: "Birchermüesli", portion: "80 g Haferflocken, 200 g Joghurt", proteinG: 22, zeitpunkt: null },
            { art: "abend", gericht: "Poulet mit Reis", portion: "150 g Poulet, 80 g Reis", proteinG: 45, zeitpunkt: null },
          ],
        },
      ],
      einkaufsliste: [{ kategorie: "Gemüse", artikel: [{ name: "Brokkoli", menge: "500 g" }] }],
      tipps: [],
    },
    grundlage: {
      proteinZielG: 120,
      proteinHerkunft: "1.8 g je kg Körpergewicht",
      tage: [{ datum: HEUTE, training: "Ruhetag", kcal: 2400, trinkenMinMl: 2500, trinkenMaxMl: 3000 }],
      fehlend: [],
    },
  };
}

test("/essplan mit Plan: das Essen von heute, Protein und Trinken, dann die Einkaufsliste und der Link", () => {
  const a = antwort("/essplan", planZustand({ essplanVersandtag: "Mo" }), { essplan: essplan() });
  assert.equal(a.art, "essplan");
  assert.equal(a.essplanAngebot, undefined);
  assert.match(a.text, /^\*\*Dein Essen heute, Fr 25\.09\.\*\*\nProtein 120 g · 2\.5–3\.0 l\nRuhetag: weniger Kohlenhydrate/);
  assert.match(a.text, /Frühstück: Birchermüesli — 80 g Haferflocken, 200 g Joghurt · 22 g Protein/);
  assert.match(a.text, /\*\*Einkaufsliste Mo 21\.09\.–So 27\.09\.\*\*\nGemüse:\n- Brokkoli \(500 g\)/);
  // Der Link und seit dem 28.09. die zwei PDFs als Knoepfe (in Telegram ein
  // Tipp, und die Datei kommt).
  assert.match(
    a.text,
    /\[\[link: Ganzer Essplan \| \/ernaehrung#wochenplan\]\]\n\[\[pdfknopf: einkaufsliste 2026-09-21\]\]\n\[\[pdfknopf: essensplan 2026-09-21\]\]$/,
  );
});

test("/essplan ohne gueltigen Plan: wann der naechste kommt, abbestellt, gerade in Arbeit — nie ein alter Plan", () => {
  const abgelaufen = antwort("/essplan", planZustand({ essplanVersandtag: "Mo" }), { essplan: essplan("2026-09-14") });
  assert.match(abgelaufen.text, /^Für heute liegt kein Essplan vor\. Der nächste kommt am Montag ab 8 Uhr/);
  assert.ok(!abgelaufen.text.includes("Birchermüesli"), "ein Plan der Vorwoche gilt nicht mehr");
  assert.match(antwort("/essplan", planZustand({ essplanVersandtag: "aus" })).text, /abbestellt/);
  const laeuft = antwort("/essplan", planZustand({ essplanVersandtag: "Mo", essplanSpur: { status: "laeuft", at: new Date().toISOString() } }));
  assert.match(laeuft.text, /wird gerade erstellt/);
});

test("/essplan, nie gefragt: das Angebot mit Knoepfen — und der Aufrufer merkt es sich wie der Cron", () => {
  const a = antwort("/essplan");
  assert.equal(a.essplanAngebot, true);
  assert.match(a.text, /\[\[antworten: Ja, montags \| Ja, an einem anderen Tag \| Nein, danke\]\]/);
  // Und die Antwort darauf geht ans Modell, nicht an die Quittung.
  assert.equal(schnellAntwort("ja", zustand(), a.text), null);
});
