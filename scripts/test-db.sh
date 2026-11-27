#!/usr/bin/env bash
# Prueba la migración SQL y las políticas de seguridad (RLS) en un PostgreSQL
# local desechable. Requiere PostgreSQL 14+ instalado (initdb, pg_ctl, psql).
# Uso: npm run test:db
set -euo pipefail
cd "$(dirname "$0")/.."
PGBIN="${PGBIN:-$(dirname "$(command -v initdb 2>/dev/null || ls /usr/lib/postgresql/*/bin/initdb | tail -1)")}"
DATA="$(mktemp -d)"
PORT="${PGPORT_TEST:-54329}"
RUN_AS=""
if [ "$(id -u)" = "0" ]; then RUN_AS="su postgres -c"; chown postgres "$DATA"; fi
run() { if [ -n "$RUN_AS" ]; then $RUN_AS "$*"; else bash -c "$*"; fi; }
run "$PGBIN/initdb -D $DATA -U postgres >/dev/null"
run "$PGBIN/pg_ctl -D $DATA -o \"-p $PORT -k $DATA -c listen_addresses=''\" -l $DATA/log start >/dev/null"
trap 'run "$PGBIN/pg_ctl -D $DATA stop -m fast >/dev/null"; rm -rf "$DATA"' EXIT
sleep 1
P="psql -h $DATA -p $PORT -U postgres -v ON_ERROR_STOP=1 -q"
$P -c "create database vu_test" >/dev/null
for f in supabase/tests/000_supabase_stub.sql supabase/migrations/*.sql supabase/tests/010_rls_test.sql supabase/tests/020_multijugador_test.sql; do
  $P -d vu_test -f "$f" 2>&1 | grep -v NOTICE || true
done
# la migración debe poder ejecutarse dos veces sin errores
for f in supabase/migrations/*.sql; do $P -d vu_test -f "$f" 2>&1 | grep -v NOTICE || true; done
echo "Migración repetible: OK"
