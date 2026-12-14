import crypto from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { OAuthProviderType } from '../generated/prisma/enums.js';
import { AuthService } from './auth.service.js';
import { hasOAuthCredentials } from './oauth-config-policy.js';
import { getAuthPublicUrl, getPlatformOAuthCallbackUrl } from './oauth-public-url.js';
import { OAuthService, type NormalizedOAuthProfile } from './oauth.service.js';
import { SharedIdentityService } from './shared-identity.service.js';

export type PlatformOAuthIntent = 'login' | 'link';

interface PlatformOAuthTicket {
  intent: PlatformOAuthIntent;
  linkUserId?: string;
  provider: OAuthProviderType;
  challenge: string;
  expiresAt: number;
}

interface PlatformOAuthStatePayload {
  mode: 'platform';
  intent: PlatformOAuthIntent;
  linkUserId?: string;
  provider: OAuthProviderType;
  nonce: string;
  codeChallenge: string;
}

interface PendingStateEntry {
  expiresAt: number;
  upstreamCodeVerifier?: string;
}

interface PendingPlatformOAuthCode {
  intent: PlatformOAuthIntent;
  linkUserId?: string;
  provider: OAuthProviderType;
  providerScope: string;
  profile: NormalizedOAuthProfile;
  codeChallenge: string;
  expiresAt: number;
  attempts: number;
  busy: boolean;
  prompted: boolean;
}

const MAX_PENDING_ENTRIES = 10_000;
const TICKET_TTL_MS = 60_000;
const STATE_TTL_MS = 600_000;
const INITIAL_CODE_TTL_MS = 60_000;
const EXTENDED_LINK_CODE_TTL_MS = 300_000;
const MAX_PROOF_ATTEMPTS = 5;

function isAccountLinkRequiredError(error: unknown): boolean {
  if (!(error instanceof ConflictException)) return false;
  const response = error.getResponse();
  return typeof response === 'object' && response !== null && (response as any).code === 'ACCOUNT_LINK_REQUIRED';
}

@Injectable()
export class PlatformOAuthService {
  private readonly tickets = new Map<string, PlatformOAuthTicket>();
  private readonly pendingStates = new Map<string, PendingStateEntry>();
  private readonly pendingCodes = new Map<string, PendingPlatformOAuthCode>();

  constructor(
    private readonly jwtService: JwtService,
    private readonly oauthService: OAuthService,
    private readonly sharedIdentity: SharedIdentityService,
    private readonly authService: AuthService,
  ) {}

  private normalizeProvider(providerInput: string): OAuthProviderType {
    const upper = (providerInput || '').trim().toUpperCase();
    if (upper === OAuthProviderType.GOOGLE) return OAuthProviderType.GOOGLE;
    if (upper === OAuthProviderType.FACEBOOK) return OAuthProviderType.FACEBOOK;
    throw new BadRequestException(`Unsupported OAuth provider: ${providerInput}`);
  }

  private getCredentials(provider: OAuthProviderType): {
    configured: boolean;
    clientId: string;
    clientSecret: string;
    providerScope: string;
  } {
    if (provider === OAuthProviderType.GOOGLE) {
      const clientId = (process.env.ACCOUNT_GOOGLE_CLIENT_ID || '').trim();
      const clientSecret = (process.env.ACCOUNT_GOOGLE_CLIENT_SECRET || '').trim();
      return {
        configured: hasOAuthCredentials({ clientId, clientSecret }),
        clientId,
        clientSecret,
        providerScope: 'platform:google',
      };
    }

    const clientId = (process.env.ACCOUNT_FACEBOOK_CLIENT_ID || '').trim();
    const clientSecret = (process.env.ACCOUNT_FACEBOOK_CLIENT_SECRET || '').trim();
    return {
      configured: hasOAuthCredentials({ clientId, clientSecret }),
      clientId,
      clientSecret,
      providerScope: `platform:facebook:${clientId}`,
    };
  }

  private pruneExpired<T extends { expiresAt: number }>(map: Map<string, T>): void {
    const now = Date.now();
    for (const [key, value] of map) {
      if (value.expiresAt <= now) {
        map.delete(key);
      }
    }
  }

  private matchesStateCookie(queryState?: string, cookieState?: string): boolean {
    if (!queryState || !cookieState) return false;
    const expected = Buffer.from(encodeURIComponent(queryState));
    const actual = Buffer.from(cookieState);
    if (expected.length === actual.length && crypto.timingSafeEqual(expected, actual)) {
      return true;
    }
    const rawExpected = Buffer.from(queryState);
    return rawExpected.length === actual.length && crypto.timingSafeEqual(rawExpected, actual);
  }

