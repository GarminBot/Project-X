// Titel und Beschreibung einer geplanten Einheit mit echten Umlauten (25.12.2026).
//
// DER ANLASS: 91 von 685 Einheiten seit dem 01.10.2026 trugen ausgeschriebene Umlaute («Huefte»,
// «gleichmaessig», «Bloecke»). Die Prompts im Code stehen in dieser Umschreibung, und das Modell
// ahmt sie manchmal nach. Der Athlet las das so auf /plan, auf der Uhr und im Kalender.
//
// EINE FESTE LISTE GANZER WOERTER, KEINE REGEL «ae wird ä»: «Fueling», «Trittfrequenz», «Dauerlauf»,
// «neue», «aerob» und «Quelle» sind richtig geschrieben, und «Moeriken» ist ein Ort. Was nicht in der
// Liste steht, bleibt, wie es ist: ein stehen gebliebenes «ue» stoert, ein falsches Wort ist falsch.
//
// EIN WORT DAZU: richtig geschrieben und klein in die passende Zeile, die Umschreibung rechnet der
// Code daraus. Nur Woerter, deren Umschreibung nichts anderes heissen kann, keine Orte und keine Namen.
//
// Angewendet beim SCHREIBEN, an einer Stelle fuer alle Wege in den Plan (lib/repo.ts planTexteIntern).
// Gespeicherte Zeilen behalten ihren Text bis zur naechsten Planung. Wer einen Text mit einem
// gespeicherten vergleicht, faltet deshalb beide Seiten (lib/falte.ts). Der Geburtstagsgruss hat seine
// eigene, engere Reparatur (lib/geburtstag.ts repariereUmschrift).
//
// Ohne Abhaengigkeiten und ohne Datenbank.

/** Woerter mit den Endungen -e, -en, -er, -es, -em: die Grundform genuegt. */
const GEBEUGT = `
  gleichmässig regelmässig unregelmässig mässig übermässig zügig zügiger kräftig kräftiger flüssig hügelig schräg
  länger längst kürzer kürzest höher höchst grösser grösst stärker stärkst schwächer schwächst härter härtest
  wärmer kälter kühl kühler dünn zäh müd näher nächst früh früher frühest spät später spätest häufig häufiger häufigst
  vollständig zusätzlich täglich stündlich stündig minütig wöchentlich ganztägig zurückhaltend zurückliegend
  möglich unmöglich nötig unnötig übrig üblich ähnlich tatsächlich ursprünglich natürlich grundsätzlich gewöhnlich
  ungewöhnlich ungefähr auffällig unauffällig verfügbar abhängig unabhängig zulässig vernünftig persönlich gemütlich
  mühelos spürbar fühlbar verträglich präventiv präzis primär sekundär regulär muskulär neuromuskulär kardiovaskulär
  körperlich hüftbreit rumänisch nüchtern gegenläufig hängend stützend zusammenhängend überschaubar überwiegend fünft zwölft
  gekürzt verkürzt verlängert erhöht geführt ausgeführt durchgeführt gefühlt gefüllt gestützt abgestützt aufgestützt
  unterstützt gedämpft gelöst gewählt ausgewählt geprüft geübt ergänzt geändert verändert unverändert verzögert
  ermüdet vorermüdet übermüdet erschöpft überlastet überdehnt überstreckt übersäuert überzogen überschritten
  geschwächt gestärkt verstärkt gekräftigt aufgewärmt eingewärmt vorgewärmt abgekühlt zurückgelegt zurückgenommen
  gefährlich ungefährlich verdünnt unverdünnt
`;

