/**
 * Shared HTTP security, CORS allowlist, and redirect validation helpers.
 */

export function parseAllowedOrigins(raw: string | undefined): string[] {
  if (!raw) return [];
  return raw
    .split(',')
    .map((item) => item.trim().replace(/\/+$/, ''))
    .filter((item) => {
      if (!item || item === '*') return false;
      try {
        const parsed = new URL(item);
        return (
          (parsed.protocol === 'https:' || parsed.protocol === 'http:') &&
          parsed.origin === item
        );
      } catch {
        return false;
      }
    });
}

export function isOriginAllowed(origin: string | undefined, allowedOrigins: string[]): boolean {
  if (!origin || allowedOrigins.length === 0) return false;
  const normalized = origin.trim().replace(/\/+$/, '');
  return allowedOrigins.includes(normalized);
}

export function getSecurityHeaders(isProd: boolean): Record<string, string> {
  const headers: Record<string, string> = {
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
  };
  if (isProd) {
    headers['Strict-Transport-Security'] = 'max-age=31536000; includeSubDomains';
  }
  return headers;
}

export function resolveSafeInternalPath(candidate: unknown, fallback = '/'): string {
  if (typeof candidate !== 'string') return fallback;
  const trimmed = candidate.trim();
  if (!trimmed.startsWith('/') || trimmed.startsWith('//') || trimmed.includes('\\')) {
    return fallback;
  }
  if (/[\r\n\t]/.test(trimmed)) {
    return fallback;
  }
  return trimmed;
}

export function resolveApiUrl(input: string, apiBaseUrl: string | undefined): string {
  if (!apiBaseUrl || !input.startsWith('/api/')) {
    return input;
  }
  const cleanBase = apiBaseUrl.trim().replace(/\/+$/, '');
  if (!cleanBase) return input;
  try {
    const parsed = new URL(cleanBase);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return input;
    }
    return `${cleanBase}${input}`;
  } catch {
    return input;
  }
}
