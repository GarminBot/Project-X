# Sicherheits-Baustein für Web-Apps

**Stack:** Next.js (App Router) · Supabase · Vercel · GitHub
**Zweck:** Wiederverwendbare Sicherheits- und Berechtigungsvorlage für beliebige Projekte.
**Verwendung:** Abschnitt 12 als Block in jeden Claude-Code-Prompt einfügen. Abschnitte 1–11 sind die
Begründung und die konkreten Code-Vorlagen. Abschnitt 13 ist die Abnahme-Checkliste vor dem Livegang.

---

## 1. Die fünf Leitsätze

Alles Weitere in diesem Dokument folgt aus diesen fünf Sätzen. Wenn du nur diese umsetzt, hast du bereits
mehr als die meisten internen Anwendungen.

1. **Die Datenbank ist die Sicherheitsgrenze, nicht die Oberfläche.**
   Ein ausgegrauter Button ist Bedienkomfort, kein Schutz. Jede Regel muss auch dann greifen, wenn jemand
   die Oberfläche komplett umgeht und direkt mit der Datenbank oder der API spricht.

2. **Standardmässig verboten.**
   Neue Tabellen, neue Endpunkte, neue Felder sind zunächst für niemanden zugänglich. Zugriff wird bewusst
   und einzeln erlaubt. Nicht umgekehrt.

3. **Jede Schreiboperation hat einen Absender.**
   Wer, wann, was, vorher/nachher. Ohne Protokoll ist im Streitfall nicht rekonstruierbar, was passiert ist —
   und Fehler bleiben unentdeckt.

4. **Verbote werden getestet, nicht behauptet.**
   Ein Test, der beweist, dass etwas funktioniert, ist üblich. Ein Test, der beweist, dass etwas **nicht**
   funktioniert, ist der wichtigere. Er schlägt an, wenn jemand später eine Regel versehentlich aufweicht.

5. **Was Daten hereinbringt oder löscht, gehört in wenige Hände.**
   Import, Massenlöschung, Rollenvergabe, Zuständigkeitswechsel. Diese Operationen können in Sekunden
   Schaden anrichten, den niemand sofort bemerkt.

---

## 2. Rollenmodell

Halte die Rollen so wenige wie möglich. Vier reichen fast immer:

| Rolle | Darf |
|---|---|
| `admin` | alles: bearbeiten, importieren, löschen, Stammdaten, Nutzer, Rollen |
| `bearbeiter` | eigene Datensätze anlegen und ändern, alles lesen |
| `mitwirkend` | fachlich abgegrenzter Teilbereich (z. B. nur Stammdaten, keine Zahlen) |
| `leser` | nur lesen und exportieren |

Dazu **Besitz** (Ownership) als zweite Dimension: Ein `bearbeiter` darf nicht *alle* Datensätze ändern,
sondern nur die eigenen. Rolle und Besitz zusammen ergeben die tatsächliche Berechtigung.

**Faustregel:** Rolle beantwortet „welche Art von Aktion", Besitz beantwortet „auf welchen Daten".

Lege die Rollen in einer eigenen Tabelle ab, **niemals** in `auth.users.user_metadata` — das Feld ist vom
Nutzer selbst beschreibbar und damit als Berechtigungsquelle wertlos.

```sql
create type public.rolle as enum ('admin', 'bearbeiter', 'mitwirkend', 'leser');

create table public.profil (
  user_id     uuid primary key references auth.users(id) on delete cascade,
  anzeige_name text not null,
  rolle       public.rolle not null default 'leser',   -- niedrigste Rolle als Standard
  aktiv       boolean not null default true,
  created_at  timestamptz not null default now()
);
```

Neue Nutzer bekommen die **niedrigste** Rolle. Hochstufen ist ein bewusster Akt eines Admins.

---

## 3. Row Level Security — das Fundament

RLS ist der Grund, warum Supabase für interne Anwendungen taugt: Die Regeln liegen in der Datenbank und
gelten für jeden Zugriffsweg gleichermassen.

