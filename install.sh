#!/bin/sh
# =====================================================================
#  Family Account Manager v2 – one-command installer
#
#    curl -fsSL https://raw.githubusercontent.com/quadrix-hd/family-account-manager/main/install.sh | sh
#
#  What it does: checks Docker, asks a few questions, writes docker-compose.yml + .env
#  (with a fresh encryption key) to the install directory, starts the container and prints
#  the link to the setup wizard. Running it again on an existing installation updates it.
#
#  Non-interactive (all optional):
#    FAM_NONINTERACTIVE=1  FAM_DIR=/opt/family-account-manager  FAM_PORT=3000  FAM_BIND=127.0.0.1
#    FAM_TZ=Europe/Berlin  FAM_TRUST_PROXY_HOPS=1  FAM_IMAGE=ghcr.io/...:2.0.0  FAM_REF=main
#    FAM_INSTALL_DOCKER=1  (allow installing Docker via get.docker.com without asking)
# =====================================================================
set -eu
# Temporary files (they may hold the new key) are created private and removed on exit.
umask 077

REPO="quadrix-hd/family-account-manager"
REF="${FAM_REF:-main}"
RAW_BASE="${FAM_RAW_BASE:-https://raw.githubusercontent.com/${REPO}/${REF}}"
DATA_UID=65532
DEFAULT_DIR="/opt/family-account-manager"

# ---------- output ----------
if [ -t 1 ] && [ "${TERM:-dumb}" != "dumb" ] && [ -z "${NO_COLOR:-}" ]; then
  C_RESET=$(printf '\033[0m'); C_BOLD=$(printf '\033[1m'); C_DIM=$(printf '\033[2m')
  C_RED=$(printf '\033[31m'); C_GREEN=$(printf '\033[32m'); C_YELLOW=$(printf '\033[33m'); C_BLUE=$(printf '\033[34m')
else
  C_RESET=""; C_BOLD=""; C_DIM=""; C_RED=""; C_GREEN=""; C_YELLOW=""; C_BLUE=""
fi

info() { printf '%s==>%s %s\n' "$C_BLUE" "$C_RESET" "$*"; }
ok()   { printf '%s ✓%s  %s\n' "$C_GREEN" "$C_RESET" "$*"; }
warn() { printf '%s !%s  %s\n' "$C_YELLOW" "$C_RESET" "$*" >&2; }
die()  { printf '%s ✗  %s%s\n' "$C_RED" "$*" "$C_RESET" >&2; exit 1; }
hint() { printf '%s    %s%s\n' "$C_DIM" "$*" "$C_RESET"; }

# ---------- input (reads from /dev/tty, so it also works with `curl … | sh`) ----------
INTERACTIVE=1
if [ "${FAM_NONINTERACTIVE:-0}" = "1" ]; then
  INTERACTIVE=0
elif ! (exec </dev/tty) 2>/dev/null; then
  INTERACTIVE=0
fi

# ask "Question" "default" → prints the answer
ask() {
  if [ "$INTERACTIVE" = "1" ]; then
    printf '%s?%s %s %s[%s]%s: ' "$C_BOLD" "$C_RESET" "$1" "$C_DIM" "$2" "$C_RESET" >/dev/tty
    ask_answer=""
    IFS= read -r ask_answer </dev/tty || ask_answer=""
    [ -n "$ask_answer" ] || ask_answer="$2"
    printf '%s\n' "$ask_answer"
  else
    printf '%s\n' "$2"
  fi
}

# confirm "Question" "y|n" → exit status 0 = yes
confirm() {
  if [ "$INTERACTIVE" = "1" ]; then
    if [ "$2" = "y" ]; then confirm_choices="Y/n"; else confirm_choices="y/N"; fi
    printf '%s?%s %s %s[%s]%s: ' "$C_BOLD" "$C_RESET" "$1" "$C_DIM" "$confirm_choices" "$C_RESET" >/dev/tty
    confirm_answer=""
    IFS= read -r confirm_answer </dev/tty || confirm_answer=""
    [ -n "$confirm_answer" ] || confirm_answer="$2"
  else
    confirm_answer="$2"
  fi
  case "$confirm_answer" in
    [yY] | [yY][eE][sS] | [jJ] | [jJ][aA]) return 0 ;;
    *) return 1 ;;
  esac
}

