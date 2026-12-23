"use server";

import { revalidatePath } from "next/cache";
import {
  MODELL_FELDER,
  pruefeWahl,
  setzeAlleZurueck,
  speichereAthletenWahl,
  speichereGlobaleWahl,
  type ModellWahl,
} from "./llm/modellWahl";
import { redirect } from "next/navigation";
import { requireAdmin } from "./auth";
import { hatAdminZugang } from "./rollen";
import { beendeSpezialcode, erzeugeEinladung, legeSpezialcodeAn, normalisiereCode, widerrufeEinladung } from "./invites";
import {
  EINSTELLUNGS_TEXTE,
  GRENZEN,
  leereEngineSettings,
  speichereEngineSettings,
  STANDARD_ENGINE_SETTINGS,
} from "./engines/settings";
import type { EngineSettings } from "@/db/schema";
import { pruefeGesamtgrenze, setzeGesamtgrenze } from "./gesamtgrenze";
import { vergissGesamtstand } from "./budget";

/**
 * Speichert die Engine-Schwellen. Nur Admins.
 *
 * Jeder Wert wird gegen einen Plausibilitätsbereich geprüft — eine vertippte
 * Null bei "Schlaf-Alarm unter" würde sonst dafür sorgen, dass nie wieder ein
 * Alarm ausgelöst wird, ohne dass es jemandem auffällt.
 */

export async function saveEngineSettingsAction(formData: FormData) {
  const user = await requireAdmin();
  const patch: EngineSettings = {};
  const fehler: string[] = [];

  for (const key of Object.keys(STANDARD_ENGINE_SETTINGS) as (keyof EngineSettings)[]) {
    const roh = formData.get(key)?.toString().trim();
    if (!roh) continue;
    const wert = Number(roh.replace(",", "."));
    const [min, max] = GRENZEN[key];
    if (!Number.isFinite(wert) || wert < min || wert > max) {
      // Den deutschen Namen nennen, nicht den Feldschlüssel — die Meldung
      // liest ein Mensch, der das Feld auf der Seite wiederfinden muss.
      fehler.push(`„${EINSTELLUNGS_TEXTE[key].label}": ${roh} liegt ausserhalb von ${min}–${max}`);
      continue;
    }
    patch[key] = wert;
  }

  // Ein ungültiger Wert darf nicht als roher Fehler-Screen enden — sonst
  // steht der Admin vor einer weissen Seite und weiss nicht, welches Feld
  // gemeint war.
  if (fehler.length > 0) {
    redirect(`/admin/technik?fehler=${encodeURIComponent(fehler.join("; "))}`);
  }

  await speichereEngineSettings(patch, user.sub);
  revalidatePath("/admin/technik");
  redirect("/admin/technik?gespeichert=1");
}

/**
 * Löscht ein Konto KOMPLETT und unwiderruflich — users-Zeile plus per
 * ON DELETE CASCADE alles, was daran hängt (Profil, Verbindungen inkl.
 * verschlüsselter Tokens, Aktivitäten, Gesundheitsdaten, Pläne, Chat-Verlauf,
 * Mahlzeiten, Gedächtnis, Wettkämpfe, Versand-Protokoll). Nur Admins.
 *
 * Drei Schutzriegel: die E-Mail des Kontos muss zur Bestätigung wortgleich
 * eingetippt werden (verhindert einen Fehlklick in der Athleten-Liste), das
 * EIGENE Konto ist gesperrt — sonst löscht sich der Admin selbst aus und
 * niemand kommt mehr an /admin —, und seit es zwei Admins gibt (lib/rollen.ts,
 * 03.11.2026) auch jedes andere Konto mit Zugang zum Admin-Bereich: sonst
 * könnte ein Admin das Konto des anderen löschen, beim Betreiber samt allem,
 * was über Telegram an ihn geht.
 */
