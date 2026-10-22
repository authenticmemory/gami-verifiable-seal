-- LOCAL FIXTURE ONLY. Sample data for trying the service by hand (README, examples/).
-- Automated tests insert and delete their own rows and never depend on these (specs/testing.md rule 1).
--
-- Hashes are recognisable patterns, not real files: sha256:aaaa… is record "a", and so on.

INSERT INTO institutions (id, name, embed_domains) VALUES
  (1, 'Fixture Memorial Archive', ARRAY['memorial-archives.example', '*.museum.example']),
  (2, 'Fixture Archive Without Websites', NULL),
  (3, 'Fixture Co-Anchoring Archive', ARRAY['co-archive.example']);
SELECT setval('institutions_id_seq', 3);

-- Builds a minimal GPR document as text, with the fields the seal reads.
CREATE FUNCTION pg_temp.gpr(rec_id text, hash text, created text, metadata jsonb DEFAULT '{}')
RETURNS text LANGUAGE sql AS $$
  SELECT jsonb_build_object(
    'id', rec_id,
    'subject', jsonb_build_object('file_hash', hash, 'filename', 'fixture.jpg', 'metadata', metadata),
    'proof', jsonb_build_object('created', created, 'key_id', 'did:web:fixture.example#key-1')
  )::text
$$;

INSERT INTO gprs (id, institution_id, status, file_hash, created_at, data) VALUES
  -- a: stamped, has a file id, institution 1
  ('urn:uuid:00000000-0000-4000-8000-00000000000a', 1, 'stamped',
   'sha256:' || repeat('a', 64), '2026-01-10T10:00:00Z',
   pg_temp.gpr('urn:uuid:00000000-0000-4000-8000-00000000000a', 'sha256:' || repeat('a', 64),
               '2026-01-10T10:00:00Z', '{"memarc_file_id": "FILE-1001"}')),
  -- b: signed (Bitcoin confirmation pending)
  ('urn:uuid:00000000-0000-4000-8000-00000000000b', 1, 'signed',
   'sha256:' || repeat('b', 64), '2026-01-11T10:00:00Z',
   pg_temp.gpr('urn:uuid:00000000-0000-4000-8000-00000000000b', 'sha256:' || repeat('b', 64), '2026-01-11T10:00:00Z')),
  -- c: upgraded
  ('urn:uuid:00000000-0000-4000-8000-00000000000c', 1, 'upgraded',
   'sha256:' || repeat('c', 64), '2026-01-12T10:00:00Z',
   pg_temp.gpr('urn:uuid:00000000-0000-4000-8000-00000000000c', 'sha256:' || repeat('c', 64), '2026-01-12T10:00:00Z')),
  -- d: unsigned, never a seal
  ('urn:uuid:00000000-0000-4000-8000-00000000000d', 1, 'unsigned',
   'sha256:' || repeat('d', 64), '2026-01-13T10:00:00Z',
   pg_temp.gpr('urn:uuid:00000000-0000-4000-8000-00000000000d', 'sha256:' || repeat('d', 64), '2026-01-13T10:00:00Z')),
  -- e: stamped, but its institution lists no websites
  ('urn:uuid:00000000-0000-4000-8000-00000000000e', 2, 'stamped',
   'sha256:' || repeat('e', 64), '2026-01-14T10:00:00Z',
   pg_temp.gpr('urn:uuid:00000000-0000-4000-8000-00000000000e', 'sha256:' || repeat('e', 64), '2026-01-14T10:00:00Z')),
  -- f: the same file anchored by institutions 1 and 3
  ('urn:uuid:00000000-0000-4000-8000-0000000000f1', 1, 'stamped',
   'sha256:' || repeat('f', 64), '2026-01-15T10:00:00Z',
   pg_temp.gpr('urn:uuid:00000000-0000-4000-8000-0000000000f1', 'sha256:' || repeat('f', 64), '2026-01-15T10:00:00Z')),
  ('urn:uuid:00000000-0000-4000-8000-0000000000f3', 3, 'stamped',
   'sha256:' || repeat('f', 64), '2026-02-01T10:00:00Z',
   pg_temp.gpr('urn:uuid:00000000-0000-4000-8000-0000000000f3', 'sha256:' || repeat('f', 64), '2026-02-01T10:00:00Z')),
  -- 1: stamped, but the stored record names a different hash than its row
  ('urn:uuid:00000000-0000-4000-8000-000000000001', 1, 'stamped',
   'sha256:' || repeat('1', 64), '2026-01-16T10:00:00Z',
   pg_temp.gpr('urn:uuid:00000000-0000-4000-8000-000000000001', 'sha256:' || repeat('2', 64), '2026-01-16T10:00:00Z'));