### 3.1 Rolle sicher auslesen

Eine Policy, die selbst wieder eine Tabelle abfragt, die ihrerseits eine Policy hat, führt zu Endlosrekursion.
Lösung: eine `security definer`-Funktion, die die Policy-Prüfung umgeht.

```sql
create or replace function public.aktuelle_rolle()
returns public.rolle
language sql
stable
security definer
set search_path = public          -- verhindert Schema-Hijacking
as $$
  select rolle
  from public.profil
  where user_id = auth.uid()
    and aktiv = true
$$;

create or replace function public.ist_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(public.aktuelle_rolle() = 'admin', false)
$$;

revoke execute on function public.aktuelle_rolle() from anon;
revoke execute on function public.ist_admin() from anon;
```

> **`set search_path = public` ist bei jeder `security definer`-Funktion Pflicht.** Ohne diese Zeile kann
> ein Angreifer über einen manipulierten Suchpfad eigene Funktionen unterschieben, die dann mit
> Besitzerrechten laufen.

### 3.2 Policies

```sql
alter table public.datensatz enable row level security;
alter table public.datensatz force  row level security;   -- gilt auch für den Tabellenbesitzer

-- Grundrechte entziehen, dann gezielt vergeben
revoke all on public.datensatz from anon, authenticated;
grant select, insert, update on public.datensatz to authenticated;
-- delete bewusst NICHT vergeben

-- Lesen: alle Angemeldeten
create policy "lesen_alle_angemeldeten"
on public.datensatz for select
to authenticated
using (true);

-- Anlegen: nur auf eigenen Namen
create policy "anlegen_nur_eigene"
on public.datensatz for insert
to authenticated
with check (
  public.ist_admin() or besitzer_id = auth.uid()
);

-- Ändern: nur eigene, und der Besitzer darf nicht weggeschrieben werden
create policy "aendern_nur_eigene"
on public.datensatz for update
to authenticated
using       (public.ist_admin() or besitzer_id = auth.uid())
with check  (public.ist_admin() or besitzer_id = auth.uid());

-- Löschen: ausschliesslich Admin
create policy "loeschen_nur_admin"
on public.datensatz for delete
to authenticated
using (public.ist_admin());
```

**Der häufigste Fehler:** bei `update` nur `using` zu setzen und `with check` zu vergessen. Dann darf ein
Nutzer seinen eigenen Datensatz zwar bearbeiten — aber auch den `besitzer_id` auf jemand anderen ändern und
ihn damit aus der Hand geben. `using` prüft den Zustand **vorher**, `with check` den Zustand **nachher**.
Beide braucht es.

**Der zweithäufigste Fehler:** `enable row level security` ohne `force`. Ohne `force` umgeht der
Tabellenbesitzer alle Policies.

### 3.3 Besitz über eine Zuordnungstabelle

Wenn Besitz nicht direkt an der Zeile hängt, sondern über eine Zuordnung läuft (Nutzer ist für Kunde X
zuständig, Datensatz gehört zu Kunde X):

```sql
create or replace function public.ist_zustaendig(p_kunde_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.zustaendigkeit
    where kunde_id = p_kunde_id
      and user_id  = auth.uid()
      and (bis_datum is null or bis_datum >= current_date)
  )
$$;

create policy "aendern_nur_zustaendige"
on public.datensatz for update
to authenticated
using      (public.ist_admin() or public.ist_zustaendig(kunde_id))
with check (public.ist_admin() or public.ist_zustaendig(kunde_id));
```

Lege einen Index auf `(user_id, kunde_id)` in der Zuordnungstabelle — die Funktion läuft bei jeder
geprüften Zeile.

### 3.4 Wo RLS nicht greift — Views

**Views umgehen RLS standardmässig**, weil sie mit den Rechten ihres Erstellers laufen. Ab Postgres 15:

