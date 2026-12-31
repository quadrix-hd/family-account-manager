# 04 – Reverse proxy & HTTPS

The app speaks plain HTTP on port 3000 and expects a reverse proxy in front that provides HTTPS.

```
Browser ──HTTPS──▶ reverse proxy ──HTTP──▶ 127.0.0.1:3000 (fam container)
```

## Ground rules

1. **HTTPS only.** The vault uses the Web Crypto API, which browsers only offer in a secure context (HTTPS or `localhost`). Sessions and share links must not travel unencrypted either.
2. **Do not expose port 3000 directly.** Keep `FAM_BIND=127.0.0.1` when the proxy runs on the same host. If it runs elsewhere, bind to the LAN IP and allow only the proxy in the firewall (note: Docker bypasses `ufw` for published ports). A directly reachable port bypasses an SSO in front, and clients could fake their IP in `X-Forwarded-For`, defeating the per-IP login lockout.
3. **Set `FAM_TRUST_PROXY_HOPS`** to the number of proxies in front ([02](02-configuration.md#fam_trust_proxy_hops)).
4. **Set the public URL** in *Settings → General* (e.g. `https://accounts.example.com`), so share links contain the public address and cross-origin checks accept it.
5. **Upload size:** allow request bodies of at least **8 MB** (images up to 5 MB, imports, backup restore – larger backups need more).

The app sets its own security headers (CSP, HSTS over HTTPS, `X-Frame-Options`, …). Don't add a conflicting `Content-Security-Policy` in the proxy.

## Paths for SSO / auth in front

An SSO layer in front (Authentik, Pangolin auth, Authelia, Cloudflare Access) is a good second line of defense – but share link recipients have no account.
These paths must be reachable **without** SSO for share links to work:

| Path | Why |
|---|---|
| `/s/*` | Public share page |
| `/api/public/*` | Share link status and opening |
| `/assets/*` | JavaScript, CSS and fonts of the web UI |
| `/favicon.svg`, `/theme-init.js` | Icon and theme bootstrap |
| `/api/config` | App name and language for the share page |

Everything else (`/`, `/api/*`, `/login`, `/setup`) can stay behind SSO. If you don't use share links, protect everything.

## Caddy

```caddyfile
accounts.example.com {
    request_body {
        max_size 16MB
    }
    reverse_proxy 127.0.0.1:3000
}
```

Optional: the app only from the home network/VPN, share links for everyone:

```caddyfile
accounts.example.com {
    @outside {
        not remote_ip 192.168.0.0/16 10.0.0.0/8 100.64.0.0/10
        not path /s/* /api/public/* /assets/* /favicon.svg /theme-init.js /api/config
    }
    respond @outside 403
    reverse_proxy 127.0.0.1:3000
}
```

## Nginx Proxy Manager / nginx

NPM: *Proxy host* → scheme `http`, forward host/IP of the Docker host, port `3000`. *SSL*: request a certificate, enable *Force SSL* and *HTTP/2*.
Under *Advanced* add:

```nginx
client_max_body_size 16m;
```

Plain nginx:

```nginx
server {
    listen 443 ssl;
    http2 on;
    server_name accounts.example.com;
    # ssl_certificate … ;

    client_max_body_size 16m;

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    }
}
```

If the browser sends an `Origin` header, the app compares it with the `Host` header (or the public URL) – keep `proxy_set_header Host $host;`.

## Traefik

Attach the container to Traefik's network and add labels in `docker-compose.override.yml`:

```yaml
services:
  fam:
    networks: [default, traefik]
    labels:
      - traefik.enable=true
      - traefik.http.routers.fam.rule=Host(`accounts.example.com`)
      - traefik.http.routers.fam.entrypoints=websecure
      - traefik.http.routers.fam.tls.certresolver=letsencrypt
      - traefik.http.services.fam.loadbalancer.server.port=3000
networks:
  traefik:
    external: true
```

In that case you can remove the published port by setting `FAM_BIND=127.0.0.1` (default) – Traefik connects over the Docker network.

## Pangolin

Create a resource `accounts.example.com` with the target `http://<docker-host>:3000` (via your Newt site).
Pangolin sets `X-Forwarded-Proto: https`, so the session cookie is automatically `Secure` (`FAM_COOKIE_SECURE=auto`). `FAM_TRUST_PROXY_HOPS=1`.

If Pangolin authentication is enabled for the resource, add **rules (bypass / allow without auth)** for the paths listed above:
`/s/*`, `/api/public/*`, `/assets/*`, `/favicon.svg`, `/theme-init.js`, `/api/config`.

When the app runs on a different host than Newt, bind it to the LAN IP (`FAM_BIND=192.168.x.y`) and allow only the Newt host to reach port 3000 in your firewall.

## Troubleshooting

| Symptom | Cause / solution |
|---|---|
| `403` with code `csrf` on every action | The proxy rewrites `Host` or the `Origin` doesn't match – forward the original `Host` header or set the public URL in the settings |
| Login works, but you are logged out immediately | `FAM_COOKIE_SECURE=true` over HTTP, or the proxy strips `Set-Cookie` |
| Everyone gets `rate_limited` at the same time | `FAM_TRUST_PROXY_HOPS=0` behind a proxy – all clients share the proxy's IP |
| Vault cannot be unlocked ("crypto not available") | Accessed via plain HTTP on a non-localhost address – use HTTPS |
| Uploads/restore fail with `413` | Increase the body size limit in the proxy |
| Share page is blank behind SSO | `/assets/*` or `/theme-init.js` still requires SSO |
