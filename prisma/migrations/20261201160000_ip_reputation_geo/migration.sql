-- Enriquecimiento geográfico de la reputación IP para completar la analítica.
ALTER TABLE "ip_reputation"
  ADD COLUMN "region" VARCHAR(255),
  ADD COLUMN "city" VARCHAR(255);
