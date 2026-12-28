import { auth } from './firebase.ts';

// Session token for email/password accounts lives strictly in JS memory
let customSessionToken: string | null = null;

export function setCustomSessionToken(token: string | null): void {
  customSessionToken = token;
}

export function getCustomSessionToken(): string | null {
  return customSessionToken;
}

async function resolveBearerToken(): Promise<string | null> {
  if (customSessionToken) return customSessionToken;
  await auth.authStateReady();
  const user = auth.currentUser;
  if (!user) return null;
  try {
    return await user.getIdToken();
  } catch {
    return null;
  }
}

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit & { requireAuthToken?: boolean } = {},
): Promise<T> {
  const { requireAuthToken = false, ...init } = options;
  const headers = new Headers(init.headers);
  const token = await resolveBearerToken();

  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  } else if (requireAuthToken) {
    throw new ApiError('Please sign in to continue.', 401);
  }

  if (typeof init.body === 'string' && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(path, { ...init, headers });
  const contentType = res.headers.get('content-type') ?? '';
  const data = contentType.includes('application/json') ? await res.json() : null;

  if (!res.ok) {
    const message =
      (data && typeof data === 'object' && 'error' in data && typeof data.error === 'string'
        ? data.error
        : null) ?? `Request failed (${res.status}).`;
    throw new ApiError(message, res.status);
  }

  return data as T;
}
