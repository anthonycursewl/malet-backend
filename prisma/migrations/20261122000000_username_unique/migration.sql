-- El username es único sin distinguir mayúsculas/minúsculas.
-- La base actual no tenía duplicados al aplicar esta migración.
CREATE UNIQUE INDEX "user_username_lower_unique"
ON "user" (lower("username"));
