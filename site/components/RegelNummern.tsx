import { Fragment } from "react";

/**
 * Regelnummern als Aufzaehlung („R-01, R-51, R-02“), jede Nummer ohne
 * Umbruch — sonst trennt der Browser am Bindestrich („R-“ / „14“). Unter
 * jedem Artikel und auf /wissenschaft bei den Artikeln, die auf dem
 * Referenzdokument aufbauen.
 */
export default function RegelNummern({ regeln }: { regeln: string[] }) {
  return (
    <>
      {regeln.map((r, i) => (
        <Fragment key={r}>
          {i > 0 && ", "}
          <span className="whitespace-nowrap">{r}</span>
        </Fragment>
      ))}
    </>
  );
}