  getPublicProviders(): { provider: 'google' | 'facebook'; name: string; enabled: boolean }[] {
    const google = this.getCredentials(OAuthProviderType.GOOGLE);
    const facebook = this.getCredentials(OAuthProviderType.FACEBOOK);
    return [
      { provider: 'google', name: 'Google', enabled: google.configured },
      { provider: 'facebook', name: 'Facebook', enabled: facebook.configured },
    ];
  }

  begin(
    providerInput: string,
    codeChallenge: string,
    options?: { intent?: PlatformOAuthIntent; linkUserId?: string },
  ): { startUrl: string } {
    const provider = this.normalizeProvider(providerInput);
    if (!codeChallenge || !/^[A-Za-z0-9_-]{43}$/.test(codeChallenge)) {
      throw new BadRequestException('S256 codeChallenge is required');
    }

    const credentials = this.getCredentials(provider);
    if (!credentials.configured) {
      throw new BadRequestException(`Platform ${provider} OAuth is not configured`);
    }

    const intent: PlatformOAuthIntent = options?.intent || 'login';
    if (intent === 'link' && !options?.linkUserId) {
      throw new UnauthorizedException('Platform session required for linking');
    }

    this.pruneExpired(this.tickets);
    if (this.tickets.size >= MAX_PENDING_ENTRIES) {
      throw new BadRequestException('Platform OAuth capacity exceeded');
    }

    const ticket = crypto.randomBytes(32).toString('base64url');
    this.tickets.set(ticket, {
      intent,
      ...(options?.linkUserId ? { linkUserId: options.linkUserId } : {}),
      provider,
      challenge: codeChallenge,
      expiresAt: Date.now() + TICKET_TTL_MS,
    });

    const base = getAuthPublicUrl();
    return {
      startUrl: `${base}/auth/platform/oauth/start?ticket=${encodeURIComponent(ticket)}`,
    };
  }

  async start(ticket?: string): Promise<{ url: string; state: string }> {
    if (!ticket) {
      throw new UnauthorizedException('Missing OAuth start ticket');
    }
    const entry = this.tickets.get(ticket);
    this.tickets.delete(ticket);
    if (!entry || entry.expiresAt <= Date.now()) {
      throw new UnauthorizedException('Invalid or expired OAuth start ticket');
    }

    const credentials = this.getCredentials(entry.provider);
    if (!credentials.configured) {
      throw new BadRequestException(`Platform ${entry.provider} OAuth is not configured`);
    }

    this.pruneExpired(this.pendingStates);
    if (this.pendingStates.size >= MAX_PENDING_ENTRIES) {
      throw new BadRequestException('Platform OAuth state capacity exceeded');
    }

    const nonce = crypto.randomUUID();
    const statePayload: PlatformOAuthStatePayload = {
      mode: 'platform',
      intent: entry.intent,
      ...(entry.linkUserId ? { linkUserId: entry.linkUserId } : {}),
      provider: entry.provider,
      nonce,
      codeChallenge: entry.challenge,
    };

    const state = await this.jwtService.signAsync(statePayload, { expiresIn: '10m' });

    let upstreamCodeVerifier: string | undefined;
    let upstreamCodeChallenge: string | undefined;
    if (entry.provider === OAuthProviderType.GOOGLE) {
      upstreamCodeVerifier = crypto.randomBytes(32).toString('base64url');
      upstreamCodeChallenge = crypto
        .createHash('sha256')
        .update(upstreamCodeVerifier)
        .digest('base64url');
    }

    this.pendingStates.set(nonce, {
      expiresAt: Date.now() + STATE_TTL_MS,
      ...(upstreamCodeVerifier ? { upstreamCodeVerifier } : {}),
    });

    const callbackUrl = getPlatformOAuthCallbackUrl(entry.provider);
    const url = this.oauthService.buildProviderAuthorizationUrl({
      provider: entry.provider,
      clientId: credentials.clientId,
      callbackUrl,
      state,
      ...(upstreamCodeChallenge ? { codeChallenge: upstreamCodeChallenge } : {}),
    });

    return { url, state };
  }