```sql
create view public.auswertung
with (security_invoker = true)     -- ohne diese Zeile ist die View ein Datenleck
as select ... from public.datensatz;
```

Bei Materialized Views funktioniert `security_invoker` nicht. Entweder nur unkritische Aggregate darin
ablegen, oder den Zugriff über eine Funktion mit eigener Prüfung kapseln.

---

## 4. Serverseitige Autorisierung

RLS schützt die Daten. Sie schützt nicht davor, dass eine Server Action eine Operation ausführt, die der
Nutzer gar nicht auslösen dürfte — etwa einen Import anzustossen oder eine externe Schnittstelle zu rufen.
Deshalb braucht jede Server Action und jede API-Route zusätzlich eine Prüfung als **erste Anweisung**.

```ts
// lib/auth/guard.ts
import { createServerClient } from '@/lib/supabase/server'

export type Rolle = 'admin' | 'bearbeiter' | 'mitwirkend' | 'leser'

export class AuthError extends Error {
  constructor(message: string, readonly status: 401 | 403) {
    super(message)
  }
}

export async function getAktuellerNutzer() {
  const supabase = createServerClient()
  const { data: { user } } = await supabase.auth.getUser()   // getUser, nicht getSession
  if (!user) throw new AuthError('Nicht angemeldet', 401)

  const { data: profil } = await supabase
    .from('profil')
    .select('rolle, aktiv, anzeige_name')
    .eq('user_id', user.id)
    .single()

  if (!profil?.aktiv) throw new AuthError('Konto deaktiviert', 403)
  return { user, rolle: profil.rolle as Rolle, name: profil.anzeige_name }
}

/** Erste Zeile jeder Server Action und jeder API-Route. */
export async function requireRolle(...erlaubt: Rolle[]) {
  const nutzer = await getAktuellerNutzer()
  if (!erlaubt.includes(nutzer.rolle)) {
    await protokolliereVerweigerung(nutzer.user.id, erlaubt)
    throw new AuthError('Keine Berechtigung für diese Aktion', 403)
  }
  return nutzer
}
```

> **`getUser()` statt `getSession()`.** `getSession()` liest das Cookie ohne Prüfung beim Auth-Server und
> ist serverseitig manipulierbar. `getUser()` validiert das Token. Auf dem Server immer `getUser()`.

Verwendung:

```ts
'use server'
export async function importStarten(formData: FormData) {
  await requireRolle('admin')          // erste Zeile, keine Ausnahme
  const eingabe = ImportSchema.parse(Object.fromEntries(formData))
  // ...
}
```

**Regel für das Projekt:** Eine Server Action ohne `requireRolle`-Aufruf in der ersten Zeile ist ein Fehler,
auch wenn die Aktion harmlos aussieht. Lieber `requireRolle('admin','bearbeiter','mitwirkend','leser')`
schreiben, als die Zeile wegzulassen — dann ist die Entscheidung sichtbar getroffen.

---

## 5. Der Service-Key — die grösste Gefahr

Der Supabase Service-Role-Key hebelt **jede** RLS-Policy aus. Er ist ein Generalschlüssel.

- Ausschliesslich in serverseitigem Code verwenden. Niemals in einer Client-Komponente, niemals in einer
  Datei, die im Browser-Bundle landen kann.
- **Niemals mit dem Präfix `NEXT_PUBLIC_`.** Alles mit diesem Präfix wird in das JavaScript-Bundle
  kompiliert und ist für jeden Besucher im Browser lesbar. Das ist der häufigste schwere Fehler in
  Next.js-Supabase-Projekten.
- Nur dort einsetzen, wo es fachlich zwingend ist: Migrationsskripte, Hintergrundjobs ohne Nutzerkontext,
  Webhook-Verarbeitung. In normalen Anwendungsfällen nutzt man den Anon-Key mit dem Nutzertoken, damit RLS
  greift.
- Zwei getrennte Supabase-Projekte für Test und Produktion, getrennte Keys.
- Rotationsplan: Wer hat den Key, wo liegt er, wie wird er getauscht.

