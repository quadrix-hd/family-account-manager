/**
 * Share links: "<origin>/s/<share-id>-<token>#<key>".
 * The token authorises fetching the ciphertext (the server only stores its SHA-256); the key in the
 * URL fragment never reaches the server. v1 tokens were 24 chars, v2 tokens 43 chars (32 bytes base64url).
 */
export function parseShareSlug(slug: string): { id: number; token: string } | null {
  const m = /^(\d{1,12})-([A-Za-z0-9_-]{20,64})$/.exec(slug);
  return m ? { id: Number(m[1]), token: m[2] } : null;
}

export function shareLink(base: string, id: number, token: string, key: string): string {
  return `${base.replace(/\/+$/, "")}/s/${id}-${token}#${key}`;
}
