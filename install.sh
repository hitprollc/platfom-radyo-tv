#!/usr/bin/env bash
# Enstale oswa mete platfòm nan ajou: sudo bash install.sh [non-domèn]
set -euo pipefail
cd "$(dirname "$(readlink -f "$0")")"
say() { printf '\n\033[1;34m==>\033[0m %s\n' "$*"; }
die() { printf '\n\033[1;31mErè:\033[0m %s\n' "$*" >&2; exit 1; }
[ "$(id -u)" = 0 ] || die "Lanse l ak sudo: sudo bash install.sh"

mem=$(awk '/MemTotal/{print int($2/1024)}' /proc/meminfo); cpu=$(nproc)
[ "$mem" -ge 1800 ] || die "Sèvè a gen ${mem} MB memwa. Li bezwen omwen 2 GB."
[ "$cpu" -ge 2 ] || echo "Atansyon: $cpu nwayo sèlman. Radyo ap mache, men TV bezwen omwen 2 nwayo."

if ! docker compose version >/dev/null 2>&1; then
  say "M ap enstale Docker"
  # Yon sèvè ki fèk limen ap fè pwòp mizajou l: tann li lage apt anvan.
  mkdir -p /etc/apt/apt.conf.d; echo 'DPkg::Lock::Timeout "600";' > /etc/apt/apt.conf.d/99platfom-tann
  for _ in $(seq 60); do pgrep -x 'apt-get|dpkg|unattended-upgr' >/dev/null || break; sleep 5; done
  command -v curl >/dev/null || { apt-get update -q && apt-get install -yq curl; }
  t=$(mktemp); curl -fsSL https://get.docker.com -o "$t"; sh "$t"; rm -f "$t"
fi
docker info >/dev/null 2>&1 || systemctl enable --now docker || die "Docker pa vle limen."

ip=$(curl -fsS4 --max-time 8 https://api.ipify.org || hostname -I | awk '{print $1}')
new=0
if [ ! -f .env ]; then
  new=1; dom="${1:-}"
  if [ -z "$dom" ] && [ -t 0 ]; then
    echo; echo "Non domèn pou platfòm nan (egzanp: live.egzanp.com). Fè l montre sou $ip anvan."
    read -rp "Kite l vid si w poko gen youn: " dom
  fi
  if [ -n "$dom" ]; then
    [[ "$dom" =~ ^[A-Za-z0-9.-]+\.[A-Za-z]{2,}$ ]] || die "\"$dom\" pa sanble yon non domèn."
    got=$(getent ahostsv4 "$dom" | awk 'NR==1{print $1}' || true)
    [ "$got" = "$ip" ] || echo "Atansyon: $dom montre sou '${got:-anyen}', men sèvè a se $ip. HTTPS ap mache lè DNS la bon."
  fi
  umask 077; printf 'SITE=%s\nSETUP_CODE=%s\n' "${dom:-:80}" "$(od -An -tx1 -N6 /dev/urandom | tr -d ' \n')" > .env
elif [ -n "${1:-}" ]; then
  sed -i "s/^SITE=.*/SITE=$1/" .env
fi
grep -q '^TURN_SECRET=' .env || printf 'TURN_SECRET=%s\n' "$(od -An -tx1 -N24 /dev/urandom | tr -d ' \n')" >> .env
if grep -q '^TURN_IP=' .env; then sed -i "s/^TURN_IP=.*/TURN_IP=$ip/" .env; else echo "TURN_IP=$ip" >> .env; fi
. ./.env

mkdir -p data data-caddy; find data ! -user 1000 -exec chown -h 1000:1000 {} + # done ki soti sou yon lòt sèvè gen dwa pou yon lòt moun
if command -v ufw >/dev/null && ufw status | grep -q 'Status: active'; then
  say "M ap louvri pò yo nan pare-feu a"
  for p in 80/tcp 443 1935/tcp 8100:8119/tcp 9000:9019/udp 3478 49160:49200/udp; do ufw allow "$p" >/dev/null; done
fi

# Yon lòt lojisyèl ki pran pò nou yo (Apache, Nginx...) ta anpeche platfòm nan limen: pito n di sa klè davans.
if [ -z "$(docker compose ps -q web 2>/dev/null)" ] && command -v ss >/dev/null; then
  for p in 80 "${HTTPS_PORT:-443}" 1935 3478; do
    who=$(ss -Hltnp "sport = :$p" 2>/dev/null | sed -n 's/.*users:(("\([^"]*\)".*/\1/p' | head -1)
    [ -z "$(ss -Hltn "sport = :$p" 2>/dev/null)" ] || die "Pò $p deja okipe pa ${who:-yon lòt lojisyèl}. Etenn li (egzanp: systemctl disable --now ${who:-apache2}), epi relanse enstalasyon an."
  done
fi

say "M ap konstwi platfòm nan (kèk minit premye fwa a)"
docker compose build --pull
if [ ! -s data/tls/cert.pem ]; then
  # Sètifika pou antre ak IP a. Li pa janm chanje poukont li: app admin yo sonje anprent li.
  install -d -o 1000 -g 1000 -m 700 data/tls
  docker compose run --rm --no-deps -T --entrypoint openssl app req -x509 -newkey ec -pkeyopt ec_paramgen_curve:prime256v1 -nodes -days 3650 \
    -subj "/CN=$ip" -addext "subjectAltName=IP:$ip" -keyout /data/tls/key.pem -out /data/tls/cert.pem 2>/dev/null || die "Sètifika a pa vle fèt."
fi
docker compose up -d --remove-orphans

say "M ap tann li limen"
for _ in $(seq 60); do
  docker compose exec -T app node -e "fetch('http://127.0.0.1:8080/api/me').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))" 2>/dev/null && ok=1 && break; sleep 2
done
[ "${ok:-}" = 1 ] || { docker compose logs --tail 40 app; die "Platfòm nan pa limen. Gade mesaj ki anlè a."; }
case "$SITE" in :*) url="http://$ip";; *) url="https://$SITE";; esac
echo; echo "  Platfòm nan ap mache."; echo "  Panel:  $url/panel"
[ "$new" = 1 ] && echo "  Kòd enstalasyon:  $SETUP_CODE"
hp=${HTTPS_PORT:-443}; [ "$hp" = 443 ] && hp="" || hp=":$hp"
echo "  App admin nan yon navigatè:  $(case "$SITE" in :*) echo "https://$ip$hp";; *) echo "$url";; esac)/app"
case "$SITE" in :*)
  echo "  Koneksyon chifre san non domèn: https://$ip$hp. Navigatè a ap avèti w premye fwa a, paske sètifika a se pa w."
  echo "  Pou retire avètisman an, mete yon non domèn: sudo bash install.sh live.egzanp.com";;
esac; echo
