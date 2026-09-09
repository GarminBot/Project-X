// Die Befunde aus dem Registrierungs-Durchlauf vom 08.09.2026 — als Zusagen.
//
// Ein Testkonto ist die Registrierung, die Einrichtung und den Abo-Weg
// durchgegangen. Was dabei auffiel, steht hier fest, damit es nicht
// zurueckkommt:
//
//   - der Stripe-Kunde blieb nach der Kontoloeschung stehen (Name + Adresse)
//   - ein 100-%-Gutschein senkte auf 0.00 CHF und Checkout verlangte trotzdem
//     eine Karte ("ZAHLUNGSMETHODE ERFORDERLICH")
//   - vorausgewaehlt war das teurere Jahresabo
//   - der Plan erfand eine Vorgeschichte ("Woche 12", "nach der Pause")
//   - Kopfzeile "Hallo, Lena Brunner." neben Coach "Hallo Lena"
//   - der Einladungscode musste aus der Mail abgetippt werden
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { vorname, vornameOderNull } from "../lib/vorname.ts";
import { einladungsLink, einladungsMail } from "../lib/mail.ts";
import { renderTrainingsRealitaet } from "../lib/trainingsRealitaet.ts";

const lies = (p) => readFileSync(new URL(p, import.meta.url), "utf8");

// ── Anrede ──────────────────────────────────────────────────────────────────

test("der Vorname ist der erste Wortteil — und wird nicht geraten", () => {
  assert.equal(vorname("Lena Brunner"), "Lena");
  assert.equal(vorname("  Anna-Lena  Brunner "), "Anna-Lena", "Bindestrich gehoert zum Vornamen");
  assert.equal(vorname("Lena"), "Lena");
  assert.equal(vorname(""), "");
  assert.equal(vorname(null), "");
  assert.equal(vorname(undefined), "");
  assert.equal(vornameOderNull("  "), null, "leer wird zu null, nie zu einem Platzhalter");
  assert.equal(vornameOderNull("Lena Brunner"), "Lena");
});

test("es gibt nur EINE Stelle, die den Vornamen schneidet", () => {
  // Die Kopie stand dreimal im Code, und genau dort lief die Anrede
  // auseinander. Wer eine vierte baut, faellt hier auf.
  for (const datei of ["../lib/briefing.ts", "../lib/einrichtenAbschluss.ts", "../app/page.tsx"]) {
    const q = lies(datei);
    assert.ok(
      !/\.trim\(\)\.split\(\/\\s\+\/\)\[0\]/.test(q),
      `${datei} schneidet den Vornamen selbst — nimm lib/vorname.ts`,
    );
    assert.match(q, /from "(@\/lib|\.)\/vorname"/, `${datei} importiert lib/vorname.ts nicht`);
  }
});