```ts
// lib/supabase/admin.ts — bewusst isoliert, mit Warnhinweis im Dateikopf
import 'server-only'                                   // Build bricht ab, wenn im Client importiert
import { createClient } from '@supabase/supabase-js'

export const supabaseAdmin = createClient(
  process.env.SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  { auth: { persistSession: false } }
)
```

Das Paket `server-only` ist hier die wirksamste Einzelmassnahme: Es macht den Fehler unmöglich, statt ihn
nur zu verbieten.

---

## 6. Validierung an jeder Systemgrenze

Alles, was von aussen kommt, ist unvertrauenswürdig: Formulare, URL-Parameter, JSON-Bodies, hochgeladene
Dateien, Webhooks.

```ts
import { z } from 'zod'

const DatensatzSchema = z.object({
  kundeId:  z.string().uuid(),
  menge:    z.number().int().min(0).max(1_000_000),
  kommentar: z.string().max(2000).optional(),
  status:   z.enum(['offen', 'erledigt']),          // Whitelist statt Freitext
})

export async function speichern(input: unknown) {
  await requireRolle('admin', 'bearbeiter')
  const daten = DatensatzSchema.parse(input)         // wirft bei ungültiger Eingabe
  // ...
}
```

- **Whitelist statt Blacklist.** Erlaubte Werte aufzählen, nicht verbotene ausschliessen.
- Obergrenzen bei Zahlen und Textlängen setzen. Ein Kommentarfeld ohne Limit ist ein Speicherproblem.
- Niemals ungeprüfte Eingaben in SQL zusammenbauen. Immer parametrisierte Abfragen oder das ORM.
- `dangerouslySetInnerHTML` nur mit vorher bereinigtem HTML (z. B. DOMPurify). Im Zweifel gar nicht.
- Bei Redirects die Zielangabe gegen eine Liste erlaubter Pfade prüfen, sonst Open-Redirect.

---

## 7. Protokollierung per Datenbank-Trigger

Ein Protokoll, das die Anwendung schreibt, fehlt genau dann, wenn jemand die Anwendung umgeht. Deshalb
gehört es in die Datenbank.

```sql
create table public.audit_log (
  id           bigserial primary key,
  tabelle      text        not null,
  datensatz_id uuid,
  aktion       text        not null,      -- insert | update | delete | verweigert
  feld         text,
  wert_alt     text,
  wert_neu     text,
  user_id      uuid        default auth.uid(),
  zeitpunkt    timestamptz not null default now()
);

create index on public.audit_log (tabelle, datensatz_id, zeitpunkt desc);
create index on public.audit_log (user_id, zeitpunkt desc);

alter table public.audit_log enable row level security;
alter table public.audit_log force  row level security;

create policy "log_lesen" on public.audit_log for select to authenticated
  using (public.ist_admin() or user_id = auth.uid());
-- kein insert/update/delete für Nutzer: nur der Trigger schreibt

create or replace function public.audit_trigger()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  spalte text;
  alt    text;
  neu    text;
begin
  if tg_op = 'INSERT' then
    insert into public.audit_log(tabelle, datensatz_id, aktion, wert_neu)
    values (tg_table_name, new.id, 'insert', to_jsonb(new)::text);
    return new;

  elsif tg_op = 'UPDATE' then
    for spalte in select jsonb_object_keys(to_jsonb(new)) loop
      alt := to_jsonb(old) ->> spalte;
      neu := to_jsonb(new) ->> spalte;
      if alt is distinct from neu then
        insert into public.audit_log(tabelle, datensatz_id, aktion, feld, wert_alt, wert_neu)
        values (tg_table_name, new.id, 'update', spalte, alt, neu);
      end if;
    end loop;
    return new;

  elsif tg_op = 'DELETE' then
    insert into public.audit_log(tabelle, datensatz_id, aktion, wert_alt)
    values (tg_table_name, old.id, 'delete', to_jsonb(old)::text);
    return old;
  end if;
end;
$$;

create trigger audit_datensatz
after insert or update or delete on public.datensatz
for each row execute function public.audit_trigger();
```