export async function deleteAthleteAction(formData: FormData) {
  const admin = await requireAdmin();
  const userId = formData.get("userId")?.toString() ?? "";
  const confirmEmail = formData.get("confirmEmail")?.toString().trim().toLowerCase() ?? "";
  if (!userId) redirect("/admin?loeschFehler=Kein+Konto+gewaehlt");
  if (userId === admin.sub) redirect(`/admin?u=${userId}&loeschFehler=${encodeURIComponent("Das eigene Admin-Konto kann nicht gelöscht werden.")}`);

  const { listAthletes } = await import("./repo");
  const { loescheKontoUeberall } = await import("./supabase/konto");
  const konto = (await listAthletes()).find((a) => a.userId === userId);
  if (!konto) redirect("/admin?loeschFehler=Konto+nicht+gefunden");
  if (hatAdminZugang(konto.role)) redirect(`/admin?u=${userId}&loeschFehler=${encodeURIComponent("Ein Admin-Konto lässt sich hier nicht löschen.")}`);
  if (konto.email.trim().toLowerCase() !== confirmEmail) {
    redirect(`/admin?u=${userId}&loeschFehler=${encodeURIComponent("Bestätigung stimmt nicht — bitte die E-Mail-Adresse des Kontos exakt eintippen.")}`);
  }

  // Auch hier beide Seiten — siehe loescheEigenesKontoAction.
  await loescheKontoUeberall(userId);
  revalidatePath("/admin");
  redirect(`/admin?geloescht=${encodeURIComponent(konto.email)}`);
}

/**
 * Freischaltung vom Abo-Modell (lib/probezeit.ts): dauerhaft oder aufheben.
 * Bis zu einem Datum schaltet freischaltenBisAction frei (darunter). Nur der
 * Admin-Bereich (Betreiber und Mitgruender, lib/rollen.ts) — ein
 * freigeschaltetes Konto zahlt nie.
 */
export async function setzeFreischaltungAction(formData: FormData) {
  await requireAdmin();
  const userId = formData.get("userId")?.toString() ?? "";
  const art = formData.get("art")?.toString() ?? "";
  if (!userId) redirect("/admin?fehler=Kein+Konto+gewaehlt");
  const { setzeProbezeitFreischaltung } = await import("./repo");
  if (art === "dauerhaft") await setzeProbezeitFreischaltung(userId, { dauerhaft: true, bis: null });
  else if (art === "aufheben") await setzeProbezeitFreischaltung(userId, { dauerhaft: false, bis: null });
  else redirect("/admin?fehler=Unbekannte+Freischaltung");
  // Der 60-Sekunden-Zwischenspeicher der Probezeit gilt je Invocation; hier
  // leeren wir den eigenen, die anderen laufen von selbst aus.
  const { probezeitCacheLeeren } = await import("./probezeit");
  probezeitCacheLeeren();
  revalidatePath("/admin");
  redirect(`/admin?u=${userId}&gespeichert=1`);
}

/**
 * Freischalten bis zu einem frei gewaehlten Tag, auf Wunsch mit Nachricht an
 * den Athleten (Fynn, 09.11.2026). Die Regeln stehen in lib/freischaltung.ts,
 * Setzen und Zustellen in lib/freischaltungAblauf.ts. Die Rueckmeldung kommt
 * als `freischaltung=` zurueck und klappt die Zeile des Kontos wieder auf.
 */
export async function freischaltenBisAction(formData: FormData) {
  await requireAdmin();
  const userId = formData.get("userId")?.toString() ?? "";
  if (!userId) redirect("/admin?fehler=Kein+Konto+gewaehlt");
  const bisIso = formData.get("bis")?.toString() ?? "";
  // Ohne Haken kommt das Feld gar nicht mit; "on" ist der Wert einer Checkbox ohne value.
  const nachricht = formData.get("senden") === "on" ? (formData.get("nachricht")?.toString() ?? "") : null;
  const { freischalten, freischaltungRueckmeldung } = await import("./freischaltungAblauf");
  const { deferPlanRegeneration } = await import("./plan");
  const r = await freischalten({ userId, bisIso, nachricht }, { planAnstossen: (id) => deferPlanRegeneration(id, "freischaltung") });
  revalidatePath("/admin");
  if (!r.ok) redirect(`/admin?u=${userId}&fehler=${encodeURIComponent(`Freischaltung nicht gespeichert: ${r.fehler}`)}`);
  redirect(`/admin?u=${userId}&freischaltung=${encodeURIComponent(freischaltungRueckmeldung(r))}`);
}

