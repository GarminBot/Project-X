-- Instagram-Beitraege, in denen jemand Sniixx markiert hat (20.10.2026): die
-- App findet sie stuendlich ueber Metas Schnittstelle (GET /<ig>/tags), meldet
-- jeden einmal im Marketing-Bot, und der Inhaber entscheidet mit EINEM Knopf
-- (lib/instagramFreigabe.ts). Was er freigibt, schreibt die App als Bild und
-- Zeile nach sniixx.com (lib/instagramWebsite.ts). Nur HINZUFUEGEN — also
-- zuerst gegen Produktion, dann der Code. Von Hand geschrieben wie 0112–0114
-- (der Snapshot liegt hinter dem Schema).
--
-- Keine user_id: die Personen sind keine Konten von Sniixx. Was nicht gezeigt
-- wird oder wieder weg ist, verliert Name, Link und Beschriftung; es bleibt
-- nur media_id, damit derselbe Beitrag nicht noch einmal gefragt wird.
CREATE TABLE IF NOT EXISTS "instagram_beitraege" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"media_id" text NOT NULL,
	"nutzer" text,
	"permalink" text,
	"art" text NOT NULL,
	"beschriftung" text,
	"veroeffentlicht_am" timestamp with time zone,
	"gefunden_am" timestamp with time zone DEFAULT now() NOT NULL,
	"zuletzt_gesehen_am" timestamp with time zone,
	"vermisst_seit" timestamp with time zone,
	"status" text DEFAULT 'neu' NOT NULL,
	"gemeldet_am" timestamp with time zone,
	"entschieden_am" timestamp with time zone,
	"entfernt_am" timestamp with time zone,
	"entfernt_grund" text,
	"telegram" jsonb,
	"website" jsonb,
	CONSTRAINT "instagram_beitraege_media_id_unique" UNIQUE("media_id"),
	CONSTRAINT "instagram_beitraege_art_werte" CHECK ("art" IN ('bild', 'video', 'album')),
	CONSTRAINT "instagram_beitraege_status_werte" CHECK ("status" IN ('neu', 'gemeldet', 'frei', 'nicht', 'entfernt')),
	CONSTRAINT "instagram_beitraege_grund_werte" CHECK ("entfernt_grund" IS NULL OR "entfernt_grund" IN ('inhaber', 'instagram')),
	CONSTRAINT "instagram_beitraege_beschriftung_laenge" CHECK ("beschriftung" IS NULL OR char_length("beschriftung") <= 400)
);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "instagram_beitraege_status" ON "instagram_beitraege" USING btree ("status");--> statement-breakpoint
-- ── RLS wie in 0075_rls_riegel ───────────────────────────────────────────────
DO $$
DECLARE
  r text;
BEGIN
  EXECUTE 'ALTER TABLE "instagram_beitraege" ENABLE ROW LEVEL SECURITY';
  FOREACH r IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
      EXECUTE format('REVOKE ALL ON TABLE "instagram_beitraege" FROM %I', r);
    END IF;
  END LOOP;
END $$;
