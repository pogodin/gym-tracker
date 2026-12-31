-- AI-5: requests the assistant cannot do wait here instead of in GitHub issues. One row per different request, with no
-- words and nobody's id: those stay in ai_request, which is deleted with the account. Rows are never deleted, so a
-- number is never given twice (a block in src/ui/blocks/catalog.ts names it).
CREATE TABLE IF NOT EXISTS request_queue (
  number INTEGER PRIMARY KEY,
  state TEXT NOT NULL DEFAULT 'new' CHECK (state IN ('new','started','declined','needs-owner','pr','failed')),
  catalog_version INTEGER NOT NULL, app_version TEXT NOT NULL,
  created_at INTEGER NOT NULL, started_at INTEGER);
ALTER TABLE ai_request ADD COLUMN missing TEXT;
