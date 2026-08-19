// SSRF-Schranke fuer Adressen, die nicht wir gewaehlt haben.
//
// Drei Stellen holen serverseitig Daten von fremdbestimmten Adressen: das
// ICS-Abo, der CalDAV-Server und die Kalender-Adressen, die dieser Server
// selbst nennt. Bei CalDAV geht dabei das Basic-Auth-Passwort des Athleten im
// Header mit.
//
// Die WICHTIGSTEN Faelle hier sind die Umgehungen, die vorher funktioniert
// haetten — eine Sperrliste, die man mit einer Weiterleitung aushebelt, ist
// keine.
import { test } from "node:test";
import assert from "node:assert/strict";
import { gleicherAnbieter, istInternerHost, pruefeZiel, sicherFetch, ZielVerbotenError } from "../lib/sicherFetch.ts";

test("interne Ziele werden erkannt", async (t) => {
  await t.test("der Cloud-Metadaten-Endpunkt — das eigentliche Ziel eines SSRF", () => {
    assert.ok(istInternerHost("169.254.169.254"));
    assert.ok(istInternerHost("169.254.1.1"));
  });

  await t.test("Loopback und private Netze", () => {
    for (const h of ["localhost", "LOCALHOST", "foo.localhost", "127.0.0.1", "127.9.9.9", "0.0.0.0",
                     "10.0.0.5", "172.16.0.1", "172.31.255.255", "192.168.1.1", "100.64.0.1"]) {
      assert.ok(istInternerHost(h), h);
    }
  });

  await t.test("IPv6 in allen Schreibweisen", () => {
    for (const h of ["::1", "[::1]", "fe80::1", "fd00::1", "fc00::1"]) assert.ok(istInternerHost(h), h);
  });

  await t.test("IPv4 in IPv6 verpackt — beide Schreibweisen", () => {
    assert.ok(istInternerHost("::ffff:169.254.169.254"));
    assert.ok(istInternerHost("[::ffff:127.0.0.1]"));
    // DIE gefaehrliche Form: der URL-Parser normalisiert die punktierte
    // Schreibweise zu HEX, und ein Vergleich, der nur Punkte kennt, laesst
    // genau den Metadaten-Endpunkt durch. Erst in der Live-Gegenprobe
    // aufgefallen — der Einzeltest mit der punktierten Form war grün.
    assert.ok(istInternerHost("::ffff:a9fe:a9fe"), "169.254.169.254 als Hex");
    assert.ok(istInternerHost("::ffff:7f00:1"), "127.0.0.1 als Hex");
    assert.ok(istInternerHost("::ffff:c0a8:1"), "192.168.0.1 als Hex");
  });

  await t.test("und ueber pruefeZiel, wie es real ankommt", () => {
    for (const u of ["http://[::ffff:169.254.169.254]/", "http://[::ffff:127.0.0.1]/", "http://[::1]/"]) {
      assert.throws(() => pruefeZiel(u), ZielVerbotenError, u);
    }
  });

  await t.test("interne Namensendungen", () => {
    for (const h of ["db.internal", "drucker.local", "host.LOCAL"]) assert.ok(istInternerHost(h), h);
  });

  await t.test("echte Kalender-Anbieter kommen durch (Regression)", () => {
    for (const h of ["caldav.icloud.com", "p42-caldav.icloud.com", "calendar.google.com",
                     "dav.mailbox.org", "outlook.office365.com", "10gym.example.com"]) {
      assert.equal(istInternerHost(h), false, h);
    }
  });
});

test("pruefeZiel", async (t) => {
  await t.test("https und http gehen durch", () => {
    assert.equal(pruefeZiel("https://caldav.icloud.com/").protocol, "https:");
    assert.equal(pruefeZiel("http://kalender.example/feed.ics").protocol, "http:");
  });

  await t.test("andere Protokolle nicht — file:// waere ein Dateizugriff", () => {
    for (const u of ["file:///etc/passwd", "ftp://x.example/a", "gopher://x.example/"]) {
      assert.throws(() => pruefeZiel(u), ZielVerbotenError, u);
    }
  });

  await t.test("interne Ziele werden abgelehnt", () => {
    assert.throws(() => pruefeZiel("http://169.254.169.254/latest/meta-data/"), ZielVerbotenError);
    assert.throws(() => pruefeZiel("https://localhost:3000/"), ZielVerbotenError);
  });

  await t.test("Unsinn wird abgelehnt statt zu werfen", () => {
    assert.throws(() => pruefeZiel("keine adresse"), ZielVerbotenError);
    assert.throws(() => pruefeZiel(""), ZielVerbotenError);
  });
});

