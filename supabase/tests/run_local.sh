#!/usr/bin/env bash
# Prueba las migraciones y los permisos en una base PostgreSQL LOCAL y desechable (nunca toca Supabase).
# Uso:  bash supabase/tests/run_local.sh        (necesita PostgreSQL instalado; si lo ejecutas como root usa el usuario "postgres")
# Simula lo mínimo de Supabase (roles anon/authenticated, auth.uid(), auth.jwt()) y comprueba: esquema base → 001 → 002 → permisos → 002 down → 001 down.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
BIN="$(ls -d /usr/lib/postgresql/*/bin | tail -1)"
DIR="${PGTEST_DIR:-/tmp/pgtest-safebite}"
PORT="${PGTEST_PORT:-5544}"
RUN=""; if [ "$(id -u)" = 0 ]; then RUN="su postgres -c"; fi
sh() { if [ -n "$RUN" ]; then $RUN "$*"; else bash -c "$*"; fi; }

rm -rf "$DIR"; mkdir -p "$DIR"; if [ -n "$RUN" ]; then chown postgres "$DIR"; fi
cp "$ROOT"/supabase/schema.sql "$ROOT"/supabase/migrations/*.sql "$ROOT"/supabase/tests/*.sql "$DIR"/ 2>/dev/null || true
if [ -n "$RUN" ]; then chmod -R a+rX "$DIR"; fi
sh "$BIN/initdb -D $DIR/data -A trust >/dev/null"
sh "$BIN/pg_ctl -D $DIR/data -o '-p $PORT -k $DIR -c listen_addresses=' -l $DIR/log -w start >/dev/null"
trap 'sh "$BIN/pg_ctl -D $DIR/data -m immediate stop >/dev/null" || true' EXIT
P() { sh "$BIN/psql -h $DIR -p $PORT -v ON_ERROR_STOP=1 -X -q -o /dev/null -d scratch $*" 2>&1 | sed -E "s/^psql:[^ ]+ NOTICE:  //"; test "${PIPESTATUS[0]}" = 0; }
sh "$BIN/createdb -h $DIR -p $PORT scratch"

P "-f $DIR/00_stub.sql"
sed "s/TU_EMAIL/admin@test.local/" "$ROOT/supabase/schema.sql" > "$DIR/schema_test.sql"; chmod a+r "$DIR/schema_test.sql"
echo "== esquema base";            P "-f $DIR/schema_test.sql"
echo "== 001 up";                  P "-f $DIR/001_classification_model.sql"
echo "== 002 up";                  P "-f $DIR/002_verification_reports.sql"
echo "== 002 up (idempotencia)";   P "-f $DIR/002_verification_reports.sql" 2>&1 | grep -v NOTICE || true
echo "== permisos";                P "-f $DIR/10_permissions.sql"
echo "== 003 up";                  P "-f $DIR/003_security_costs.sql"
echo "== 003 up (idempotencia)";   P "-f $DIR/003_security_costs.sql" 2>&1 | grep -v NOTICE || true
echo "== seguridad 003";           P "-f $DIR/11_security.sql"
echo "== concurrencia de api_consume (30 peticiones paralelas, límite 5)"
P "-c \"update public.api_limits set daily_limit=5, monthly_limit=5 where op='photo'\""
for i in $(seq 1 30); do ( sh "$BIN/psql -h $DIR -p $PORT -X -q -t -A -d scratch -c \"set role service_role; select public.api_consume('photo','places.photo')\"" >> "$DIR/conc.out" 2>&1 ) & done; wait
OKS=$(grep -c '^ok$' "$DIR/conc.out" || true)
if [ "$OKS" != "5" ]; then echo "FALLO: esperaba 5 reservas y hubo $OKS"; sort "$DIR/conc.out" | uniq -c; exit 1; else echo "ok: exactamente 5 reservas de 30 intentos"; fi
echo "== 003 down (rechaza con datos)"
if P "-f $DIR/003_security_costs.down.sql" >/dev/null 2>&1; then echo "FALLO: 003 down debía negarse"; exit 1; else echo "ok: se niega"; fi
echo "== 003 down (forzado)";      P "-c \"set app.force_down='on'\" -f $DIR/003_security_costs.down.sql"
echo "== 003 up otra vez";         P "-f $DIR/003_security_costs.sql"
echo "== 003 down limpio";         P "-c \"set app.force_down='on'\" -f $DIR/003_security_costs.down.sql"
echo "== 002 down (rechaza con datos)"
if P "-f $DIR/002_verification_reports.down.sql" >/dev/null 2>&1; then echo "FALLO: el down debía negarse con datos"; exit 1; else echo "ok: se niega"; fi
echo "== 002 down (forzado)";      P "-c \"set app.force_down='on'\" -f $DIR/002_verification_reports.down.sql"
echo "== comprobación tras el down"; P "-f $DIR/20_after_down.sql"
echo "== 001 down (rechaza si hay nivel 0)"
if P "-f $DIR/001_classification_model.down.sql" >/dev/null 2>&1; then echo "FALLO: 001 down debía negarse"; exit 1; else echo "ok: se niega"; fi
P "-c \"delete from public.places where level = 0\""
echo "== 001 down";                P "-f $DIR/001_classification_model.down.sql"
echo "TODO OK"