  async handleCallback(
    providerInput: string,
    query: { code?: string; state?: string; error?: string; error_description?: string },
    cookieState?: string,
  ): Promise<{ redirectUrl: string }> {
    const provider = this.normalizeProvider(providerInput);

    if (!this.matchesStateCookie(query.state, cookieState)) {
      throw new UnauthorizedException('OAuth browser session mismatch');
    }

    let statePayload: PlatformOAuthStatePayload;
    try {
      statePayload = await this.jwtService.verifyAsync<PlatformOAuthStatePayload>(query.state!);
    } catch {
      throw new UnauthorizedException('Invalid or expired OAuth state');
    }

    if (
      statePayload.mode !== 'platform' ||
      statePayload.provider !== provider ||
      !statePayload.nonce ||
      !statePayload.codeChallenge
    ) {
      throw new UnauthorizedException('OAuth state payload mismatch');
    }

    const pendingState = this.pendingStates.get(statePayload.nonce);
    this.pendingStates.delete(statePayload.nonce);
    if (!pendingState || pendingState.expiresAt <= Date.now()) {
      throw new UnauthorizedException('OAuth state was consumed or expired');
    }

    const baseUrl =
      statePayload.intent === 'link' ? `${getAuthPublicUrl()}/console/account` : `${getAuthPublicUrl()}/`;
    const redirectWithError = (errorCode: string) => {
      const target = new URL(baseUrl);
      target.searchParams.set('platform_oauth_error', errorCode);
      return { redirectUrl: target.toString() };
    };

    if (query.error) {
      return redirectWithError('oauth_cancelled');
    }
    if (!query.code) {
      return redirectWithError('oauth_failed');
    }

    const credentials = this.getCredentials(provider);
    if (!credentials.configured) {
      return redirectWithError('oauth_failed');
    }

    let profile: NormalizedOAuthProfile;
    try {
      profile = await this.oauthService.exchangeCodeForProfile(
        provider,
        query.code,
        credentials.clientId,
        credentials.clientSecret,
        getPlatformOAuthCallbackUrl(provider),
        pendingState.upstreamCodeVerifier,
      );
    } catch {
      return redirectWithError('oauth_failed');
    }

    if (provider === OAuthProviderType.GOOGLE && !profile.isEmailVerified) {
      return redirectWithError('oauth_email_unverified');
    }

    this.pruneExpired(this.pendingCodes);
    if (this.pendingCodes.size >= MAX_PENDING_ENTRIES) {
      return redirectWithError('oauth_failed');
    }

    const code = crypto.randomBytes(32).toString('base64url');
    this.pendingCodes.set(code, {
      intent: statePayload.intent,
      ...(statePayload.linkUserId ? { linkUserId: statePayload.linkUserId } : {}),
      provider,
      providerScope: credentials.providerScope,
      profile,
      codeChallenge: statePayload.codeChallenge,
      expiresAt: Date.now() + INITIAL_CODE_TTL_MS,
      attempts: 0,
      busy: false,
      prompted: false,
    });

    const target = new URL(baseUrl);
    target.searchParams.set('platform_oauth_code', code);
    return { redirectUrl: target.toString() };
  }

  async complete(input: {
    code: unknown;
    verifier: unknown;
    password?: string;
    linkToken?: string;
  }) {
    if (
      typeof input.code !== 'string' ||
      !input.code ||
      typeof input.verifier !== 'string' ||
      !/^[A-Za-z0-9._~-]{43,128}$/.test(input.verifier)
    ) {
      throw new UnauthorizedException('Invalid OAuth exchange confirmation');
    }

    const pending = this.pendingCodes.get(input.code);
    const challenge = crypto.createHash('sha256').update(input.verifier).digest('base64url');
    if (
      !pending ||
      pending.busy ||
      pending.expiresAt <= Date.now() ||
      pending.codeChallenge !== challenge
    ) {
      throw new UnauthorizedException('Invalid or expired OAuth confirmation code');
    }

    pending.busy = true;
    try {
      if (pending.intent === 'link') {
        if (!input.linkToken) {
          throw new UnauthorizedException('Platform session required for account linking');
        }
        const user = await this.sharedIdentity.resolvePlatformUser(
          {
            provider: pending.provider,
            providerScope: pending.providerScope,
            profile: pending.profile,
          },
          { linkToken: input.linkToken },
          { expectedUserId: pending.linkUserId },
        );
        this.pendingCodes.delete(input.code);
        return {
          linked: true,
          provider: pending.provider.toLowerCase(),
          user,
        };
      }

      const user = await this.sharedIdentity.resolvePlatformUser(
        {
          provider: pending.provider,
          providerScope: pending.providerScope,
          profile: pending.profile,
        },
        {
          ...(input.password ? { password: input.password } : {}),
          ...(input.linkToken ? { linkToken: input.linkToken } : {}),
        },
      );
      const session = await this.authService.issuePlatformSession(user);
      this.pendingCodes.delete(input.code);
      return session;
    } catch (error) {
      if (
        isAccountLinkRequiredError(error) &&
        !pending.prompted &&
        !input.password &&
        !input.linkToken
      ) {
        pending.prompted = true;
        pending.expiresAt = Math.max(pending.expiresAt, Date.now() + EXTENDED_LINK_CODE_TTL_MS);
      } else {
        pending.attempts += 1;
        if (pending.attempts >= MAX_PROOF_ATTEMPTS) {
          this.pendingCodes.delete(input.code);
        } else if (isAccountLinkRequiredError(error)) {
          pending.expiresAt = Math.max(pending.expiresAt, Date.now() + EXTENDED_LINK_CODE_TTL_MS);
        }
      }
      throw error;
    } finally {
      pending.busy = false;
    }
  }
}
