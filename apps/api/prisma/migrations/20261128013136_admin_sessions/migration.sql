-- BE-03: admin sessiyalari (cookie tokenining SHA-256 hash'i)

-- CreateTable
CREATE TABLE "admin_sessions" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "admin_id" INTEGER NOT NULL,
    "token_hash" CHAR(64) NOT NULL,
    "remember" BOOLEAN NOT NULL DEFAULT false,
    "ip" VARCHAR(45),
    "user_agent" VARCHAR(500),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "last_used_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "absolute_expires_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "admin_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "admin_sessions_token_hash_key" ON "admin_sessions"("token_hash");

-- CreateIndex
CREATE INDEX "admin_sessions_admin_id_idx" ON "admin_sessions"("admin_id");

-- CreateIndex
CREATE INDEX "admin_sessions_expires_at_idx" ON "admin_sessions"("expires_at");

-- AddForeignKey
ALTER TABLE "admin_sessions" ADD CONSTRAINT "admin_sessions_admin_id_fkey" FOREIGN KEY ("admin_id") REFERENCES "admin_users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Sessiya muddati mantiqan to'g'ri bo'lishi kerak
ALTER TABLE "admin_sessions"
  ADD CONSTRAINT "admin_sessions_expiry_valid" CHECK ("expires_at" <= "absolute_expires_at" AND "absolute_expires_at" > "created_at"),
  ADD CONSTRAINT "admin_sessions_token_hash_hex" CHECK ("token_hash" ~ '^[0-9a-f]{64}$');
