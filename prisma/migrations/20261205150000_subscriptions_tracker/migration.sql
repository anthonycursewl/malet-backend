-- Suscripciones personales (tracker de gastos recurrentes).
-- Importes con 2 decimales, fechas de cobro date-only y borrado lógico.

CREATE TABLE "subscriptions" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "user_id" VARCHAR(255) NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "category" VARCHAR(32) NOT NULL,
    "plan" VARCHAR(120),
    "icon_url" VARCHAR(500),
    "amount" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "currency" VARCHAR(8) NOT NULL DEFAULT 'USD',
    "billing_cycle" VARCHAR(16) NOT NULL,
    "billing_day" INTEGER,
    "activation_date" DATE NOT NULL,
    "next_charge_date" DATE NOT NULL,
    "auto_renew" BOOLEAN NOT NULL DEFAULT true,
    "alert_days_before" INTEGER NOT NULL DEFAULT 3,
    "status" VARCHAR(16) NOT NULL DEFAULT 'active',
    "notes" TEXT,
    "last_charged_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deleted_at" TIMESTAMPTZ(6),

    CONSTRAINT "subscriptions_pkey" PRIMARY KEY ("id")
);

-- Próximos cobros del usuario y listados por estado/nombre.
CREATE INDEX "subscriptions_user_id_status_next_charge_date_idx"
    ON "subscriptions"("user_id", "status", "next_charge_date");
CREATE INDEX "subscriptions_user_id_deleted_at_idx"
    ON "subscriptions"("user_id", "deleted_at");
CREATE INDEX "subscriptions_user_id_name_idx"
    ON "subscriptions"("user_id", "name");

ALTER TABLE "subscriptions"
    ADD CONSTRAINT "subscriptions_user_id_fkey"
    FOREIGN KEY ("user_id") REFERENCES "user"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;