test("das Dashboard gruesst mit dem Vornamen, nicht mit dem vollen Namen", () => {
  const q = lies("../app/page.tsx");
  assert.match(q, /\{tagesgruss\} \{vorname\(profile\.name\)/);
  assert.ok(!/\{tagesgruss\}, \{profile\.name\}/.test(q), "der volle Name stand hier — jetzt der Vorname");
});

// ── Einladung ───────────────────────────────────────────────────────────────

test("der Einladungslink traegt den Code", () => {
  const link = einladungsLink("C8QZWGJC");
  assert.match(link, /\/login\?einladung=C8QZWGJC$/);
  // Nicht "code": ?code= ist der OAuth-Rueckweg auf derselben Domain.
  assert.ok(!/[?&]code=/.test(link));
  // Sonderzeichen werden kodiert, damit der Parameter nicht zerfaellt.
  assert.match(einladungsLink("A B&C"), /einladung=A%20B%26C$/);
});

test("die Einladungsmail nennt Link UND Code im Klartext", () => {
  const mail = einladungsMail("C8QZWGJC", "Fynn");
  assert.match(mail.text, /login\?einladung=C8QZWGJC/, "der Link fehlt");
  // Fuer Postfaecher, die Links nicht klickbar machen.
  assert.match(mail.text, /C8QZWGJC/);
  assert.match(mail.text, /Fynn hat dich/);
});

test("die Login-Seite liest den Code aus dem Link und fuellt ihn vor", () => {
  const seite = lies("../app/login/page.tsx");
  assert.match(seite, /einladung\?: string/, "der Parameter fehlt im searchParams-Typ");
  assert.match(seite, /einladung=\{codeAusLink \|\| null\}/);
  const formular = lies("../components/LoginFormular.tsx");
  // Aus der Mail kommt jemand, der sich registrieren will — nicht anmelden.
  //
  // Geprueft wird die ZUSAGE, nicht die Formulierung: die Bedingung hat am
  // 09.09.2026 einen zweiten Ausloeser bekommen (der Hauptknopf der
  // Startseite fuehrt ueber ?neu=1 ebenfalls in die Registrierung), und der
  // woertliche Vergleich fiel um, obwohl der Einladungsweg unveraendert
  // funktioniert.
  const modus = /useState<"login" [|] "signup">[(]([^)]*)[)]/.exec(formular);
  assert.ok(modus, "die Modus-Entscheidung ist nicht mehr auffindbar");
  assert.ok(
    /[^a-zA-Z]einladung[^a-zA-Z]/.test(" " + modus[1] + " "),
    "der Code aus der Mail entscheidet nicht mehr ueber den Startmodus — dann landet der Eingeladene auf dem Anmeldeformular",
  );
  assert.ok(modus[1].includes('? "signup" : "login"'), "die Zweige sind vertauscht oder umbenannt");
  assert.match(formular, /useState\(einladung \?\? ""\)/, "das Feld wird nicht vorbelegt");
});