/** Setzt alle Schwellen auf die Vorgaben aus dem Code zurück. */
export async function resetEngineSettingsAction() {
  const user = await requireAdmin();
  await leereEngineSettings(user.sub);
  revalidatePath("/admin/technik");
  redirect("/admin/technik?gespeichert=1");
}

/**
 * Eine einzelne Garmin-Abfrage aus dem Katalog ausführen und die ROHE Antwort
 * zurückgeben — für die Aufklapp-Ansicht auf /admin.
 *
 * WOZU: Der Katalog listet alle Abfragen, die Garmins inoffizielle
 * Schnittstelle kennt, samt Bedeutung und dem Vermerk, ob wir den Wert schon
 * nutzen. Bei den offenen Punkten fehlt uns nur eines: zu sehen, was Garmin
 * tatsächlich zurückgibt. Genau dafür ist diese Aktion da — die Antwort im
 * Klartext, ohne Deutung.
 *
 * ZWEI HARTE REGELN, beide aus der Projekthistorie:
 *
 * 1. NUR LESEND. Jeder Eintrag mit status "mutierend" wird abgelehnt, auch
 *    wenn jemand die id von Hand in das Formular schreibt. Ein versehentliches
 *    delete_activity gegen das echte Konto des Athleten wäre nicht
 *    rückgängig zu machen.
 *
 * 2. STATUS "verzichtet" WIRD EBENFALLS ABGELEHNT. Der Katalog fuehrt 37
 *    Eintraege, die wir bewusst nicht anbinden — darunter drei zum
 *    Menstruationszyklus und zur Schwangerschaft. Die haben einen belegten
 *    Pfad, waren also bis hierher fuer JEDEN Athleten einen Admin-Klick
 *    entfernt, ohne dass er je in die Erhebung besonderer Datenkategorien
 *    eingewilligt haette (Art. 9 DSGVO, RF-16 des Athletinnen-Dokuments).
 *
 *    Geprueft wird gegen den STATUS, nicht gegen eine Namensliste: dann ist
 *    ein kuenftiger "verzichtet"-Eintrag automatisch mitgeschuetzt, statt
 *    dass jemand daran denken muss, ihn nachzutragen.
 *
 * 3. EIN AUFRUF PRO KLICK. Es gibt bewusst kein "alle abrufen". Garmins
 *    Anti-Bot-System hat in diesem Projekt schon nach zwei schnellen
 *    Versuchen zugeschlagen (siehe CLAUDE.md, Session 9); 126 Abfragen am
 *    Stück wären der sicherste Weg, das Konto zu sperren.
 */
export type GarminProbeState = {
  id: string | null;
  pfad?: string;
  ok: boolean;
  text: string;
};

