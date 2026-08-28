// Der Riegel gegen Supabases Data API — und die Gegenprobe, dass er noetig ist.
//
// HINTERGRUND (gemessen am 28.08.2026 gegen die Produktion):
// RLS war auf allen 25 public-Tabellen aktiv, und trotzdem konnte die Rolle
// "anon" jede davon per TRUNCATE komplett leeren. Denn RLS filtert
// SELECT/INSERT/UPDATE/DELETE — TRUNCATE laeuft daran vorbei. Was schuetzt,
// ist erst der Entzug der Tabellenrechte (Migration 0075).
//
// WARUM DIESER TEST EINE EIGENE DATENBANK BAUT:
// Die lokale Entwicklungs-Datenbank hat die Rollen "anon"/"authenticated" gar
// nicht. Ein Test, der nur gegen sie liefe, waere immer gruen — und wuerde
// genau das nicht pruefen, worum es geht. Das ist in diesem Projekt schon
// mehrfach schiefgegangen ("die Diagnose misst das Falsche"). Deshalb wird der
// Supabase-Zustand hier nachgebaut: Rollen, Schema-USAGE und die
// Default-Privilegien, die Supabase neuen Tabellen mitgibt.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import pg from "pg";

// ── NUR LOKAL, UND ZWAR NACHWEISLICH ───────────────────────────────────────
// Dieser Test legt Datenbanken und Rollen an und wieder ab. In diesem Projekt
// hat ein Test schon einmal in die PRODUKTIONS-Datenbank geschrieben.
const BASIS = readFileSync(new URL("../.env.local", import.meta.url), "utf8")
  .split(/\r?\n/)
  .find((z) => z.startsWith("DATABASE_URL="))
  ?.slice("DATABASE_URL=".length)
  .trim();
const LOKAL = !!BASIS && /@(localhost|127\.0\.0\.1)[:/]/.test(BASIS);

const MIGRATION = readFileSync(new URL("../db/migrations/0075_rls_riegel.sql", import.meta.url), "utf8");

/** Fuehrt `sql` als `rolle` aus und meldet, ob es durchging. Savepoint, damit ein
 *  Fehler die naechste Pruefung nicht als "transaction is aborted" verfaelscht. */
async function alsRolle(c, rolle, sql) {
  await c.query("begin");
  await c.query(`set local role ${rolle}`);
  let ging = true;
  try {
    await c.query(sql);
  } catch {
    ging = false;
  }
  await c.query("rollback");
  return ging;
}

