// WhatsApp Cloud API (Meta) — die Leitung, sonst nichts.
//
// Kein Chat, keine Datenbank: nur Aufrufe an graph.facebook.com. Getrennt von
// lib/whatsapp.ts (Eingang, zieht chatbot.ts und damit coachTools mit), damit
// die Zustellung (lib/deliver.ts) und die festen Meldungen
// (lib/athletenMeldung.ts) senden koennen, ohne den Werkzeug-Graphen statisch
// zu erreichen — dieselbe Falle, die tests/werkzeugImportKreis.test.mjs
// bewacht.
//
// Einrichtung: ANLEITUNG-WHATSAPP.md.

import { anbieterFetch } from "./anbieterFetch";

/**
 * Die Graph-Version. v25.0 kam am 18.02.2026 und laeuft bis Juli 2028.
 * Bis zum 26.09.2026 stand hier v21.0 vom Oktober 2024 — Meta leitet
 * abgelaufene Versionen zwar still auf die aelteste noch gueltige um, aber
 * dann aendert sich das Verhalten ohne jede Meldung.
 */
export const GRAPH_VERSION = "v25.0";
const BASIS = `https://graph.facebook.com/${GRAPH_VERSION}`;

export function whatsappToken(): string {
  const t = process.env.WHATSAPP_TOKEN?.trim();
  if (!t) throw new Error("WHATSAPP_TOKEN fehlt (ANLEITUNG-WHATSAPP.md, Schritt 5).");
  return t;
}

export function phoneNumberId(): string {
  const id = process.env.WHATSAPP_PHONE_NUMBER_ID?.trim();
  if (!id) throw new Error("WHATSAPP_PHONE_NUMBER_ID fehlt (ANLEITUNG-WHATSAPP.md, Schritt 3).");
  return id;
}

/** Das WhatsApp-Business-Konto — nur fuer Vorlagen und die Pruefung auf /admin/whatsapp. */
export function wabaId(): string | null {
  return process.env.WHATSAPP_WABA_ID?.trim() || null;
}

/**
 * Eine Ablehnung DURCH META, mit Metas Fehlercode.
 *
 * Der Code entscheidet den Ablauf: 131047 heisst "das 24-Stunden-Fenster ist
 * zu, nimm eine Vorlage", 132001 "diese Vorlage gibt es nicht (oder noch nicht
 * freigegeben)". Ein Netzfehler oder eine Zeitueberschreitung ist KEIN
 * WhatsAppApiError — dort wissen wir nicht, ob die Nachricht ankam.
 */
export class WhatsAppApiError extends Error {
  // Felder ausgeschrieben statt als Parameter-Properties: Nodes Strip-Only-
  // Modus (die Testumgebung) kann sie nicht, siehe TelegramApiError.
  readonly status: number;
  readonly code: number | null;
  readonly details: string;