Ergänzend im Anwendungscode: **abgelehnte Zugriffsversuche** protokollieren (`aktion = 'verweigert'`).
Ein Nutzer, der wiederholt an fremde Daten will, ist ein Signal — technisch oder organisatorisch.

Was **nicht** ins Protokoll gehört: Passwörter, Tokens, vollständige Zahlungsdaten. Solche Spalten in der
Trigger-Funktion explizit ausschliessen.

---

## 8. Datei-Uploads

Uploads sind der häufigste Einstiegspunkt in interne Anwendungen.

- Buckets grundsätzlich **privat**, Zugriff über zeitlich begrenzte signierte URLs
- Dateityp **am Inhalt** prüfen (Magic Bytes), nicht an der Endung. Eine `.xlsx` kann alles sein.
- Grössenlimit serverseitig erzwingen, nicht nur im Browser
- Dateinamen neu vergeben (UUID), Originalname nur als Metadatum speichern. Verhindert Pfad-Tricks wie
  `../../etc/passwd` und Kollisionen.
- Uploads in einem Bucket ablegen, der **keinen** Code ausführen kann
- Bei Office- und PDF-Dateien: Parser laufen serverseitig mit Zeit- und Speicherlimit, damit eine
  präparierte Datei nicht den Prozess blockiert (Zip-Bomb, XML-Entity-Expansion)
- Upload-Recht auf die Rollen beschränken, die es brauchen

```sql
create policy "upload_nur_admin"
on storage.objects for insert
to authenticated
with check (bucket_id = 'importe' and public.ist_admin());
```

---

## 9. API-Zugriff von aussen

Sobald ein Bot, ein Skript oder eine andere Anwendung zugreift:

```sql
create table public.api_token (
  id             uuid primary key default gen_random_uuid(),
  bezeichnung    text not null,
  token_hash     text not null unique,     -- nur der Hash, nie der Token selbst
  rolle          public.rolle not null,
  laeuft_ab_am   timestamptz,
  letzte_nutzung timestamptz,
  widerrufen     boolean not null default false,
  erstellt_von   uuid references auth.users(id),
  created_at     timestamptz not null default now()
);
```

- Token nur **einmal** bei der Erstellung im Klartext anzeigen, danach nie wieder
- Speicherung als Hash (SHA-256 oder besser Argon2), Vergleich in konstanter Zeit
- Immer ein Ablaufdatum, Widerruf jederzeit möglich
- Ein Token pro Anwendungsfall, nicht ein Sammeltoken für alles
- Rate Limiting pro Token und pro IP
- Jeder Schreibzugriff über die API landet im **selben** Protokoll wie ein Zugriff über die Oberfläche
- Webhooks von aussen: Signatur prüfen (HMAC), Zeitstempel gegen Replay, Roh-Body für die Prüfung verwenden

```ts
// Einfaches Rate Limiting ohne Zusatzdienst
export async function pruefeRate(schluessel: string, maxProMinute = 60) {
  const { count } = await supabaseAdmin
    .from('api_zugriff')
    .select('*', { count: 'exact', head: true })
    .eq('schluessel', schluessel)
    .gte('zeitpunkt', new Date(Date.now() - 60_000).toISOString())

  if ((count ?? 0) >= maxProMinute) {
    throw new AuthError('Zu viele Anfragen', 403)
  }
}
```

---

## 10. Tests, die Verbote beweisen

Das ist der Abschnitt, der den Unterschied macht. Diese Tests laufen in der CI und blockieren den Merge.

