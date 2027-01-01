#!/usr/bin/env bash
# End-to-end test of the pilot db-backup service: starts the local-db PostGIS and db-backup from
# compose.pilot.yml in a throwaway Compose project, seeds sample rows, waits for the start-up
# backup, checks its checksum, restores it into a new database and compares the rows, then checks
# that old backups are pruned. Needs Docker with Compose; removes everything it created.
set -euo pipefail

root=$(cd "$(dirname "$0")/.." && pwd)
project="backup-test-$$"
env_file=$(mktemp)
cat > "$env_file" <<ENV
DB_NAME=race_tracker
DB_USERNAME=race_admin
DB_PASSWORD=$(od -An -N16 -tx1 /dev/urandom | tr -d ' \n')
DB_HOST_PORT=55435
REDIS_PASSWORD=unused
JWT_SECRET=unused
MFA_ENCRYPTION_KEY=unused
TICKET_SIGNING_SEED=unused
FRONTEND_URL=https://backup-test.invalid
STORAGE_PROVIDER=aws-s3
RFID_BACKEND_READER_KEY=unused
RFID_GATEWAY_LOCAL_TOKEN=unused
ENV

compose() {
  docker compose -p "$project" --env-file "$env_file" -f "$root/compose.pilot.yml" --profile local-db "$@"
}

cleanup() {
  compose down -v --remove-orphans >/dev/null 2>&1 || true
  rm -f "$env_file"
}
trap cleanup EXIT

fail() {
  echo "FAIL: $*" >&2
  compose logs db-backup >&2 || true
  exit 1
}

sql() {
  compose exec -T db psql -v ON_ERROR_STOP=1 -U race_admin -d "$1" -Atqc "$2"
}

compose up -d --wait db
sql race_tracker "create extension if not exists postgis;
  create table races (id bigint primary key, name text not null, course geometry(LineString, 4326));
  create table participants (id bigint primary key, race_id bigint references races(id), bib text);
  insert into races values (1, 'Backup 10K', st_geomfromtext('LINESTRING(31.05 -17.82, 31.06 -17.83)', 4326));
  insert into participants select g, 1, 'B' || g from generate_series(1, 250) g;"

compose up -d db-backup
for _ in $(seq 1 60); do
  compose exec -T db-backup test -f /backups/.last-success && break
  sleep 2
done
compose exec -T db-backup test -f /backups/.last-success || fail "no backup was written at start-up"

dump=$(compose exec -T db-backup sh -c 'ls -1 /backups/*.dump | tail -n 1')
name=$(basename "$dump")
echo "backup: $name"
compose exec -T db-backup sh -c 'find /backups/.last-success -mmin -1560 | grep -q .' || fail "health check does not pass"
[[ "$(compose exec -T db-backup date +%z)" == "+0200" ]] || fail "backup clock is not on Africa/Harare time"

compose exec -T db-backup sh /opt/backup/pilot-db-backup.sh restore "$name" race_tracker \
  && fail "restore over the live database was not refused"
compose exec -T db-backup sh /opt/backup/pilot-db-backup.sh restore "$name" race_tracker_restore \
  || fail "restore failed"
for check in "select count(*) from participants" \
             "select name || ' ' || round(st_length(course::geography)) from races where id = 1"; do
  source=$(sql race_tracker "$check")
  restored=$(sql race_tracker_restore "$check")
  [[ "$source" == "$restored" ]] || fail "restored data differs for '$check': $source vs $restored"
  echo "match: $check -> $restored"
done

compose exec -T db-backup sh -c 'touch -d "2000-01-01 00:00" /backups/race_tracker-20000101T000000Z.dump /backups/race_tracker-20000101T000000Z.dump.sha256'
compose exec -T db-backup sh /opt/backup/pilot-db-backup.sh once
compose exec -T db-backup test ! -e /backups/race_tracker-20000101T000000Z.dump || fail "old backup was not pruned"
count=$(compose exec -T db-backup sh -c 'ls -1 /backups/*.dump | wc -l')
[[ "$count" -ge 1 ]] || fail "recent backups were pruned"

echo "PASS: nightly backup, checksum, restore and pruning"
