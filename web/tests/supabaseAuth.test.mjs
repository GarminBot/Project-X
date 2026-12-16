// Waechter fuer die Umstellung auf Supabase Auth.
//
// Alle Pruefungen hier stammen aus der adversarischen Durchsicht des Plans
// (31.08.2026). Sie decken Fehler ab, die NICHT auffallen, wenn man die App
// nur benutzt — sie zeigen sich erst, wenn jemand angreift oder wenn ein
// Athlet ausgesperrt ist. Projekt-Leitsatz: Verbote werden getestet, nicht
// behauptet.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";

const WURZEL = new URL("..", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1");

function alleQuelldateien() {
  const treffer = [];
  const ordner = ["app", "lib", "components"];
  const gehe = (p) => {
    for (const eintrag of readdirSync(p)) {
      const voll = path.join(p, eintrag);
      if (eintrag === "node_modules" || eintrag === ".next") continue;
      if (statSync(voll).isDirectory()) gehe(voll);
      else if (/\.(ts|tsx|mjs|js)$/.test(eintrag)) treffer.push(voll);
    }
  };
  for (const o of ordner) {
    const voll = path.join(WURZEL, o);
    try {
      gehe(voll);
    } catch {}
  }
  treffer.push(path.join(WURZEL, "proxy.ts"));
  return treffer;
}

const QUELLEN = alleQuelldateien().map((datei) => ({
  datei: path.relative(WURZEL, datei).replace(/\\/g, "/"),
  text: readFileSync(datei, "utf8"),
}));

test("der geheime Schluessel kann nicht im Browser landen", async (t) => {
  // ── WARUM DAS DER WICHTIGSTE WAECHTER HIER IST ───────────────────────────
  // Der Secret Key oeffnet die Auth-Admin-API: Konten anlegen, loeschen,
  // fremde Passwoerter setzen. Damit ist eine lautlose Uebernahme jedes
  // Kontos moeglich, ohne die Datenbank zu beruehren. In Next.js landet JEDE
  // Variable mit dem Praefix NEXT_PUBLIC_ im ausgelieferten Javascript.
  //
  // Vor dieser Umstellung gab es im ganzen Projekt kein einziges
  // NEXT_PUBLIC_. Die Fehlerklasse ist also NEU — deshalb bewacht.

  await t.test("keine Variable heisst NEXT_PUBLIC_...SECRET/SERVICE", () => {
    for (const { datei, text } of QUELLEN) {
      const treffer = text.match(/NEXT_PUBLIC_[A-Z0-9_]*(SECRET|SERVICE|PRIVATE)[A-Z0-9_]*/g);
      assert.equal(treffer, null, `${datei}: ${treffer?.join(", ")}`);
    }
  });

  await t.test("der WERT des geheimen Schluessels wird nur in admin.ts benutzt", () => {
    // Eine reine Existenzpruefung (`Boolean(process.env.SUPABASE_SECRET_KEY)`)
    // ist harmlos und darf ueberall stehen. Gefaehrlich ist, den Wert
    // weiterzureichen — deshalb prueft dieser Fall die Verwendung, nicht die
    // Erwaehnung.
    const stellen = QUELLEN.filter((q) => q.text.includes("SUPABASE_SECRET_KEY")).map((q) => q.datei);
    assert.deepEqual(
      stellen.sort(),
      ["lib/supabase/admin.ts", "lib/supabase/konto.ts", "lib/umgebung.ts"],
      `Der geheime Schluessel taucht auch auf in: ${stellen.join(", ")}`,
    );
    // lib/umgebung.ts (die Umgebungspruefung auf /admin) kennt den NAMEN,
    // weil sie meldet, ob er gesetzt ist und ob die Form stimmt. Den Wert
    // bekommt sie nur als Eingabe — sie liest process.env nirgends selbst
    // und gibt nie einen Wert zurueck (tests/umgebung.test.mjs prueft das
    // Letztere gegen jeden gesetzten Wert). Hier nur die Grenze: kein
    // eigener Griff in die Umgebung.
    const umgebung = QUELLEN.find((q) => q.datei === "lib/umgebung.ts");
    assert.ok(umgebung, "lib/umgebung.ts fehlt");
    // Kommentare erwaehnen process.env zu Recht (sie begruenden, warum die
    // Liste nicht daraus abgeleitet ist) — gezaehlt wird nur Code.
    const codeZeilen = umgebung.text.split("\n").filter((z) => !/^\s*(\/\/|\*|\/\*)/.test(z));
    assert.equal(
      codeZeilen.filter((z) => /process\.env\s*[.[]/.test(z)).length,
      0,
      "lib/umgebung.ts darf process.env nicht selbst lesen — die Umgebung wird uebergeben",
    );
    const konto = QUELLEN.find((q) => q.datei === "lib/supabase/konto.ts");
    const zeilen = konto.text
      .split("\n")
      .filter((z) => z.includes("SUPABASE_SECRET_KEY") && !z.trim().startsWith("//"));
    for (const z of zeilen) {
      assert.match(
        z,
        /process\.env\.SUPABASE_SECRET_KEY\s*(&&|\)|,|$)/,
        `In konto.ts darf der Schluessel nur auf Vorhandensein geprueft werden: ${z.trim()}`,
      );
    }
  });

  await t.test("admin.ts liegt nicht in einer Client-Komponente", () => {
    const admin = QUELLEN.find((q) => q.datei === "lib/supabase/admin.ts");
    assert.ok(admin, "lib/supabase/admin.ts fehlt");
    assert.ok(!admin.text.includes('"use client"'), "admin.ts darf keine Client-Komponente sein");
  });

  await t.test("auch die Env-Vorlage fuehrt ihn ohne NEXT_PUBLIC_", () => {
    const vorlage = readFileSync(path.join(WURZEL, ".env.example"), "utf8");
    assert.ok(vorlage.includes("SUPABASE_SECRET_KEY="), "SUPABASE_SECRET_KEY fehlt in .env.example");
    assert.ok(
      !/NEXT_PUBLIC_SUPABASE_SECRET/.test(vorlage),
      "In der Vorlage steht der geheime Schluessel mit NEXT_PUBLIC_ — genau der Fehlgriff, um den es geht",
    );
  });
});

test("die Sitzung bleibt so geschuetzt wie bisher", async (t) => {
  const cookies = QUELLEN.find((q) => q.datei === "lib/supabase/cookies.ts");
  assert.ok(cookies, "lib/supabase/cookies.ts fehlt");

  await t.test("httpOnly bleibt an", () => {
    // @supabase/ssr liefert httpOnly: false aus (nachgelesen in
    // node_modules/@supabase/ssr/dist/main/utils/constants.js). Heute steht
    // httpOnly: true. Ohne diese Ueberschreibung koennte eine XSS-Luecke das
    // Sitzungs-Cookie auslesen — bei einer Umstellung, die die Anmeldung
    // sicherer machen soll, waere das ein Rueckschritt.
    assert.match(cookies.text, /httpOnly:\s*true/, "httpOnly muss ausdruecklich auf true stehen");
  });

  await t.test("die Sitzung laeuft nicht laenger als heute", () => {
    // Der Auslieferungswert ist 400 Tage. Heute sind es 30.
    const m = cookies.text.match(/SITZUNG_TAGE\s*=\s*(\d+)/);
    assert.ok(m, "SITZUNG_TAGE nicht gefunden");
    assert.ok(Number(m[1]) <= 30, `Sitzungsdauer ${m[1]} Tage — heute sind es 30`);
  });

  await t.test("secure in Produktion", () => {
    assert.match(cookies.text, /secure:\s*process\.env\.NODE_ENV\s*===\s*"production"/);
  });
});

test("Berechtigungen kommen nie aus vom Athleten beschreibbaren Feldern", async (t) => {
  // Supabase-Doku zu user_metadata: "Do not use it in security sensitive
  // context (such as in RLS policies or authorization logic), as this value is
  // editable by the user without any checks."
  //
  // Erlaubt ist genau eine Verwendung: der Anzeigename im Menue.

  await t.test("user_metadata wird nur an zwei Stellen ueberhaupt angefasst", () => {
    // Schreiben ist erlaubt (der Anzeigename beim Anlegen), Lesen nur fuer die
    // Anzeige. Was NIE passieren darf, prueft der naechste Fall: eine
    // Berechtigung daraus ableiten.
    // Erlaubt sind genau drei: auth.ts liest den Anzeigenamen, konto.ts
    // schreibt ihn beim Anlegen, oauth.ts liest ihn aus dem, was Google
    // mitschickt. Keine davon leitet daraus eine Berechtigung ab — das prueft
    // der naechste Fall.
    const stellen = QUELLEN.filter((q) => q.text.includes("user_metadata")).map((q) => q.datei);
    assert.deepEqual(
      stellen.sort(),
      ["lib/auth.ts", "lib/supabase/konto.ts", "lib/supabase/oauth.ts"],
      `user_metadata auch in: ${stellen.join(", ")}`,
    );
  });

  await t.test("und dort nicht fuer die Rolle", () => {
    const auth = QUELLEN.find((q) => q.datei === "lib/auth.ts");
    const zeile = auth.text.split("\n").find((z) => z.includes("metadaten.") && !z.trim().startsWith("//"));
    assert.ok(zeile, "keine Lesestelle gefunden");
    assert.ok(
      !/role|admin|permission|scope/i.test(zeile),
      `Aus user_metadata darf keine Berechtigung kommen: ${zeile.trim()}`,
    );
  });

  await t.test("die Admin-Rolle kommt weiterhin aus der Datenbank", () => {
    const auth = QUELLEN.find((q) => q.datei === "lib/auth.ts");
    // Seit dem 03.11.2026 ueber hatAdminZugang (lib/rollen.ts): Betreiber und
    // Mitgruender. Die Rolle selbst kommt weiter aus athlete_profiles.
    assert.match(
      auth.text,
      /getAthleteProfile\([\s\S]{0,80}hatAdminZugang\(profile\.role\)/,
      "requireAdmin muss die Rolle aus athlete_profiles lesen",
    );
  });
});

test("der Proxy laesst die oeffentlichen Pfade unveraendert durch", async (t) => {
  const proxy = QUELLEN.find((q) => q.datei === "proxy.ts");

  // Diese Pfade haben ihre EIGENE Auth (Bearer, HMAC, verify_token) und kein
  // Session-Cookie. Faellt einer aus der Liste, ist er still unerreichbar —
  // in diesem Projekt waren die Cron-Routen und der Apple-Health-Ingest genau
  // deshalb monatelang tot, ohne dass es jemand bemerkt hat.
  const PFLICHT = [
    "/login",
    "/api/auth/",
    "/passwort-neu",
    "/api/telegram/webhook",
    "/api/whatsapp/webhook",
    // Seit der Sync-App als Praefix: darunter liegen der Kurzbefehl-Ingest
    // (…/ingest) UND der Sync-Endpunkt der iOS-App (…/sync), beide mit
    // eigenem Bearer-Token.
    "/api/connections/apple-health/",
    "/api/cron/",
    "/api/internal/",
    "/api/webhooks/strava",
    "/api/webhooks/whoop",
  ];

  await t.test("alle zehn Praefixe stehen noch in der Liste", async () => {
    const { OEFFENTLICH_EXAKT, OEFFENTLICH_PRAEFIX } = await import("../lib/oeffentlichePfade.ts");
    const alle = [...OEFFENTLICH_EXAKT, ...OEFFENTLICH_PRAEFIX];
    for (const p of PFLICHT) {
      assert.ok(alle.includes(p), `oeffentlicher Praefix fehlt: ${p}`);
    }
  });

  await t.test("beide Apple-Health-Endpunkte fallen unter den Praefix", async () => {
    // Frueher baute dieser Test die Pruefung aus dem TEXT von proxy.ts nach —
    // eine zweite Aufloesung derselben Regel, die auseinanderlaufen kann.
    // Seit die Listen in lib/oeffentlichePfade.ts liegen, wird die echte
    // Entscheidung befragt.
    const { istOeffentlich: oeffentlich } = await import("../lib/oeffentlichePfade.ts");
    assert.ok(oeffentlich("/api/connections/apple-health/ingest"), "Kurzbefehl-Ingest waere still hinter /login");
    assert.ok(oeffentlich("/api/connections/apple-health/sync"), "Sync-Endpunkt der iOS-App waere still hinter /login");
    // Das Widget der Sync-App holt seine Daten mit demselben Token (16.12.2026).
    assert.ok(oeffentlich("/api/connections/apple-health/widget"), "Widget-Daten der iOS-App waeren still hinter /login");
    assert.ok(!oeffentlich("/api/connections/strava/authorize"), "andere Verbindungs-Routen bleiben hinter der Sitzung");
    assert.ok(!oeffentlich("/verbindungen"));
  });

  await t.test("oeffentliche API-Routen kehren VOR jeder Supabase-Arbeit zurueck", () => {
    // Die ZUSAGE ist unveraendert: Webhooks und Cron duerfen nicht durch die
    // Sitzungspruefung laufen, sie haben keine Sitzung. Seit dem 10.09.2026
    // gilt sie aber nur noch fuer API-Routen — oeffentliche SEITEN werden
    // bewusst aufgefrischt (siehe istOeffentlicheSeite in
    // lib/oeffentlichePfade.ts: das Layout laeuft auch dort und wuerde den
    // Refresh sonst in einer Server Component machen, wo das Ergebnis nicht
    // ins Cookie kann — die Sitzung stirbt dann beim naechsten Gebrauch).
    // Geprueft wird deshalb die Ausfahrt fuer die API-Routen statt der alten
    // gemeinsamen Zeile.
    const iPublic = proxy.text.indexOf("!oeffentlicheSeite) return NextResponse.next()");
    const iSupabase = proxy.text.indexOf("createServerClient(");
    assert.ok(iPublic > 0, "die Ausfahrt fuer oeffentliche API-Routen fehlt");
    assert.ok(iSupabase > 0);
    assert.ok(
      iPublic < iSupabase,
      "Webhooks und Cron duerfen nicht durch die Sitzungspruefung laufen — sie haben keine Sitzung",
    );
  });

  await t.test("zwischen createServerClient und getClaims steht nichts", () => {
    // Supabase-Doku, woertlich: "Do not run code between createServerClient
    // and supabase.auth.getClaims(). A simple mistake could make it very hard
    // to debug issues with users being randomly logged out."
    const start = proxy.text.indexOf("const supabase = createServerClient(");
    const ende = proxy.text.indexOf("supabase.auth.getClaims()");
    assert.ok(start > 0 && ende > start);

    // Das Ende des Aufrufs ueber die Klammer-Bilanz suchen. Ein einfaches
    // indexOf("});") trifft das Ende des inneren cookies-Objekts statt des
    // Aufrufs — dann prueft der Test einen Ausschnitt mitten aus dem Aufruf
    // und meldet dessen eigene Zeilen als "fremden Code".
    let tiefe = 0;
    let schluss = -1;
    for (let i = proxy.text.indexOf("(", start); i < ende; i++) {
      const z = proxy.text[i];
      if (z === "(") tiefe++;
      else if (z === ")") {
        tiefe--;
        if (tiefe === 0) {
          schluss = i;
          break;
        }
      }
    }
    assert.ok(schluss > 0, "Ende des createServerClient-Aufrufs nicht gefunden");

    const dazwischen = proxy.text
      .slice(schluss + 1, ende)
      .split("\n")
      .map((z) => z.trim())
      .filter((z) => z && z !== ";" && !z.startsWith("//") && !z.startsWith("*") && !z.startsWith("/*"));
    // Erlaubt ist nur die Zeile, die den Aufruf selbst einleitet.
    const fremd = dazwischen.filter((z) => !z.startsWith("const { data }"));
    assert.deepEqual(fremd, [], `Code zwischen Client und getClaims: ${fremd.join(" | ")}`);
  });

  await t.test("die aufgefrischte Antwort wird zurueckgegeben, nicht eine neue", () => {
    // Wer hier NextResponse.next() statt `response` liefert, verwirft die
    // gerade erneuerten Tokens — Athleten fliegen dann scheinbar zufaellig
    // heraus, und der Fehler ist kaum zu finden.
    assert.match(
      proxy.text,
      // Die Bedingung davor darf wachsen (seit dem 10.09.2026 steht dort
      // zusaetzlich oeffentlicheSeite) — zurueckgegeben werden muss aber
      // weiterhin das aufgefrischte Objekt, nicht ein frisches
      // NextResponse.next().
      /data\?\.claims\) return response;/,
      "Nach getClaims muss das von setAll neu zugewiesene response-Objekt zurueck",
    );
  });

  await t.test("die Cache-Header der Bibliothek werden gesetzt", () => {
    // Sonst koennte ein CDN eine Antwort mit Auth-Cookie zwischenspeichern und
    // die Sitzung des einen an den naechsten ausliefern.
    assert.match(proxy.text, /Object\.entries\(headers\)/, "setAll muss die mitgelieferten Header setzen");
  });
});

test("alle Zugangs-Pfade laufen ueber die gemeinsame Schicht", async (t) => {
  // ── DER BEFUND, DER DIESE PRUEFUNGEN AUSGELOEST HAT ──────────────────────
  // Die Umstellung ist kein Auth-Wechsel, sondern ein Wechsel des Ortes, an
  // dem Passwoerter liegen. Bleibt einer der vier Pfade auf public.users
  // stehen, meldet die Oberflaeche weiter "erledigt", waehrend nichts mehr
  // stimmt: das alte Passwort gilt weiter, "alle Geraete abmelden" tut nichts,
  // und ein geloeschtes Konto kann sich noch anmelden.

  await t.test("Passwortwechsel und Reset schreiben nicht mehr direkt", () => {
    const reset = QUELLEN.find((q) => q.datei === "lib/passwordReset.ts");
    assert.ok(reset, "lib/passwordReset.ts fehlt");
    const code = reset.text
      .split("\n")
      .filter((z) => !z.trim().startsWith("//") && !z.trim().startsWith("*"))
      .join("\n");
    assert.ok(
      !/\.set\(\{[^}]*passwordHash/s.test(code),
      "passwordReset.ts schreibt passwordHash direkt — dann laufen auth.users und public.users auseinander",
    );
    assert.match(code, /wechsleEigenesPasswort/, "Wechsel muss ueber lib/supabase/konto.ts laufen");
    assert.match(code, /setzePasswortAlsAdmin/, "Reset muss ueber lib/supabase/konto.ts laufen");
  });

  await t.test('"alle Geraete abmelden" widerruft auch die Supabase-Sitzungen', () => {
    const reset = QUELLEN.find((q) => q.datei === "lib/passwordReset.ts");
    assert.match(
      reset.text,
      /meldeAndereGeraeteAb/,
      "Der Zaehler allein bewirkt bei einer Supabase-Sitzung nichts — ein Knopf, der bestaetigt und nichts tut",
    );
  });

  await t.test("Konten werden auf BEIDEN Seiten geloescht", () => {
    // Bliebe die auth.users-Zeile stehen, koennte sich die Person weiterhin
    // anmelden: gueltiges Token, am Proxy vorbei, nur ohne Daten.
    const direkt = QUELLEN.filter(
      (q) => q.datei !== "lib/supabase/konto.ts" && /await deleteUserCompletely\(/.test(q.text),
    ).map((q) => q.datei);
    assert.deepEqual(direkt, [], `loescht nur eine Seite: ${direkt.join(", ")}`);
    for (const datei of ["lib/actions.ts", "lib/adminActions.ts"]) {
      const q = QUELLEN.find((x) => x.datei === datei);
      assert.match(q.text, /loescheKontoUeberall/, `${datei} muss beide Seiten loeschen`);
    }
  });

  await t.test("die Fehlversuchs-Drossel steht VOR dem Supabase-Aufruf", () => {
    // Supabase dokumentiert kein Limit fuer Anmeldeversuche pro Konto, und auf
    // Vercel teilen sich alle Athleten dieselbe ausgehende IP. Ohne die eigene
    // Drossel gaebe es gar keine Decke.
    const login = QUELLEN.find((q) => q.datei === "app/api/auth/login/route.ts");
    const iDrossel = login.text.indexOf('pruefeUndZaehle("login"');
    const iSupabase = login.text.indexOf("meldeAn(");
    assert.ok(iDrossel > 0, "LOGIN_REGEL fehlt");
    assert.ok(iSupabase > iDrossel, "Die Drossel muss vor der Anmeldung stehen");
  });

  await t.test("die Registrierung laeuft ueber die Admin-API, nicht ueber signUp", () => {
    // Die offene Registrierung ist im Dashboard abgeschaltet, weil der
    // oeffentliche Schluessel im Browser liegt. Ueber signUp kaeme ein Konto
    // an der Einladungsschranke vorbei.
    const signup = QUELLEN.find((q) => q.datei === "app/api/auth/signup/route.ts");
    assert.ok(!/auth\.signUp\(/.test(signup.text), "signUp umgeht die Einladungsschranke");
    assert.match(signup.text, /legeKontoAn\(/);
    const iCode = signup.text.indexOf("pruefeCode("); // loest den Code ein, lib/codeEinloesen.ts
    const iKonto = signup.text.indexOf("legeKontoAn(");
    assert.ok(iCode > 0 && iKonto > iCode, "Der Einladungscode muss VOR dem Anlegen geprueft werden");
  });

  await t.test("das Abmelden beendet beide Wege", () => {
    const logout = QUELLEN.find((q) => q.datei === "app/api/auth/logout/route.ts");
    assert.match(logout.text, /meldeAb\(\)/, "Supabase-Sitzung muss serverseitig beendet werden");
    assert.match(logout.text, /clearSessionCookie\(\)/, "das alte Cookie muss weiterhin geloescht werden");
  });
});

test("der zweite Faktor ist kein Selbstzweck und keine Falle", async (t) => {
  const mfa = QUELLEN.find((q) => q.datei === "lib/supabase/mfa.ts");
  const auth = QUELLEN.find((q) => q.datei === "lib/auth.ts");
  assert.ok(mfa, "lib/supabase/mfa.ts fehlt");

  await t.test("ein eingerichteter Faktor MUSS benutzt werden", () => {
    // Sonst waere die Einrichtung folgenlos: die Sitzung ist nach dem Passwort
    // nur aal1, und ohne dieses Gate kaeme man damit ueberall hin.
    assert.match(auth.text, /fehltDerCode/, "requireExistingUser muss den fehlenden zweiten Schritt abfangen");
    assert.match(auth.text, /redirect\("\/login\?schritt=code"\)/);
  });

  await t.test("eine fehlende Stufe fuehrt zur Umleitung, nicht zu einem Fehlercode", () => {
    // Die Supabase-Doku warnt ausdruecklich davor: eine niedrigere Stufe hat
    // meist harmlose Gruende (Tab geschlossen, Tab lange offen, Geraet
    // verloren) — ein 401 waere dort die falsche Antwort.
    const stelle = auth.text.slice(auth.text.indexOf("fehltDerCode"));
    assert.ok(!/401|notFound\(\)/.test(stelle.slice(0, 300)), "Bei fehlendem Faktor wird umgeleitet, nicht abgewiesen");
  });

  await t.test("das Gate auf jeder Seite ist die BILLIGE Pruefung", () => {
    // mfaLage() ruft zusaetzlich listFactors(), und das geht ans Netz. Auf
    // jedem Seitenaufruf waere das eine Steuer, die niemand als Fehler
    // erkennt.
    assert.match(mfa.text, /export async function fehltDerCode/);
    const funktion = mfa.text.slice(mfa.text.indexOf("export async function fehltDerCode"));
    assert.ok(
      !funktion.slice(0, 600).includes("listFactors"),
      "fehltDerCode darf keine Faktorenliste holen — das ist der teure Aufruf",
    );
  });

  await t.test("es gibt einen Notausgang, und er gehoert dem Betreiber", () => {
    // Supabase liefert bewusst keine Wiederherstellungs-Codes. Ohne diesen Weg
    // waere ein verlorenes Handy das Ende des Kontos.
    assert.match(mfa.text, /admin\.auth\.admin\.mfa\.deleteFactor/, "Der Notausgang fehlt");
    const actions = QUELLEN.find((q) => q.datei === "lib/mfaActions.ts");
    assert.ok(actions, "lib/mfaActions.ts fehlt");
    assert.match(actions.text, /requireAdmin\(\)/, "Der Notausgang darf nur dem Betreiber offenstehen");
  });

  await t.test("unbestaetigte Faktoren werden aus .all gelesen, nicht aus .totp", () => {
    // Der SDK-Typ fuehrt in .totp NUR bestaetigte Faktoren
    // (`Factor<K, 'verified'>[]`). Ein abgebrochener Einrichtungsversuch steht
    // ausschliesslich in .all — wer ihn dort nicht sucht, findet ihn nie und
    // laeuft beim naechsten Anlauf in "friendly name already exists".
    const stelle = mfa.text.slice(mfa.text.indexOf("starteEinrichtung"));
    assert.match(stelle.slice(0, 900), /vorhanden\?\.all/, "Aufraeumen muss ueber .all laufen");
  });

  await t.test("die Code-Eingabe ist gedrosselt", () => {
    // Sechs Stellen sind eine Million Moeglichkeiten, und der Code gilt 30
    // Sekunden. Supabases eigenes Verifikations-Hook dagegen gibt es erst im
    // Teams-Plan.
    const route = QUELLEN.find((q) => q.datei === "app/api/auth/mfa/route.ts");
    assert.ok(route, "app/api/auth/mfa/route.ts fehlt");
    assert.match(route.text, /pruefeUndZaehle\("mfa"/);
  });

  await t.test("das Admin-Konto braucht einen zweiten Faktor", () => {
    assert.match(auth.text, /redirect\("\/profil\?mfa=pflicht"\)/, "requireAdmin muss den Faktor verlangen");
    // Aber es darf keine Sackgasse sein: /profil bleibt erreichbar.
    assert.ok(
      !auth.text.includes('notFound()') || auth.text.indexOf("mfa=pflicht") > 0,
      "Der Admin darf nicht in einen 404 laufen, sondern auf die Einrichtungsseite",
    );
  });
});

test("die Einladungsschranke gilt auch fuer Google", async (t) => {
  // ── DER GRUND ────────────────────────────────────────────────────────────
  // Bei der Anmeldung mit Passwort steht der Code vor dem Anlegen, in unserer
  // eigenen Route. Bei OAuth legt SUPABASE den auth.users-Eintrag an, sobald
  // Google zurueckmeldet — an unserem Code vorbei. Ohne die Weiche im
  // Rueckruf koennte sich jeder mit einem Google-Konto registrieren, und die
  // Einladungscodes waeren wertlos.
  const rueckruf = QUELLEN.find((q) => q.datei === "app/api/auth/callback/route.ts");
  const action = QUELLEN.find((q) => q.datei === "lib/willkommenAction.ts");
  const auth = QUELLEN.find((q) => q.datei === "lib/auth.ts");

  await t.test("der Rueckruf legt selbst KEIN Konto an", () => {
    assert.ok(rueckruf, "app/api/auth/callback/route.ts fehlt");
    assert.ok(
      !/db\.insert\(/.test(rueckruf.text),
      "Im Rueckruf darf kein Konto entstehen — dort ist der Code noch nicht geprueft",
    );
    assert.match(rueckruf.text, /willkommen/, "Neue Konten muessen zur Einladungsschranke");
  });

  await t.test("das Konto entsteht nur nach geprueftem Code", () => {
    assert.ok(action, "lib/willkommenAction.ts fehlt");
    const iCode = action.text.indexOf("pruefeCode("); // loest den Code ein, lib/codeEinloesen.ts
    const iKonto = action.text.indexOf("db.insert(users)");
    assert.ok(iCode > 0 && iKonto > iCode, "Der Code muss VOR dem Anlegen geprueft werden");
  });

  await t.test("und die Drossel greift auch hier", () => {
    // Sonst waere der OAuth-Weg die Luecke, durch die sich Codes beliebig oft
    // raten lassen.
    assert.match(action.text, /pruefeUndZaehle\("signup"/);
  });

  await t.test("das OAuth-Konto bekommt gar kein Passwort bei uns", () => {
    // Seit Phase 5 fuehrt public.users keine Zugangsdaten mehr. Ein Hash hier
    // waere ein zweiter Anmeldeweg, den niemand eingerichtet hat — und eine
    // zweite Wahrheit ueber ein Passwort, das bei Supabase liegt.
    assert.ok(!action.text.includes("passwordHash"), "die Konto-Zeile traegt wieder ein Passwort");
    assert.match(action.text, /db\.insert\(users\)/, "das Konto wird gar nicht mehr angelegt");
  });

  await t.test("eine Sitzung ohne Konto fuehrt zur Schranke, nicht zur Abmeldung", () => {
    // Sonst muesste ein OAuth-Neuling den ganzen Weg ueber Google erneut
    // gehen, nur weil er auf einen anderen Link geklickt hat.
    assert.match(auth.text, /redirect\("\/willkommen"\)/);
  });

  await t.test("/willkommen ist erreichbar, ohne dass ein Konto existiert", async () => {
    // Die Pfadlisten liegen seit der oeffentlichen Startseite in
    // lib/oeffentlichePfade.ts. Ein Textvergleich auf proxy.ts wuerde hier
    // nichts mehr finden — und damit auch nichts mehr pruefen.
    const { istOeffentlich } = await import("../lib/oeffentlichePfade.ts");
    assert.ok(istOeffentlich("/willkommen"), "sonst waere die Schranke selbst nie erreichbar");
    const seite = QUELLEN.find((q) => q.datei === "app/willkommen/page.tsx");
    assert.ok(seite, "app/willkommen/page.tsx fehlt");
    // Kommentare zaehlen nicht: die Begruendung, warum die Funktion hier NICHT
    // benutzt wird, steht im Code — ein reiner Textvergleich meldete sie als
    // Verstoss.
    const code = seite.text
      .split("\n")
      .filter((z) => !z.trim().startsWith("//") && !z.trim().startsWith("*"))
      .join("\n");
    assert.ok(
      !code.includes("requireExistingUser"),
      "requireExistingUser waere hier eine Endlosschleife — es gibt ja noch kein Konto",
    );
  });
});

test("es gibt nur noch EINEN Anmeldeweg", async (t) => {
  // ── PHASE 5 ──────────────────────────────────────────────────────────────
  // Der alte, selbst signierte Weg ist entfernt. Diese Pruefungen halten fest,
  // dass er nicht zurueckkehrt — weder als Rueckfall im Proxy noch als
  // zweiter Ort fuer Zugangsdaten. Ein zweiter Weg waere nicht nur toter Code:
  // er waere eine zweite Angriffsflaeche, die niemand mehr pflegt.
  const auth = QUELLEN.find((q) => q.datei === "lib/auth.ts");
  const proxy = QUELLEN.find((q) => q.datei === "proxy.ts");

  await t.test("niemand signiert mehr eigene Sitzungs-Token", () => {
    for (const { datei, text } of QUELLEN) {
      assert.ok(!text.includes("SignJWT"), `${datei} erzeugt ein eigenes Sitzungs-Token`);
      assert.ok(!text.includes("jwtVerify"), `${datei} prueft ein eigenes Sitzungs-Token`);
    }
  });

  await t.test("der Proxy kennt nur noch die Supabase-Sitzung", () => {
    assert.ok(!proxy.text.includes("hasValidSession"), "Der Rueckfall auf das alte Cookie muss weg sein");
    assert.match(proxy.text, /supabase\.auth\.getClaims\(\)/);
  });

  await t.test("das Schema fuehrt die Zugangsdaten nicht mehr", () => {
    // Der Grund ist nicht Ordnungsliebe: db.select() ohne Spaltenliste
    // selektiert JEDE Schema-Spalte. Stuende sie hier noch, wenn der Drop
    // laeuft, antwortete die Datenbank mit 42703 — auf jeder Seite, die ein
    // Profil laedt. Genau der Ausfall aus Session 3 und 18.
    const schema = readFileSync(path.join(WURZEL, "db/schema.ts"), "utf8");
    const i = schema.indexOf('pgTable("users"');
    const block = schema.slice(i, schema.indexOf("});", i));
    assert.ok(!block.includes("password_hash"), "users fuehrt wieder einen Passwort-Hash");
    assert.ok(!block.includes("token_version"), "users fuehrt wieder den Widerrufs-Zaehler");
  });

  await t.test("kein Code schreibt mehr Zugangsdaten in unsere Tabelle", () => {
    // Zwei Orte fuer dasselbe Passwort laufen frueher oder spaeter
    // auseinander — und dann gilt das falsche.
    for (const { datei, text } of QUELLEN) {
      const code = text
        .split("\n")
        .filter((z) => {
          const t = z.trim();
          return t && !t.startsWith("//") && !t.startsWith("*") && !t.startsWith("/*");
        })
        .join("\n");
      assert.ok(!/passwordHash/.test(code), `${datei} schreibt noch einen Passwort-Hash`);
      assert.ok(!/tokenVersion/.test(code), `${datei} schreibt noch den Widerrufs-Zaehler`);
    }
  });

  await t.test("bcryptjs und jose sind nicht mehr eingebunden", () => {
    const paket = JSON.parse(readFileSync(path.join(WURZEL, "package.json"), "utf8"));
    const alle = { ...paket.dependencies, ...paket.devDependencies };
    for (const tot of ["bcryptjs", "jose", "@types/bcryptjs"]) {
      assert.ok(!alle[tot], `${tot} haengt noch in package.json`);
    }
  });

  await t.test("SESSION_SECRET wird NICHT mit entfernt", () => {
    // Aus ihr wird das Telegram-Webhook-Geheimnis abgeleitet. Wer sie mit dem
    // alten Anmeldeweg zusammen aufraeumt, legt Telegram still lahm — und das
    // faellt erst auf, wenn tagelang keine Nachricht mehr ankommt.
    const telegram = QUELLEN.find((q) => q.datei === "lib/telegramWebhook.ts");
    assert.ok(telegram, "lib/telegramWebhook.ts fehlt");
    assert.match(telegram.text, /SESSION_SECRET/, "Das Webhook-Geheimnis haengt daran");
    const vorlage = readFileSync(path.join(WURZEL, ".env.example"), "utf8");
    assert.match(vorlage, /SESSION_SECRET=/, "SESSION_SECRET muss in der Vorlage bleiben");
  });

  await t.test("der Drop ist angewendet — und die Wartedatei ist weg", () => {
    // Bis zum 05.09.2026 hielt dieser Test das GEGENTEIL fest: der Drop lag
    // in db/nach-deploy/ und wartete auf den Deploy des Codes, der die Spalten
    // nicht mehr kennt (eine Migrationsdatei laeuft beim naechsten db:migrate,
    // auch als Nebenwirkung von etwas ganz anderem). Die Bedingung war laengst
    // erfuellt (Live-Stand cb1d334 fuehrte die Spalten nicht), also lief der
    // Drop als Migration 0089 — lokal und produktiv, mit den vier bcrypt-
    // Hashes, die bis dahin ohne jeden Nutzen in Produktion lagen.
    const migrationen = readdirSync(path.join(WURZEL, "db/migrations")).filter((f) => f.endsWith(".sql"));
    const drops = migrationen.filter((f) => /DROP COLUMN[^;]*password_hash/i.test(readFileSync(path.join(WURZEL, "db/migrations", f), "utf8")));
    assert.equal(drops.length, 1, `genau EINE Migration droppt password_hash (0089) — gefunden: ${drops.join(", ") || "keine"}`);
    assert.match(drops[0], /^0089_/, "der Drop gehoert in 0089, nicht in eine spaetere Kopie");

    // Die Wartedatei darf es nicht mehr geben: sie haette zusaetzlich die
    // Tabelle password_reset_tokens gedroppt — die lib/passwordReset.ts heute
    // benutzt (eigene Reset-Tokens als Hash, Zustellung per Mail folgt). Wer
    // sie "nachtraeglich" von Hand ausfuehrt, bricht den Passwort-Reset.
    assert.ok(
      !existsSync(path.join(WURZEL, "db/nach-deploy/zugangsdaten-bei-supabase.sql")),
      "db/nach-deploy/zugangsdaten-bei-supabase.sql ist erledigt (0089) und wuerde password_reset_tokens droppen — loeschen",
    );
    for (const datei of migrationen) {
      const inhalt = readFileSync(path.join(WURZEL, "db/migrations", datei), "utf8");
      assert.ok(!/DROP TABLE[^;]*password_reset_tokens/i.test(inhalt), `${datei} droppt password_reset_tokens — die Tabelle ist in Gebrauch`);
    }
  });

  await t.test("kein catch verschluckt die Bailout-Ausnahme des Frameworks", () => {
    // GEFUNDEN BEIM ERSTEN BUILD NACH DER UMSTELLUNG: supabaseServer() liest
    // cookies(). Beim Vorab-Rendern wirft das eine framework-eigene Ausnahme,
    // die die Seite als dynamisch markiert. Wer sie in einem try/catch
    // schluckt, bekommt statt dessen "keine Sitzung" — die Seite gilt als
    // statisch, requireUser wirft, und der BUILD bricht ab (/admin).
    //
    // Dasselbe gilt fuer redirect() und notFound(). Die Next-Doku nennt
    // unstable_rethrow ausdruecklich fuer genau diesen Fall.
    for (const { datei, text } of QUELLEN) {
      if (!/supabaseServer\(\)/.test(text)) continue;
      // Nur Dateien, die den Aufruf ueberhaupt einfangen.
      const bloecke = text.split(/\}\s*catch\s*(?:\([^)]*\))?\s*\{/).slice(1);
      if (!bloecke.length) continue;
      for (const block of bloecke) {
        const koerper = block.slice(0, block.indexOf("\n  }"));
        // Ein catch, das nur weiterwirft oder protokolliert und danach selbst
        // wirft, ist unbedenklich — gefaehrlich ist nur das stille Schlucken
        // mit Rueckgabe.
        if (!/return|=>/.test(koerper)) continue;
        assert.ok(
          /unstable_rethrow/.test(koerper) || /store\.set|cookiesToSet/.test(koerper),
          `${datei}: ein catch schluckt moeglicherweise den Prerender-Bailout — unstable_rethrow(err) an den Anfang`,
        );
      }
    }
  });

  await t.test("getSession wird nirgends im Serverpfad benutzt", () => {
    // Doku: "Never trust supabase.auth.getSession() inside server code such as
    // Proxy. It isn't guaranteed to revalidate the Auth token."
    //
    // Kommentare zaehlen nicht: genau dieses Doku-Zitat steht als Begruendung
    // im Code, und ein reiner Textvergleich wuerde es als Verstoss melden.
    for (const { datei, text } of QUELLEN) {
      const code = text
        .split("\n")
        .filter((z) => {
          const t = z.trim();
          return t && !t.startsWith("//") && !t.startsWith("*") && !t.startsWith("/*");
        })
        .join("\n");
      assert.ok(!code.includes("auth.getSession()"), `${datei} benutzt getSession() im Serverpfad`);
    }
  });

  await t.test("abmelden geht ueber Supabase, nicht ueber einen eigenen Zaehler", () => {
    // "Auf allen Geraeten abmelden" laeuft jetzt ueber signOut({scope}) bzw.
    // die Admin-API. Ein eigener Zaehler daneben waere eine zweite Wahrheit
    // darueber, welche Sitzung noch gilt — und die beiden koennten sich
    // widersprechen, ohne dass es jemandem auffaellt.
    const konto = QUELLEN.find((q) => q.datei === "lib/supabase/konto.ts");
    assert.match(konto.text, /scope: "others"/);
    assert.ok(!auth.text.includes("tokenVersion"), "lib/auth.ts prueft noch einen eigenen Zaehler");
  });
});
