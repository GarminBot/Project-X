// Sofort antworten, dann arbeiten.
//
// ── WARUM ──────────────────────────────────────────────────────────────────
//
// Der externe Cron-Dienst (cron-job.org, siehe DEPLOYMENT.md Abschnitt 13)
// bricht nach 30 SEKUNDEN ab und wertet das als Fehlschlag. Unsere Cron-Routen
// sind aber auf bis zu 57 Sekunden ausgelegt — jeder volle Tick galt dort also
// als gescheitert.
//
// Das ist nicht kosmetisch: cron-job.org DEAKTIVIERT einen Job nach 25
// Fehlschlaegen in Folge. Bei 10-Minuten-Takt sind das gut vier Stunden bis
// zum Totalausfall des Hintergrund-Takts — und den nennt DEPLOYMENT.md selbst
// "der wahrscheinlichste und zugleich dauerhafteste Ausfall".
//
// ── WARUM DAS NICHTS AN DER ARBEIT AENDERT ─────────────────────────────────
//
// Die Arbeit lief schon vorher durch: Vercel fuehrt die Invocation nach einem
// Verbindungsabbruch weiter aus. An echten Produktionsdaten belegt — die
// Sync-Zeitstempel waren frisch, waehrend der Dienst Timeouts meldete. Es
// fehlte allein die rechtzeitige ANTWORT.
//
// `after()` gewaehrt KEIN zusaetzliches Zeitbudget (das ist in diesem Projekt
// teuer gelernt worden, siehe lib/plan.ts deferPlanRegeneration) — es sorgt
// nur dafuer, dass die Antwort VOR der Arbeit rausgeht. Genau das ist hier
// gebraucht: das Zeitbudget der Schleife bleibt unveraendert, es reicht heute
// nachweislich.
//
// ── UND DIE ZAHLEN? ────────────────────────────────────────────────────────
//
// Der Antwortkoerper mit checked/deferred/errors war ohnehin nur fuer Menschen
// da — der Cron-Dienst wirft ihn weg. Mit `?warten=1` laeuft alles synchron
// und liefert ihn wie bisher: fuer den Aufruf von Hand im Browser, wo man
// tatsaechlich hinschaut.

// ── UND WENN DER LAUF GAR NICHT ANKOMMT? ───────────────────────────────────
//
// merkeLauf steht am ENDE jeder Route. Wird die Function vorher hart beendet
// (Vercel bei maxDuration), gibt es KEINE Zeile — und "nie gelaufen" sieht
// dann genauso aus wie "noch nie deployt". Genau das war der Zustand: von vier
// Routen hatte nur activity-check je eine Zeile, obwohl plan-review
// nachweislich arbeitete (am 25.08. wurden 25 Plaene gerollt, und "plan-roll"
// wurde ausschliesslich dort beansprucht — das Rollen gibt es seit dem 12.11.2026
// nicht mehr).
//
// Deshalb wird die Zeile jetzt schon beim START geschrieben. Danach gibt es
// drei unterscheidbare Zustaende statt zwei:
//   - "laeuft seit ..." und frisch   -> laeuft gerade
//   - "laeuft seit ..." und alt      -> ABGEBROCHEN, das Ende kam nie
//   - Zahlen                          -> sauber durchgelaufen
//
// Ein harter Abbruch umgeht jedes catch und jedes finally; es gibt keinen
// anderen Weg, ihn zu sehen.
import { after } from "next/server";
import { merkeLauf, type CronRoute } from "./heartbeat";

export type CronAntwortOpt = {
  /** Zugleich der Schluessel der Puls-Zeile, z.B. "activity-check". */
  name: CronRoute;
};

export async function sofortAnnehmen<T>(
  req: Request,
  { name }: CronAntwortOpt,
  arbeit: () => Promise<T>,
): Promise<Response> {
  // Synchron, wenn ausdruecklich gewuenscht: der Aufruf von Hand im Browser
  // soll weiterhin zeigen, was passiert ist.
  if (new URL(req.url).searchParams.get("warten") === "1") {
    await merkeLauf(name, { laeuft: true });
    return Response.json(await arbeit());
  }

  after(async () => {
    const t0 = Date.now();
    // IN after(), nicht davor: sonst haengt eine Datenbank-Abfrage vor der
    // Antwort, und die soll genau nicht warten.
    await merkeLauf(name, { laeuft: true });
    try {
      const ergebnis = await arbeit();
      // Ins Log, weil der Antwortkoerper jetzt leer ist. Gekuerzt: bei vielen
      // Athleten wird das sonst unlesbar lang.
      console.log(`[cron] ${name} fertig in ${Date.now() - t0} ms — ${JSON.stringify(ergebnis).slice(0, 800)}`);
    } catch (err) {
      // Ohne das waere ein Fehler hier vollstaendig unsichtbar: die Antwort
      // ist laengst raus, es gibt keinen Aufrufer mehr, der ihn sehen koennte.
      console.error(`[cron] ${name} gescheitert nach ${Date.now() - t0} ms:`, err);
    }
  });

  return Response.json({
    ok: true,
    angenommen: name,
    hinweis:
      "Läuft im Hintergrund weiter. Für das Ergebnis dieselbe Adresse mit &warten=1 aufrufen — dann kommt die Antwort erst nach getaner Arbeit.",
  });
}