export async function probeGarminAction(_prev: GarminProbeState, formData: FormData): Promise<GarminProbeState> {
  await requireAdmin();
  const userId = String(formData.get("userId") ?? "");
  const id = String(formData.get("katalogId") ?? "");
  const datum = String(formData.get("datum") ?? "").trim();

  const { GARMIN_KATALOG } = await import("./garminCatalog");
  const eintrag = GARMIN_KATALOG.find((e) => e.id === id);
  if (!eintrag) return { id, ok: false, text: `Unbekannte Abfrage: ${id}` };
  if (eintrag.status === "mutierend") {
    return { id, ok: false, text: "Diese Abfrage verändert Daten und wird hier grundsätzlich nicht ausgeführt." };
  }
  if (eintrag.status === "verzichtet") {
    // Kein Netzaufruf. Siehe Regel 2 im Kopf dieser Datei.
    return {
      id,
      ok: false,
      text: "Diese Abfrage ist bewusst nicht angebunden und wird auch von hier nicht ausgeführt — bei Zyklus- und Schwangerschaftsdaten wäre das eine Erhebung besonderer Kategorien ohne Einwilligung.",
    };
  }
  if (!eintrag.pfad) {
    return { id, ok: false, text: "Für diese Abfrage ist kein belegter Pfad hinterlegt — sie lässt sich von hier nicht aufrufen." };
  }

  const { garminRawGetAny } = await import("./garminConnect");
  const { todayIsoZurich, shiftIsoDate } = await import("./time");
  const heute = datum || todayIsoZurich();

  // Ohne Verbindung liefert garminRawGetAny ebenfalls null — das sähe aus wie
  // "Garmin hat nichts für diesen Tag" und würde in die falsche Richtung
  // führen. Deshalb vorher prüfen und den echten Grund nennen.
  const { getConnection } = await import("./repo");
  const conn = await getConnection(userId, "garmin");
  if (!conn?.accessTokenEnc) {
    return { id, ok: false, text: "Dieser Athlet hat keine aktive Garmin-Verbindung — es gibt keine Sitzung, mit der abgefragt werden könnte." };
  }
  const { istOffiziell } = await import("./garminWeg");
  if (istOffiziell(conn)) {
    return { id, ok: false, text: "Dieser Athlet ist offiziell mit Garmin verbunden. Dort schickt Garmin die Daten von selbst, einzelne Abfragen gibt es nicht." };
  }

  // Platzhalter füllen, soweit wir sie kennen. Was übrig bleibt, wird ehrlich
  // gemeldet, statt einen halb ausgefüllten Pfad an Garmin zu schicken.
  let pfad = eintrag.pfad;
  try {
    if (pfad.includes("{displayName}") || pfad.includes("{userProfileNumber}")) {
      const prof = (await garminRawGetAny(userId, "/userprofile-service/socialProfile")) as
        | { displayName?: string; profileId?: number | string }
        | null;
      if (pfad.includes("{displayName}")) {
        if (!prof?.displayName) return { id, ok: false, text: "Garmin liefert keinen displayName — ohne den geht diese Abfrage nicht." };
        pfad = pfad.replaceAll("{displayName}", prof.displayName);
      }
      if (pfad.includes("{userProfileNumber}")) {
        if (prof?.profileId == null) return { id, ok: false, text: "Garmin liefert keine profileId — ohne die geht diese Abfrage nicht." };
        pfad = pfad.replaceAll("{userProfileNumber}", String(prof.profileId));
      }
    }
    if (pfad.includes("{activity_id}")) {
      const { getActivities } = await import("./repo");
      // Bewusst NICHT LAST_ZEILEN: gesucht wird EINE beliebige Garmin-Zeile
      // mit externalId, um einen Katalog-Abruf zu probieren. Findet sich in
      // 50 Zeilen keine, hilft die 500. auch nicht weiter.
      const { garminAktivitaetsId } = await import("./garminActivityDetail");
      const akt = (await getActivities(userId, 50))
        .filter((a) => a.source === "Garmin")
        .map((a) => garminAktivitaetsId(a.externalId))
        .find((gid) => gid != null);
      if (!akt) return { id, ok: false, text: "Keine Garmin-Aktivität mit ID vorhanden — diese Abfrage braucht eine." };
      // NICHT die rohe externalId: die traegt bei uns das Praefix "garmin-"
      // (lib/garminConnect.ts), damit sie von einer Strava-ID unterscheidbar
      // ist. Ungefiltert eingesetzt landete sie in Garmins Pfad —
      // /activity-service/activity/garmin-24391502592/details — und Garmin
      // antwortete mit 500. Am 17.09.2026 beim ersten echten Live-Abruf der
      // Streckenspur aufgefallen; der Fehler sah nach einem Problem bei
      // Garmin aus und lag bei uns.
      pfad = pfad.replaceAll("{activity_id}", akt);
    }

    // ACHTUNG bei {start} und {end}: dieselben Namen bedeuten je nach Stelle
    // etwas anderes. Im PFAD sind es Daten (/stats/steps/daily/{start}/{end}),
    // in der QUERY ein Seiten-Versatz (?start={start}&limit={limit}). Der
    // Fragezeichen-Index trennt die beiden Fälle sauber.
    const q = pfad.indexOf("?");
    const teile = q === -1 ? [pfad, ""] : [pfad.slice(0, q), pfad.slice(q)];
    const vorWoche = shiftIsoDate(heute, -7);
    const jetzt = new Date(`${heute}T12:00:00Z`);

    // Eindeutige Platzhalter — gelten in Pfad UND Query gleich.
    const gemeinsam: Record<string, string> = {
      "{date}": heute,
      "{cdate}": heute,
      "{fordate}": heute,
      "{today}": heute,
      "{startdate}": vorWoche,
      "{startDate}": vorWoche,
      "{enddate}": heute,
      "{endDate}": heute,
      "{year}": String(jetzt.getUTCFullYear()),
      "{month-1}": String(jetzt.getUTCMonth()), // Garmin zählt Monate ab 0
      "{weeks}": "4",
      "{limit}": "20",
      "{activitytype}": "",
      "{sortorder}": "desc",
      "{status}": "active",
      "{aggregation}": "weekly",
      "{metric}": "distance",
      "{bool}": "false",
      "{maxchart}": "2000",
      "{maxpoly}": "4000",
    };
    for (const [k, v] of Object.entries(gemeinsam)) {
      teile[0] = teile[0].replaceAll(k, v);
      teile[1] = teile[1].replaceAll(k, v);
    }
    // Nur {start} und {end} sind mehrdeutig: im Pfad Datumsgrenzen
    // (/stats/steps/daily/{start}/{end}), in der Query ein Seiten-Versatz
    // (?start={start}&limit={limit}).
    teile[0] = teile[0].replaceAll("{start}", vorWoche).replaceAll("{end}", heute);
    teile[1] = teile[1].replaceAll("{start}", "0").replaceAll("{end}", heute);
    pfad = teile[0] + teile[1];

    const offen = pfad.match(/\{[^}]+\}/g);
    if (offen) {
      return {
        id,
        pfad,
        ok: false,
        text: `Diese Abfrage braucht Werte, die von hier nicht bestimmbar sind: ${offen.join(", ")}. Sie liesse sich nur mit einer konkreten ID aufrufen.`,
      };
    }

    const daten = await garminRawGetAny(userId, pfad);
    if (daten == null) {
      return { id, pfad, ok: true, text: "Garmin hat geantwortet, aber ohne Inhalt (404/204 oder leer) — für diesen Tag oder dieses Gerät liegt nichts vor." };
    }
    const roh = JSON.stringify(daten, null, 2);
    // Deckel gegen Antworten mit tausenden Messpunkten (z.B. Zeitreihen).
    const gekuerzt = roh.length > 20_000 ? `${roh.slice(0, 20_000)}\n… (${roh.length - 20_000} Zeichen abgeschnitten)` : roh;
    return { id, pfad, ok: true, text: gekuerzt };
  } catch (err) {
    return { id, pfad, ok: false, text: err instanceof Error ? err.message : String(err) };
  }
}