  constructor(message: string, status: number, code: number | null, details: string) {
    super(message);
    this.name = "WhatsAppApiError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

/** Die Codes, an denen der Ablauf etwas entscheidet (Metas Liste: "Error codes"). */
export const WA_FEHLER = {
  /** Mehr als 24 Stunden seit der letzten Nachricht des Athleten: nur noch Vorlagen. */
  FENSTER_ZU: 131047,
  /** Die Vorlage gibt es nicht, nicht in dieser Sprache, oder sie ist nicht freigegeben. */
  VORLAGE_FEHLT: 132001,
  /** Die Parameter passen nicht zur Vorlage (Anzahl, Format). */
  VORLAGE_PARAMETER: 132000,
  VORLAGE_FORMAT: 132012,
  /** Kein Zahlungsmittel oder ein Problem damit. */
  ZAHLUNG: 131042,
  /** Die Nummer ist nicht registriert (ANLEITUNG-WHATSAPP.md, Schritt 10). */
  NICHT_REGISTRIERT: 133010,
} as const;

/** Was Meta bei einem Fehler zurueckgibt. */
type MetaFehler = { error?: { message?: string; code?: number; error_data?: { details?: string } } };

async function graph<T>(pfad: string, init: { method?: "GET" | "POST"; body?: unknown } = {}): Promise<T> {
  const res = await anbieterFetch(`${BASIS}/${pfad}`, {
    method: init.method ?? "GET",
    headers: {
      Authorization: `Bearer ${whatsappToken()}`,
      ...(init.body !== undefined ? { "Content-Type": "application/json" } : {}),
    },
    body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
  });
  const roh = await res.text();
  let daten: (T & MetaFehler) | null = null;
  try {
    daten = roh ? (JSON.parse(roh) as T & MetaFehler) : null;
  } catch {
    daten = null;
  }
  if (!res.ok || daten?.error) {
    const e = daten?.error ?? {};
    const code = typeof e.code === "number" ? e.code : null;
    const details = String(e.error_data?.details ?? e.message ?? roh.slice(0, 300));
    throw new WhatsAppApiError(`WhatsApp ${res.status}${code != null ? ` (${code})` : ""}: ${details}`, res.status, code, details);
  }
  return (daten ?? {}) as T;
}

// ── NACHRICHTEN ─────────────────────────────────────────────────────────────

export type Knopf = { id: string; titel: string };
export type ListenZeile = { id: string; titel: string; beschreibung?: string };

/** Ein fertiger Nachrichten-Rumpf ohne Empfaenger — siehe die Bauer darunter. */
export type WaNachricht = Record<string, unknown>;

/** Schickt eine Nachricht; gibt Metas Kennung (wamid) zurueck, falls geliefert. */
export async function sendeNachricht(to: string, nachricht: WaNachricht): Promise<string | null> {
  const r = await graph<{ messages?: { id?: string }[] }>(`${phoneNumberId()}/messages`, {
    method: "POST",
    body: { messaging_product: "whatsapp", recipient_type: "individual", to, ...nachricht },
  });
  return r.messages?.[0]?.id ?? null;
}

/** Text. WhatsApp nimmt hoechstens 4096 Zeichen — das Teilen passiert vorher (lib/whatsappVersand.ts). */
export function textNachricht(body: string): WaNachricht {
  return { type: "text", text: { body: body.slice(0, 4096), preview_url: false } };
}

/** Bis zu drei Antwort-Knoepfe unter einem Text (Titel hoechstens 20 Zeichen, Text hoechstens 1024). */
export function knopfNachricht(body: string, knoepfe: Knopf[]): WaNachricht {
  return {
    type: "interactive",
    interactive: {
      type: "button",
      body: { text: body },
      action: { buttons: knoepfe.map((k) => ({ type: "reply", reply: { id: k.id, title: k.titel } })) },
    },
  };
}

/** Eine Auswahlliste: ein Knopf oeffnet bis zu zehn Zeilen (Titel hoechstens 24, Beschreibung 72 Zeichen). */
export function listenNachricht(body: string, knopfText: string, zeilen: ListenZeile[]): WaNachricht {
  return {
    type: "interactive",
    interactive: {
      type: "list",
      body: { text: body },
      action: {
        button: knopfText,
        sections: [
          {
            rows: zeilen.map((z) => ({ id: z.id, title: z.titel, ...(z.beschreibung ? { description: z.beschreibung } : {}) })),
          },
        ],
      },
    },
  };
}

/**
 * Eine freigegebene Vorlage. `knopfPayload` kommt beim Antippen des ersten
 * Schnellantwort-Knopfs als `button.payload` zurueck — daran erkennt der
 * Eingang, welche wartende Nachricht gemeint ist.
 */
export function vorlagenNachricht(name: string, sprache: string, parameter: string[], knopfPayload?: string): WaNachricht {
  const components: Record<string, unknown>[] = [];
  if (parameter.length > 0) components.push({ type: "body", parameters: parameter.map((text) => ({ type: "text", text })) });
  if (knopfPayload) {
    components.push({ type: "button", sub_type: "quick_reply", index: "0", parameters: [{ type: "payload", payload: knopfPayload }] });
  }
  return { type: "template", template: { name, language: { code: sprache }, components } };
}

/** Ein Bild, das vorher hochgeladen wurde (ladeBildHoch). Bildunterschrift hoechstens 1024 Zeichen. */
export function bildNachricht(mediaId: string, unterschrift?: string): WaNachricht {
  return { type: "image", image: { id: mediaId, ...(unterschrift ? { caption: unterschrift.slice(0, 1000) } : {}) } };
}

/**
 * Als gelesen markieren UND "schreibt …" anzeigen, bis unsere Antwort kommt
 * (hoechstens 25 Sekunden) — dasselbe wie Telegrams Tipp-Anzeige: eine
 * Modellantwort dauert gemessene 30 bis 55 Sekunden, und ohne Zeichen sitzt
 * der Athlet vor einem stillen Chat. Wirft nie: das ist Anzeige, kein Inhalt.
 */
export async function gelesenUndSchreibt(messageId: string): Promise<void> {
  try {
    await graph(`${phoneNumberId()}/messages`, {
      method: "POST",
      body: { messaging_product: "whatsapp", status: "read", message_id: messageId, typing_indicator: { type: "text" } },
    });
  } catch (err) {
    console.warn("WhatsApp: gelesen/schreibt nicht gesetzt:", err instanceof Error ? err.message : err);
  }
}

// ── MEDIEN ──────────────────────────────────────────────────────────────────

export class MediumZuGross extends Error {}

/**
 * Hosts, an die unser Schluessel beim Herunterladen gehen darf. Metas Antwort
 * nennt eine Adresse bei lookaside.fbsbx.com; der Download verlangt denselben
 * Bearer-Token wie die API. Eine Adresse ausserhalb dieser Liste bekommt ihn
 * nicht — auch wenn sie aus Metas eigener Antwort stammt.
 */
const MEDIEN_HOSTS = [".fbsbx.com", ".facebook.com", ".fbcdn.net", ".whatsapp.net"];

export function istMetaMedienAdresse(adresse: string): boolean {
  try {
    const u = new URL(adresse);
    return u.protocol === "https:" && MEDIEN_HOSTS.some((h) => u.hostname === h.slice(1) || u.hostname.endsWith(h));
  } catch {
    return false;
  }
}

/**
 * Ein Foto, eine Sprachnachricht oder ein Dokument des Athleten holen.
 *
 * Zwei Schritte wie bei Telegram: die Medien-ID nennt eine Adresse, die fuenf
 * Minuten gilt; dort liegt die Datei. Die Groesse wird VOR dem Lesen (Metas
 * Angabe und Content-Length) und danach geprueft.
 */
export async function ladeMedium(mediaId: string, maxBytes: number): Promise<{ daten: Buffer; mimeType: string }> {
  const info = await graph<{ url?: string; mime_type?: string; file_size?: number }>(encodeURIComponent(mediaId));
  if ((info.file_size ?? 0) > maxBytes) throw new MediumZuGross(`Die Datei ist zu gross (${info.file_size} Byte).`);
  if (!info.url || !istMetaMedienAdresse(info.url)) throw new Error("WhatsApp-Medium: keine gueltige Download-Adresse.");
  const res = await anbieterFetch(info.url, { headers: { Authorization: `Bearer ${whatsappToken()}` } });
  if (!res.ok) throw new Error(`WhatsApp-Medium: Download fehlgeschlagen (${res.status}).`);
  if (Number(res.headers.get("content-length") ?? 0) > maxBytes) throw new MediumZuGross("Die Datei ist zu gross.");
  const daten = Buffer.from(await res.arrayBuffer());
  if (daten.byteLength > maxBytes) throw new MediumZuGross("Die Datei ist zu gross.");
  return { daten, mimeType: info.mime_type ?? res.headers.get("content-type") ?? "" };
}

/** Ein Bild hochladen, damit es sich verschicken laesst. Gibt Metas Medien-ID zurueck. */
export async function ladeBildHoch(bild: Buffer, mimeType: "image/png" | "image/jpeg" = "image/png"): Promise<string> {
  const form = new FormData();
  form.set("messaging_product", "whatsapp");
  form.set("type", mimeType);
  form.set("file", new Blob([new Uint8Array(bild)], { type: mimeType }), mimeType === "image/png" ? "bild.png" : "bild.jpg");
  const res = await anbieterFetch(`${BASIS}/${phoneNumberId()}/media`, {
    method: "POST",
    headers: { Authorization: `Bearer ${whatsappToken()}` },
    body: form,
  });
  const daten = (await res.json().catch(() => ({}))) as { id?: string } & MetaFehler;
  if (!res.ok || !daten.id) {
    throw new WhatsAppApiError(`WhatsApp-Upload ${res.status}: ${daten.error?.message ?? "ohne ID"}`, res.status, daten.error?.code ?? null, daten.error?.message ?? "");
  }
  return daten.id;
}

// ── EINRICHTUNG (nur /admin/whatsapp) ───────────────────────────────────────

export type NummerStand = {
  display_phone_number?: string;
  verified_name?: string;
  /** Pruefstand des Anzeigenamens: APPROVED, PENDING_REVIEW, DECLINED, … */
  name_status?: string;
  /** GREEN, YELLOW, RED, UNKNOWN. */
  quality_rating?: string;
  code_verification_status?: string;
  /** CLOUD_API, sobald die Nummer registriert ist (Schritt 10). */
  platform_type?: string;
};

export function nummerStand(): Promise<NummerStand> {
  return graph<NummerStand>(
    `${phoneNumberId()}?fields=display_phone_number,verified_name,name_status,quality_rating,code_verification_status,platform_type`,
  );
}

/** Die Nummer bei der Schnittstelle anmelden. Die PIN wird zur zweistufigen Verifizierung der Nummer. */
export function registriereNummer(pin: string): Promise<{ success?: boolean }> {
  return graph(`${phoneNumberId()}/register`, { method: "POST", body: { messaging_product: "whatsapp", pin } });
}

export type AboStand = { data?: { whatsapp_business_api_data?: { id?: string; name?: string } }[] };

export function abonnierteApps(waba: string): Promise<AboStand> {
  return graph<AboStand>(`${encodeURIComponent(waba)}/subscribed_apps`);
}

/** Meldet unsere App fuer die Webhooks dieses Kontos an. */
export function abonniereApp(waba: string): Promise<{ success?: boolean }> {
  return graph(`${encodeURIComponent(waba)}/subscribed_apps`, { method: "POST" });
}

export type VorlagenStand = { name: string; status?: string; category?: string; language?: string; rejected_reason?: string };

export async function vorlagenStand(waba: string): Promise<VorlagenStand[]> {
  const r = await graph<{ data?: VorlagenStand[] }>(
    `${encodeURIComponent(waba)}/message_templates?fields=name,status,category,language,rejected_reason&limit=100`,
  );
  return r.data ?? [];
}

export function reicheVorlageEin(waba: string, vorlage: unknown): Promise<{ id?: string; status?: string; category?: string }> {
  return graph(`${encodeURIComponent(waba)}/message_templates`, { method: "POST", body: vorlage });
}
