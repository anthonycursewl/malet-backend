-- Prompt caching + conversaciones persistentes del harness de IA.
-- Migración aditiva: no modifica las migraciones aplicadas del harness ni
-- tablas ajenas al contexto `ai`.

-- AlterTable: contadores de caché de prompt por evento de uso.
ALTER TABLE "ai_usage_events"
    ADD COLUMN "cached_input_tokens" INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN "cache_creation_input_tokens" INTEGER NOT NULL DEFAULT 0;

-- CreateTable: agrupador de corridas para restaurar un chat.
CREATE TABLE "ai_conversations" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "user_id" VARCHAR(255) NOT NULL,
    "title" VARCHAR(160) NOT NULL DEFAULT 'Nueva conversación',
    "provider_config_id" UUID,
    "model" VARCHAR(120),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "last_message_at" TIMESTAMPTZ(6),
    "archived_at" TIMESTAMPTZ(6),

    CONSTRAINT "ai_conversations_pkey" PRIMARY KEY ("id")
);

-- AlterTable: enlace de cada corrida con su conversación y contadores de caché.
ALTER TABLE "ai_runs"
    ADD COLUMN "conversation_id" UUID,
    ADD COLUMN "cached_input_tokens" INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN "cache_creation_input_tokens" INTEGER NOT NULL DEFAULT 0;

-- CreateIndex
CREATE INDEX "ai_conversations_user_id_archived_at_last_message_at_idx" ON "ai_conversations"("user_id", "archived_at", "last_message_at");

-- CreateIndex
CREATE INDEX "ai_conversations_user_id_updated_at_idx" ON "ai_conversations"("user_id", "updated_at");

-- CreateIndex
CREATE INDEX "ai_runs_user_id_conversation_id_created_at_idx" ON "ai_runs"("user_id", "conversation_id", "created_at");

-- AddForeignKey
ALTER TABLE "ai_conversations" ADD CONSTRAINT "ai_conversations_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ai_runs" ADD CONSTRAINT "ai_runs_conversation_id_fkey" FOREIGN KEY ("conversation_id") REFERENCES "ai_conversations"("id") ON DELETE SET NULL ON UPDATE CASCADE;
