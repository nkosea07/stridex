#!/bin/sh
# Nightly PostgreSQL backups for the pilot composition (service db-backup in compose.pilot.yml).
#
#   pilot-db-backup.sh once                   take one backup now
#   pilot-db-backup.sh schedule               take one at start (unless BACKUP_ON_START=false), then
#                                             one every day at BACKUP_AT (HH:MM in TZ, default 02:30)
#   pilot-db-backup.sh restore FILE NEW_DB    check FILE's checksum and restore it into NEW_DB, a new
#                                             database that must not exist yet
#
# Connection: PGHOST, PGPORT, PGDATABASE, PGUSER and DB_PASSWORD (or PGPASSWORD). Each backup is a
# pg_dump custom-format file in BACKUP_DIR (default /backups) with a .sha256 next to it. A dump is
# only kept after pg_restore can read its table of contents; files older than BACKUP_KEEP_DAYS
# (default 14) are removed, and .last-success records the newest good backup for the health check.
set -eu

BACKUP_DIR=${BACKUP_DIR:-/backups}
export PGPASSWORD="${PGPASSWORD:-${DB_PASSWORD:-}}"
BACKUP_AT=${BACKUP_AT:-02:30}
BACKUP_KEEP_DAYS=${BACKUP_KEEP_DAYS:-14}

log() {
  echo "$(date -u +%Y-%m-%dT%H:%M:%SZ) $*"
}

wait_for_database() {
  attempts=0
  until pg_isready -q; do
    attempts=$((attempts + 1))
    if [ "$attempts" -ge 60 ]; then
      log "database ${PGHOST:-localhost}:${PGPORT:-5432} is not ready"
      return 1
    fi
    sleep 5
  done
}

backup_once() {
  mkdir -p "$BACKUP_DIR"
  wait_for_database
  stamp=$(date -u +%Y%m%dT%H%M%SZ)
  name="${PGDATABASE:-postgres}-$stamp.dump"
  partial="$BACKUP_DIR/.$name.partial"
  rm -f "$partial"
  if ! pg_dump --format=custom --no-owner --file="$partial"; then
    rm -f "$partial"
    log "backup failed: pg_dump"
    return 1
  fi
  if ! pg_restore --list "$partial" >/dev/null; then
    rm -f "$partial"
    log "backup failed: the dump cannot be read back"
    return 1
  fi
  mv "$partial" "$BACKUP_DIR/$name"
  (cd "$BACKUP_DIR" && sha256sum "$name" > "$name.sha256")
  date -u +%Y-%m-%dT%H:%M:%SZ > "$BACKUP_DIR/.last-success"
  find "$BACKUP_DIR" -maxdepth 1 -type f \( -name '*.dump' -o -name '*.dump.sha256' \) \
    -mtime +"$BACKUP_KEEP_DAYS" -exec rm -f {} +
  log "backup written: $name ($(wc -c < "$BACKUP_DIR/$name") bytes)"
}

restore() {
  file=$1
  target=$2
  case "$file" in
    /*) ;;
    *) file="$BACKUP_DIR/$file" ;;
  esac
  [ -f "$file" ] || { log "no such backup: $file"; exit 2; }
  if [ "$target" = "${PGDATABASE:-}" ]; then
    log "refusing to restore over the live database $target; choose a new database name"
    exit 2
  fi
  if [ -f "$file.sha256" ]; then
    (cd "$(dirname "$file")" && sha256sum -c "$(basename "$file").sha256") || exit 1
  fi
  wait_for_database
  createdb "$target" || { log "could not create $target (it must not exist yet)"; exit 1; }
  pg_restore --no-owner --exit-on-error --dbname="$target" "$file"
  log "restored $(basename "$file") into $target"
}

schedule() {
  case "$BACKUP_AT" in
    [0-2][0-9]:[0-5][0-9]) ;;
    *) log "BACKUP_AT must be HH:MM, got '$BACKUP_AT'"; exit 2 ;;
  esac
  last_day=""
  if [ "${BACKUP_ON_START:-true}" = "true" ]; then
    backup_once || true
  fi
  log "next backups daily at $BACKUP_AT ${TZ:-UTC}, keeping $BACKUP_KEEP_DAYS days in $BACKUP_DIR"
  while :; do
    today=$(date +%Y-%m-%d)
    if [ "$(date +%H:%M)" = "$BACKUP_AT" ] && [ "$today" != "$last_day" ]; then
      last_day=$today
      backup_once || true
    fi
    sleep 20
  done
}

case "${1:-schedule}" in
  once) backup_once ;;
  schedule) schedule ;;
  restore) [ $# -eq 3 ] || { echo "usage: $0 restore FILE NEW_DB" >&2; exit 2; }; restore "$2" "$3" ;;
  *) echo "usage: $0 [once|schedule|restore FILE NEW_DB]" >&2; exit 2 ;;
esac
