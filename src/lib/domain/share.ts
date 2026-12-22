/** Freigabe-Slug: "<zeilen-id>-<token>" */
export function parseShareSlug(slug: string): { id: number; token: string } | null {
  const m = /^(\d{1,12})-([A-Za-z0-9_-]{20,40})$/.exec(slug);
  return m ? { id: Number(m[1]), token: m[2] } : null;
}
