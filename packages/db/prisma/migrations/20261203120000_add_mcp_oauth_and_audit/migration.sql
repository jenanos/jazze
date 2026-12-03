-- Additive only: OAuth provider tables and the audit trail for the MCP server
-- (docs/decisions/0001-mcp-i-stedet-for-llm-import.md). Rolling the application
-- back does not require dropping them.

-- CreateEnum
CREATE TYPE "mcp_oauth_client_registration_source" AS ENUM ('CLIENT_ID_METADATA', 'DYNAMIC', 'ADMIN');

-- CreateEnum
CREATE TYPE "mcp_oauth_client_status" AS ENUM ('ACTIVE', 'REVOKED');

-- CreateTable
CREATE TABLE "mcp_oauth_clients" (
    "id" VARCHAR(512) NOT NULL,
    "name" VARCHAR(200) NOT NULL,
    "redirect_uris" TEXT[],
    "grant_types" TEXT[],
    "response_types" TEXT[],
    "client_secret_hash" CHAR(64),
    "registration_source" "mcp_oauth_client_registration_source" NOT NULL,
    "status" "mcp_oauth_client_status" NOT NULL DEFAULT 'ACTIVE',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "last_used_at" TIMESTAMP(3),
    "expires_at" TIMESTAMP(3),
    "revoked_at" TIMESTAMP(3),

    CONSTRAINT "mcp_oauth_clients_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "mcp_oauth_authorization_requests" (
    "id" TEXT NOT NULL,
    "request_token_hash" CHAR(64) NOT NULL,
    "client_id" VARCHAR(512) NOT NULL,
    "user_id" TEXT,
    "redirect_uri" TEXT NOT NULL,
    "code_challenge" VARCHAR(128) NOT NULL,
    "code_challenge_method" VARCHAR(16) NOT NULL,
    "requested_scopes" TEXT[],
    "resource" TEXT NOT NULL,
    "state" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expires_at" TIMESTAMP(3) NOT NULL,
    "consumed_at" TIMESTAMP(3),
    "approved_at" TIMESTAMP(3),
    "rejected_at" TIMESTAMP(3),

    CONSTRAINT "mcp_oauth_authorization_requests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "mcp_oauth_authorization_codes" (
    "id" TEXT NOT NULL,
    "code_hash" CHAR(64) NOT NULL,
    "client_id" VARCHAR(512) NOT NULL,
    "user_id" TEXT NOT NULL,
    "redirect_uri" TEXT NOT NULL,
    "scopes" TEXT[],
    "resource" TEXT NOT NULL,
    "code_challenge" VARCHAR(128) NOT NULL,
    "code_challenge_method" VARCHAR(16) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expires_at" TIMESTAMP(3) NOT NULL,
    "consumed_at" TIMESTAMP(3),

    CONSTRAINT "mcp_oauth_authorization_codes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "mcp_oauth_grants" (
    "id" TEXT NOT NULL,
    "client_id" VARCHAR(512) NOT NULL,
    "user_id" TEXT NOT NULL,
    "scopes" TEXT[],
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "last_used_at" TIMESTAMP(3),
    "revoked_at" TIMESTAMP(3),

    CONSTRAINT "mcp_oauth_grants_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "mcp_oauth_refresh_tokens" (
    "id" TEXT NOT NULL,
    "token_hash" CHAR(64) NOT NULL,
    "grant_id" TEXT NOT NULL,
    "family_id" TEXT NOT NULL,
    "replaced_by_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expires_at" TIMESTAMP(3) NOT NULL,
    "last_used_at" TIMESTAMP(3),
    "consumed_at" TIMESTAMP(3),
    "revoked_at" TIMESTAMP(3),

    CONSTRAINT "mcp_oauth_refresh_tokens_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "mcp_audit_events" (
    "id" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "user_id" TEXT NOT NULL,
    "client_id" VARCHAR(512) NOT NULL,
    "tool_name" VARCHAR(100) NOT NULL,
    "resource_type" VARCHAR(50) NOT NULL,
    "resource_id" VARCHAR(255),
    "outcome" VARCHAR(32) NOT NULL,
    "correlation_id" UUID,
    "duration_ms" INTEGER NOT NULL,

    CONSTRAINT "mcp_audit_events_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "mcp_oauth_clients_client_secret_hash_key" ON "mcp_oauth_clients"("client_secret_hash");

-- CreateIndex
CREATE INDEX "mcp_oauth_clients_expires_at_idx" ON "mcp_oauth_clients"("expires_at");

-- CreateIndex
CREATE INDEX "mcp_oauth_clients_status_revoked_at_idx" ON "mcp_oauth_clients"("status", "revoked_at");

-- CreateIndex
CREATE UNIQUE INDEX "mcp_oauth_authorization_requests_request_token_hash_key" ON "mcp_oauth_authorization_requests"("request_token_hash");

-- CreateIndex
CREATE INDEX "mcp_oauth_authorization_requests_client_id_expires_at_idx" ON "mcp_oauth_authorization_requests"("client_id", "expires_at");

-- CreateIndex
CREATE INDEX "mcp_oauth_authorization_requests_user_id_expires_at_idx" ON "mcp_oauth_authorization_requests"("user_id", "expires_at");

-- CreateIndex
CREATE INDEX "mcp_oauth_authorization_requests_expires_at_idx" ON "mcp_oauth_authorization_requests"("expires_at");

-- CreateIndex
CREATE UNIQUE INDEX "mcp_oauth_authorization_codes_code_hash_key" ON "mcp_oauth_authorization_codes"("code_hash");

-- CreateIndex
CREATE INDEX "mcp_oauth_authorization_codes_client_id_expires_at_idx" ON "mcp_oauth_authorization_codes"("client_id", "expires_at");

-- CreateIndex
CREATE INDEX "mcp_oauth_authorization_codes_user_id_expires_at_idx" ON "mcp_oauth_authorization_codes"("user_id", "expires_at");

-- CreateIndex
CREATE INDEX "mcp_oauth_authorization_codes_expires_at_idx" ON "mcp_oauth_authorization_codes"("expires_at");

-- CreateIndex
CREATE INDEX "mcp_oauth_grants_user_id_revoked_at_idx" ON "mcp_oauth_grants"("user_id", "revoked_at");

-- CreateIndex
CREATE INDEX "mcp_oauth_grants_client_id_revoked_at_idx" ON "mcp_oauth_grants"("client_id", "revoked_at");

-- CreateIndex
CREATE UNIQUE INDEX "mcp_oauth_grants_user_id_client_id_key" ON "mcp_oauth_grants"("user_id", "client_id");

-- CreateIndex
CREATE UNIQUE INDEX "mcp_oauth_refresh_tokens_token_hash_key" ON "mcp_oauth_refresh_tokens"("token_hash");

-- CreateIndex
CREATE UNIQUE INDEX "mcp_oauth_refresh_tokens_replaced_by_id_key" ON "mcp_oauth_refresh_tokens"("replaced_by_id");

-- CreateIndex
CREATE INDEX "mcp_oauth_refresh_tokens_grant_id_revoked_at_idx" ON "mcp_oauth_refresh_tokens"("grant_id", "revoked_at");

-- CreateIndex
CREATE INDEX "mcp_oauth_refresh_tokens_family_id_revoked_at_idx" ON "mcp_oauth_refresh_tokens"("family_id", "revoked_at");

-- CreateIndex
CREATE INDEX "mcp_oauth_refresh_tokens_expires_at_idx" ON "mcp_oauth_refresh_tokens"("expires_at");

-- CreateIndex
CREATE INDEX "mcp_audit_events_user_id_created_at_idx" ON "mcp_audit_events"("user_id", "created_at");

-- CreateIndex
CREATE INDEX "mcp_audit_events_client_id_created_at_idx" ON "mcp_audit_events"("client_id", "created_at");

-- CreateIndex
CREATE INDEX "mcp_audit_events_created_at_idx" ON "mcp_audit_events"("created_at");

-- AddForeignKey
ALTER TABLE "mcp_oauth_authorization_requests" ADD CONSTRAINT "mcp_oauth_authorization_requests_client_id_fkey" FOREIGN KEY ("client_id") REFERENCES "mcp_oauth_clients"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "mcp_oauth_authorization_requests" ADD CONSTRAINT "mcp_oauth_authorization_requests_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "mcp_oauth_authorization_codes" ADD CONSTRAINT "mcp_oauth_authorization_codes_client_id_fkey" FOREIGN KEY ("client_id") REFERENCES "mcp_oauth_clients"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "mcp_oauth_authorization_codes" ADD CONSTRAINT "mcp_oauth_authorization_codes_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "mcp_oauth_grants" ADD CONSTRAINT "mcp_oauth_grants_client_id_fkey" FOREIGN KEY ("client_id") REFERENCES "mcp_oauth_clients"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "mcp_oauth_grants" ADD CONSTRAINT "mcp_oauth_grants_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "mcp_oauth_refresh_tokens" ADD CONSTRAINT "mcp_oauth_refresh_tokens_grant_id_fkey" FOREIGN KEY ("grant_id") REFERENCES "mcp_oauth_grants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "mcp_oauth_refresh_tokens" ADD CONSTRAINT "mcp_oauth_refresh_tokens_replaced_by_id_fkey" FOREIGN KEY ("replaced_by_id") REFERENCES "mcp_oauth_refresh_tokens"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "mcp_audit_events" ADD CONSTRAINT "mcp_audit_events_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

