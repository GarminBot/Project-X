"use client";

// Springt zu der Anbieter-Karte, die der Coach gemeint hat (?fokus=garmin).
//
// Ein normaler #-Anker reicht dafür nicht: der Wert kommt als Suchparameter
// aus dem Chat, nicht als Fragment, und der Browser scrollt bei einem
// Suchparameter nicht von selbst. Deshalb ein kurzer Sprung nach dem ersten
// Rendern.
//
// Die Karte selbst wird serverseitig hervorgehoben (Rahmen), das Scrollen ist
// nur die Zugabe — bleibt es aus, ist die richtige Karte trotzdem markiert.

import { useEffect } from "react";

export default function ScrollZuAnbieter({ id }: { id: string }) {
  useEffect(() => {
    const el = document.getElementById(id);
    if (!el) return;
    // "smooth" ist hier richtig, anders als beim Chat-Autoscroll: der Athlet
    // kommt von aussen auf diese Seite und soll sehen, WOHIN gesprungen wird —
    // sonst wirkt die Seite, als wäre sie schon immer dort gewesen.
    el.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [id]);
  return null;
}
