import { z } from "zod";
import { db } from "@/db";
import { athleteProfiles, users } from "@/db/schema";
import { findUserByEmail } from "@/lib/auth";
import { einladungNoetig, gibEinladungZurueck, loeseEinladungEin, merkeEinloeser } from "@/lib/invites";
import { bestaetigungsLink, bestaetigungsMail, mailVersandKonfiguriert, sendeMail } from "@/lib/mail";
import { SIGNUP_REGEL, ipAus, pruefeUndZaehle } from "@/lib/rateLimit";
import {
  istAdresseBestaetigt,
  legeKontoAn,
  loescheKontoUeberall,
  meldeAn,
  neuerBestaetigungsToken,
} from "@/lib/supabase/konto";

export const runtime = "nodejs";

const SignupSchema = z.object({
  name: z.string().trim().min(1, "Name fehlt").max(100),
  email: z.string().trim().toLowerCase().email("Ungültige E-Mail-Adresse"),
  password: z.string().min(8, "Passwort muss mindestens 8 Zeichen haben").max(200),
  /** Optional im Schema, verlangt wird er unten — nur wenn die Schranke aktiv ist. */
  invite: z.string().trim().max(40).optional(),
});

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
    const { name, email, password, invite } = parsed.data;

    // Drossel VOR allem anderen: sonst laesst sich ueber die Antwortzeit
    // ablesen, welche Adressen ein Konto haben, und ein Skript legt beliebig
    // viele Konten an.
    const drossel = await pruefeUndZaehle("signup", ipAus(req), SIGNUP_REGEL);
    if (!drossel.erlaubt) {
      return Response.json(
        { error: "Zu viele Registrierungen von hier. Bitte später nochmal." },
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
    // Eingeloest wird VOR dem Anlegen und atomar: zwei gleichzeitige
    // Registrierungen mit demselben Code duerfen nicht beide durchkommen.
    // Scheitert danach irgendetwas, wird der Code wieder freigegeben — ein
    // Fehler auf unserer Seite darf keine Einladung verbrennen.
    if (einladungNoetig()) {
      if (!invite) {
        return Response.json({ error: "Für die Registrierung brauchst du einen Einladungscode." }, { status: 403 });
      }
      if (!(await loeseEinladungEin(invite))) {
        return Response.json({ error: "Dieser Einladungscode ist ungültig oder schon benutzt." }, { status: 403 });
      }
      eingeloest = invite;
    }

    // Bekannt und bestaetigt: der 409 bleibt — aber erst HINTER der
    // Einladungspruefung, damit er ohne gueltigen Code nicht erreichbar ist.
    if (bekannt) {
      if (eingeloest) await gibEinladungZurueck(eingeloest);
      return Response.json({ error: "Diese E-Mail-Adresse ist bereits registriert." }, { status: 409 });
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
    return Response.json({ ok: true, redirect: "/einrichten" });
  } catch (err) {
    // Volle Details landen in den Server-Logs (z.B. Vercel -> Deployment ->
    // Runtime Logs), dem Client geben wir nur eine sichere, generische Meldung.
    console.error("Signup fehlgeschlagen:", err);
    if (eingeloest) await gibEinladungZurueck(eingeloest);
    return Response.json({ error: "Registrierung fehlgeschlagen. Bitte später erneut versuchen." }, { status: 500 });
  }
}
