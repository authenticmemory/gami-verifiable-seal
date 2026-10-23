-- Read-only role for the seal service (specs/reference/gami-app-contract.md).
--
-- Run ONCE, by an operator, as a superuser on GAMI's database. The service never runs this.
--
--   docker exec -i <gami postgres container> \
--     psql -v ON_ERROR_STOP=1 -U <superuser> -d gami -v ro_password='<new password>' < ops/readonly-role.sql
--
-- Column-level grants: the role can read exactly the columns the contract lists, so a query that
-- reaches for anything else fails loudly instead of quietly widening what the seal can see.
-- If gami-app adds a column the seal needs, the contract, this file and a GRANT change together.

CREATE ROLE gami_seal_ro LOGIN PASSWORD :'ro_password';

GRANT CONNECT ON DATABASE gami TO gami_seal_ro;
GRANT USAGE ON SCHEMA public TO gami_seal_ro;

GRANT SELECT (id, institution_id, data, status, file_hash, created_at) ON gprs TO gami_seal_ro;
GRANT SELECT (id, embed_domains) ON institutions TO gami_seal_ro;

-- Second layer: even a transaction that forgets to ask is read-only.
ALTER ROLE gami_seal_ro SET default_transaction_read_only = on;
