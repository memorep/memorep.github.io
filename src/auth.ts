// Lichess OAuth2 (authorization code + PKCE). No app registration or server needed:
// https://lichess.org/api#tag/OAuth
import { t } from './i18n';

const LICHESS = 'https://lichess.org';
const CLIENT_ID = 'memorep';
const SCOPE = 'study:read';
const AUTH_KEY = 'lichess-auth';
const PENDING_KEY = 'lichess-oauth-pending';

export interface LichessAuth {
  token: string;
  username: string;
  expiresAt: number;
}

const redirectUri = () => location.origin + import.meta.env.BASE_URL;

function base64url(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function randomString(len = 32): string {
  return base64url(crypto.getRandomValues(new Uint8Array(len)));
}

export function currentAuth(): LichessAuth | null {
  try {
    const a = JSON.parse(localStorage.getItem(AUTH_KEY) || 'null') as LichessAuth | null;
    return a && a.expiresAt > Date.now() ? a : null;
  } catch {
    return null;
  }
}

export async function login(): Promise<void> {
  const verifier = randomString(48);
  const state = randomString(16);
  const challenge = base64url(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))));
  localStorage.setItem(PENDING_KEY, JSON.stringify({ verifier, state }));
  const params = new URLSearchParams({
    response_type: 'code',
    client_id: CLIENT_ID,
    redirect_uri: redirectUri(),
    code_challenge_method: 'S256',
    code_challenge: challenge,
    scope: SCOPE,
    state,
  });
  location.href = `${LICHESS}/oauth?${params}`;
}

/** Finishes the login when Lichess redirects back with ?code=…; returns null if this is not a callback. */
export async function handleCallback(): Promise<LichessAuth | null> {
  const url = new URL(location.href);
  const code = url.searchParams.get('code');
  const error = url.searchParams.get('error');
  if (!code && !error) return null;
  history.replaceState(null, '', redirectUri());
  if (error) throw new Error(error === 'access_denied' ? t.errLoginCancelled : t.errLoginFailed(error));

  const pending = JSON.parse(localStorage.getItem(PENDING_KEY) || 'null') as { verifier: string; state: string } | null;
  localStorage.removeItem(PENDING_KEY);
  if (!pending || pending.state !== url.searchParams.get('state')) throw new Error(t.errVerify);

  const res = await fetch(`${LICHESS}/api/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'authorization_code',
      code: code!,
      code_verifier: pending.verifier,
      redirect_uri: redirectUri(),
      client_id: CLIENT_ID,
    }),
  });
  if (!res.ok) throw new Error(t.errToken(res.status));
  const { access_token, expires_in } = (await res.json()) as { access_token: string; expires_in: number };

  const acc = await fetch(`${LICHESS}/api/account`, { headers: { Authorization: `Bearer ${access_token}` } });
  if (!acc.ok) throw new Error(t.errAccount(acc.status));
  const { username } = (await acc.json()) as { username: string };

  const auth: LichessAuth = { token: access_token, username, expiresAt: Date.now() + expires_in * 1000 };
  localStorage.setItem(AUTH_KEY, JSON.stringify(auth));
  return auth;
}

export async function logout(): Promise<void> {
  const a = currentAuth();
  localStorage.removeItem(AUTH_KEY);
  if (a) {
    await fetch(`${LICHESS}/api/token`, { method: 'DELETE', headers: { Authorization: `Bearer ${a.token}` } }).catch(() => {});
  }
}