// ── Modellwahl pro Konto ────────────────────────────────────────────────────

/**
 * Modelle fuer EINEN Athleten setzen. Leeres Feld = zurueck auf die Vorgabe.
 *
 * Die Rechte setzt requireAdmin() durch — dieselbe Pruefung wie bei allen
 * anderen Aktionen dieser Datei. Ein Athlet kann seine eigene Zeile nicht
 * schreiben; es gibt keinen anderen Weg in diese Tabelle.
 */
export async function saveModelChoiceAction(formData: FormData) {
  const admin = await requireAdmin();
  const userId = String(formData.get("userId") ?? "");
  if (!userId) redirect("/admin/technik?fehler=Kein+Athlet+gewaehlt");

  const wahl: ModellWahl = {};
  for (const feld of MODELL_FELDER) {
    const roh = String(formData.get(`modell_${feld}`) ?? "").trim();
    wahl[feld] = roh || null;
  }
  const geprueft = pruefeWahl(wahl);
  if (!geprueft.ok) redirect(`/admin/technik?u=${userId}&fehler=${encodeURIComponent(geprueft.fehler)}`);

  await speichereAthletenWahl(userId, wahl, admin.sub);
  revalidatePath("/admin/technik");
  redirect(`/admin/technik?u=${userId}&gespeichert=1`);
}

/**
 * Trockenlauf: zeigt, was eine Einstellung BEWIRKEN WUERDE — ohne sie zu
 * speichern und ohne einen einzigen Modellaufruf.
 *
 * Die Werte wandern in die Adresse statt in die Datenbank. Damit ist das
 * Ergebnis teilbar und ein Neuladen aendert nichts am Konto — genau das,
 * was ein Probelauf leisten soll.
 */
