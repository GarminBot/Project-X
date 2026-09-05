// HTTP-Sicherheitsheader fuer JEDE Antwort — eingebunden in next.config.ts.
//
// Gemessen am 05.09.2026 gegen die Produktion (GET /login): kein einziger
// dieser Header war gesetzt, dafuer "X-Powered-By: Next.js". Vercel setzt HSTS
// NICHT von sich aus — die Annahme, der Host mache das, war falsch.
//
// Was hier steht und warum:
//
//   Strict-Transport-Security — der Browser spricht die Adresse nach dem
//     ersten Besuch nur noch ueber HTTPS an, ein Downgrade-Versuch faellt weg.
//     Zwei Jahre, mit Unterdomaenen. OHNE preload: das ist eine Verpflichtung
//     in einer Browser-Liste, die man nur mit eigener Domain und nur einmal
//     eingeht. includeSubDomains ist auf *.vercel.app folgenlos (dort gibt es
//     keine Unterdomaenen) — mit EIGENER Domain wird es eine Zwei-Jahres-
//     Bindung fuer JEDE Unterdomaene: eine spaeter angelegte ohne gueltiges
//     TLS ist fuer jeden Browser, der die App einmal gesehen hat, unerreichbar.
//     Vor dem Domain-Umzug entscheiden (DEPLOYMENT.md, Abschnitt 13a).
//
//   X-Frame-Options — die App laesst sich nicht in einen fremden Rahmen laden
//     (Clickjacking: eine fremde Seite legt unsere unsichtbar ueber ihre
//     Knoepfe). Es gibt keinen eigenen iframe, DENY ist also folgenlos.
//
//   Content-Security-Policy: frame-ancestors — dasselbe als CSP-Direktive;
//     neuere Browser lesen diese zuerst. Ein VOLLSTAENDIGES CSP steht hier
//     bewusst nicht: das Theme-Script in app/layout.tsx ist inline, und
//     Tailwind wie Recharts brauchen Inline-Styles — ein zu strenges CSP
//     schaltet die Seite ab, ein zu lockeres nuetzt nichts. Das ist ein
//     eigener Schritt mit Nonces, nicht ein Nebensatz hier.
//
//   X-Content-Type-Options — der Browser raet keinen Inhaltstyp; eine
//     hochgeladene Datei kann nicht als Script durchgehen.
//
//   Referrer-Policy — bei einem Sprung auf eine fremde Seite geht nur die
//     Herkunft mit, nie der Pfad samt Query. Wiegt hier mehr als anderswo:
//     das Apple-Health-Token und das Cron-Geheimnis stehen in URLs.
//
//   Permissions-Policy — nur das Mikrofon ist freigegeben, und nur fuer die
//     eigene Herkunft (Sprachaufnahme in components/SprachAufnahme.tsx ueber
//     getUserMedia). Kamera, Standort, Zahlung: nichts davon wird genutzt,
//     also aus. Der Datei-Dialog fuer das Essensfoto (<input type=file>)
//     braucht KEINE Kamera-Freigabe — wer die Kamera je ueber getUserMedia
//     anbindet, muss diese Zeile anpassen, und tests/sicherheitsHeader.test.mjs
//     sagt es ihm.
//
// Importfrei, damit der Test die Liste direkt prueft, ohne Next zu laden.
export const SICHERHEITS_HEADER: { key: string; value: string }[] = [
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(self), geolocation=(), payment=()" },
];