test("Migration 0075 sperrt anon und authenticated aus public aus", { skip: LOKAL ? false : "keine lokale DATABASE_URL" }, async (t) => {
  const admin = new pg.Pool({ connectionString: BASIS, max: 1 });
  const name = `rls_test_${randomUUID().slice(0, 8)}`;
  // Rollen sind cluster-weit: eine bereits vorhandene gehoert uns nicht und
  // wird am Ende auch nicht entfernt.
  const vorhanden = new Set(
    (await admin.query(`select rolname from pg_roles where rolname in ('anon','authenticated')`)).rows.map((r) => r.rolname),
  );
  for (const r of ["anon", "authenticated"]) {
    if (!vorhanden.has(r)) await admin.query(`create role ${r} nologin`);
  }
  await admin.query(`create database ${name}`);
  const pool = new pg.Pool({ connectionString: BASIS.replace(/\/[^/]+$/, "/" + name), max: 1 });
  const c = await pool.connect();

  t.after(async () => {
    c.release();
    await pool.end();
    await admin.query(`drop database if exists ${name}`);
    for (const r of ["anon", "authenticated"]) {
      if (!vorhanden.has(r)) await admin.query(`drop role if exists ${r}`);
    }
    await admin.end();
  });

  // ── Supabase nachbauen ───────────────────────────────────────────────────
  await c.query(`grant usage on schema public to anon, authenticated`);
  for (const art of ["tables", "sequences", "functions"]) {
    await c.query(`alter default privileges in schema public grant all on ${art} to anon, authenticated`);
  }

  const rechte = async (tab) =>
    (
      await c.query(
        `select coalesce(string_agg(distinct privilege_type, ','), '') p
           from information_schema.role_table_grants
          where table_schema = 'public' and table_name = $1 and grantee = 'anon'`,
        [tab],
      )
    ).rows[0].p;

  await c.query(`create table public.gesundheit (id int primary key, hrv int)`);
  await c.query(`insert into public.gesundheit values (1, 55)`);
  // Exakt der Produktionszustand VOR der Migration: RLS an, null Policies.
  await c.query(`alter table public.gesundheit enable row level security`);

  await t.test("Gegenprobe: RLS allein haelt TRUNCATE nicht auf", async () => {
    assert.equal(
      await alsRolle(c, "anon", `truncate public.gesundheit`),
      true,
      "Erwartet: mit RLS an, aber Rechten dran, kann anon truncaten. Wenn das hier fehlschlaegt, " +
        "misst der Test nicht mehr das gemeldete Problem.",
    );
    assert.equal(await alsRolle(c, "anon", `select * from public.gesundheit`), true);
  });

  await c.query(MIGRATION);

  await t.test("nachher: anon kommt an eine bestehende Tabelle nicht mehr heran", async () => {
    assert.equal(await rechte("gesundheit"), "", "anon darf keinerlei Tabellenrechte mehr haben");
    for (const sql of [
      `select * from public.gesundheit`,
      `insert into public.gesundheit values (2, 1)`,
      `update public.gesundheit set hrv = 0`,
      `delete from public.gesundheit`,
      `truncate public.gesundheit`,
    ]) {
      assert.equal(await alsRolle(c, "anon", sql), false, `anon duerfte nicht koennen: ${sql}`);
      assert.equal(await alsRolle(c, "authenticated", sql), false, `authenticated duerfte nicht koennen: ${sql}`);
    }
  });

  await t.test("nachher: auch eine NEU angelegte Tabelle ist dicht", async () => {
    // Das ist der Punkt, an dem die Luecke sonst zurueckkaeme: Supabase gibt per
    // Default-Privileg jeder neuen Tabelle wieder volle Rechte an anon.
    await c.query(`create table public.spaeter (id int primary key, geheim text)`);
    assert.equal(await rechte("spaeter"), "", "eine neue Tabelle darf anon nichts geben");
    assert.equal(await alsRolle(c, "anon", `truncate public.spaeter`), false);
    assert.equal(await alsRolle(c, "anon", `select * from public.spaeter`), false);
  });

  await t.test("die App-Rolle (Eigentuemerin) bleibt unbeeintraechtigt", async () => {
    // Der Riegel darf nur nach aussen wirken. Faellt das hier um, steht die App.
    await c.query(`insert into public.gesundheit values (3, 60)`);
    await c.query(`update public.gesundheit set hrv = 61 where id = 3`);
    const zeile = (await c.query(`select hrv from public.gesundheit where id = 3`)).rows;
    assert.deepEqual(zeile, [{ hrv: 61 }], "der Eigentuemer muss weiterhin schreiben und das Geschriebene sehen");
    await c.query(`delete from public.gesundheit where id = 3`);
    assert.equal((await c.query(`select count(*)::int n from public.gesundheit where id = 3`)).rows[0].n, 0, "und loeschen");
  });
});

test("jede Tabelle in public hat RLS aktiv", { skip: LOKAL ? false : "keine lokale DATABASE_URL" }, async () => {
  // Faengt eine kuenftige Migration, die eine Tabelle anlegt, ohne RLS zu
  // setzen. Die Rechte-Ebene aus 0075 schuetzt zwar auch dann noch — aber eine
  // Verteidigungsebene weniger soll auffallen, nicht stillschweigend wegfallen.
  const pool = new pg.Pool({ connectionString: BASIS, max: 1 });
  try {
    const offen = (
      await pool.query(
        `select c.relname from pg_class c
          where c.relnamespace = 'public'::regnamespace
            and c.relkind in ('r','p') and not c.relrowsecurity
          order by 1`,
      )
    ).rows.map((r) => r.relname);
    assert.deepEqual(
      offen,
      [],
      `Ohne RLS: ${offen.join(", ")}. Ergaenze in der Migration ein ` +
        `"alter table ... enable row level security" (Vorbild: 0075_rls_riegel.sql).`,
    );
  } finally {
    await pool.end();
  }
});
