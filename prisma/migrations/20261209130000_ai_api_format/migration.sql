-- Formato de API por conexión: openai (Chat Completions) o anthropic (Messages).
ALTER TABLE "ai_provider_configs" ADD COLUMN "api_format" VARCHAR(16) NOT NULL DEFAULT 'openai';
