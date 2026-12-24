# 04 – Reverse proxy & network

## How the dashboard and Baserow are connected

```
Browser ──HTTPS──▶ Reverse proxy ──HTTP──▶ dashboard:3000 ──HTTP (Docker network "baserow-shared")──▶ baserow:80
                         └────────HTTP──▶ baserow:80   (Baserow web UI for you)
```

- The dashboard talks to Baserow **server-side** via `BASEROW_URL`. The browser needs no access to Baserow; images also go through the authenticated proxy `/api/media/…`.
- Both Compose projects are attached to the external network `baserow-shared`. On it, Baserow is reachable under the name `baserow` → `BASEROW_URL=http://baserow`.
- No `depends_on` coupling: both stacks can be started and updated independently.

### Baserow already runs in another Compose project

**Option 1 – connect the network** (same Docker host):

```bash
docker network create baserow-shared                          # if it does not exist yet
docker network connect --alias baserow baserow-shared <name-of-your-baserow-container>
```

Permanently: add this to the Compose file of your existing Baserow stack:

```yaml
services:
  baserow:
    networks: [default, baserow-shared]
networks:
  baserow-shared:
    external: true
```

Then set `BASEROW_URL=http://<service-or-container-name>`. If Baserow rejects the host (`400 Bad Request`), set `BASEROW_EXTRA_ALLOWED_HOSTS=<name>` in Baserow.

**Option 2 – via URL** (different host or no shared network):

```env
BASEROW_URL=https://baserow.example.com
```

You can then remove the `networks` block from the dashboard's Compose file. The token only travels server-to-server over HTTPS.

## Reverse proxy examples

Both containers listen on `127.0.0.1` only (`BASEROW_BIND`, `DASHBOARD_BIND`). If the proxy runs on a different host, bind to the LAN IP and restrict access with the firewall.

> **Important:** if port 3000 (dashboard) or 8080 (Baserow) is directly reachable on the LAN, the reverse proxy and its SSO are bypassed there – and for the dashboard, the client IP (`X-Forwarded-For`) can be spoofed, which renders the per-IP login lockout useless. Expose the port **only** to the proxy (e.g. the Newt container) – by binding to the right IP **and** with a firewall rule (Docker bypasses `ufw`; on UniFi, for example, a rule that only allows Newt → docker-host:3000/8080).

### Pangolin

Create two resources:

| Resource | Target | Notes |
|---|---|---|
| `baserow.example.com` | `http://<docker-host>:8080` | Pangolin auth/SSO in front recommended |
| `accounts.example.com` | `http://<docker-host>:3000` | Pangolin auth in front = a second layer of protection in addition to the app login |

Pangolin sets `X-Forwarded-Proto: https`, so the dashboard automatically marks the session cookie as `Secure` (`COOKIE_SECURE=auto`).

#### Share links behind Pangolin auth

Share link recipients must reach the page without logging in. In the Pangolin resource, create **rules (bypass)** for
`/s/*`, `/api/share/open` and `/_next/*`. Details: [06 – Updating](06-updating.md#10--11).
Also set `PUBLIC_URL=https://accounts.example.com` in the dashboard's `.env` so that links contain the public address
and not `http://docker-host:3000`.

#### Client IP / `TRUST_PROXY_HOPS`

For the login protection, the app reads the client IP from the **right** of `X-Forwarded-For`. Count the number of your own proxies in front:

| Setup | Value |
|---|---|
| Pangolin (Traefik) → Newt tunnel → dashboard | `1` |
| Caddy/NPM directly in front | `1` |
| Cloudflare → Caddy → dashboard | `2` |
| no proxy (LAN only) | `0` |

### Caddy

```caddyfile
baserow.example.com {
    reverse_proxy 127.0.0.1:8080
}
accounts.example.com {
    request_body {
        max_size 8MB
    }
    # optional: dashboard only from home network/VPN – but share links reachable for everyone
    @outside {
        not remote_ip 192.168.0.0/16 10.0.0.0/8 100.64.0.0/10
        not path /s/* /api/share/open /_next/*
    }
    respond @outside 403
    reverse_proxy 127.0.0.1:3000
}
```

### Nginx Proxy Manager / Nginx

Proxy host → forward to `http://<host>:3000`, request an SSL certificate, enable "Force SSL" and "HTTP/2". Under "Advanced" add `client_max_body_size 8m;` (the default of 1 MB makes avatar/logo uploads fail). For Baserow, also enable "Websockets Support" (real-time updates).

```nginx
location / {
    proxy_pass http://127.0.0.1:3000;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-Proto $scheme;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
}
```

For Baserow, additionally add `proxy_http_version 1.1; proxy_set_header Upgrade $http_upgrade; proxy_set_header Connection "upgrade";` and a suitable `client_max_body_size` for uploads.

## HTTPS notes

- `BASEROW_PUBLIC_URL` must be the public HTTPS address, otherwise login and uploads in Baserow will not work.
- Do **not** set `BASEROW_CADDY_ADDRESSES`; it is only meant for automatic HTTPS without your own proxy.
- Without HTTPS (local testing only), `COOKIE_SECURE=auto` detects this by itself. With `COOKIE_SECURE=true`, logging in over plain HTTP would not work.

## Troubleshooting

| Symptom | Cause / solution |
|---|---|
| Dashboard: "Baserow is not reachable" | Network `baserow-shared` missing or container not connected: `docker network inspect baserow-shared` |
| 401 for the token | Token wrong, deleted or without permissions on the database |
| 404 | Wrong table ID |
| Login loop | `COOKIE_SECURE=true`, but accessed via HTTP. Set it to `auto`. |
| Images missing | Baserow media files under `BASEROW_URL/media/…` not reachable, check the URL |
