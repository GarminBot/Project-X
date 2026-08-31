// Waechter fuer die Umstellung auf Supabase Auth.
//
// Alle Pruefungen hier stammen aus der adversarischen Durchsicht des Plans
// (31.08.2026). Sie decken Fehler ab, die NICHT auffallen, wenn man die App
// nur benutzt — sie zeigen sich erst, wenn jemand angreift oder wenn ein
// Athlet ausgesperrt ist. Projekt-Leitsatz: Verbote werden getestet, nicht
// behauptet.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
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

  await t.test("SUPABASE_SECRET_KEY wird nur in lib/supabase/admin.ts gelesen", () => {
    const stellen = QUELLEN.filter((q) => q.text.includes("SUPABASE_SECRET_KEY")).map((q) => q.datei);
    assert.deepEqual(
      stellen,
      ["lib/supabase/admin.ts"],
      `Der geheime Schluessel darf nur an einer Stelle gelesen werden, gefunden in: ${stellen.join(", ")}`,
    );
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

  await t.test("user_metadata wird nur in lib/auth.ts gelesen", () => {
    const stellen = QUELLEN.filter((q) => q.text.includes("user_metadata")).map((q) => q.datei);
    assert.deepEqual(stellen, ["lib/auth.ts"], `user_metadata auch in: ${stellen.join(", ")}`);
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
    assert.match(
      auth.text,
      /getAthleteProfile\([\s\S]{0,80}role\s*===\s*"admin"/,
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
    "/api/connections/apple-health/ingest",
    "/api/cron/",
    "/api/internal/",
    "/api/webhooks/strava",
    "/api/webhooks/whoop",
  ];

  await t.test("alle zehn Praefixe stehen noch in der Liste", () => {
    for (const p of PFLICHT) {
      assert.ok(proxy.text.includes(`"${p}"`), `oeffentlicher Praefix fehlt: ${p}`);
    }
  });

  await t.test("die Pruefung steht VOR jeder Supabase-Arbeit", () => {
    const iPublic = proxy.text.indexOf("if (isPublic(pathname)) return");
    const iSupabase = proxy.text.indexOf("createServerClient(");
    assert.ok(iPublic > 0 && iSupabase > 0);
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
      /if \(data\?\.claims\) return response;/,
      "Nach getClaims muss das von setAll neu zugewiesene response-Objekt zurueck",
    );
  });

  await t.test("die Cache-Header der Bibliothek werden gesetzt", () => {
    // Sonst koennte ein CDN eine Antwort mit Auth-Cookie zwischenspeichern und
    // die Sitzung des einen an den naechsten ausliefern.
    assert.match(proxy.text, /Object\.entries\(headers\)/, "setAll muss die mitgelieferten Header setzen");
  });
});

test("beide Anmeldewege gelten waehrend der Umstellung", async (t) => {
  const auth = QUELLEN.find((q) => q.datei === "lib/auth.ts");
  const proxy = QUELLEN.find((q) => q.datei === "proxy.ts");

  await t.test("getCurrentUser prueft zuerst Supabase, dann das alte Cookie", () => {
    const iSupabase = auth.text.indexOf("const ausSupabase = await supabaseSitzung()");
    const iAlt = auth.text.indexOf("store.get(SESSION_COOKIE)");
    assert.ok(iSupabase > 0 && iAlt > iSupabase, "Reihenfolge: neue Sitzung gewinnt");
  });

  await t.test("der Proxy akzeptiert weiterhin das alte Cookie", () => {
    assert.match(proxy.text, /if \(await hasValidSession\(request\)\) return NextResponse\.next\(\)/);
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

  await t.test("der Widerrufs-Zaehler gilt nur fuer den alten Weg", () => {
    // token_version existiert nur in unserer Tabelle. Wuerde die Pruefung auch
    // fuer Supabase-Sitzungen laufen, waere jede davon sofort abgemeldet,
    // sobald ein Athlet einmal "alle Geraete abmelden" gedrueckt hat.
    assert.match(auth.text, /user\.quelle !== "supabase" && \(user\.ver \?\? 0\) !== row\.ver/);
  });
});
