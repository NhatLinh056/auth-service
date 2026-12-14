export type Role = 'ADMIN' | 'USER';

export interface User {
  id: string;
  email: string | null;
  emailVerified?: boolean;
  emailVerifiedAt?: string | null;
  claimedEmail?: string | null;
  linkedPlatformProviders?: ('google' | 'facebook')[];
  name?: string | null;
  role: Role;
  tenantId?: string | null;
  createdAt?: string;
  updatedAt?: string;
}

export interface LoginDto {
  email: string;
  password: string;
}

export interface RegisterDto {
  email: string;
  password: string;
  name?: string;
}

export interface AuthResponse {
  accessToken: string;
  user: User;
}
