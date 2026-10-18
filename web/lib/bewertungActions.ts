"use server";

// Die eigene Bewertung im Profil (app/profil/page.tsx): nicht mehr einzeln
// zeigen oder ganz loeschen. Eine Zustimmung muss sich so leicht zuruecknehmen
// lassen, wie sie gegeben wurde (Art. 7 Abs. 3 DSGVO) — ein Tipp, kein Mail.
//
// Danach wird die Website nachgezogen; nach der Antwort an den Browser, damit
// der Tipp nicht auf GitHub wartet. Scheitert es, holt es der stuendliche Takt
// nach (app/api/cron/marketing/route.ts).

import { after } from "next/server";
import { revalidatePath } from "next/cache";
import { requireUser } from "./auth";
import { loescheBewertungInhalt, zieheZustimmungZurueck } from "./bewertungRepo";

function websiteNachziehen() {
  after(async () => {
    try {
      const { veroeffentlicheBewertungen } = await import("./bewertungWebsite");
      console.log(`[Bewertung] Website nach Änderung im Profil: ${await veroeffentlicheBewertungen()}`);
    } catch (err) {
      console.error("[Bewertung] Website nach Änderung im Profil nicht geschrieben — der Takt holt es nach:", err);
    }
  });
}

export async function bewertungNichtZeigenAction() {
  const user = await requireUser();
  if (await zieheZustimmungZurueck(user.sub)) websiteNachziehen();
  revalidatePath("/profil");
}

export async function bewertungLoeschenAction() {
  const user = await requireUser();
  if (await loescheBewertungInhalt(user.sub)) websiteNachziehen();
  revalidatePath("/profil");
}