export async function dryRunModelChoiceAction(formData: FormData) {
  await requireAdmin();
  const userId = String(formData.get("userId") ?? "");
  if (!userId) redirect("/admin/technik?fehler=Kein+Athlet+gewaehlt");

  const teile: string[] = [];
  for (const feld of MODELL_FELDER) {
    const roh = String(formData.get(`modell_${feld}`) ?? "").trim();
    if (roh) teile.push(`${feld}:${roh}`);
  }
  const probe = teile.join(",");
  redirect(`/admin/technik?u=${userId}&probe=${encodeURIComponent(probe)}#modellwahl`);
}

/** Globale Vorgabe fuer alle Athleten ohne eigenen Wert. */
export async function saveGlobalModelChoiceAction(formData: FormData) {
  const admin = await requireAdmin();
  const wahl: ModellWahl = {};
  for (const feld of MODELL_FELDER) {
    const roh = String(formData.get(`global_${feld}`) ?? "").trim();
    wahl[feld] = roh || null;
  }
  const geprueft = pruefeWahl(wahl);
  if (!geprueft.ok) redirect(`/admin/technik?fehler=${encodeURIComponent(geprueft.fehler)}`);

  await speichereGlobaleWahl(wahl, admin.sub);
  revalidatePath("/admin/technik");
  redirect("/admin/technik?gespeichert=1");
}

/**
 * Notausgang: alles zurueck auf die im Code hinterlegte Wahl.
 *
 * Der Auftrag nennt das "Kill-Switch" und verlangt ihn gut sichtbar. Er raeumt
 * ABSICHTLICH beide Ebenen ab (Athleten UND globale Vorgabe) — sonst bliebe
 * die globale Vorgabe stehen und gaelte weiter fuer alle, die keinen eigenen
 * Wert haben. Das ist die Mehrheit.
 */
export async function resetAllModelsAction() {
  await requireAdmin();
  const { athleten } = await setzeAlleZurueck();
  revalidatePath("/admin/technik");
  redirect(`/admin/technik?gespeichert=${encodeURIComponent(`Zurueckgesetzt: ${athleten} Athleten und die globale Vorgabe.`)}`);
}

// ── EINLADUNGSCODES ─────────────────────────────────────────────────────────

/**
 * Erzeugt einen Einladungscode — und verschickt ihn auf Wunsch gleich.
 *
 * ── WARUM KEINE ADRESS-SPALTE ─────────────────────────────────────────────
 * Die Adresse ist ein Eingabefeld dieses Formulars, kein Zustand. Sie zu
 * speichern hiesse, eine fremde Kontaktadresse aufzubewahren, ohne dass
 * irgendetwas sie spaeter braucht — `notiz` bleibt, was sie ist: ein
 * Merkzettel fuer den Betreiber. Wer nachsehen will, wer den Code benutzt
 * hat, findet das nach dem Einloesen in `usedBy`.
 *
 * Der Code entsteht IMMER, auch wenn die Mail scheitert: sonst stuende der
 * Betreiber ohne Code da und wuesste nicht, ob er es nochmal versuchen darf.
 * Er steht ohnehin in der Liste darunter und laesst sich von Hand weitergeben.
 */
export async function erzeugeEinladungAction(formData: FormData) {
  const admin = await requireAdmin();
  const notiz = formData.get("notiz")?.toString() ?? "";
  const an = formData.get("email")?.toString().trim().toLowerCase() ?? "";
  const code = await erzeugeEinladung(admin.sub, notiz);

  // ── DER BETREIBER MUSS SEHEN, OB DIE MAIL RAUSGING ──────────────────────
  //
  // Bis hierher landete der Fehlschlag nur in einem console.error, und die
  // Seite sah danach genauso aus wie bei Erfolg. Wer eine Adresse eintippt,
  // bleibt damit im Ungewissen ("wird sie glaube ich schon verschickt") —
  // und genau dieser Zweifel ist der Grund, warum ein kaputter Mailversand
  // tagelang unbemerkt bleiben kann.
  let meldung = `Code ${code} erzeugt.`;
  if (an) {
    const { einladungsMail, mailVersandKonfiguriert, sendeMail } = await import("./mail");
    if (!mailVersandKonfiguriert()) {
      meldung = `Code ${code} erzeugt, aber NICHT verschickt: der Mailversand ist nicht eingerichtet (RESEND_API_KEY fehlt).`;
    } else {
      const ergebnis = await sendeMail({ an, ...einladungsMail(code, admin.name ?? null) });
      // Der rohe Grund von Resend, nicht "es hat nicht geklappt": bei einem
      // nicht verifizierten Absender steht die Ursache woertlich darin.
      meldung = ergebnis.ok
        ? `Code ${code} erzeugt und an ${an} verschickt.`
        : `Code ${code} erzeugt, Mail an ${an} NICHT zugestellt: ${ergebnis.fehler}`;
      if (!ergebnis.ok) console.error("Einladungsmail nicht zugestellt:", ergebnis.fehler);
    }
  }
  revalidatePath("/admin");
  redirect(`/admin?einladung=${encodeURIComponent(meldung)}`);
}

