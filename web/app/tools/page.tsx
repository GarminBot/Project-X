// /tools: Rechner fuer alle neun Sportarten, die Hauptsportart des Athleten
// vorausgewaehlt, die anderen ueber ein Menue erreichbar.
//
// Die Seite ist eine Server-Komponente, damit die Rechner mit den Werten des
// Athleten vorbelegt sind (Schwellenpuls, FTP, Gewicht, Hyrox-Division,
// Geschlecht), statt dass er sie abtippt. Gerechnet wird rein clientseitig
// (lib/werkzeuge.ts), kein Aufruf nach draussen.
//
// Welche Rechner eine Sportart bekommt, steht in WERKZEUGE_JE_SPORT — hier
// wird nur jede Kennung auf ihre Komponente abgebildet. Ein Waechter haelt
// fest, dass jede Kennung hier einen Fall hat und jede Sportart mindestens
// vier Rechner.

import { requireExistingUser } from "@/lib/auth";
import { getAthleteProfile, getLatestWeight } from "@/lib/repo";
import { SPORTS, sportLabel, type Sport } from "@/lib/framework";
import { GARMIN } from "@/lib/garminNennung";
import { leseGeschlecht } from "@/lib/geschlecht";
import { WERKZEUGE_JE_SPORT, type EnergieArt, type WerkzeugId } from "@/lib/werkzeuge";
import SportMenu from "@/components/tools/SportMenu";
import { PaceRechner, PrognoseRechner, ZonenRechner, type ZonenDisziplin } from "@/components/tools/Rechner";
import {
  AnstiegRechner,
  BrickRechner,
  FeldtestRechner,
  SegmentTrendRechner,
  SteigungsPaceRechner,
  WattZonenRechner,
  type FeldtestDisziplin,
} from "@/components/tools/RechnerAusdauer";
import { EinRmRechner, SessionRpeRechner, SprintRechner, WochenlastRechner } from "@/components/tools/RechnerLast";
import { HyroxGewichteRechner, HyroxSplitsRechner } from "@/components/tools/RechnerHyrox";
import { EnergieRechner, FluessigkeitRechner } from "@/components/tools/RechnerKoerper";
import { ladeSicht } from "@/lib/sichtgrenze";

export const metadata = { title: "Tools" };

/** Dieselbe Herkunfts-Regel wie unter Analyse: steht der Wert unveraendert in __garmin, kam er von der Uhr. */
function herkunft(wert: number | null, garmin: number | undefined): string | null {
  if (wert == null) return null;
  return garmin === wert ? "von Garmin" : "selbst eingetragen";
}

/** Welche Disziplinen die Sportart im Feldtest und in den Zonen braucht. */
function feldtestDisziplinen(sport: Sport): FeldtestDisziplin[] {
  if (sport === "triathlon") return ["lauf", "rad", "css"];
  if (sport === "radsport" || sport === "mtb") return ["rad"];
  return ["lauf"];
}

function energieArten(sport: Sport): EnergieArt[] {
  switch (sport) {
    case "laufsport":
      return ["laufen", "kraft"];
    case "radsport":
    case "mtb":
      return ["rad", "kraft"];
    case "triathlon":
      return ["laufen", "rad", "schwimmen", "kraft"];
    case "hyrox":
      return ["zirkel", "laufen", "kraft"];
    case "fitness":
      return ["kraft", "zirkel", "laufen", "rad"];
    case "fussball":
      return ["fussball", "laufen", "kraft"];
    case "mx":
      return ["mx", "rad", "kraft"];
    case "ski":
      return ["ski", "laufen", "kraft"];
  }
}

