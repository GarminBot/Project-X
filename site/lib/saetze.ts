/** „Dein Coach denkt voraus. Du trainierst." → zwei Saetze, je eine Zeile in einem grossen Titel. */
export const saetze = (titel: string): string[] => titel.split(/(?<=[.!?])\s+/).filter(Boolean);