export async function widerrufeEinladungAction(formData: FormData) {
  await requireAdmin();
  const code = formData.get("code")?.toString() ?? "";
  if (code) await widerrufeEinladung(code);
  revalidatePath("/admin");
}

/**
 * Gibt einem Konto einen Spezialcode (lib/invites.ts, lib/empfehlungen.ts):
 * mehrfach gueltig, der Werber bekommt je zahlender Empfehlung 30 Tage. Seit
 * dem 28.11.2026, fuer Kjetil („kjetil_250“). Die Rueckmeldung kommt oben auf
 * /admin; "NICHT" faerbt sie rot, wie beim Einladungscode.
 */
export async function erzeugeSpezialcodeAction(formData: FormData) {
  await requireAdmin();
  const userId = formData.get("userId")?.toString() ?? "";
  const eingabe = formData.get("code")?.toString() ?? "";
  const { db } = await import("@/db");
  const { users } = await import("@/db/schema");
  const { eq } = await import("drizzle-orm");
  const [konto] = userId
    ? await db.select({ name: users.name, email: users.email }).from(users).where(eq(users.id, userId)).limit(1)
    : [];
  let meldung: string;
  if (!konto) {
    meldung = "Spezialcode NICHT angelegt: bitte ein Konto wählen.";
  } else {
    const wer = konto.name?.trim() || konto.email;
    const r = await legeSpezialcodeAn(eingabe, userId, `Spezialcode von ${wer}`);
    meldung = r.ok
      ? `Spezialcode ${r.code} für ${wer} angelegt. Er gilt auch so, wie du ihn geschrieben hast (gross/klein und Unterstrich spielen keine Rolle); ${wer} sieht ihn auf /abo.`
      : `Spezialcode NICHT angelegt: ${r.fehler}`;
  }
  revalidatePath("/admin");
  redirect(`/admin?einladung=${encodeURIComponent(meldung)}`);
}

/** Beendet einen Spezialcode — was damit schon registriert ist, laeuft weiter. */
export async function beendeSpezialcodeAction(formData: FormData) {
  await requireAdmin();
  const code = formData.get("code")?.toString() ?? "";
  const beendet = code ? await beendeSpezialcode(code) : false;
  const meldung = beendet
    ? `Spezialcode ${normalisiereCode(code)} beendet — neue Registrierungen damit gehen nicht mehr, laufende Empfehlungen werden wie vereinbart ausbezahlt.`
    : "Spezialcode NICHT beendet: nicht gefunden oder schon beendet.";
  revalidatePath("/admin");
  redirect(`/admin?einladung=${encodeURIComponent(meldung)}`);
}

/**
 * Erzeugt einen Passwort-Link fuer einen Athleten und zeigt ihn EINMAL an.
 *
 * Die Bruecke, solange es keinen Mailversand gibt: der Link wird von Hand
 * weitergegeben (Telegram, persoenlich). Der Admin sieht dabei NIE ein
 * Passwort — der Athlet setzt es selbst. Kommt spaeter ein Mailversand dazu,
 * bleibt alles hier gleich, nur der Weg zum Athleten aendert sich.
 */
export type ResetLinkState = { link: string; email: string } | { fehler: string } | null;