```ts
import { describe, it, expect } from 'vitest'
import { createClient } from '@supabase/supabase-js'

const alsNutzer = (token: string) =>
  createClient(URL, ANON_KEY, { global: { headers: { Authorization: `Bearer ${token}` } } })

describe('Berechtigungen', () => {
  it('Bearbeiter kann fremden Datensatz lesen', async () => {
    const { data } = await alsNutzer(tokenA).from('datensatz').select().eq('id', fremdeId)
    expect(data).toHaveLength(1)
  })

  it('Bearbeiter kann fremden Datensatz NICHT ändern', async () => {
    const { data, error } = await alsNutzer(tokenA)
      .from('datensatz').update({ menge: 999 }).eq('id', fremdeId).select()
    expect(data).toHaveLength(0)          // RLS filtert still weg — kein Fehler, aber keine Wirkung
  })

  it('Bearbeiter kann Besitz NICHT übertragen', async () => {
    const { data } = await alsNutzer(tokenA)
      .from('datensatz').update({ besitzer_id: fremdeUserId }).eq('id', eigeneId).select()
    expect(data).toHaveLength(0)          // scheitert an with check
  })

  it('Bearbeiter kann NICHT löschen', async () => { /* ... */ })
  it('Bearbeiter kann keinen Import starten', async () => { /* erwartet 403 */ })
  it('Bearbeiter kann seine eigene Rolle NICHT hochstufen', async () => { /* ... */ })
  it('Admin kann fremden Datensatz ändern und es steht im Protokoll', async () => { /* ... */ })
})
```

> **Wichtig zu wissen:** RLS lässt einen unerlaubten `update` nicht mit einem Fehler scheitern — die Zeile
> wird schlicht nicht gefunden und es passiert nichts. Der Test muss deshalb auf **null betroffene Zeilen**
> prüfen, nicht auf eine Fehlermeldung. Wer auf `error` testet, hat einen Test, der immer grün ist.

**Mindestumfang für jedes Projekt:**

1. Fremden Datensatz lesen → erlaubt
2. Fremden Datensatz ändern → wirkungslos
3. Besitz übertragen → wirkungslos
4. Löschen ohne Recht → wirkungslos
5. Privilegierte Aktion (Import, Rollenvergabe) ohne Recht → 403
6. Eigene Rolle hochstufen → wirkungslos
7. Admin darf und wird protokolliert
8. Abgemeldeter Zugriff → 401

---

## 11. Repository, CI und Betrieb

**GitHub**
- `main` geschützt: kein direkter Push, Pull Request mit mindestens einer Freigabe, CI muss grün sein
- Secret-Scanning aktiviert (gitleaks oder trufflehog als CI-Schritt), Dependabot für Abhängigkeiten
- `.env*` in `.gitignore`, `.env.example` mit allen Variablennamen **ohne Werte** eingecheckt
- Ein versehentlich committeter Key ist kompromittiert, auch nach dem Löschen des Commits — sofort rotieren

**CI-Pipeline** (blockierend): Lint · Typecheck · Unit-Tests · **Berechtigungstests** · Secret-Scan · `npm audit`

**Vercel**
- Umgebungsvariablen getrennt für Preview und Production; Preview zeigt **niemals** auf die Produktivdatenbank
- Preview-Deployments mit Passwortschutz, sonst sind interne Daten öffentlich erreichbar
- Sicherheits-Header setzen (CSP, `X-Frame-Options: DENY`, `Strict-Transport-Security`, `Referrer-Policy`)
- Serverseitige Fehler nie im Detail an den Browser geben — Meldung generisch, Details ins Log

**Betrieb**
- Tägliches automatisches Backup, **Wiederherstellung mindestens einmal geübt** — ein ungetestetes Backup
  ist eine Vermutung
- Migrationen ausschliesslich als versionierte Dateien im Repository, nie per Klick im Supabase-Studio.
  Sonst weicht die Produktivdatenbank still von der Testumgebung ab und niemand weiss, was gilt.
- Zugriff auf das Supabase-Dashboard und Vercel mit Zwei-Faktor-Authentifizierung
- Austrittsprozess: Wer verlässt das Team, wessen Konto wird wann deaktiviert

