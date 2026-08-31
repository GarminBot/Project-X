"use client";

import { Fragment } from "react";
import { leseFormat } from "@/lib/textFormat";

/**
 * Zeigt Coach-Text mit seiner Auszeichnung an.
 *
 * Der Coach schreibt in jedem Kanal dieselbe Schreibweise (**fett**,
 * __kursiv__, ~~unterstrichen~~ — siehe lib/textFormat.ts). Telegram und
 * WhatsApp uebersetzen sie am Transport, die Weboberflaeche hier.
 *
 * BEWUSST OHNE dangerouslySetInnerHTML: der Text kommt aus einem Sprachmodell
 * und kann alles enthalten. Hier entstehen ausschliesslich React-Textknoten
 * und drei feste Elemente — es gibt keinen Weg, ueber diesen Pfad Markup in
 * die Seite zu bringen.
 *
 * Die umgebende Blase behaelt `whitespace-pre-wrap`; Zeilenumbrueche bleiben
 * dadurch erhalten, weil sie als gewoehnlicher Text durchgereicht werden.
 */
export default function FormatierterText({ text }: { text: string }) {
  const teile = leseFormat(text);
  return (
    <>
      {teile.map((a, i) => {
        let knoten: React.ReactNode = a.text;
        if (a.unterstrichen) knoten = <u>{knoten}</u>;
        if (a.kursiv) knoten = <em>{knoten}</em>;
        if (a.fett) knoten = <strong className="font-semibold">{knoten}</strong>;
        return <Fragment key={i}>{knoten}</Fragment>;
      })}
    </>
  );
}