export async function erzeugeResetLinkAction(_prev: ResetLinkState, formData: FormData): Promise<ResetLinkState> {
  await requireAdmin();
  const userId = formData.get("userId")?.toString();
  if (!userId) return { fehler: "Kein Athlet gewählt." };
  const { db } = await import("@/db");
  const { users } = await import("@/db/schema");
  const { eq } = await import("drizzle-orm");
  const [u] = await db.select().from(users).where(eq(users.id, userId)).limit(1);
  if (!u) return { fehler: "Konto nicht gefunden." };
  const { erzeugeReset, raeumeResetTokens } = await import("./passwordReset");
  await raeumeResetTokens();
  const token = await erzeugeReset(userId);
  const { publicAppUrl } = await import("./appUrl");
  return { link: `${publicAppUrl()}/passwort-neu?token=${encodeURIComponent(token)}`, email: u.email };
}

/**
 * Registriert den Telegram-Webhook MIT Geheimnis und schaltet damit die
 * strenge Pruefung scharf.
 *
 * Ein Klick statt eines curl-Aufrufs — und danach ist die Luecke zu: bis
 * hierher liess der Webhook jeden Aufruf durch, weil kein Geheimnis gesetzt
 * war. Wer die Adresse kannte, konnte Nachrichten im Namen eines Athleten
 * faelschen, und der Coach fuehrt daraufhin Schreibwerkzeuge aus.
 */
export type TelegramState = { ok: boolean; text: string } | null;

export async function sichereTelegramWebhookAction(_prev: TelegramState, _formData: FormData): Promise<TelegramState> {
  await requireAdmin();
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) return { ok: false, text: "TELEGRAM_BOT_TOKEN ist nicht gesetzt — ohne den geht gar nichts." };
  const { telegramWebhookGeheimnis, merkeWebhookGesichert, geheimnisFingerabdruck, TELEGRAM_UPDATES } =
    await import("./telegramWebhook");
  const geheimnis = telegramWebhookGeheimnis();
  if (!geheimnis) return { ok: false, text: "Kein Geheimnis ableitbar — SESSION_SECRET fehlt." };
  const { publicAppUrl } = await import("./appUrl");
  const url = `${publicAppUrl()}/api/telegram/webhook`;
  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/setWebhook`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ url, secret_token: geheimnis, allowed_updates: [...TELEGRAM_UPDATES] }),
      signal: AbortSignal.timeout(15_000),
    });
    const j = (await res.json()) as { ok?: boolean; description?: string };
    if (!j.ok) return { ok: false, text: `Telegram hat abgelehnt: ${j.description ?? "unbekannter Grund"}` };
    // ERST nach Telegrams Bestaetigung scharf schalten. Andersherum waere der
    // Bot sofort tot, falls die Registrierung scheitert.
    //
    // MIT Fingerabdruck: eine Zeile ohne ihn kann eine spaetere Rotation des
    // Geheimnisses nicht erkennen — und dann bliebe der Kanal dauerhaft tot
    // (siehe lib/telegramWebhook.ts).
    await merkeWebhookGesichert(geheimnisFingerabdruck(geheimnis), url);
    revalidatePath("/admin/technik");
    return { ok: true, text: `Webhook auf ${url} registriert. Ab jetzt werden fremde Aufrufe abgewiesen.` };
  } catch (err) {
    return { ok: false, text: `Telegram nicht erreichbar: ${err instanceof Error ? err.message : "unbekannt"}` };
  }
}

/**
 * Die Gesamtgrenze der Modellkosten umstellen — ohne Deploy (lib/gesamtgrenze.ts).
 * Nur mit Admin-Zugang (requireAdmin, auch der Mitgruender). Leer heisst:
 * zurueck zu COACH_GESAMT_BUDGET_USD.
 */
export async function setzeGesamtgrenzeAction(formData: FormData) {
  const user = await requireAdmin();
  const p = pruefeGesamtgrenze(formData.get("gesamtgrenze")?.toString() ?? "");
  // Nur die Kennung in die Adresse — die Seite zeigt den festen Text dazu.
  if (!p.ok) redirect(`/admin/technik?grenzeFehler=${p.kennung}#gesamtgrenze`);
  await setzeGesamtgrenze(p.usd, user.sub);
  // In dieser Invocation sofort neu lesen; alle anderen nach hoechstens einer Minute.
  vergissGesamtstand();
  revalidatePath("/admin/technik");
  revalidatePath("/admin");
  redirect("/admin/technik?grenzeGespeichert=1#gesamtgrenze");
}