/** Alle anderen Woerter, jede Form einzeln. */
const WOERTER = `
  für fürs dafür hierfür wofür über darüber hierüber worüber gegenüber vorüber überall überhaupt übrigens
  zurück während währenddessen zunächst demnächst frühestens spätestens höchstens möglichst allmählich plötzlich völlig
  vorwärts rückwärts seitwärts aufwärts abwärts auswärts einwärts fünf fünfmal fünfzehn fünfzig zwölf zwölfmal

  können könnt könnte könnten könntest müssen müsst müsste müssten müsstest dürfen dürft dürfte möchte möchtest
  würde würden würdest wäre wären hätte hätten hättest lässt
  fällt fällst ausfällt entfällt wegfällt leichtfällt schwerfällt läuft läufst fährt fährst hält hältst aushältst
  durchhält durchhältst enthält behält behältst trägt trägst beträgt verträgt verträgst fängt fängst anfängst
  schläft schläfst wächst schlägt hängen hänge hängt hängst aushängen durchhängen durchhängt durchhängst
  drücken drücke drückt drückst wegdrücken wegdrückst hochdrücken abdrücken durchdrücken
  führen führe führt führst ausführen ausführst durchführen durchführst weiterführen zurückführen heranführen
  fühlen fühle fühlt fühlst anfühlen anfühlt wohlfühlen wohlfühlst spüren spüre spürt spürst
  hören höre hört hörst aufhören aufhörst zuhören gehören gehört stören stört genügen genügt
  kürzen kürze kürzt kürzst verkürzen verkürze verlängern verlängere verlängerst erhöhen erhöhe erhöhst
  lösen löse löst auflösen ablösen stützen stütze stützt abstützen unterstützen schützen schütze schützt
  füllen fülle füllt füllst auffüllen auffüllst nachfüllen zählen zähle zählt zählst mitzählen
  wählen wähle wählt wählst auswählen prüfen prüfe prüft prüfst überprüfen überprüfe üben übe übst übt einüben
  öffnen öffne öffnet öffnest berühren berühre berührt berührst ändern ändere ändert änderst verändern veränderst
  ergänzen ergänze stärken stärkt verstärken kräftigen schwächen schwäche ermüden ermüde erschöpfen dämpfen
  ausschütteln abschütteln verschärfen verschärfe verschärfst verzögern gewöhnen eingewöhnen trödeln erzählen kämpfen
  aufwärmen aufwärmens aufwärmst einwärmen einwärmens anwärmen abwärmen vorwärmen wärmen abkühlen abkühlens kühlen
  überziehen überlasten überspringen überqueren überholen übernehmen überschreiten überstrecken überdehnen übersäuern
  übertreiben übertragen überwinden überfordern übergehen gönnen gönn gönne gönnt gönnst
  zurücklegen zurückkehren zurückgehen zurückkommen zurücknehmen zurückziehen zurückrollen zurücklaufen zurückfahren
  zurücktraben zurücksetzen zurückhalten zurückschalten

  blöcke blöcken kadenzblöcke kadenzblöcken schwellenblöcke schwellenblöcken tempoblöcke tempoblöcken
  intervallblöcke intervallblöcken belastungsblöcke belastungsblöcken sprintblöcke sprintblöcken arbeitsblöcke
  arbeitsblöcken trainingsblöcke trainingsblöcken kraftblöcke gehblöcke gehblöcken laufblöcke laufblöcken blocklänge
  blocklängen
  läufe läufen läufer läufern läuferin läuferinnen dauerläufe dauerläufen tempodauerläufe tempodauerläufen tempoläufe
  tempoläufen steigerungsläufe steigerungsläufen steigerungsgänge steigerungsgängen intervallläufe hügelläufe
  hügelläufen bergläufe bergläufen geländeläufe grundlagenläufe treppenläufe langläufe durchgänge durchgängen gänge
  gängen übergang übergänge übergängen
  hügel hügels hügeln hügelsprint hügelsprints hügelwiederholungen hügelintervalle hügelintervallen hügellauf hügelrunde
  hügelstrecke hügeltraining hügelprofil gelände geländes geländelauf geländeprofil geländewechsel geländeeinlagen gefälle
  gefälles steilstück flachstück
  höhe höhen höhenmeter höhenmetern höhenprofil höhenunterschied sprunghöhe kastenhöhe übungshöhe sattelhöhe
  länge längen bahnlänge bahnlängen schrittlänge pausenlänge stück stücke stücken teilstück teilstücke hälfte hälften
  umfänge umfängen abstände abständen grösse grössen lücke lücken nähe oberfläche untergründe untergründen
  schläge schlägen pulsschläge herzschläge beinschläge züge zügen klimmzüge klimmzügen atemzüge atemzügen armzüge
  kraulzüge gefühl gefühls laufgefühl tempogefühl körpergefühl tretgefühl pulsgefühl wassergefühl gasgefühl
  anstrengungsgefühl gespräch gesprächstempo gesprächston gesprächssatz
  verschärfung verschärfungen tempoverschärfung tempoverschärfungen schlüsseleinheit schlüsseleinheiten schlüsselreiz

  sätze sätzen hauptsätze beinsätze arbeitssätze arbeitssätzen kraftsätze aufwärmsätze aufwärmsätzen
  aufwärmphase aufwärmrunde aufwärmteil aufwärmsatz aufwärmblock aufwärmübungen aufwärmprogramm einwärmphase
  übung übungen übungs übungsteil übungsauswahl übungswechsel grundübung grundübungen beinübung beinübungen rumpfübung
  rumpfübungen kraftübung kraftübungen kräftigungsübungen dehnübung dehnübungen halteübung halteübungen zugübung
  zugübungen druckübung druckübungen zusatzübungen laufübungen sprungübungen technikübung technikübungen atemübung
  atemübungen hüftübung hüftübungen rückenübungen schulterübungen lastübungen koordinationsübung koordinationsübungen
  balanceübungen gleichgewichtsübungen mobilisationsübungen aktivierungsübungen ergänzungsübungen mobilitätsübung
  mobilitätsübungen stabilitätsübung stabilitätsübungen stabilisationsübung stabilisationsübungen stabiübungen
  liegestütz liegestütze liegestützen unterarmstütz unterarmstützen seitstütz seitstütze seitstützen handstütz
  frontstütz stützposition bankdrücken schulterdrücken brustdrücken beindrücken trizepsdrücken überkopf überkopfdrücken
  schrägbank türrahmen einschübe einschüben
  sprünge sprüngen absprünge absprüngen niedersprünge niedersprüngen strecksprünge strecksprüngen hocksprünge
  hocksprüngen kastensprünge kastensprüngen einbeinsprünge wechselsprünge hürdensprünge seilsprünge tiefsprünge
  schwünge schwüngen beinschwünge armschwünge überzüge hürde hürden gerät geräte geräten rudergerät stösse stössen
  vierfüsslerstand bärengang brücke brücken schulterbrücke gesässbrücke gesässbrücken hüftstoss

  körper körpers körpergewicht körperspannung körperhaltung körperposition körpermitte körperschwerpunkt körperseite
  körperlinie körpertemperatur oberkörper oberkörpers oberkörperkraft oberkörperanteil oberkörpertraining unterkörper
  unterkörpers ganzkörper ganzkörperkraft ganzkörpertraining ganzkörperkrafttraining ganzkörpereinheit
  ganzkörperübungen ganzkörperspannung
  rücken rückens rückenlage rückenstrecker rückenmuskulatur rückenmobilisation rückenmobilität rückenwind rückseite
  rückseiten beinrückseite oberschenkelrückseite oberschenkelrückseiten rückwärtslaufen rückwärtsgehen
  hüft hüfte hüften hüftbeuger hüftbeugern hüftbeugers hüftöffner hüftöffnern hüftöffnung hüftstrecker
  hüftstreckung hüftheben hüftkreisen hüftmobilisation hüftmobilität hüftstabilität hüftstabi hüftstabilisation
  hüftmuskulatur hüftgelenk hüftgelenke hüfthöhe hüftabduktion hüftabduktoren hüftrotation brustöffner
  schultergürtel schultergürtels schulterblätter schulterblättern schultermobilität schulterstabilität schulterhöhe
  wirbelsäule brustwirbelsäule lendenwirbelsäule halswirbelsäule gesäss gesässmuskel gesässmuskeln gesässmuskulatur
  füsse füssen hände händen handfläche handflächen knöchel knöcheln

  mobilität mobilitäts mobilitätsteil mobilitätseinheit mobilitätsprogramm mobilitätsroutine mobilitätsblock
  mobilitätstraining mobilitätsarbeit kniemobilität wadenmobilität sprunggelenksmobilität sprunggelenkmobilität
  fussmobilität stabilität stabilitäts stabilitätseinheit stabilitätsteil stabilitätsprogramm stabilitätsblock
  stabilitätstraining stabilitätsarbeit rumpfstabilität kniestabilität beinachsenstabilität sprunggelenksstabilität
  qualität qualitäts qualitätsreiz qualitätsreize qualitätseinheit qualitätseinheiten qualitätsanteil bewegungsqualität
  laufqualität intensität intensitäten intensitäts intensitätsreiz intensitätsreize intensitätsbereich
  intensitätswechsel aktivität aktivitäten kapazität elastizität flexibilität ökonomie laufökonomie
  prävention präventions präventionsteil präventionsblock präventionsprogramm präventionsübungen verletzungsprävention
  kräftigung kräftigungs kräftigungsteil stärkung dehnfähigkeit widerstandsfähigkeit leistungsfähigkeit
  ermüdung ermüdungs ermüdungsresistenz erschöpfung müdigkeit erhöhung kürzung verlängerung verzögerung änderung
  änderungen veränderung ergänzung unterstützung dämpfung berührung abkühlung ausführung bewegungsausführung
  überlastung überlastungen überlastungs überlastungsproblem überlastungsprobleme überlastungsproblemen
  überlastungsbeschwerden überlastungssignale überlastungsverletzung überlastungsverletzungen übersäuerung
  verhältnis verträglichkeit härte stärke kälte wärme flüssigkeit flüssigkeits getränk getränke frühstück brühe gemüsebrühe krämpfe krämpfen
  ernährung nüchternlauf nüchterneinheit wettkämpfe wettkämpfen
`;

