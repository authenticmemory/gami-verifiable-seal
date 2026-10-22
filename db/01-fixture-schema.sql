-- LOCAL FIXTURE ONLY. NOT A MIGRATION.
--
-- A copy of the part of gami-app's schema this service reads (gami-app@ff7ff3e,
-- gami-webapp/src/lib/db/schema.ts), for the disposable Postgres in docker-compose.yml.
-- gami-app owns the real tables; this service never creates or alters them anywhere else.
-- If gami-app changes any of this, update specs/reference/gami-app-contract.md and this file together.
--
-- A few columns outside the contract (institutions.name, preview_hosts, gprs.filename) are kept so the
-- read-only role's column grants can be shown to refuse them.

CREATE TABLE institutions (
  id             serial PRIMARY KEY,
  name           text NOT NULL,
  -- Nullable, no default: NULL means "no websites" (see gami-app schema.ts).
  embed_domains  text[],
  preview_hosts  text[],
  created_at     timestamp NOT NULL DEFAULT now()
);

CREATE TABLE gprs (
  id              text PRIMARY KEY,
  institution_id  integer NOT NULL REFERENCES institutions(id),
  data            text NOT NULL,
  status          text NOT NULL,          -- unsigned | signed | stamped | upgraded
  filename        text DEFAULT '',
  file_hash       text DEFAULT '',
  created_at      text NOT NULL
);

CREATE INDEX gprs_file_hash_idx ON gprs (file_hash);
-- Must stay byte-for-byte gami-app's expression; the seal's file-id query uses the same one.
CREATE INDEX idx_gprs_memarc_file_id
  ON gprs (((((data)::jsonb -> 'subject') -> 'metadata') ->> 'memarc_file_id'));
