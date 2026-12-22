/** Normalisierte Volltextsuche (Groß-/Kleinschreibung & Umlaute egal). Läuft auf Server & Client. */
export function normalize(s: string): string {
  return s
    .toLowerCase()
    .replace(/ß/g, "ss")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

/** Alle Suchbegriffe müssen irgendwo im Heuhaufen vorkommen (AND-Suche). */
export function matches(haystack: (string | null | undefined)[], query: string): boolean {
  const terms = normalize(query).split(/\s+/).filter(Boolean);
  if (!terms.length) return true;
  const h = normalize(haystack.filter(Boolean).join(" \u0001 "));
  return terms.every((t) => h.includes(t));
}

/** Score für Ranking: Treffer am Anfang des Namens zuerst */
export function rank(name: string, query: string): number {
  const n = normalize(name);
  const q = normalize(query.trim());
  if (!q) return 0;
  if (n === q) return 0;
  if (n.startsWith(q)) return 1;
  if (n.includes(q)) return 2;
  return 3;
}
