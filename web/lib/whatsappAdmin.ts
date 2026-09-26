// Der Stand der WhatsApp-Einrichtung fuer /admin/whatsapp — gemessen, nicht
// behauptet: jede Zeile kommt aus der Umgebung, aus unserer Datenbank oder
// direkt von Meta (mit dem Schluessel aus WHATSAPP_TOKEN).
//
// Die Seite ist die "Pruefen"-Spalte von ANLEITUNG-WHATSAPP.md: Nummer,
// Registrierung, Webhook-Abo, Vorlagen und der letzte Eingang — ohne dass der
// Betreiber einen Befehl tippen muss.

import { count, eq } from "drizzle-orm";
import { db } from "@/db";
import { connections } from "@/db/schema";
import { publicAppUrl } from "./appUrl";
import { pruefeUmgebung, type Befund } from "./umgebung";
import { whatsappFuerAlle, whatsappKonfiguriert, whatsappSendebereit } from "./messengerKanaele";
import { abonnierteApps, nummerStand, vorlagenStand, wabaId, type NummerStand, type VorlagenStand } from "./whatsappApi";
import { ladeWhatsAppStand, letzterEingangInsgesamt, type WhatsAppStand } from "./whatsappFenster";
import { VORLAGE_SPRACHE, VORLAGEN } from "./whatsappVorlage";

/** Ein Abruf bei Meta: gelungen, gescheitert (mit Metas Text), oder gar nicht moeglich (null). */
export type Abruf<T> = { ok: true; wert: T } | { ok: false; fehler: string } | null;

async function abruf<T>(f: () => Promise<T>): Promise<Abruf<T>> {
  try {
    return { ok: true, wert: await f() };
  } catch (err) {
    return { ok: false, fehler: err instanceof Error ? err.message : String(err) };
  }
}

export type Freigabe = "aus" | "admins" | "alle";

export type WhatsAppLage = {
  befunde: Befund[];
  webhookAdresse: string;
  nummer: Abruf<NummerStand>;
  abo: Abruf<string[]>;
  /** Je unserer Vorlagen: Metas Stand — oder null, wenn sie dort (noch) fehlt. */
  vorlagen: Abruf<{ name: string; stand: VorlagenStand | null }[]>;
  verknuepft: number;
  letzterEingang: string | null;
  /** Die eigene Verknuepfung des Betreibers — fuer die Testknoepfe. */
  eigene: WhatsAppStand;
  freigabe: Freigabe;
};

/** Registriert heisst: Meta fuehrt die Nummer als Cloud-API-Nummer. */
export const istRegistriert = (n: NummerStand | undefined) => n?.platform_type === "CLOUD_API";
/** Der Anzeigename ist freigegeben (danach wirkt eine Registrierung, vorher nicht). */
export const nameFreigegeben = (n: NummerStand | undefined) => n?.name_status === "APPROVED" || n?.name_status === "AVAILABLE_WITHOUT_REVIEW";

export function freigabeStand(): Freigabe {
  if (!whatsappKonfiguriert()) return "aus";
  return whatsappFuerAlle() ? "alle" : "admins";
}

export async function ladeWhatsAppLage(adminUserId: string): Promise<WhatsAppLage> {
  const bereit = whatsappSendebereit();
  const waba = wabaId();
  const [nummer, abo, vorlagen, [zahl], letzterEingang, eigene] = await Promise.all([
    bereit ? abruf(nummerStand) : Promise.resolve(null),
    bereit && waba
      ? abruf(async () => (await abonnierteApps(waba)).data?.map((a) => a.whatsapp_business_api_data?.name ?? a.whatsapp_business_api_data?.id ?? "App") ?? [])
      : Promise.resolve(null),
    bereit && waba
      ? abruf(async () => {
          const liste = await vorlagenStand(waba);
          return VORLAGEN.map((v) => ({
            name: v.name,
            stand: liste.find((s) => s.name === v.name && (!s.language || s.language === VORLAGE_SPRACHE)) ?? null,
          }));
        })
      : Promise.resolve(null),
    db.select({ n: count() }).from(connections).where(eq(connections.provider, "whatsapp")),
    letzterEingangInsgesamt(),
    ladeWhatsAppStand(adminUserId),
  ]);
  return {
    befunde: pruefeUmgebung(process.env).filter((b) => b.gruppe === "WhatsApp"),
    webhookAdresse: `${publicAppUrl()}/api/whatsapp/webhook`,
    nummer,
    abo,
    vorlagen,
    verknuepft: zahl?.n ?? 0,
    letzterEingang,
    eigene,
    freigabe: freigabeStand(),
  };
}
