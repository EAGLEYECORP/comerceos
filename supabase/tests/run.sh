#!/usr/bin/env bash
# Apply every migration to a fresh database and run the SQL test suites.
# Usage: DATABASE_URL=postgresql://postgres:postgres@localhost:5432/postgres bash supabase/tests/run.sh
# Needs Postgres 15+ with pgvector. The target database is dropped and recreated.
set -euo pipefail
cd "$(dirname "$0")/.."
: "${DATABASE_URL:?set DATABASE_URL to a Postgres server URL}"
TEST_DB="${TEST_DB:-commerceos_test}"
ADMIN_URL="$DATABASE_URL"
TEST_URL="${DATABASE_URL%/*}/$TEST_DB"

psql "$ADMIN_URL" -qX -v ON_ERROR_STOP=1 -c "drop database if exists $TEST_DB" -c "create database $TEST_DB"
psql "$TEST_URL" -qX -v ON_ERROR_STOP=1 -f tests/_supabase_stub.sql
for f in migrations/*.sql; do
  echo "→ migrate $(basename "$f")"
  psql "$TEST_URL" -qX -v ON_ERROR_STOP=1 -f "$f"
done
status=0
for t in tests/[0-9]*_*.sql; do
  echo "→ test $(basename "$t")"
  if psql "$TEST_URL" -qX -v ON_ERROR_STOP=1 -f "$t"; then echo "  ✓ passed"; else echo "  ✗ FAILED"; status=1; fi
done
exit $status
