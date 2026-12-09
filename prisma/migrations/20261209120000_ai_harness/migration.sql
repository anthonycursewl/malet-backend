-- AI harness: conexiones BYOK cifradas y uso por ejecución.

-- CreateTable
CREATE TABLE "ai_provider_configs" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "user_id" VARCHAR(255) NOT NULL,
    "provider" VARCHAR(40) NOT NULL,
    "api_format" VARCHAR(16) NOT NULL DEFAULT 'openai',
    "label" VARCHAR(80) NOT NULL,
    "model" VARCHAR(120) NOT NULL,
    "base_url" VARCHAR(500),
    "api_key_ciphertext" TEXT NOT NULL,
    "api_key_iv" VARCHAR(64) NOT NULL,
    "api_key_tag" VARCHAR(64) NOT NULL,
    "api_key_last4" VARCHAR(8) NOT NULL,
    "is_default" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deleted_at" TIMESTAMPTZ(6),

    CONSTRAINT "ai_provider_configs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ai_usage_events" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "user_id" VARCHAR(255) NOT NULL,
    "run_id" VARCHAR(64) NOT NULL,
    "provider" VARCHAR(40) NOT NULL,
    "model" VARCHAR(120) NOT NULL,
    "input_tokens" INTEGER NOT NULL DEFAULT 0,
    "output_tokens" INTEGER NOT NULL DEFAULT 0,
    "total_tokens" INTEGER NOT NULL DEFAULT 0,
    "tool_calls" INTEGER NOT NULL DEFAULT 0,
    "latency_ms" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ai_usage_events_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ai_provider_configs_user_id_label_idx" ON "ai_provider_configs"("user_id", "label");

-- CreateIndex
CREATE INDEX "ai_provider_configs_user_id_deleted_at_idx" ON "ai_provider_configs"("user_id", "deleted_at");

-- CreateIndex
CREATE INDEX "ai_usage_events_user_id_created_at_idx" ON "ai_usage_events"("user_id", "created_at");

-- CreateIndex
CREATE INDEX "ai_usage_events_provider_model_created_at_idx" ON "ai_usage_events"("provider", "model", "created_at");

-- AddForeignKey
ALTER TABLE "ai_provider_configs" ADD CONSTRAINT "ai_provider_configs_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ai_usage_events" ADD CONSTRAINT "ai_usage_events_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;
