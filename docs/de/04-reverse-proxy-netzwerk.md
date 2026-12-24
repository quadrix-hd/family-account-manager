# 04 – Reverse Proxy & Netzwerk

## Wie Dashboard und Baserow verbunden sind

```
Browser ──HTTPS──▶ Reverse Proxy ──HTTP──▶ dashboard:3000 ──HTTP (Docker-Netz "baserow-shared")──▶ baserow:80
                         └────────HTTP──▶ baserow:80   (Baserow-Weboberfläche für dich)
```

- Das Dashboard spricht Baserow **serverseitig** über `BASEROW_URL` an. Der Browser braucht keinen Zugriff auf Baserow, auch Bilder laufen über den authentifizierten Proxy `/api/media/…`.
- Beide Compose-Projekte hängen am externen Netz `baserow-shared`. Darin ist Baserow unter dem Namen `baserow` erreichbar → `BASEROW_URL=http://baserow`.
- Keine `depends_on`-Kopplung: Beide Stacks lassen sich getrennt starten und aktualisieren.

### Baserow läuft bereits in einem anderen Compose-Projekt

**Variante 1 – Netz verbinden** (gleicher Docker-Host):

```bash
docker network create baserow-shared                          # falls noch nicht vorhanden
docker network connect --alias baserow baserow-shared <name-deines-baserow-containers>
```

Dauerhaft: im Compose deines bestehenden Baserow-Stacks ergänzen:

```yaml
services:
  baserow:
    networks: [default, baserow-shared]
networks:
  baserow-shared:
    external: true
```

Dann `BASEROW_URL=http://<service-oder-containername>` setzen. Wenn Baserow den Host ablehnt (`400 Bad Request`), in Baserow `BASEROW_EXTRA_ALLOWED_HOSTS=<name>` setzen.

**Variante 2 – über URL** (anderer Host oder ohne gemeinsames Netz):

```env
BASEROW_URL=https://baserow.example.com
```

Den `networks`-Block im Dashboard-Compose kannst du dann entfernen. Der Token geht nur Server→Server über HTTPS.

## Reverse-Proxy-Beispiele

Beide Container lauschen nur auf `127.0.0.1` (`BASEROW_BIND`, `DASHBOARD_BIND`). Wenn der Proxy auf einem anderen Host läuft, die LAN-IP binden und die Firewall entsprechend einschränken.

> **Wichtig:** Ist Port 3000 (Dashboard) oder 8080 (Baserow) im LAN direkt erreichbar, umgeht man dort den Reverse Proxy samt SSO – und kann beim Dashboard die Client-IP (`X-Forwarded-For`) fälschen, womit die Login-Sperre pro IP wirkungslos wird. Port daher **nur** für den Proxy (z. B. den Newt-Container) freigeben – per Bindung an die passende IP **und** Firewall-Regel (Docker umgeht `ufw`; auf UniFi z. B. eine Regel, die nur Newt → docker-host:3000/8080 erlaubt).

### Pangolin

Zwei Ressourcen anlegen:

| Ressource | Ziel | Hinweise |
|---|---|---|
| `baserow.example.com` | `http://<docker-host>:8080` | Pangolin-Auth/SSO davor empfohlen |
| `accounts.example.com` | `http://<docker-host>:3000` | Pangolin-Auth davor = zweite Schutzschicht zusätzlich zum App-Login |

Pangolin setzt `X-Forwarded-Proto: https`, deshalb setzt das Dashboard das Session-Cookie automatisch als `Secure` (`COOKIE_SECURE=auto`).

#### Freigabe-Links trotz Pangolin-Auth

Freigabe-Empfänger müssen die Seite ohne Login erreichen. In der Pangolin-Ressource deshalb **Regeln (Bypass)** für
`/s/*`, `/api/share/open` und `/_next/*` anlegen. Details: [06 – Update](06-update.md#10--11).
Außerdem in der Dashboard-`.env` `PUBLIC_URL=https://accounts.example.com` setzen, damit die Links die öffentliche Adresse enthalten
und nicht `http://docker-host:3000`.

#### Client-IP / `TRUST_PROXY_HOPS`

Die App liest die Client-IP für den Login-Schutz von **rechts** aus `X-Forwarded-For`. Gezählt wird die Anzahl der eigenen Proxys davor:

| Setup | Wert |
|---|---|
| Pangolin (Traefik) → Newt-Tunnel → Dashboard | `1` |
| Caddy/NPM direkt davor | `1` |
| Cloudflare → Caddy → Dashboard | `2` |
| ohne Proxy (nur LAN) | `0` |

### Caddy

```caddyfile
baserow.example.com {
    reverse_proxy 127.0.0.1:8080
}
accounts.example.com {
    request_body {
        max_size 8MB
    }
    # optional: Dashboard nur aus Heimnetz/VPN – Freigabe-Links aber für alle erreichbar
    @outside {
        not remote_ip 192.168.0.0/16 10.0.0.0/8 100.64.0.0/10
        not path /s/* /api/share/open /_next/*
    }
    respond @outside 403
    reverse_proxy 127.0.0.1:3000
}
```

### Nginx Proxy Manager / Nginx

Proxy Host → Forward `http://<host>:3000`, SSL-Zertifikat anfordern, „Force SSL“, „HTTP/2“. Unter „Advanced“ `client_max_body_size 8m;` eintragen (Standard 1 MB → Avatar-/Logo-Uploads scheitern). Für Baserow zusätzlich „Websockets Support“ aktivieren (Echtzeit-Updates).

```nginx
location / {
    proxy_pass http://127.0.0.1:3000;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-Proto $scheme;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
}
```

Für Baserow zusätzlich `proxy_http_version 1.1; proxy_set_header Upgrade $http_upgrade; proxy_set_header Connection "upgrade";` und eine passende `client_max_body_size` für Uploads.

## HTTPS-Hinweise

- `BASEROW_PUBLIC_URL` muss die öffentliche HTTPS-Adresse sein, sonst funktionieren Login und Uploads in Baserow nicht.
- `BASEROW_CADDY_ADDRESSES` **nicht** setzen, das ist nur für automatisches HTTPS ohne eigenen Proxy gedacht.
- Ohne HTTPS (nur lokal zum Testen) erkennt `COOKIE_SECURE=auto` das selbst. Mit `COOKIE_SECURE=true` würde der Login über plain HTTP nicht funktionieren.

## Fehlerbilder

| Symptom | Ursache / Lösung |
|---|---|
| Dashboard: „Baserow ist nicht erreichbar“ | Netz `baserow-shared` fehlt oder Container nicht verbunden: `docker network inspect baserow-shared` |
| 401 vom Token | Token falsch, gelöscht oder ohne Rechte auf die Datenbank |
| 404 | Table-ID falsch |
| Login-Schleife | `COOKIE_SECURE=true`, aber Aufruf per HTTP. Auf `auto` stellen. |
| Bilder fehlen | Baserow-Mediendateien unter `BASEROW_URL/media/…` nicht erreichbar, URL prüfen |