# ---------- helpers ----------
have() { command -v "$1" >/dev/null 2>&1; }

SUDO=""
run() {
  if [ -n "$SUDO" ]; then sudo "$@"; else "$@"; fi
}

# fetch URL DEST
fetch() {
  if have curl; then
    curl -fsSL --retry 3 -o "$2" "$1"
  elif have wget; then
    wget -q -O "$2" "$1"
  else
    die "Neither curl nor wget found."
  fi
}

# http_ok URL → exit status 0 when the URL answers with 2xx
http_ok() {
  if have curl; then
    curl -fsS -o /dev/null --max-time 3 "$1" 2>/dev/null
  else
    wget -q -O /dev/null -T 3 "$1" 2>/dev/null
  fi
}

gen_key() {
  if have openssl; then
    openssl rand -base64 32
  else
    head -c 32 /dev/urandom | base64 | tr -d '\n'
    echo
  fi
}

detect_tz() {
  detect_tz_value=""
  if [ -r /etc/timezone ]; then
    detect_tz_value=$(head -n 1 /etc/timezone | tr -d ' ')
  fi
  if [ -z "$detect_tz_value" ] && have timedatectl; then
    detect_tz_value=$(timedatectl show -p Timezone --value 2>/dev/null || true)
  fi
  if [ -z "$detect_tz_value" ] && [ -L /etc/localtime ]; then
    detect_tz_value=$(readlink /etc/localtime | sed 's|.*/zoneinfo/||')
  fi
  [ -n "$detect_tz_value" ] || detect_tz_value="Etc/UTC"
  printf '%s\n' "$detect_tz_value"
}

detect_ip() {
  detect_ip_value=""
  if have ip; then
    detect_ip_value=$(ip -4 route get 1.1.1.1 2>/dev/null | sed -n 's/.* src \([0-9.]*\).*/\1/p' | head -n 1)
  fi
  if [ -z "$detect_ip_value" ] && have hostname; then
    detect_ip_value=$(hostname -I 2>/dev/null | awk '{print $1}')
  fi
  [ -n "$detect_ip_value" ] || detect_ip_value="<server-ip>"
  printf '%s\n' "$detect_ip_value"
}

port_in_use() {
  if have ss; then
    ss -Hltn 2>/dev/null | awk '{print $4}' | grep -Eq "[:.]$1\$"
  elif have netstat; then
    netstat -ltn 2>/dev/null | awk '{print $4}' | grep -Eq "[:.]$1\$"
  else
    return 1
  fi
}

valid_port() {
  case "$1" in
    '' | *[!0-9]*) return 1 ;;
  esac
  [ "$1" -ge 1 ] && [ "$1" -le 65535 ]
}

valid_tz() {
  case "$1" in
    '' | -* | *..* | *[!A-Za-z0-9_+./-]*) return 1 ;;
  esac
  return 0
}

valid_image() {
  case "$1" in
    '' | -* | *[!A-Za-z0-9._/:@-]*) return 1 ;;
  esac
  return 0
}

valid_hops() {
  case "$1" in
    [0-9]) return 0 ;;
  esac
  return 1
}

valid_bind() {
  case "$1" in
    '' | *[!0-9a-fA-F.:]*) return 1 ;;
  esac
  return 0
}

# is_v1 DIR → the directory contains a v1 (Baserow) installation
is_v1() {
  [ -f "$1/.env" ] && run grep -q '^BASEROW_' "$1/.env" 2>/dev/null
}

# is_v2 DIR → the directory contains a v2 installation
is_v2() {
  [ -f "$1/docker-compose.yml" ] && [ -f "$1/.env" ] && run grep -q '^FAM_SECRET_KEY=' "$1/.env" 2>/dev/null
}

compose() {
  run docker compose --project-directory "$FAM_DIR" -f "$FAM_DIR/docker-compose.yml" "$@"
}

