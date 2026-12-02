-- Notas privadas compartidas: enlaces con token (solo hash) y comparticiones
-- directas con usuarios. La expiración es opcional (`NULL` = sin caducidad).
CREATE TABLE "note_private_shares" (
    "id" VARCHAR(255) NOT NULL,
    "note_id" VARCHAR(255) NOT NULL,
    "created_by" VARCHAR(255) NOT NULL,
    "kind" VARCHAR(8) NOT NULL,
    "token_hash" VARCHAR(64),
    "shared_with_user_id" VARCHAR(255),
    "label" VARCHAR(120),
    "expires_at" TIMESTAMPTZ(6),
    "revoked_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "last_viewed_at" TIMESTAMPTZ(6),
    "view_count" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "note_private_shares_pkey" PRIMARY KEY ("id")
);

-- Un token solo puede apuntar a una compartición. El hash es único y actúa
-- también como índice de búsqueda del endpoint público.
CREATE UNIQUE INDEX "note_private_shares_token_hash_key" ON "note_private_shares"("token_hash");
CREATE INDEX "note_private_shares_note_id_idx" ON "note_private_shares"("note_id");
CREATE INDEX "note_private_shares_shared_with_user_id_idx" ON "note_private_shares"("shared_with_user_id");
CREATE INDEX "note_private_shares_expires_at_idx" ON "note_private_shares"("expires_at");

ALTER TABLE "note_private_shares" ADD CONSTRAINT "note_private_shares_note_id_fkey" FOREIGN KEY ("note_id") REFERENCES "notes"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "note_private_shares" ADD CONSTRAINT "note_private_shares_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "note_private_shares" ADD CONSTRAINT "note_private_shares_shared_with_user_id_fkey" FOREIGN KEY ("shared_with_user_id") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;