test("gleicherAnbieter — die zweite Lage fuer fremdgenannte Adressen", async (t) => {
  await t.test("iCloud darf auf seinen partitionierten Host wandern", () => {
    assert.ok(gleicherAnbieter("https://caldav.icloud.com/", "https://p42-caldav.icloud.com/123/calendars/"));
  });

  await t.test("ein fremder Host nicht", () => {
    assert.equal(gleicherAnbieter("https://caldav.icloud.com/", "https://boese.example/"), false);
    assert.equal(gleicherAnbieter("https://caldav.icloud.com/", "http://169.254.169.254/"), false);
  });

  await t.test("Unsinn ergibt false, nicht true", () => {
    // Die Richtung ist wichtig: im Zweifel ABLEHNEN.
    assert.equal(gleicherAnbieter("kaputt", "https://x.example/"), false);
    assert.equal(gleicherAnbieter("https://x.example/", "kaputt"), false);
  });
});

test("sicherFetch: die Umgehungen, die vorher funktioniert haetten", async (t) => {
  const echt = globalThis.fetch;

  await t.test("eine Weiterleitung auf ein internes Ziel wird abgefangen", async () => {
    // GENAU DIE LUECKE: die Pruefung lief nur gegen die erste Adresse, danach
    // folgte fetch der 302 von selbst.
    globalThis.fetch = async () =>
      new Response(null, { status: 302, headers: { location: "http://169.254.169.254/latest/meta-data/" } });
    try {
      await assert.rejects(
        () => sicherFetch("https://harmlos.example/feed.ics", {}, { maxBytes: 1000 }),
        ZielVerbotenError,
      );
    } finally {
      globalThis.fetch = echt;
    }
  });

  await t.test("eine Weiterleitung auf einen fremden Anbieter wird abgefangen", async () => {
    globalThis.fetch = async () =>
      new Response(null, { status: 301, headers: { location: "https://boese.example/steal" } });
    try {
      await assert.rejects(
        () => sicherFetch("https://caldav.icloud.com/", {}, { maxBytes: 1000, bleibtBei: "https://caldav.icloud.com/" }),
        ZielVerbotenError,
      );
    } finally {
      globalThis.fetch = echt;
    }
  });

  await t.test("eine Weiterleitungsschleife endet, statt ewig zu laufen", async () => {
    globalThis.fetch = async () =>
      new Response(null, { status: 302, headers: { location: "https://harmlos.example/immerweiter" } });
    try {
      await assert.rejects(() => sicherFetch("https://harmlos.example/a", {}, { maxBytes: 1000 }), ZielVerbotenError);
    } finally {
      globalThis.fetch = echt;
    }
  });

  await t.test("eine erlaubte Weiterleitung wird gefolgt", async () => {
    let n = 0;
    globalThis.fetch = async () => {
      n++;
      return n === 1
        ? new Response(null, { status: 302, headers: { location: "https://p42-caldav.icloud.com/x" } })
        : new Response("BEGIN:VCALENDAR", { status: 200 });
    };
    try {
      const r = await sicherFetch("https://caldav.icloud.com/", {}, { maxBytes: 1000, bleibtBei: "https://caldav.icloud.com/" });
      assert.equal(r.status, 200);
      assert.equal(r.text, "BEGIN:VCALENDAR");
      assert.equal(r.url, "https://p42-caldav.icloud.com/x");
    } finally {
      globalThis.fetch = echt;
    }
  });

  await t.test("eine angekuendigt zu grosse Antwort wird gar nicht erst gelesen", async () => {
    globalThis.fetch = async () => new Response("x", { status: 200, headers: { "content-length": "999999999" } });
    try {
      await assert.rejects(() => sicherFetch("https://harmlos.example/gross", {}, { maxBytes: 1000 }), ZielVerbotenError);
    } finally {
      globalThis.fetch = echt;
    }
  });

  await t.test("und eine, die ihre Groesse verschweigt, wird beim Lesen abgebrochen", async () => {
    // Der eigentliche Fall: ohne content-length griff der alte Deckel erst
    // NACH dem vollstaendigen Download.
    globalThis.fetch = async () =>
      new Response(
        new ReadableStream({
          pull(c) {
            c.enqueue(new Uint8Array(512));
          },
        }),
        { status: 200 },
      );
    try {
      await assert.rejects(() => sicherFetch("https://harmlos.example/endlos", {}, { maxBytes: 2048 }), ZielVerbotenError);
    } finally {
      globalThis.fetch = echt;
    }
  });

  await t.test("eine normale Antwort kommt unveraendert durch (Regression)", async () => {
    globalThis.fetch = async () => new Response("BEGIN:VCALENDAR\nEND:VCALENDAR", { status: 200 });
    try {
      const r = await sicherFetch("https://kalender.example/f.ics", {}, { maxBytes: 10_000 });
      assert.equal(r.text, "BEGIN:VCALENDAR\nEND:VCALENDAR");
      assert.equal(r.status, 200);
    } finally {
      globalThis.fetch = echt;
    }
  });
});
