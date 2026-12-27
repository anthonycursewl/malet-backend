-- Feedback de respuestas del agente (like/dislike). MigraciA3n aditiva: no
-- modifica tablas existentes fuera del contexto `ai`.

CREATE TABLE "ai_feedback" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "user_id" VARCHAR(255) NOT NULL,
    "run_id" UUID,
    "message_id" VARCHAR(128) NOT NULL,
    "type" VARCHAR(16) NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ai_feedback_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "ai_feedback_user_id_message_id_key" ON "ai_feedback"("user_id", "message_id");
CREATE INDEX "ai_feedback_user_id_run_id_idx" ON "ai_feedback"("user_id", "run_id");
CREATE INDEX "ai_feedback_run_id_idx" ON "ai_feedback"("run_id");

ALTER TABLE "ai_feedback" ADD CONSTRAINT "ai_feedback_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ai_feedback" ADD CONSTRAINT "ai_feedback_run_id_fkey" FOREIGN KEY ("run_id") REFERENCES "ai_runs"("id") ON DELETE SET NULL ON UPDATE CASCADE;
