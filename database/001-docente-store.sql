CREATE TABLE IF NOT EXISTS docente_store (
  key text PRIMARY KEY,
  data jsonb NOT NULL,
  etag text NOT NULL
);