export default async function ToolsPage() {
  const user = await requireExistingUser();
  // Das Gewicht wie ueberall in der App bis zur Sichtgrenze (lib/sichtgrenze.ts).
  const sicht = await ladeSicht(user.sub);
  const [profile, gewicht] = await Promise.all([getAthleteProfile(user.sub), getLatestWeight(user.sub, { bis: sicht.bis })]);
  const ps = profile.performanceSettings;
  const lthrRun = ps?.lthrRun ?? null;
  const lthrRide = ps?.lthrRide ?? null;
  const ftp = ps?.ftpWatts ?? null;
  const geschlecht = leseGeschlecht(profile.sex);
  const gewichtKg = gewicht?.weightKg ?? null;
  const gewichtQuelle = gewicht?.quelle ?? null;

  const zonenLauf: ZonenDisziplin = { label: "Laufen", lthr: lthrRun, herkunft: herkunft(lthrRun, ps?.__garmin?.lthrRun) };
  const zonenRad: ZonenDisziplin = { label: "Rad", lthr: lthrRide, herkunft: herkunft(lthrRide, ps?.__garmin?.lthrRide) };
  const ftpHerkunft = herkunft(ftp, ps?.__garmin?.ftpWatts);
  const ftpQuelle = ftp != null && ps?.__garmin?.ftpWatts === ftp ? GARMIN : null;

  function rechner(sport: Sport, id: WerkzeugId) {
    const radSport = sport === "radsport" || sport === "mtb" || sport === "mx";
    switch (id) {
      case "pace":
        return <PaceRechner key={id} />;
      case "hfZonen":
        // Langlauf rechnet mit dem Lauf-Schwellenpuls, heisst aber Langlauf — wie
        // der Feldtest daneben (vorher stand dort "Laufen").
        return <ZonenRechner key={id} disziplinen={sport === "triathlon" ? [zonenLauf, zonenRad] : radSport ? [zonenRad] : sport === "ski" ? [{ ...zonenLauf, label: "Langlauf" }] : [zonenLauf]} />;
      case "prognose":
        return <PrognoseRechner key={id} />;
      case "feldtest":
        return <FeldtestRechner key={id} disziplinen={feldtestDisziplinen(sport)} laufLabel={sport === "ski" ? "Langlauf" : "Laufen"} />;
      case "steigung":
        return <SteigungsPaceRechner key={id} sport={sport} />;
      case "wattZonen":
        return <WattZonenRechner key={id} ftpStart={ftp} herkunft={ftpHerkunft} />;
      case "anstieg":
        return <AnstiegRechner key={id} ftpStart={ftp} ftpQuelle={ftpQuelle} gewichtStart={gewichtKg} gewichtQuelle={gewichtQuelle} untergrund={sport === "mtb" ? "mtb" : "strasse"} />;
      case "segment":
        return <SegmentTrendRechner key={id} />;
      case "brick":
        return <BrickRechner key={id} />;
      case "sessionRpe":
        return <SessionRpeRechner key={id} motos={sport === "mx"} rennen={sport === "mx"} titel={sport === "mx" ? "Moto-Last des Tages" : undefined} />;
      case "wochenlast":
        return <WochenlastRechner key={id} />;
      case "einRm":
        return <EinRmRechner key={id} />;
      case "sprints":
        return <SprintRechner key={id} />;
      case "hyroxSplits":
        return <HyroxSplitsRechner key={id} />;
      case "hyroxGewichte":
        return <HyroxGewichteRechner key={id} geschlecht={geschlecht === "m" || geschlecht === "w" ? geschlecht : null} divisionStart={ps?.hyroxDivision ?? null} />;
      case "fluessigkeit":
        return <FluessigkeitRechner key={id} gewichtStart={gewichtKg} gewichtQuelle={gewichtQuelle} hitze={sport === "mx"} />;
      case "energie":
        return <EnergieRechner key={id} gewichtStart={gewichtKg} gewichtQuelle={gewichtQuelle} arten={energieArten(sport)} />;
      default: {
        const unbehandelt: never = id;
        return unbehandelt;
      }
    }
  }

  const sportarten = SPORTS.map((s) => ({
    id: s.id,
    label: s.label,
    anzahl: WERKZEUGE_JE_SPORT[s.id].length,
    eigene: s.id === profile.sport,
    inhalt: WERKZEUGE_JE_SPORT[s.id].map((id) => rechner(s.id, id)),
  }));
  const eigene = WERKZEUGE_JE_SPORT[profile.sport]?.length ?? 0;

  return (
    <div className="mx-auto w-full max-w-[64rem] space-y-9">
      <header className="rise rise-1 space-y-3">
        <p className="text-[12.5px] text-muted">Tools · {sportLabel(profile.sport)}</p>
        <h1 className="max-w-[28ch] font-[family-name:var(--font-display)] text-[32px] font-extrabold leading-[1.04] tracking-[-0.03em] text-ink sm:max-w-[36ch] sm:text-[40px]">
          <span className="text-brand underline decoration-dotted decoration-[color:var(--brand-line)] underline-offset-[6px]">
            {eigene} Rechner
          </span>
          <span className="text-muted"> für {sportLabel(profile.sport)} — vorbelegt mit deinen Werten. Die anderen Sportarten stehen daneben.</span>
        </h1>
      </header>

      <div className="rise rise-2">
        <SportMenu sportarten={sportarten} standard={profile.sport} />
      </div>
    </div>
  );
}
