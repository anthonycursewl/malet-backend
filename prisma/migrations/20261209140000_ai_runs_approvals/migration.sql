-- Corridas persistentes del harness de IA, transcrito de mensajes y
-- aprobaciones humanas para tools de escritura. Migración aditiva: no toca
-- tablas existentes ni las migraciones previas del harness.

-- CreateTable
CREATE TABLE "ai_runs" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "user_id" VARCHAR(255) NOT NULL,
    "status" VARCHAR(24) NOT NULL DEFAULT 'running',
    "provider" VARCHAR(40) NOT NULL,
    "api_format" VARCHAR(16) NOT NULL DEFAULT 'openai',
    "model" VARCHAR(120) NOT NULL,
    "provider_config_id" UUID,
    "locale" VARCHAR(8),
    "temperature" DOUBLE PRECISION,
    "max_tokens" INTEGER,
    "input_tokens" INTEGER NOT NULL DEFAULT 0,
    "output_tokens" INTEGER NOT NULL DEFAULT 0,
    "total_tokens" INTEGER NOT NULL DEFAULT 0,
    "tool_calls" INTEGER NOT NULL DEFAULT 0,
    "finish_reason" VARCHAR(32),
    "error_code" VARCHAR(64),
    "error_message" TEXT,
    "steps" JSONB,
    "events" JSONB,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completed_at" TIMESTAMPTZ(6),

    CONSTRAINT "ai_runs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ai_run_messages" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "run_id" UUID NOT NULL,
    "user_id" VARCHAR(255) NOT NULL,
    "sequence" INTEGER NOT NULL,
    "role" VARCHAR(16) NOT NULL,
    "content" TEXT,
    "reasoning" TEXT,
    "tool_call_id" VARCHAR(120),
    "tool_calls" JSONB,
    "name" VARCHAR(120),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ai_run_messages_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ai_approvals" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "run_id" UUID NOT NULL,
    "user_id" VARCHAR(255) NOT NULL,
    "tool_call_id" VARCHAR(120) NOT NULL,
    "tool_name" VARCHAR(120) NOT NULL,
    "arguments" JSONB NOT NULL,
    "status" VARCHAR(16) NOT NULL DEFAULT 'pending',
    "decision" VARCHAR(16),
    "reason" TEXT,
    "result" JSONB,
    "error" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "decided_at" TIMESTAMPTZ(6),
    "executed_at" TIMESTAMPTZ(6),

    CONSTRAINT "ai_approvals_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ai_runs_user_id_created_at_idx" ON "ai_runs"("user_id", "created_at");

-- CreateIndex
CREATE INDEX "ai_runs_user_id_status_idx" ON "ai_runs"("user_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "ai_run_messages_run_id_sequence_key" ON "ai_run_messages"("run_id", "sequence");

-- CreateIndex
CREATE INDEX "ai_run_messages_run_id_created_at_idx" ON "ai_run_messages"("run_id", "created_at");

-- CreateIndex
CREATE INDEX "ai_run_messages_user_id_created_at_idx" ON "ai_run_messages"("user_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "ai_approvals_run_id_tool_call_id_key" ON "ai_approvals"("run_id", "tool_call_id");

-- CreateIndex
CREATE INDEX "ai_approvals_user_id_status_idx" ON "ai_approvals"("user_id", "status");

-- CreateIndex
CREATE INDEX "ai_approvals_run_id_status_idx" ON "ai_approvals"("run_id", "status");

-- AddForeignKey
ALTER TABLE "ai_runs" ADD CONSTRAINT "ai_runs_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ai_run_messages" ADD CONSTRAINT "ai_run_messages_run_id_fkey" FOREIGN KEY ("run_id") REFERENCES "ai_runs"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ai_run_messages" ADD CONSTRAINT "ai_run_messages_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ai_approvals" ADD CONSTRAINT "ai_approvals_run_id_fkey" FOREIGN KEY ("run_id") REFERENCES "ai_runs"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ai_approvals" ADD CONSTRAINT "ai_approvals_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;
