import { apiClient } from './api.client';
import type { AuthResponse, LoginDto, RegisterDto, User } from '../types/auth.types';

export interface PlatformOAuthProvider {
  provider: 'google' | 'facebook';
  name: string;
  enabled: boolean;
}

export interface PlatformOAuthCompleteDto {
  code: string;
  verifier: string;
  password?: string;
  linkToken?: string;
}

export interface PlatformOAuthLinkResponse {
  linked: boolean;
  provider: 'google' | 'facebook';
  user: User;
}

export const authService = {
  async login(dto: LoginDto): Promise<AuthResponse> {
    return apiClient<AuthResponse>('/auth/login', {
      method: 'POST',
      body: JSON.stringify(dto),
    });
  },

  async register(dto: RegisterDto): Promise<User> {
    return apiClient<User>('/auth/register', {
      method: 'POST',
      body: JSON.stringify(dto),
    });
  },

  async logout(): Promise<{ message: string }> {
    return apiClient<{ message: string }>('/auth/logout', {
      method: 'POST',
    });
  },

  async getMe(): Promise<User> {
    return apiClient<User>('/users/me');
  },

  async getPlatformOAuthProviders(): Promise<PlatformOAuthProvider[]> {
    return apiClient<PlatformOAuthProvider[]>('/auth/platform/oauth/providers');
  },

  async beginPlatformOAuth(
    provider: string,
    codeChallenge: string,
  ): Promise<{ startUrl: string }> {
    return apiClient<{ startUrl: string }>(
      `/auth/platform/oauth/${encodeURIComponent(provider.toLowerCase())}/begin`,
      {
        method: 'POST',
        body: JSON.stringify({ codeChallenge }),
      },
    );
  },

  async beginPlatformOAuthLink(
    provider: string,
    codeChallenge: string,
  ): Promise<{ startUrl: string }> {
    return apiClient<{ startUrl: string }>(
      `/auth/platform/oauth/${encodeURIComponent(provider.toLowerCase())}/link/begin`,
      {
        method: 'POST',
        body: JSON.stringify({ codeChallenge }),
      },
    );
  },

  async completePlatformOAuth(payload: PlatformOAuthCompleteDto): Promise<AuthResponse> {
    return apiClient<AuthResponse>('/auth/platform/oauth/complete', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async completePlatformOAuthLink(
    payload: PlatformOAuthCompleteDto,
  ): Promise<PlatformOAuthLinkResponse> {
    return apiClient<PlatformOAuthLinkResponse>('/auth/platform/oauth/complete', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },
};