---

## 12. Einfügefertiger Block für Claude-Code-Prompts

> Diesen Abschnitt unverändert in jeden Prompt für ein Projekt mit Next.js, Supabase und Vercel einfügen.

```markdown
## Sicherheit und Berechtigungen — verbindlich

**Grundprinzip:** Die Datenbank ist die Sicherheitsgrenze, nicht die Oberfläche. Jede Regel muss auch dann
greifen, wenn jemand die Oberfläche umgeht und direkt mit der API oder der Datenbank spricht.

1. **Rollen** liegen in einer eigenen Tabelle `profil`, niemals in `auth.users.user_metadata`.
   Neue Nutzer erhalten die niedrigste Rolle. Rolle regelt die Art der Aktion, Besitz regelt die Daten.

2. **Row Level Security** auf jeder Tabelle mit `enable` UND `force`. Zuerst `revoke all`, dann gezielt
   `grant`. Bei `update`-Policies immer `using` **und** `with check` setzen, sonst kann ein Nutzer den
   Besitz eines Datensatzes wegschreiben. Rollenprüfung über eine `security definer`-Funktion mit
   `set search_path = public`. Views mit `security_invoker = true` erstellen.

3. **Jede Server Action und jede API-Route** beginnt mit einem Aufruf `requireRolle(...)`. Keine Ausnahme,
   auch bei harmlos wirkenden Aktionen. Serverseitig `supabase.auth.getUser()` verwenden, nie `getSession()`.

4. **Der Service-Role-Key** wird ausschliesslich serverseitig verwendet, liegt in einer Datei mit
   `import 'server-only'` und trägt **niemals** das Präfix `NEXT_PUBLIC_`.

5. **Validierung** aller Eingaben mit Zod an jeder Systemgrenze: Formulare, URL-Parameter, JSON-Bodies,
   Uploads, Webhooks. Whitelist statt Blacklist, Ober- und Längengrenzen setzen.

6. **Protokollierung** per Postgres-Trigger (`security definer`) auf allen fachlich relevanten Tabellen:
   wer, wann, welches Feld, Wert vorher und nachher. Nicht im Anwendungscode, damit auch API- und
   Skriptzugriffe erfasst werden. Abgelehnte Zugriffsversuche mitprotokollieren. Keine Passwörter oder
   Tokens ins Protokoll.

7. **Privilegierte Operationen** — Import, Massenlöschung, Rollenvergabe, Besitzwechsel, Stammdaten —
   sind ausschliesslich für `admin`. Serverseitig geprüft **und** zusätzlich per RLS-Policy abgesichert.
   Für andere Rollen erscheinen diese Menüpunkte gar nicht erst.

8. **Uploads** in private Buckets, Dateityp an den Magic Bytes prüfen, Grössenlimit serverseitig,
   Dateiname durch UUID ersetzen, Parser mit Zeit- und Speicherlimit.

9. **Externe Zugriffe** über gehashte, ablaufende, widerrufbare Tokens in `api_token`. Rate Limiting.
   Jeder Schreibzugriff landet im selben Protokoll wie ein Zugriff über die Oberfläche.

10. **Tests, die Verbote beweisen** — laufen in der CI und blockieren den Merge:
    fremden Datensatz lesen (erlaubt) · fremden Datensatz ändern (wirkungslos) · Besitz übertragen
    (wirkungslos) · löschen ohne Recht (wirkungslos) · privilegierte Aktion ohne Recht (403) · eigene
    Rolle hochstufen (wirkungslos) · Admin darf und wird protokolliert · abgemeldeter Zugriff (401).
    Achtung: RLS lässt unerlaubte Änderungen still ins Leere laufen — auf **null betroffene Zeilen**
    prüfen, nicht auf eine Fehlermeldung.

11. **Repository und Betrieb:** `main` geschützt, PR-Pflicht, CI blockierend (Lint, Typecheck, Tests,
    Berechtigungstests, Secret-Scan). `.env*` in `.gitignore`, `.env.example` ohne Werte. Alle
    Schemaänderungen als versionierte Migrationsdateien, nie per Klick im Studio. Preview-Umgebung mit
    eigener Datenbank und Passwortschutz. Tägliches Backup mit geprüfter Wiederherstellung.

**Baue die Rollen und Policies vollständig fertig, bevor die erste Oberfläche entsteht** — nicht
nachträglich aufsetzen. Wenn eine Berechtigungsregel unklar ist, frag nach, statt eine Annahme zu treffen.
```

