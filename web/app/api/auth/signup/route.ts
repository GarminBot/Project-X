import { cookies } from "next/headers";
import { db } from "@/db";
import { CODE_COOKIE } from "@/lib/codeCookie";
import { athleteProfiles, users } from "@/db/schema";
import type { Aktionscode } from "@/lib/aktionscodes";
import { findUserByEmail } from "@/lib/auth";
import { abgelaufenMeldung, herkunftAusAktionscode, pruefeCode, wendeAktionscodeAn } from "@/lib/codeEinloesen";
import { verarbeiteRegistrierung } from "@/lib/empfehlungen";
import { herkunftAusCookie, legeHerkunftAn, vergissHerkunftCookie } from "@/lib/marketing/herkunftRepo";
import { merkeKontoFuerKiApps, registrierungUeberKiApp } from "@/lib/mcp/einstieg";
import { gibEinladungZurueck, merkeEinloeser, type EingeloesterCode } from "@/lib/invites";
import { bestaetigungsLink, bestaetigungsMail, kontoBestehtMail, kontoMitGoogleMail, mailVersandKonfiguriert, sendeMail } from "@/lib/mail";
import { SIGNUP_ADRESSE_REGEL, SIGNUP_REGEL, ipAus, pruefeUndZaehle, registrierungGedrosseltText } from "@/lib/rateLimit";
import { SignupSchema } from "@/lib/signupSchema";
import {
  istAdresseBestaetigt,
  legeKontoAn,
  loescheKontoUeberall,
  meldeAn,
  neuerBestaetigungsToken,
} from "@/lib/supabase/konto";

export const runtime = "nodejs";

