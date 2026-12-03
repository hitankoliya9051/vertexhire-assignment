const PRODUCTION_BACKEND_URL = 'https://vertexhire-assignment.onrender.com';

export function resolveDemoApiBaseUrl(): string {
  const envUrl = (import.meta.env?.VITE_API_BASE_URL as string | undefined)?.trim();
  if (envUrl) {
    return envUrl.replace(/\/+$/, '');
  }

  if (
    typeof window !== 'undefined' &&
    window.location.hostname !== 'localhost' &&
    window.location.hostname !== '127.0.0.1'
  ) {
    return PRODUCTION_BACKEND_URL;
  }

  return '/api';
}

export function resolvePublicApiUrl(apiBaseUrl: string): string {
  if (apiBaseUrl.startsWith('/') && typeof window !== 'undefined') {
    return `${window.location.origin}${apiBaseUrl}`;
  }
  return apiBaseUrl;
}