---

## 13. Abnahme-Checkliste vor dem Livegang

**Zugriff**
- [ ] Jede Tabelle hat `enable` und `force row level security`
- [ ] Jede `update`-Policy hat `using` **und** `with check`
- [ ] Alle `security definer`-Funktionen haben `set search_path`
- [ ] Alle Views haben `security_invoker = true`
- [ ] Rollen liegen in einer eigenen Tabelle, nicht in `user_metadata`
- [ ] Neue Nutzer bekommen automatisch die niedrigste Rolle
- [ ] `delete` ist nirgends pauschal an `authenticated` vergeben

**Code**
- [ ] Jede Server Action beginnt mit `requireRolle`
- [ ] Serverseitig wird `getUser()` verwendet, nirgends `getSession()`
- [ ] Service-Key nur in Dateien mit `import 'server-only'`
- [ ] Keine Variable mit Geheimnis trägt `NEXT_PUBLIC_`
- [ ] Alle Eingaben durch ein Zod-Schema
- [ ] Fehlerdetails gehen ins Log, nicht in die Antwort an den Browser

**Nachvollziehbarkeit**
- [ ] Audit-Trigger auf allen fachlichen Tabellen aktiv
- [ ] Protokoll enthält keine Passwörter oder Tokens
- [ ] Abgelehnte Zugriffsversuche werden erfasst

**Tests**
- [ ] Die acht Verbotstests aus Abschnitt 10 existieren und laufen in der CI
- [ ] Die Tests prüfen auf null betroffene Zeilen, nicht auf eine Fehlermeldung
- [ ] CI blockiert den Merge, wenn ein Test fällt

**Betrieb**
- [ ] `main` geschützt, keine direkten Pushes
- [ ] Secret-Scan in der CI aktiv
- [ ] Preview-Umgebung hat eigene Datenbank und Passwortschutz
- [ ] Backup läuft und wurde mindestens einmal erfolgreich zurückgespielt
- [ ] Zwei-Faktor-Authentifizierung auf Supabase, Vercel und GitHub
- [ ] Alle Schemaänderungen liegen als Migrationsdateien im Repository

---

## 14. Wenn doch etwas passiert

Kurz und vorab festhalten, damit im Ernstfall nicht improvisiert wird:

1. **Zugang schliessen** — betroffene Tokens widerrufen, Service-Key rotieren, im Zweifel alle Sitzungen
   beenden (`auth.admin.signOut` für alle Nutzer)
2. **Umfang bestimmen** — `audit_log` auswerten: welcher Nutzer, welcher Zeitraum, welche Datensätze
3. **Zustand wiederherstellen** — das Protokoll enthält Alt- und Neuwerte, damit ist gezieltes Zurücksetzen
   möglich, ohne ein Gesamt-Backup einzuspielen
4. **Ursache schliessen** — Regel korrigieren **und** einen Test ergänzen, der genau diesen Fall abdeckt
5. **Informieren** — betroffene Personen und, je nach Datenlage, die zuständige Stelle. In der Schweiz
   gilt das revidierte Datenschutzgesetz; bei Verletzungen mit hohem Risiko ist eine Meldung an den
   EDÖB vorgesehen. Bei personenbezogenen Daten im Zweifel rechtlich abklären lassen — dieses Dokument
   ist eine technische Anleitung, keine Rechtsberatung.
