# 04 – Reverse Proxy & HTTPS

Die App spricht reines HTTP auf Port 3000 und erwartet einen Reverse Proxy davor, der HTTPS bereitstellt.

```
Browser ──HTTPS──▶ Reverse Proxy ──HTTP──▶ 127.0.0.1:3000 (fam-Container)
```

## Grundregeln

1. **Nur HTTPS.** Der Tresor nutzt die Web Crypto API, die Browser nur in einem sicheren Kontext anbieten (HTTPS oder `localhost`). Auch Sessions und Freigabe-Links dürfen nicht unverschlüsselt laufen.
2. **Port 3000 nicht direkt freigeben.** `FAM_BIND=127.0.0.1` lassen, wenn der Proxy auf demselben Host läuft. Läuft er woanders, an die LAN-IP binden und in der Firewall nur den Proxy zulassen (Achtung: Docker umgeht `ufw` bei veröffentlichten Ports). Ein direkt erreichbarer Port umgeht ein vorgeschaltetes SSO, und Clients könnten ihre IP in `X-Forwarded-For` fälschen und so die Login-Sperre pro IP aushebeln.
3. **`FAM_TRUST_PROXY_HOPS`** auf die Anzahl der Proxys davor setzen ([02](02-konfiguration.md#fam_trust_proxy_hops)).
4. **Öffentliche URL** unter *Einstellungen → Allgemein* eintragen (z. B. `https://accounts.example.com`), damit Freigabe-Links die öffentliche Adresse enthalten und die Origin-Prüfung sie akzeptiert.
5. **Upload-Größe:** Request-Bodys von mindestens **8 MB** erlauben (Bilder bis 5 MB, Importe, Backup-Wiederherstellung – große Backups brauchen mehr).

Die App setzt ihre Sicherheits-Header selbst (CSP, HSTS über HTTPS, `X-Frame-Options`, …). Im Proxy keine abweichende `Content-Security-Policy` setzen.

## Pfade bei vorgeschaltetem SSO

Ein SSO davor (Authentik, Pangolin-Auth, Authelia, Cloudflare Access) ist eine gute zweite Verteidigungslinie – aber Empfänger von Freigabe-Links haben kein Konto.
Diese Pfade müssen **ohne** SSO erreichbar sein, damit Freigabe-Links funktionieren:

| Pfad | Wozu |
|---|---|
| `/s/*` | Öffentliche Freigabeseite |
| `/api/public/*` | Status und Öffnen von Freigabe-Links |
| `/assets/*` | JavaScript, CSS und Schriften der Oberfläche |
| `/favicon.svg`, `/theme-init.js` | Icon und Theme-Initialisierung |
| `/api/config` | App-Name und Sprache für die Freigabeseite |

Alles andere (`/`, `/api/*`, `/login`, `/setup`) kann hinter dem SSO bleiben. Ohne Freigabe-Links einfach alles schützen.

## Caddy

```caddyfile
accounts.example.com {
    request_body {
        max_size 16MB
    }
    reverse_proxy 127.0.0.1:3000
}
```

Optional: App nur aus dem Heimnetz/VPN, Freigabe-Links für alle:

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

NPM: *Proxy Host* → Schema `http`, Host/IP des Docker-Hosts, Port `3000`. *SSL*: Zertifikat anfordern, *Force SSL* und *HTTP/2* aktivieren.
Unter *Advanced* ergänzen:

```nginx
client_max_body_size 16m;
```

Reines nginx:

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

Schickt der Browser einen `Origin`-Header, vergleicht die App ihn mit dem `Host`-Header (oder der öffentlichen URL) – `proxy_set_header Host $host;` also beibehalten.

## Traefik

Container ins Traefik-Netzwerk hängen und Labels in `docker-compose.override.yml` setzen:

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

Traefik verbindet sich dann über das Docker-Netzwerk; der veröffentlichte Port bleibt mit `FAM_BIND=127.0.0.1` (Standard) nur lokal erreichbar.

## Pangolin

Eine Ressource `accounts.example.com` mit Ziel `http://<docker-host>:3000` (über deine Newt-Site) anlegen.
Pangolin setzt `X-Forwarded-Proto: https`, das Session-Cookie wird also automatisch `Secure` (`FAM_COOKIE_SECURE=auto`). `FAM_TRUST_PROXY_HOPS=1`.

Ist die Pangolin-Authentifizierung für die Ressource aktiv, **Regeln (Bypass / ohne Auth erlauben)** für die oben genannten Pfade anlegen:
`/s/*`, `/api/public/*`, `/assets/*`, `/favicon.svg`, `/theme-init.js`, `/api/config`.

Läuft die App auf einem anderen Host als Newt, an die LAN-IP binden (`FAM_BIND=192.168.x.y`) und in der Firewall nur den Newt-Host auf Port 3000 zulassen.

## Fehlerbehebung

| Symptom | Ursache / Lösung |
|---|---|
| `403` mit Code `csrf` bei jeder Aktion | Der Proxy schreibt `Host` um oder der `Origin` passt nicht – originalen `Host`-Header weiterreichen oder öffentliche URL in den Einstellungen setzen |
| Login klappt, aber man ist sofort wieder abgemeldet | `FAM_COOKIE_SECURE=true` über HTTP, oder der Proxy entfernt `Set-Cookie` |
| Alle bekommen gleichzeitig `rate_limited` | `FAM_TRUST_PROXY_HOPS=0` hinter einem Proxy – alle Clients teilen sich die IP des Proxys |
| Tresor lässt sich nicht entsperren („Krypto nicht verfügbar“) | Zugriff per HTTP auf eine Nicht-localhost-Adresse – HTTPS nutzen |
| Uploads/Wiederherstellung scheitern mit `413` | Body-Größenlimit im Proxy erhöhen |
| Freigabeseite bleibt hinter SSO leer | `/assets/*` oder `/theme-init.js` verlangen noch SSO |