# ---------- steps ----------
check_privileges() {
  if [ "$(id -u)" -eq 0 ]; then
    SUDO=""
  elif have sudo; then
    SUDO="sudo"
    info "Not running as root – using sudo (you may be asked for your password)."
    if [ "$INTERACTIVE" = "1" ]; then
      # shellcheck disable=SC2024 # the redirect only provides the terminal for the password prompt
      sudo -v </dev/tty || die "sudo failed."
    else
      sudo -n true 2>/dev/null || die "sudo needs a password – run as root or with passwordless sudo in non-interactive mode."
    fi
  else
    die "Please run as root (or install sudo)."
  fi
}

check_system() {
  [ "$(uname -s)" = "Linux" ] || warn "This installer is made for Linux. Continuing anyway."
  case "$(uname -m)" in
    x86_64 | amd64 | aarch64 | arm64) ;;
    *) warn "Architecture $(uname -m) is not officially supported (images: amd64, arm64)." ;;
  esac
  have curl || have wget || die "curl or wget is required."
}

check_docker() {
  if ! have docker; then
    warn "Docker is not installed."
    if [ "${FAM_INSTALL_DOCKER:-0}" = "1" ] || confirm "Install Docker now via the official script (get.docker.com)?" "n"; then
      info "Installing Docker …"
      docker_script=$(mktemp)
      fetch https://get.docker.com "$docker_script"
      (umask 022 && run sh "$docker_script")
      rm -f "$docker_script"
      if have systemctl; then run systemctl enable --now docker >/dev/null 2>&1 || true; fi
      have docker || die "Docker installation failed."
      ok "Docker installed"
    else
      die "Docker is required: https://docs.docker.com/engine/install/"
    fi
  fi
  run docker info >/dev/null 2>&1 || die "The Docker daemon is not running (try: sudo systemctl start docker)."
  if ! run docker compose version >/dev/null 2>&1; then
    die "The Docker Compose plugin is missing. Install it, e.g. 'apt install docker-compose-plugin' (Debian/Ubuntu) or 'dnf install docker-compose-plugin'."
  fi
  ok "Docker $(run docker version --format '{{.Server.Version}}' 2>/dev/null || echo '?') with $(run docker compose version --short 2>/dev/null || echo 'compose')"
}

