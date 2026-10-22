#!/bin/sh
# LOCAL FIXTURE ONLY. Creates the service's read-only role exactly as production does
# (specs/reference/gami-app-contract.md), so local runs hit the same grants.
set -eu
: "${SEAL_RO_PASSWORD:?SEAL_RO_PASSWORD must be set}"

psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" \
  -v ro_password="$SEAL_RO_PASSWORD" -v db_name="$POSTGRES_DB" <<'SQL'
CREATE ROLE gami_seal_ro LOGIN PASSWORD :'ro_password';
GRANT CONNECT ON DATABASE :"db_name" TO gami_seal_ro;
GRANT USAGE ON SCHEMA public TO gami_seal_ro;
GRANT SELECT (id, institution_id, data, status, file_hash, created_at) ON gprs TO gami_seal_ro;
GRANT SELECT (id, embed_domains) ON institutions TO gami_seal_ro;
ALTER ROLE gami_seal_ro SET default_transaction_read_only = on;
SQL
