CREATE EXTENSION IF NOT EXISTS "pgcrypto";

CREATE TABLE IF NOT EXISTS users (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email         TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS documents (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name       TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_documents_user ON documents(user_id) WHERE deleted_at IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS uq_documents_user_name_live
  ON documents(user_id, name) WHERE deleted_at IS NULL;

CREATE TABLE IF NOT EXISTS document_versions (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  document_id     UUID NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
  version_no      INTEGER NOT NULL,
  filename        TEXT NOT NULL,
  mime            TEXT NOT NULL,
  bytes           BIGINT NOT NULL,
  sha256          TEXT NOT NULL,
  storage_path    TEXT NOT NULL,
  status          TEXT NOT NULL CHECK (status IN ('pending','parsing','embedding','ready','failed')),
  status_error    TEXT,
  used_ocr        BOOLEAN NOT NULL DEFAULT false,
  chunk_count     INTEGER NOT NULL DEFAULT 0,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (document_id, version_no)
);
CREATE INDEX IF NOT EXISTS idx_versions_doc ON document_versions(document_id);

CREATE TABLE IF NOT EXISTS chunks (
  id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  document_version_id  UUID NOT NULL REFERENCES document_versions(id) ON DELETE CASCADE,
  ord                  INTEGER NOT NULL,
  page_from            INTEGER NOT NULL,
  page_to              INTEGER NOT NULL,
  char_from            INTEGER NOT NULL,
  char_to              INTEGER NOT NULL,
  source               TEXT NOT NULL CHECK (source IN ('text','ocr')),
  text                 TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_chunks_version ON chunks(document_version_id);

CREATE TABLE IF NOT EXISTS chat_sessions (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title      TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_sessions_user ON chat_sessions(user_id);

CREATE TABLE IF NOT EXISTS chat_messages (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id UUID NOT NULL REFERENCES chat_sessions(id) ON DELETE CASCADE,
  role       TEXT NOT NULL CHECK (role IN ('user','assistant')),
  content    TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_messages_session ON chat_messages(session_id);

CREATE TABLE IF NOT EXISTS message_citations (
  message_id UUID NOT NULL REFERENCES chat_messages(id) ON DELETE CASCADE,
  chunk_id   UUID NOT NULL REFERENCES chunks(id) ON DELETE CASCADE,
  ord        INTEGER NOT NULL,
  score      DOUBLE PRECISION NOT NULL,
  PRIMARY KEY (message_id, chunk_id)
);
