CREATE TYPE "OAuthCredentialMode" AS ENUM ('APP_CONFIGURED', 'SHARED');

ALTER TABLE "oauth_providers"
ADD COLUMN "credentialMode" "OAuthCredentialMode" NOT NULL DEFAULT 'APP_CONFIGURED';