choose_dir() {
  dir_default="${FAM_DIR:-$DEFAULT_DIR}"
  if [ -z "${FAM_DIR:-}" ] && is_v1 "$dir_default"; then
    warn "$dir_default contains a v1 installation (Baserow). v2 is installed next to it."
    hint "Keep v1 running until the migration is done: docs/07-migration-from-v1.md"
    dir_default="${DEFAULT_DIR}-v2"
  fi
  while :; do
    FAM_DIR=$(ask "Install directory" "$dir_default")
    case "$FAM_DIR" in
      /*) ;;
      *) warn "Please enter an absolute path."; [ "$INTERACTIVE" = "1" ] || exit 1; continue ;;
    esac
    FAM_DIR=${FAM_DIR%/}
    if is_v1 "$FAM_DIR"; then
      warn "$FAM_DIR contains a v1 installation – choose another directory."
      [ "$INTERACTIVE" = "1" ] || exit 1
      continue
    fi
    break
  done
}

choose_settings() {
  echo
  printf '%sNetwork%s\n' "$C_BOLD" "$C_RESET"
  hint "127.0.0.1 = reachable only from this server (reverse proxy on the same host) – recommended"
  hint "0.0.0.0   = reachable from your whole network. Only with a firewall or reverse proxy in front."
  while :; do
    FAM_BIND=$(ask "Bind address" "${FAM_BIND:-127.0.0.1}")
    valid_bind "$FAM_BIND" && break
    warn "Not a valid IP address."
    [ "$INTERACTIVE" = "1" ] || exit 1
  done
  if [ "$FAM_BIND" != "127.0.0.1" ] && [ "$FAM_BIND" != "::1" ]; then
    warn "The login page will be reachable by every device that can reach $FAM_BIND."
  fi

  port_default="${FAM_PORT:-3000}"
  if [ -z "${FAM_PORT:-}" ]; then
    while port_in_use "$port_default"; do port_default=$((port_default + 1)); done
    [ "$port_default" = "3000" ] || hint "Port 3000 is in use – suggesting $port_default."
  fi
  while :; do
    FAM_PORT=$(ask "Port" "$port_default")
    valid_port "$FAM_PORT" && break
    warn "Port must be a number between 1 and 65535."
    [ "$INTERACTIVE" = "1" ] || exit 1
  done
  if port_in_use "$FAM_PORT"; then
    warn "Port $FAM_PORT seems to be in use already – the container may fail to start."
  fi

  if [ -z "${FAM_TRUST_PROXY_HOPS:-}" ]; then
    if [ "$FAM_BIND" = "127.0.0.1" ]; then proxy_default="y"; else proxy_default="n"; fi
    hint "A reverse proxy (Caddy, Nginx Proxy Manager, Traefik, Pangolin …) provides HTTPS."
    if confirm "Will a reverse proxy sit in front of the app?" "$proxy_default"; then
      FAM_TRUST_PROXY_HOPS=1
    else
      FAM_TRUST_PROXY_HOPS=0
    fi
  fi

  tz_default="${FAM_TZ:-$(detect_tz)}"
  valid_tz "$tz_default" || tz_default="Etc/UTC"
  while :; do
    FAM_TZ=$(ask "Time zone" "$tz_default")
    valid_tz "$FAM_TZ" && break
    warn "Not a valid time zone name (e.g. Europe/Berlin)."
    [ "$INTERACTIVE" = "1" ] || exit 1
  done
}

write_files() {
  info "Writing files to $FAM_DIR …"
  # The install directory itself is world-readable as before (only .env and data/ are private)
  (umask 022 && run mkdir -p "$FAM_DIR")

  new_tmp; tmp_compose=$new_tmp_file
  fetch "$RAW_BASE/docker-compose.yml" "$tmp_compose" || die "Could not download docker-compose.yml from $RAW_BASE"
  run install -m 0644 "$tmp_compose" "$FAM_DIR/docker-compose.yml"
  rm -f "$tmp_compose"

  new_tmp; tmp_env=$new_tmp_file
  chmod 600 "$tmp_env"
  {
    echo "# Family Account Manager v2 – generated by install.sh on $(date -u +%Y-%m-%dT%H:%M:%SZ)"
    echo "# All options: https://github.com/${REPO}/blob/main/.env.example"
    echo
    echo "# Encryption key for all data in ./data."
    echo "# BACK IT UP SEPARATELY (password manager, offline) – without it ./data cannot be decrypted."
    echo "FAM_SECRET_KEY=$(gen_key)"
    echo
    echo "FAM_BIND=$FAM_BIND"
    echo "FAM_PORT=$FAM_PORT"
    echo "FAM_TRUST_PROXY_HOPS=$FAM_TRUST_PROXY_HOPS"
    echo "FAM_COOKIE_SECURE=auto"
    echo "TZ=$FAM_TZ"
    if [ -n "${FAM_IMAGE:-}" ]; then
      echo "FAM_IMAGE=$FAM_IMAGE"
    else
      echo "# Pin a version for controlled updates:"
      echo "#FAM_IMAGE=ghcr.io/${REPO}:2.0.0"
    fi
  } >"$tmp_env"
  run install -m 0600 "$tmp_env" "$FAM_DIR/.env"
  rm -f "$tmp_env"
  ok "docker-compose.yml and .env (mode 600, new encryption key)"

  # The container runs as uid/gid 65532 (distroless "nonroot") and needs to own ./data.
  run mkdir -p "$FAM_DIR/data"
  run chown "$DATA_UID:$DATA_UID" "$FAM_DIR/data"
  run chmod 0700 "$FAM_DIR/data"
  ok "data directory (owner $DATA_UID, mode 700)"
}

refresh_compose() {
  new_tmp; tmp_compose=$new_tmp_file
  if ! fetch "$RAW_BASE/docker-compose.yml" "$tmp_compose"; then
    warn "Could not download the latest docker-compose.yml – keeping the current one."
    rm -f "$tmp_compose"
    return 0
  fi
  if run cmp -s "$tmp_compose" "$FAM_DIR/docker-compose.yml"; then
    ok "docker-compose.yml is up to date"
  else
    backup="$FAM_DIR/docker-compose.yml.bak-$(date +%Y%m%d%H%M%S)"
    run cp "$FAM_DIR/docker-compose.yml" "$backup"
    run install -m 0644 "$tmp_compose" "$FAM_DIR/docker-compose.yml"
    ok "docker-compose.yml updated (previous version: $backup)"
    hint "Put your own changes in docker-compose.override.yml – it survives updates."
  fi
  rm -f "$tmp_compose"
}

read_env() {
  run sed -n "s/^$1=//p" "$FAM_DIR/.env" | tail -n 1
}

start_stack() {
  info "Pulling the image …"
  compose pull
  info "Starting the container …"
  compose up -d --remove-orphans
}

wait_healthy() {
  info "Waiting for the app to become ready …"
  probe_host="$FAM_BIND"
  case "$probe_host" in
    0.0.0.0) probe_host="127.0.0.1" ;;
    :: | ::1) probe_host="[::1]" ;;
    *:*) probe_host="[$probe_host]" ;;
  esac
  wait_i=0
  while [ "$wait_i" -lt 90 ]; do
    if http_ok "http://$probe_host:$FAM_PORT/api/health"; then
      ok "The app is running"
      return 0
    fi
    cid=$(compose ps -q fam 2>/dev/null || true)
    if [ -n "$cid" ]; then
      state=$(run docker inspect --format '{{.State.Status}}' "$cid" 2>/dev/null || echo unknown)
      case "$state" in
        exited | dead)
          compose logs --tail 40 fam >&2 || true
          die "The container stopped. See the log above."
          ;;
      esac
    fi
    wait_i=$((wait_i + 2))
    sleep 2
  done
  compose logs --tail 40 fam >&2 || true
  die "The app did not become ready within 90 s. Check: cd $FAM_DIR && sudo docker compose logs"
}

print_summary() {
  token=""
  token_i=0
  while [ "$token_i" -lt 10 ]; do
    if run test -s "$FAM_DIR/data/setup-token"; then
      token=$(run cat "$FAM_DIR/data/setup-token" | tr -d '[:space:]')
      break
    fi
    # Setup already done → no token file
    is_fresh_install || break
    token_i=$((token_i + 1))
    sleep 1
  done

  case "$FAM_BIND" in
    127.0.0.1 | ::1) url_host="127.0.0.1" ;;
    0.0.0.0 | ::) url_host=$(detect_ip) ;;
    *:*) url_host="[$FAM_BIND]" ;;
    *) url_host="$FAM_BIND" ;;
  esac
  base_url="http://$url_host:$FAM_PORT"

  line="════════════════════════════════════════════════════════════════════"
  echo
  printf '%s%s%s\n' "$C_GREEN" "$line" "$C_RESET"
  if [ -n "$token" ]; then
    printf '  %sFamily Account Manager is running – finish the setup in your browser:%s\n\n' "$C_BOLD" "$C_RESET"
    # Token in the fragment (#…): browsers never send it to the server or a proxy access log
    printf '  %s%s/setup#token=%s%s\n\n' "$C_BOLD" "$base_url" "$token" "$C_RESET"
    echo "  The link is valid until the setup is completed. Keep it private."
  else
    printf '  %sFamily Account Manager is running:%s %s\n' "$C_BOLD" "$C_RESET" "$base_url"
  fi
  if [ "$url_host" = "127.0.0.1" ]; then
    echo
    echo "  The app listens on this server only. From your computer, either open it"
    echo "  through your reverse proxy, or use an SSH tunnel and open the link locally:"
    echo "    ssh -L $FAM_PORT:127.0.0.1:$FAM_PORT <user>@$(detect_ip)"
  fi
  echo
  printf '  %sIMPORTANT – back up your encryption key:%s\n' "$C_YELLOW" "$C_RESET"
  echo "    sudo grep FAM_SECRET_KEY $FAM_DIR/.env"
  echo "  Store it separately from your backups of $FAM_DIR/data (e.g. in a"
  echo "  password manager). Without the key the data cannot be decrypted."
  printf '%s%s%s\n' "$C_GREEN" "$line" "$C_RESET"
  echo
  echo "  Next steps: HTTPS via reverse proxy  → docs/04-reverse-proxy.md"
  echo "              backups                  → docs/03-backup-restore.md"
  echo "  Logs:    cd $FAM_DIR && sudo docker compose logs -f"
  echo "  Update:  run this installer again, or: cd $FAM_DIR && sudo docker compose pull && sudo docker compose up -d"
  echo "  Docs:    https://github.com/${REPO}#readme"
  echo
}

FRESH=0
is_fresh_install() { [ "$FRESH" = "1" ]; }

TMP_FILES=""
# new_tmp → sets $new_tmp_file to a new private temporary file that is removed when the script exits
# (not used via $(…): the list must be updated in this shell, not in a subshell)
new_tmp() {
  new_tmp_file=$(mktemp)
  TMP_FILES="$TMP_FILES $new_tmp_file"
}
cleanup() {
  # shellcheck disable=SC2086 # word splitting is intended (paths from mktemp contain no spaces)
  [ -z "$TMP_FILES" ] || rm -f $TMP_FILES
}

check_inputs() {
  case "$REF" in
    '' | -* | *..* | *[!A-Za-z0-9._/-]*) die "Invalid FAM_REF: $REF" ;;
  esac
  case "$RAW_BASE" in
    https://*) ;;
    *) die "FAM_RAW_BASE must be an https:// URL." ;;
  esac
  if [ -n "${FAM_IMAGE:-}" ] && ! valid_image "$FAM_IMAGE"; then die "Invalid FAM_IMAGE: $FAM_IMAGE"; fi
  if [ -n "${FAM_TRUST_PROXY_HOPS:-}" ] && ! valid_hops "$FAM_TRUST_PROXY_HOPS"; then die "FAM_TRUST_PROXY_HOPS must be a number from 0 to 9."; fi
  if [ -n "${FAM_TZ:-}" ] && ! valid_tz "$FAM_TZ"; then die "Invalid FAM_TZ: $FAM_TZ"; fi
}

main() {
  printf '\n%sFamily Account Manager v2 – installer%s %s(ref: %s)%s\n\n' "$C_BOLD" "$C_RESET" "$C_DIM" "$REF" "$C_RESET"
  [ "$INTERACTIVE" = "1" ] || info "Non-interactive mode – using defaults / FAM_* variables."
  trap cleanup EXIT
  trap 'exit 130' INT TERM HUP

  check_inputs

  check_system
  check_privileges
  check_docker
  choose_dir

  if is_v2 "$FAM_DIR"; then
    info "Existing installation found in $FAM_DIR."
    if ! confirm "Update it (new docker-compose.yml + latest image)?" "y"; then
      echo "Nothing changed."
      exit 0
    fi
    FAM_BIND=$(read_env FAM_BIND); FAM_BIND=${FAM_BIND:-127.0.0.1}
    FAM_PORT=$(read_env FAM_PORT); FAM_PORT=${FAM_PORT:-3000}
    refresh_compose
  else
    if [ -e "$FAM_DIR/docker-compose.yml" ] || [ -e "$FAM_DIR/.env" ]; then
      die "$FAM_DIR contains a docker-compose.yml or .env that does not belong to Family Account Manager v2. Choose an empty directory."
    fi
    if run test -e "$FAM_DIR/data/store.fam"; then
      warn "$FAM_DIR/data already contains an encrypted store, but there is no .env with its key."
      hint "Restore the .env (FAM_SECRET_KEY) from your backup instead – a new key could not decrypt the existing data."
      die "Refusing to create a new encryption key for existing data."
    fi
    FRESH=1
    choose_settings
    echo
    info "Installing to $FAM_DIR (bind $FAM_BIND, port $FAM_PORT, proxy hops $FAM_TRUST_PROXY_HOPS, TZ $FAM_TZ)"
    confirm "Continue?" "y" || die "Aborted."
    write_files
  fi

  start_stack
  wait_healthy
  print_summary
}

# Everything runs inside main – a partially downloaded script does nothing.
main "$@"
