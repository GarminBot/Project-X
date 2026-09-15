---
titel: Die Wissenschaft dahinter
untertitel: Ein Referenzdokument, {{regeln}} nummerierte Regeln, und eine klare Grenze zwischen dem, was gerechnet wird, und dem, was das Modell formuliert.
beschreibung: Das sportwissenschaftliche Referenzdokument hinter Sniixx — was in Code gerechnet wird (Trainingslast, Überlastung, der Tag), was das Sprachmodell darf und was nicht.
---

## Das Dokument

Hinter Sniixx liegt ein sportwissenschaftliches Referenzdokument in achtzehn Abschnitten: Periodisierung im 3:1-Modell, ein gemeinsames Zonenmodell, Messbarkeit je Level, Sport-Mischungen, adaptive Steuerung, Energieverfügbarkeit, Tapering, Kraft als fester Wochenbestandteil, Datenquellen, Jahresplanung, Wiedereinstieg nach einer Pause, Overreaching und Übertraining, Verpflegung im Wettkampf, Ernährung rund ums Training, Trainingslager, und wie aus einer Einheit eine Datei für die Uhr wird. Am Anfang steht ein Register: {{regeln}} Regeln, jede mit Auslöser, Aktion und Verweis auf den Abschnitt, aus dem sie kommt.

Es ist kein Werbetext und keine Fussnote. Es ist die Vorlage, nach der der Code gebaut ist — und der Text, den das Sprachmodell beim Planen bekommt. Wo die Studienlage dünn ist, steht das im Dokument, statt dass eine Zahl sicher klingt.

## Was gerechnet wird

- **Trainingslast:** Fitness, Ermüdung und Form nach dem Modell von Banister, Load Ratio über sieben gegen 28 Tage, Monotonie und Strain nach Foster. Aus deinen Aktivitäten, mit deinem Schwellenpuls je Sportart.
- **Überlastung:** HRV unter deiner Norm und Ruhepuls darüber, je zwei Tage in Folge; Schlaf; dein Empfinden über drei Einheiten; die Form über fünf Tage. Zwei von drei Kriterien lösen aus. Die Norm ist dein eigener Durchschnitt der letzten 60 Tage, kein Tabellenwert.
- **Der Tag:** Vor jeder Empfehlung prüft eine Matrix je Einheitstyp, ob sie heute vertretbar ist — eine lockere Einheit wird fast nie angefasst, eine harte bei zwei schlechten HRV-Tagen zurückgestuft, im Taper zählt die Form.
- **Ausführung:** Nach einer Einheit Intensität, Gleichmässigkeit, aerobe Ökonomie und Drift — ob ein Longrun ein Longrun war oder heimlich ein Tempolauf.
- **Zyklen:** Testwochen und Entlastungswochen je Level, Tapering vor A- und B-Wettkämpfen, Trainingslager mit Abklingwoche.
- **Ernährung:** Grundumsatz nach Mifflin-St-Jeor, Trainingskosten nach MET, Verpflegung auf der Strecke nach Zeit und Streckenprofil.
- **Krankheit:** Symptome unterhalb des Halses oder Fieber heisst Ruhe bis 48 Stunden symptomfrei; darüber lockeres Training.

Jede dieser Rechnungen hat einen Test, der scheitert, sobald jemand daneben eine zweite baut. Und jede Zahl auf der Analyseseite trägt ein „i", das die Rechnung und ihre Quelle im Code nennt.

## Was das Modell darf

Formulieren. Den Wortlaut der Morgennachricht, die Antwort im Chat, die Beschreibung einer Einheit. Im Gespräch abwägen: ob eine Bitte des Athleten zum Plan passt, was eine Rückfrage wert ist. Beim Planen die Struktur füllen, die das Dokument vorgibt, mit deinen Daten als Grundlage — die Zonen, das Kontingent harter Einheiten, die fixen Termine bekommt es fertig.

## Was es nicht darf

Regeln erfinden, Zahlen rechnen, Diagnosen stellen. Es bekommt die Trainingslast als Zahl, nicht als Aufgabe; das Überlastungsurteil als Ergebnis, nicht als Frage. Es darf von einem Urteil abweichen, muss das aber begründen — und für harte Einheiten gilt immer die strengere der beiden Einschätzungen. Das ist der Unterschied zu einem Chatbot, dem man Trainingsdaten vorlegt: Bei dem hängt jede Antwort davon ab, woran er sich gerade erinnert.

## Athletinnen

Eine eigene Ergänzung mit {{regeln_athletinnen}} Regeln: Zyklusgrundlagen, Datenerfassung nur mit Einwilligung, wie die Erholungswerte in der zweiten Zyklushälfte zu lesen sind, Energieverfügbarkeit und Eisen, hormonelle Verhütung, Perimenopause. Und ein Abschnitt darüber, was das Dokument bewusst nicht tut: Trainingsplanung nach Zyklusphase, weil die Evidenz dafür nicht reicht.

## Wo es steht

Das Dokument liegt in der App unter [Trainingswissenschaft]({{app_url}}/framework), lesbar für jeden, der ein Konto hat. Der Coach kann daraus zitieren, wenn du ihn nach einer Regel fragst.
