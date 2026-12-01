/**
 * Maps NextAuth `?error=` codes to i18n keys. Kept as a pure module so it can
 * be unit tested without rendering the auth error page.
 */
export const AUTH_ERROR_KEYS: Record<string, string> = {
  Configuration: 'auth.error.configuration',
  AccessDenied: 'auth.error.accessDenied',
  Verification: 'auth.error.verification',
  Callback: 'auth.error.callback',
  OAuthSignin: 'auth.error.oauthSignin',
  OAuthCallback: 'auth.error.oauthCallback',
  OAuthCreateAccount: 'auth.error.oauthCreateAccount',
  EmailCreateAccount: 'auth.error.emailCreateAccount',
  Signin: 'auth.error.signin',
  SessionRequired: 'auth.error.sessionRequired',
};

export function getAuthErrorKey(error: string | null | undefined): string {
  return (error && AUTH_ERROR_KEYS[error]) || 'auth.error.unknown';
}
