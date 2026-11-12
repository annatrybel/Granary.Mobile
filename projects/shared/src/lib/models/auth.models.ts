export interface LoginDto {
  identifier: string;
  password: string;
}

export interface RegisterDto {
  email: string;
  username?: string;
  password?: string;
  frontendOrigin?: string;
}

export interface ConfirmEmailDto {
  email: string;
  token: string;
}

export interface ResetPasswordDto {
  email: string;
  token: string;
  newPassword: string;
  username?: string;
}

export interface AuthResponseDto {
  token: string;
  refreshToken: string;
}

export interface RefreshTokenRequestDto {
  refreshToken: string;
}

export interface RevokeTokenRequestDto {
  refreshToken: string;
}

export type AuthMode = 'login' | 'register';