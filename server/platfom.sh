#!/bin/sh
# platfom: jere platfòm nan depi tèminal la, sou nenpòt òdinatè ki gen sh ak curl.
# platfom help / platfom èd pou tout kòmand yo.
set -u
CONF="${PLATFOM_CONF:-${XDG_CONFIG_HOME:-$HOME/.config}/platfom.conf}"
URL="${PLATFOM_URL:-}"; KEY="${PLATFOM_KEY:-}"
if [ -r "$CONF" ]; then
  [ -n "$URL" ] || URL=$(sed -n 's/^url=//p' "$CONF"); [ -n "$KEY" ] || KEY=$(sed -n 's/^key=//p' "$CONF")
fi
die() { echo "platfom: $*" >&2; exit 1; }

help() { cat <<'H'
platfom konfig URL [KLE]              config   sere adrès platfòm nan ak kle API a
platfom estati                        status   chèn yo ak sèvè a
platfom chèn                          channels lis chèn yo
platfom chèn limen|kanpe|relanse X    on|off|restart
platfom chèn jounal X                 logs     jounal yon chèn
platfom sote X                        skip     sote tit la
platfom fil X                         queue    sa k ap jwe ak sa k ap vini
platfom medya X                       media    fichye yon chèn
platfom monte X fichye...             upload   monte fichye
platfom kopi [kounye a]               backups  [now]
platfom sèvis relanse ID              service restart ID
platfom suiv                          watch    evènman an dirèk
platfom lo fichye.json                batch    anpil aksyon nan yon sèl demann
platfom api METÒD /adrès [JSON]       api      nenpòt fonksyon API a
X se adrès kout chèn nan, egzanp: tanbou-tv
H
}
ready() { [ -n "$URL" ] && [ -n "$KEY" ] || die "Kòmanse ak: platfom konfig https://adrès-ou"; }
# Kle a pase pa yon fichye konfigirasyon curl, pou lòt moun sou menm machin nan pa wè l nan lis pwosesis yo.
req() { # METÒD /adrès [kò]
  ready; m=$1; p=$2; t=$(mktemp) || exit 1; b=""; [ $# -gt 2 ] && { b=$(mktemp) || exit 1; printf '%s' "$3" > "$b"; }
  s=$(curl -sS -K - -o "$t" -w '%{http_code}' -X "$m" -H 'x-lang: ht' ${b:+-H 'content-type: application/json' --data-binary "@$b"} "$URL/api/v1$p" <<K
header = "authorization: Bearer $KEY"
K
) || { rm -f "$t" ${b:+"$b"}; exit 1; }
  [ -z "$b" ] || rm -f "$b"
  if [ "$s" -ge 400 ] 2>/dev/null; then sed 's/.*"error":"\([^"]*\)".*/\1/' "$t" >&2; echo " ($s)" >&2; rm -f "$t"; exit 1; fi
  cat "$t"; rm -f "$t"
}
power() { [ -n "${2:-}" ] || die "Ki chèn?"; req POST "/channels/$2/power?fmt=txt" "{\"do\":\"$1\"}"; }
enc() { printf '%s' "$1" | od -An -v -tx1 | tr -d ' \n' | sed 's/../%&/g'; }

c=${1:-help}; [ $# -gt 0 ] && shift
case "$c" in
  help|èd|ed|-h|--help) help ;;
  konfig|config)
    [ -n "${1:-}" ] || die "platfom konfig URL [KLE]"
    u=${1%/}; case "$u" in http://*|https://*) ;; *) u="https://$u" ;; esac
    k=${2:-}; if [ -z "$k" ]; then printf 'Kle API: ' >&2; stty -echo 2>/dev/null; read -r k; stty echo 2>/dev/null; echo >&2; fi
    case "$k" in pk_*) ;; *) die "Kle a dwe kòmanse ak pk_" ;; esac
    case "$k$u" in *'"'*|*'\'*) die "Adrès la oswa kle a pa bon" ;; esac
    URL=$u; KEY=$k; req GET '/?fmt=txt&cols=version,time' >/dev/null
    mkdir -p "$(dirname "$CONF")"; (umask 077; printf 'url=%s\nkey=%s\n' "$u" "$k" > "$CONF"); chmod 600 "$CONF"; echo "OK: $u" ;;
  estati|status) req GET '/channels?fmt=txt&cols=slug,name,type,status,viewers,title'; echo; req GET '/system?fmt=txt&pick=services&cols=id,title,state,cpu' ;;
  chèn|chen|channels|channel)
    a=${1:-}; case "$a" in
      '') req GET '/channels?fmt=txt&cols=id,slug,name,type,status' ;;
      limen|on|start) power on "${2:-}" ;; kanpe|off|stop) power off "${2:-}" ;; relanse|restart) power restart "${2:-}" ;;
      jounal|logs) [ -n "${2:-}" ] || die "Ki chèn?"; req GET "/channels/$2/logs?fmt=txt&cols=t,level,src,msg&wide=1" ;;
      *) die "Kòmand sa a pa egziste: chèn $a" ;;
    esac ;;
  sote|skip) [ -n "${1:-}" ] || die "Ki chèn?"; req POST "/channels/$1/skip?fmt=txt" '{}' ;;
  fil|queue) [ -n "${1:-}" ] || die "Ki chèn?"; req GET "/channels/$1/live?fmt=txt&cols=status,title,artist,viewers"; echo; req GET "/channels/$1/live?fmt=txt&pick=next&cols=qid,title,artist,at" ;;
  medya|media) [ -n "${1:-}" ] || die "Ki chèn?"; req GET "/channels/$1/media?fmt=txt&cols=id,title,artist,duration,status" ;;
  monte|upload)
    ready; x=${1:-}; [ $# -gt 1 ] || die "platfom monte CHÈN fichye..."; shift
    for f in "$@"; do [ -f "$f" ] || die "Pa jwenn $f"; echo "$f"
      curl -fS --progress-bar -K - -X PUT -T "$f" -o /dev/null "$URL/api/v1/channels/$x/upload?name=$(enc "$(basename "$f")")" <<K || exit 1
header = "authorization: Bearer $KEY"
K
    done ;;
  kopi|backups|backup) case "${1:-}" in '') req GET '/backups?fmt=txt&cols=id,t,size' ;; kounye|now) req POST '/backups?fmt=txt' '{}' ;; *) die "Kòmand sa a pa egziste: kopi $1" ;; esac ;;
  sèvis|sevis|service) [ -n "${2:-}" ] || die "platfom sèvis relanse ID"; case "$2" in *[!A-Za-z0-9_-]*) die "ID a pa bon" ;; esac; req POST '/system/restart?fmt=txt' "{\"id\":\"$2\"}" ;;
  suiv|watch) ready; curl -sSN -K - "$URL/api/v1/events" <<K | sed -un 's/^data: //p'
header = "authorization: Bearer $KEY"
K
    ;;
  lo|batch) [ -r "${1:-}" ] || die "platfom lo fichye.json"; req POST '/batch' "$(cat "$1")"; echo ;;
  api) [ $# -ge 2 ] || die "platfom api GET /channels"; if [ $# -gt 2 ]; then req "$1" "$2" "$3"; else req "$1" "$2"; fi; echo ;;
  *) die "Kòmand sa a pa egziste: $c. Tape: platfom èd" ;;
esac