test("/admin meldet, ob die Einladungsmail rausging", () => {
  const actions = lies("../lib/adminActions.ts");
  const start = actions.indexOf("export async function erzeugeEinladungAction");
  const rumpf = actions.slice(start, actions.indexOf("\nexport ", start + 1));
  // Der rohe Grund von Resend, nicht "hat nicht geklappt" — bei einem nicht
  // verifizierten Absender steht die Ursache woertlich darin.
  assert.match(rumpf, /ergebnis\.fehler/);
  assert.match(rumpf, /redirect\(`\/admin\?einladung=/);
  assert.match(rumpf, /nicht eingerichtet/, "der Fall ohne Mailversand fehlt");
});

// ── Abo ─────────────────────────────────────────────────────────────────────

test("vorausgewaehlt ist das Monatsabo", () => {
  const seite = lies("../app/abo/page.tsx");
  assert.match(seite, /defaultChecked=\{plan === "monat"\}/);
  assert.ok(!/defaultChecked=\{plan === "jahr"\}/.test(seite));
});

/**
 * Die Parameter, mit denen erstelleCheckoutUrl Stripe tatsaechlich ruft.
 *
 * Bis zum 09.09.2026 stand hier eine Quelltext-Pruefung auf das Literal
 * `payment_method_collection: "if_required"`. Die ist umgefallen, sobald aus
 * dem Literal ein Ausdruck wurde — obwohl die Zusage weiter galt. Gemessen
 * wird deshalb die WIRKUNG, nicht die Schreibweise.
 */
async function checkoutParams(trialTage) {
  const { erstelleCheckoutUrl, setzeStripeClientFuerTest } = await import("../lib/stripe.ts");
  const alt = { ...process.env };
  Object.assign(process.env, {
    STRIPE_SECRET_KEY: "sk_test",
    STRIPE_WEBHOOK_SECRET: "wh",
    STRIPE_PRICE_MONAT: "price_m",
    STRIPE_PRICE_JAHR: "price_j",
    APP_URL: "https://sniixx.com",
  });
  try {
    let gesehen = null;
    setzeStripeClientFuerTest(
      {
        checkout: {
          sessions: {
            create: async (params) => {
              gesehen = params;
              return { url: "https://checkout.stripe.com/x" };
            },
          },
        },
      },
      "sk_test",
    );
    await erstelleCheckoutUrl({ userId: "u1", customerId: "cus_1", plan: "monat", trialTage });
    return gesehen;
  } finally {
    setzeStripeClientFuerTest(null);
    for (const k of ["STRIPE_SECRET_KEY", "STRIPE_WEBHOOK_SECRET", "STRIPE_PRICE_MONAT", "STRIPE_PRICE_JAHR", "APP_URL"]) {
      if (alt[k] === undefined) delete process.env[k];
      else process.env[k] = alt[k];
    }
  }
}

test("ohne angerechnete Probetage verlangt Checkout bei 0.00 CHF keine Karte", async () => {
  // Der urspruengliche Befund (08.09.2026): ein 100-%-Gutschein senkte auf
  // 0.00 CHF, und Checkout verlangte trotzdem eine Karte.
  const p = await checkoutParams(0);
  assert.equal(p.payment_method_collection, "if_required", "bei 0.00 CHF wird wieder eine Karte verlangt");
  // Der Gutschein-Weg muss offen bleiben, sonst gibt es gar kein 0.00 CHF.
  assert.equal(p.allow_promotion_codes, true);
  assert.equal(p.subscription_data.trial_period_days, undefined, "ohne Resttage darf keine Testphase entstehen");
});

test("mit angerechneten Probetagen ist die Karte Pflicht — sonst endet der Kauf in einer Kuendigung", async () => {
  // Seit dem 09.09.2026 werden restliche Probetage angerechnet. Stripe fragt
  // bei "if_required" waehrend eines Free Trials KEINE Karte ab — dann
  // scheitert die erste Belastung nach den Resttagen, und aus einem gewollten
  // Kauf wird eine stille Kuendigung. Deshalb hier "always".
  const p = await checkoutParams(10);
  assert.equal(p.payment_method_collection, "always", "mit Testphase wird keine Karte verlangt — die erste Belastung scheitert");
  assert.equal(p.subscription_data.trial_period_days, 10, "die Resttage werden nicht angerechnet");
  assert.equal(
    p.subscription_data.trial_settings.end_behavior.missing_payment_method,
    "cancel",
    "ohne end_behavior landet ein Athlet ohne Karte in Zahlungsverzug statt in einer sauberen Kuendigung",
  );
});

test("das Loeschen eines Kontos entfernt auch den Stripe-Kunden", () => {
  const konto = lies("../lib/supabase/konto.ts");
  const start = konto.indexOf("export async function loescheKontoUeberall");
  const rumpf = konto.slice(start);
  // Die Kundennummer MUSS vor der Kaskade gelesen werden — danach ist die
  // Zeile weg und der Kunde bei Stripe nie wieder auffindbar.
  const posLesen = rumpf.indexOf("leseAbo");
  const posLoeschen = rumpf.indexOf("deleteUserCompletely");
  const posStripe = rumpf.indexOf("loescheStripeKunde");
  assert.ok(posLesen > 0 && posLoeschen > 0 && posStripe > 0, "eine der drei Stellen fehlt");
  assert.ok(posLesen < posLoeschen, "die Kundennummer wird erst nach der Kaskade gelesen — dann ist sie weg");
  assert.ok(posStripe > posLoeschen, "Stripe zuletzt: ein Fehler dort darf die Loeschung nicht aufhalten");
});

test("loescheStripeKunde wirft nie und behandelt 'schon weg' als Erfolg", async () => {
  const { loescheStripeKunde, setzeStripeClientFuerTest } = await import("../lib/stripe.ts");
  const alt = { ...process.env };
  Object.assign(process.env, {
    STRIPE_SECRET_KEY: "sk_test",
    STRIPE_WEBHOOK_SECRET: "wh",
    STRIPE_PRICE_MONAT: "price_m",
    STRIPE_PRICE_JAHR: "price_j",
  });
  try {
    const geloescht = [];
    setzeStripeClientFuerTest({ customers: { del: async (id) => void geloescht.push(id) } }, "sk_test");
    assert.deepEqual(await loescheStripeKunde("cus_1"), { ok: true });
    assert.deepEqual(geloescht, ["cus_1"]);

    // Ein Kunde, den Stripe nicht mehr kennt: der gewuenschte Zustand ist da.
    setzeStripeClientFuerTest(
      { customers: { del: async () => { const e = new Error("No such customer"); e.code = "resource_missing"; throw e; } } },
      "sk_test",
    );
    assert.deepEqual(await loescheStripeKunde("cus_weg"), { ok: true });

    // Alles andere: kein Wurf, sondern ein Grund.
    setzeStripeClientFuerTest({ customers: { del: async () => { throw new Error("Netz kaputt"); } } }, "sk_test");
    const fehler = await loescheStripeKunde("cus_2");
    assert.equal(fehler.ok, false);
    assert.match(fehler.fehler, /Netz kaputt/);

    // Leere Kundennummer ist kein Fehler — es gibt schlicht nichts zu tun.
    assert.deepEqual(await loescheStripeKunde("  "), { ok: true });
  } finally {
    setzeStripeClientFuerTest(null);
    for (const k of ["STRIPE_SECRET_KEY", "STRIPE_WEBHOOK_SECRET", "STRIPE_PRICE_MONAT", "STRIPE_PRICE_JAHR"]) {
      if (alt[k] === undefined) delete process.env[k];
      else process.env[k] = alt[k];
    }
  }
});

// ── Keine erfundene Vorgeschichte ───────────────────────────────────────────

const LEER = { einheiten: 0, minutenProWoche: 0, laengsteEinheitMin: 0, gruppen: [], hardware: { radPowermeter: false, laufLeistung: false } };

test("ohne Historie sagt der Kontext das — und verbietet das Erfinden", () => {
  const text = renderTrainingsRealitaet(LEER, { mitgliedSeitTagen: 0, ersteEinheit: null });
  assert.match(text, /KEINE aufgezeichnete Vorgeschichte/);
  assert.match(text, /ERSTE Trainingswoche/);
  assert.match(text, /Pause/, "der Begriff muss ausdruecklich verboten werden");
  assert.match(text, /Woche X deiner/);
  assert.match(text, /seit 0 Tagen/);
});

test("mit Historie steht die Datenlage dabei", () => {
  const voll = {
    einheiten: 21,
    minutenProWoche: 260,
    laengsteEinheitMin: 95,
    gruppen: [],
    hardware: { radPowermeter: false, laufLeistung: false },
  };
  const text = renderTrainingsRealitaet(voll, { mitgliedSeitTagen: 40, ersteEinheit: "2026-07-15" });
  assert.match(text, /21 Einheiten/);
  assert.match(text, /Aelteste aufgezeichnete Einheit: 2026-07-15/);
  assert.match(text, /seit 40 Tagen/);
  assert.match(text, /VORGESCHICHTE NUR AUS DIESEN ZAHLEN/);
});

test("ohne Angaben bleibt der Block wie vorher — keine leeren Behauptungen", () => {
  const text = renderTrainingsRealitaet(LEER);
  assert.ok(!/seit .* Tagen/.test(text), "ohne Mitgliedsdauer darf keine dastehen");
  assert.match(text, /KEINE aufgezeichnete Vorgeschichte/);
});

test("die Planung bekommt die Regel gegen erfundene Vorgeschichte", () => {
  const q = lies("../lib/phasePlan.ts");
  assert.match(q, /KEINE ERFUNDENE VORGESCHICHTE/);
  assert.match(q, /Woche 12 deiner Vorbereitung/, "der belegte Fall gehoert als Beispiel hinein");
});

test("der Kontext reicht die Datenlage an den Block durch", () => {
  const q = lies("../lib/coach.ts");
  assert.match(q, /mitgliedSeitTagen:/);
  assert.match(q, /ersteEinheit:/);
});

test("die Einrichtung zeigt am Ende, was der Sync gefunden hat", () => {
  const seite = lies("../app/einrichten/page.tsx");
  assert.match(seite, /Einheiten der letzten 8 Wochen gelesen/);
  const abschluss = lies("../lib/einrichtenAbschluss.ts");
  assert.match(abschluss, /datenlage/);
  // Ohne Daten steht NICHTS ueber die Vergangenheit im Faktenblock.
  assert.match(abschluss, /noch nichts \(kein Geraet verbunden/);
});
