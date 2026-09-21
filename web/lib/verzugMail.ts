// Die Mail bei FEHLGESCHLAGENER ZAHLUNG eines laufenden Abos.
//
// ── WARUM ──────────────────────────────────────────────────────────────────
// Schlaegt die Abbuchung fehl, setzt Stripe die Subscription auf past_due und
// wiederholt die Abbuchung ueber mehrere Tage. Der Athlet behaelt den Zugang
// bis ZAHLUNGSVERZUG_TAGE nach dem Periodenende (lib/abo.ts, AGB 5) — und
// erfuhr bis zum 21.09.2026 nur von Stripe selbst davon, in Stripes Ton und
// ohne unsere Frist. In lib/probezeitMail.ts stand das seit dem 08.09.2026
// ausdruecklich als eigene Runde vorgemerkt.
//
// ── WO SIE HAENGT ──────────────────────────────────────────────────────────
// Am Stripe-Webhook (invoice.payment_failed), NACH dem Schreiben des
// Zustands und nur, wenn die Subscription danach wirklich auf past_due steht.
// Eine erste, nie abgeschlossene Zahlung (Status incomplete) bekommt keine
// Mahnung: da gibt es noch kein Abo, das pausieren koennte.
//
// Einmal je Rechnung: Stripe schickt bei jedem Wiederholungsversuch ein
// neues payment_failed fuer DIESELBE Rechnung, und vier Mails in einer Woche
// waeren die Mahnung, die die Probezeit-Mails bewusst vermeiden.
//
// Die Mail geht als Mail, nicht ueber lib/athletenMeldung.ts: sie traegt den
// Rechnungs-Link von Stripe und gehoert ins Postfach, wo auch Stripes
// eigene Belege liegen — nicht in den Chat mit dem Coach.
import { aboLage, PREISE, type AboZustand, type VerzugRechnung } from "./abo";
import { aboLink, mailVersandKonfiguriert, sendeMail } from "./mail";
import { anrede, baueMail } from "./mailLayout";
import { claimNotification, confirmNotification, getUserMailKontakt, releaseNotification } from "./repo";

function betragText(r: VerzugRechnung, plan: AboZustand["plan"]): string {
  if (r.betragRappen != null && r.betragRappen > 0) return `${(r.betragRappen / 100).toFixed(2).replace(/\.00$/, "")} ${r.waehrung ?? "CHF"}`;
  return plan ? `${PREISE[plan].chf} CHF` : "der Abo-Betrag";
}

function datumText(iso: string | null): string {
  if (!iso) return "—";
  const [y, m, d] = iso.split("-");
  return `${d}.${m}.${y}`;
}

/** Der Wortlaut — rein, fuer den Test. */
export function verzugMail(p: {
  name: string | null;
  rechnung: VerzugRechnung;
  zustand: AboZustand;
  timezone?: string | null;
}): { betreff: string; text: string; html: string } {
  const lage = aboLage(p.zustand, { timezone: p.timezone });
  const betrag = betragText(p.rechnung, p.zustand.plan);
  const bis = datumText(lage.verzugBis);
  const link = p.rechnung.link ?? aboLink();
  return {
    betreff: "Deine Abo-Zahlung hat nicht geklappt",
    ...baueMail({
      titel: "Die Abbuchung ist fehlgeschlagen",
      vorschau: `${betrag} konnten nicht abgebucht werden. Der Coach läuft weiter bis ${bis} — bitte das Zahlungsmittel prüfen.`,
      bloecke: [
        {
          art: "text",
          inhalt: `${anrede(p.name)} — die Abbuchung von **${betrag}** für dein Sniixx-Abo hat nicht geklappt. Meist ist die Karte abgelaufen oder die Bank hat abgelehnt.`,
        },
        {
          art: "punkte",
          punkte: [
            `**Der Coach läuft weiter bis zum ${bis}.** Bis dahin versucht Stripe die Abbuchung von selbst noch einmal.`,
            "**Klappt es bis dahin nicht, pausiert der Coach.** Dein Plan, deine Trainings und alle Auswertungen bleiben lesbar; sobald die Zahlung durch ist, geht alles weiter, wo es aufgehört hat.",
          ],
        },
        { art: "kasten", inhalt: "Am schnellsten: Zahlungsmittel prüfen oder die Rechnung direkt begleichen — dann ist es in einer Minute erledigt." },
        { art: "knopf", text: p.rechnung.link ? "Rechnung ansehen und bezahlen" : "Zahlungsmittel prüfen", href: link },
        ...(p.rechnung.link ? [{ art: "klein" as const, inhalt: `Zahlungsmittel ändern kannst du jederzeit unter ${aboLink()}.` }] : []),
        { art: "klein", inhalt: "— Fynn von Sniixx" },
      ],
      fussnote: "Du bekommst diese Mail einmalig zu dieser Rechnung, weil eine Abbuchung für dein Abo fehlgeschlagen ist. Hast du inzwischen bezahlt, ist alles gut — dann kannst du sie ignorieren.",
    }),
  };
}

export type VerzugMailStatus = "gesendet" | "nicht-faellig" | "schon-gesendet" | "kein-versand" | "fehler";

/**
 * Prueft und verschickt — die eine Stelle, die der Webhook anfasst.
 *
 * Reihenfolge wie bei den Probezeit-Mails: erst der Kanal, dann die
 * Reservierung, dann der Versand, dann die Bestaetigung. Wirft nie: eine
 * Mail darf den Webhook nicht scheitern lassen, sonst wiederholt Stripe das
 * Ereignis und der Abo-Zustand wird ein zweites Mal geschrieben.
 */
export async function meldeZahlungsverzug(
  userId: string,
  rechnung: VerzugRechnung,
  zustand: AboZustand,
): Promise<{ status: VerzugMailStatus; grund: string }> {
  if (zustand.status !== "past_due") return { status: "nicht-faellig", grund: `Status ${zustand.status ?? "leer"}, kein Verzug.` };
  if (!mailVersandKonfiguriert()) return { status: "kein-versand", grund: "Mailversand ist nicht eingerichtet (RESEND_API_KEY fehlt)." };

  const kind = "abo-verzug";
  try {
    const kontakt = await getUserMailKontakt(userId);
    if (!kontakt?.email) return { status: "fehler", grund: "Keine E-Mail-Adresse am Konto." };

    if (!(await claimNotification(userId, kind, rechnung.id))) {
      return { status: "schon-gesendet", grund: `${kind} für ${rechnung.id} lief bereits.` };
    }
    const inhalt = verzugMail({ name: kontakt.name, rechnung, zustand, timezone: kontakt.timezone });
    const versand = await sendeMail({ an: kontakt.email, ...inhalt, idempotenzSchluessel: `${kind}:${userId}:${rechnung.id}` });
    if (!versand.ok) {
      await releaseNotification(userId, kind, rechnung.id).catch(() => {});
      console.error(`[Verzug-Mail] an ${kontakt.email} nicht zugestellt:`, versand.fehler);
      return { status: "fehler", grund: versand.fehler };
    }
    await confirmNotification(userId, kind, rechnung.id);
    return { status: "gesendet", grund: `${kind} für ${rechnung.id} verschickt.` };
  } catch (err) {
    console.error(`[Verzug-Mail] Lauf für ${userId} fehlgeschlagen:`, err);
    return { status: "fehler", grund: err instanceof Error ? err.message : String(err) };
  }
}