export async function POST(req: Request) {
  // Ausserhalb des try, damit der catch unten den Code wieder freigeben kann:
  // ein Serverfehler auf unserer Seite darf keine Einladung verbrennen.
  let eingeloest: string | null = null;
  try {
    const body = await req.json().catch(() => null);
    const parsed = SignupSchema.safeParse(body);
    if (!parsed.success) {
      return Response.json({ error: parsed.error.issues[0]?.message ?? "Ungültige Eingabe" }, { status: 400 });
    }
    const { name, email, password, invite, quelle, quelleText, werbung } = parsed.data;

    // Drossel VOR allem anderen: sonst laesst sich ueber die Antwortzeit
    // ablesen, welche Adressen ein Konto haben, und ein Skript legt beliebig
    // viele Konten an.
    const [proIp, proAdresse] = await Promise.all([
      pruefeUndZaehle("signup", ipAus(req), SIGNUP_REGEL, "sperren"),
      pruefeUndZaehle("signup-adresse", email.trim().toLowerCase(), SIGNUP_ADRESSE_REGEL, "sperren"),
    ]);
    const drossel = !proIp.erlaubt ? proIp : proAdresse;
    if (!drossel.erlaubt) {
      return Response.json(
        { error: registrierungGedrosseltText(drossel.sperreSekunden, !proIp.erlaubt ? "ip" : "adresse") },
        { status: 429, headers: { "retry-after": String(drossel.sperreSekunden) } },
      );
    }

    // ── DIE ADRESSE IST SCHON BEKANNT, ABER NIE BESTAETIGT ────────────────
    //
    // Das ist fast immer dieselbe Person, bei der die erste Mail nicht ankam
    // (Spam-Ordner, Firmen-Quarantaene, Link abgelaufen). Ihr Einladungscode
    // ist VERBRAUCHT — er wurde beim ersten Versuch eingeloest. Stand die
    // Einladungspruefung vor diesem Zweig, endete jede erneute Registrierung
    // mit 403 "Code schon benutzt" — und die Oberflaeche riet ihr genau das:
    // "registrier dich einfach nochmal". Eine Sackgasse ohne Ausgang, die nur
    // der Betreiber mit einem zweiten Code oeffnen konnte (am 08.09.2026 im
    // Audit gefunden, bevor ein Kunde hineinlief).
    //
    // Deshalb steht dieser Zweig VOR der Einladungspruefung: wer ein
    // unbestaetigtes Konto hat, bekommt einen neuen Link — ohne Code. Das
    // oeffnet nichts: die Mail geht an die Adresse, die das Konto traegt, und
    // die Drossel oben zaehlt weiter. Der neue Token entwertet den alten
    // (gemessen), sonst waeren nach mehreren Anlaeufen mehrere Links gueltig.
    // Dass dabei das Passwort neu gesetzt wird, ist Absicht: wer sich
    // "nochmal registriert", tippt es ohnehin neu ein.
    //
    // Ein BESTAETIGTES Konto wird hier bewusst NICHT erkannt — es laeuft
    // weiter durch die Einladungspruefung und antwortet erst danach 409.
    // Sonst liesse sich ohne Code abfragen, welche Adressen ein Konto haben.
    const bekannt = await findUserByEmail(email);
    const bestaetigt = bekannt && mailVersandKonfiguriert() ? await istAdresseBestaetigt(bekannt.id) : true;
    if (bekannt && bestaetigt === false) {
      const token = await neuerBestaetigungsToken(email, password, name);
      if (token) {
        const versand = await sendeMail({
          an: bekannt.email,
          ...bestaetigungsMail(bekannt.name || name, bestaetigungsLink(token)),
        });
        if (!versand.ok) console.error("Bestaetigungsmail (erneut) nicht zugestellt:", versand.fehler);
      }
      return Response.json({ ok: true, postfach: true, email: bekannt.email });
    }

    // ── EINLADUNGSCODE ────────────────────────────────────────────────────
    //
    // SEIT DEM 09.09.2026 IST DER CODE OPTIONAL. Die Registrierung ist offen;
    // ein Code ist kein Eintritt mehr, sondern ein Empfehlungsbonus. Wer keinen
    // hat, kommt trotzdem rein.
    //
    // Eingeloest wird VOR dem Anlegen und atomar: zwei gleichzeitige
    // Registrierungen mit demselben Code duerfen nicht beide durchkommen.
    // Scheitert danach irgendetwas, wird der Code wieder freigegeben.
    //
    // Ein UNGUELTIGER Code blockiert bewusst: wer einen eintippt, will den
    // Bonus. Ihn stillschweigend zu verschlucken waere die schlechtere
    // Ueberraschung — die Meldung nennt deshalb den Ausweg.
    //
    // Dasselbe Feld nimmt seit dem 04.11.2026 auch einen Aktionscode (ein Code
    // fuer viele, vom Flyer; lib/aktionscodes.ts). Welcher es ist, entscheidet
    // pruefeCode — derselbe Weg wie bei der Anmeldung ueber Google.
    let codeDaten: EingeloesterCode | null = null;
    let aktion: Aktionscode | null = null;
    const code = await pruefeCode(invite);
    if (code.art === "abgelaufen") {
      return Response.json({ error: abgelaufenMeldung(code.aktion) }, { status: 403 });
    }
    if (code.art === "ungueltig") {
      return Response.json(
        { error: "Dieser Einladungscode ist ungültig oder schon benutzt. Du kannst dich auch ohne Code registrieren — lass das Feld einfach leer." },
        { status: 403 },
      );
    }
    if (code.art === "aktion") aktion = code.aktion;
    if (code.art === "einladung") {
      codeDaten = code.daten;
      eingeloest = invite ?? null;
    }

    // ── BEKANNT UND BESTAETIGT ────────────────────────────────────────────
    //
    // Bis zum 09.09.2026 kam hier ein 409 — gedeckt dadurch, dass ohne
    // gueltigen Code niemand bis hierher kam. Mit der offenen Registrierung
    // faellt diese Deckung weg, und ein 409 waere ein Verzeichnis: wer eine
    // Adresse eintippt, erfaehrt, ob sie ein Konto hat.
    //
    // Deshalb dieselbe Antwort wie bei einer frischen Registrierung — und
    // stattdessen eine Mail an die Adresse, die das Konto traegt. Wer wirklich
    // dahintersteckt, erfaehrt es; wer fremde Adressen durchprobiert, nicht.
    // Dasselbe Muster wie beim Passwort-Reset.
    if (bekannt) {
      if (eingeloest) await gibEinladungZurueck(eingeloest);
      // Ohne Mailversand gibt es keine Einheitsantwort, die etwas taugt: der
      // Hinweis kaeme nirgends an, und der Athlet staende vor einer Seite, die
      // "schau ins Postfach" sagt, wo nie etwas ankommt. Dann lieber ehrlich.
      if (!mailVersandKonfiguriert()) {
        return Response.json({ error: "Diese E-Mail-Adresse ist bereits registriert." }, { status: 409 });
      }
      const versand = await sendeMail({ an: bekannt.email, ...kontoBestehtMail(bekannt.name || name) });
      if (!versand.ok) console.error("Hinweismail (Konto besteht) nicht zugestellt:", versand.fehler);
      return Response.json({ ok: true, postfach: true, email: bekannt.email });
    }

    // ── DAS KONTO ENTSTEHT BEI SUPABASE ZUERST ──────────────────────────
    //
    // Grund fuer die Reihenfolge: die UUID kommt von dort und wird hier
    // uebernommen, damit beide Seiten dieselbe fuehren. Andersherum muesste
    // man sie vorgeben und haette bei einem Fehlschlag eine Zeile in
    // public.users, zu der es keine Anmeldung gibt.
    //
    // Angelegt wird ueber die Admin-API und nicht ueber signUp: die offene
    // Registrierung ist im Dashboard abgeschaltet, weil der oeffentliche
    // Schluessel im Browser liegt und `POST /auth/v1/signup` sonst von
    // ueberall erreichbar waere — an der Einladungsschranke vorbei.
    const angelegt = await legeKontoAn({ email, passwort: password, name });
    if (!angelegt.ok) {
      if (eingeloest) await gibEinladungZurueck(eingeloest);
      // ── ANMELDUNG UEBER GOOGLE, ABER KEIN KONTO ──────────────────────────
      //
      // Wer zuerst «Mit Google» gewaehlt und auf /willkommen abgebrochen hat,
      // hat bei Supabase eine Anmeldung, aber keine Zeile in public.users:
      // findUserByEmail oben findet nichts, und das Anlegen scheitert hier.
      // Bis zum 01.12.2026 kam "Registrierung fehlgeschlagen" (500). Jetzt
      // dieselbe Einheitsantwort wie bei einer bekannten Adresse — keine
      // Auskunft, ob es ein Konto gibt —, und die Mail an diese Adresse sagt,
      // dass es mit Google weitergeht.
      // Ohne Mailversand (nur lokal) bleibt es beim Sammelsatz unten: ein zweiter
      // 409 waere ein Adressverzeichnis (tests/verkaufsreife.test.mjs).
      if (angelegt.vergeben && mailVersandKonfiguriert()) {
        const versand = await sendeMail({ an: email, ...kontoMitGoogleMail() });
        if (!versand.ok) console.error("Hinweismail (Anmeldung ueber Google) nicht zugestellt:", versand.fehler);
        return Response.json({ ok: true, postfach: true, email });
      }
      return Response.json({ error: angelegt.fehler }, { status: 500 });
    }
    const userId = angelegt.id;

    let user;
    try {
      // Kein Passwort-Hash: die Zugangsdaten liegen bei Supabase, diese Zeile
      // beschreibt nur, WER der Athlet ist. Die id ist dieselbe UUID wie dort.
      [user] = await db.insert(users).values({ id: userId, name, email }).returning();
      await db.insert(athleteProfiles).values({ userId: user.id });
    } catch (err) {
      // Sonst bliebe ein anmeldefaehiges Konto ohne jede Zuordnung zurueck.
      await loescheKontoUeberall(userId).catch(() => {});
      throw err;
    }
    if (eingeloest) await merkeEinloeser(eingeloest, user.id);

    // Aus dem eingeloesten Code eine Empfehlung machen und die Bonustage
    // setzen. Wirft nie — das Konto steht bereits, und eine Buchfuehrung darf
    // die Registrierung nicht nachtraeglich scheitern lassen.
    if (codeDaten) {
      await verarbeiteRegistrierung({
        code: codeDaten.code,
        art: codeDaten.art,
        werberId: codeDaten.createdBy,
        geworbenerId: user.id,
      });
    }

    // Ein Aktionscode setzt die Probezeit auf seine Tage. Wirft nie.
    if (aktion) await wendeAktionscodeAn(user.id, aktion);

    // Woher das Konto kam (lib/marketing/herkunftRepo.ts). Wirft nie — an der
    // Messung darf keine Registrierung scheitern. Scheitert unten die Mail,
    // loescht loescheKontoUeberall die Zeile mit dem Konto (cascade). Ohne
    // Cookie zaehlt ein Aktionscode zur Kampagne seines Flyers; den Code selbst
    // haelt die Zeile immer fest, auch neben einer Herkunft aus dem Cookie.
    await legeHerkunftAn({
      userId: user.id,
      herkunft: (await herkunftAusCookie()) ?? (aktion ? herkunftAusAktionscode(aktion) : null),
      selbstauskunft: quelle,
      selbstauskunftText: quelleText,
      empfohlen: Boolean(codeDaten),
      aktionscode: aktion?.code ?? null,
      einwilligung: werbung === true,
      userAgent: req.headers.get("user-agent"),
    });
    await vergissHerkunftCookie();

    // Kam die Registrierung ueber eine KI-App (lib/mcp/einstieg.ts)? Dann merkt
    // sich das Konto den kurzen Weg auf /ki, auch wenn der Bestaetigungslink
    // auf einem anderen Geraet geoeffnet wird, wo das Cookie fehlt. Wirft nie.
    const fuerKiApps = await registrierungUeberKiApp();
    if (fuerKiApps) await merkeKontoFuerKiApps(user.id);

    // ── MIT MAILVERSAND: BESTAETIGEN, BEVOR ES WEITERGEHT ─────────────────
    //
    // `legeKontoAn` hat das Konto unbestaetigt angelegt und den Token gleich
    // mitgeliefert. Eine Anmeldung ist jetzt gar nicht moeglich (Supabase
    // antwortet mit `email_not_confirmed`, der Dashboard-Schalter ist an) —
    // der Weg fuehrt ueber den Link in der Mail.
    //
    // KOMMT DIE MAIL NICHT DURCH, WIRD DAS KONTO WIEDER GELOESCHT. Sonst
    // bliebe genau die Karteileiche zurueck, gegen die der Zweig weiter oben
    // gebaut ist: eine Adresse, die belegt ist, sich nicht anmelden kann und
    // deren Einladungscode verbraucht ist.
    if (angelegt.bestaetigungsToken) {
      const versand = await sendeMail({
        an: email,
        ...bestaetigungsMail(name, bestaetigungsLink(angelegt.bestaetigungsToken)),
      });
      if (!versand.ok) {
        console.error("Bestaetigungsmail nicht zugestellt:", versand.fehler);
        await loescheKontoUeberall(userId).catch(() => {});
        if (eingeloest) await gibEinladungZurueck(eingeloest);
        return Response.json(
          { error: "Die Bestätigungsmail liess sich nicht verschicken. Bitte versuch es gleich nochmal." },
          { status: 502 },
        );
      }
      await vergissCodeCookie();
      return Response.json({ ok: true, postfach: true, email });
    }

    // ── OHNE MAILVERSAND: WIE BISHER ──────────────────────────────────────
    //
    // Das Konto ist dann bereits bestaetigt angelegt (siehe legeKontoAn), also
    // fuehrt der Weg direkt weiter. Nach dem Anlegen geht es in die Einrichtung
    // (/einrichten, siehe AUFTRAG-ONBOARDING.md) — dort werden Geraete,
    // Koerperdaten, Sportart, Ziel und Coach Schritt fuer Schritt erfasst.
    // Das redirect-Feld ist der Rueckfall, falls jemand diesen Endpunkt direkt
    // aufruft; der Client springt selbst dorthin.
    await meldeAn(email, password);
    await vergissCodeCookie();
    return Response.json({ ok: true, redirect: fuerKiApps ? "/ki" : "/einrichten" });
  } catch (err) {
    // Volle Details landen in den Server-Logs (z.B. Vercel -> Deployment ->
    // Runtime Logs), dem Client geben wir nur eine sichere, generische Meldung.
    console.error("Signup fehlgeschlagen:", err);
    if (eingeloest) await gibEinladungZurueck(eingeloest);
    return Response.json({ error: "Registrierung fehlgeschlagen. Bitte später erneut versuchen." }, { status: 500 });
  }
}

/**
 * Das Cookie mit dem Code (lib/codeCookie.ts) hat nach einer gelungenen
 * Registrierung seinen Zweck erfuellt. Bis zum 01.12.2026 loeschte es nur der
 * Weg ueber Google (/willkommen); nach einer E-Mail-Registrierung blieb es eine
 * Stunde, und /login fuellte den Code im selben Browser wieder vor. Erst nach
 * dem Erfolg geloescht: scheitert die Mail, wird das Konto wieder geloescht,
 * und der Code soll beim naechsten Versuch noch dastehen. Wirft nie.
 */
async function vergissCodeCookie(): Promise<void> {
  try {
    (await cookies()).delete(CODE_COOKIE);
  } catch {
    // Ohne Anfrage (Test) nicht schreibbar.
  }
}