const inWorten = (liste: string): string[] => liste.trim().split(/\s+/);
/** So schreibt es das Modell, wenn es die Prompts nachahmt. */
const umschrieben = (wort: string): string => wort.replace(/ä/g, "ae").replace(/ö/g, "oe").replace(/ü/g, "ue");

/** Umschreibung → richtiges Wort, beide klein: «gleichmaessiger» → «gleichmässiger». */
export const UMLAUT_WOERTER: ReadonlyMap<string, string> = new Map(
  [...inWorten(GEBEUGT).flatMap((w) => ["", "e", "en", "er", "es", "em"].map((endung) => w + endung)), ...inWorten(WOERTER)].map((w) => [umschrieben(w), w]),
);

/**
 * Der Text mit echten Umlauten in den Woertern der Liste, sonst Zeichen fuer Zeichen gleich. Gross und
 * klein bleibt: «Huefte» → «Hüfte», «HUEFTE» → «HÜFTE». Ein zusammengesetztes Wort mit Bindestrich
 * zaehlt als zwei («GA1-Bloecke»). Ein zweiter Durchgang aendert nichts mehr.
 */
export function mitUmlauten(text: string): string {
  return text.replace(/\p{L}+/gu, (wort) => {
    const richtig = UMLAUT_WOERTER.get(wort.toLowerCase());
    if (!richtig) return wort;
    let aus = "";
    let i = 0;
    for (const b of richtig) {
      aus += wort[i] === wort[i].toLowerCase() ? b : b.toUpperCase();
      i += umschrieben(b).length;
    }
    return aus;
  });
}
