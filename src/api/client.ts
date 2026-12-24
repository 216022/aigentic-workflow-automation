import { authFetch } from '../lib/firebase';

export async function apiRequest<T = unknown>(
  path: string,
  options: {
    method?: string;
    body?: unknown;
  } = {},
): Promise<T> {
  const init: RequestInit = {
    method: options.method ?? 'GET',
  };
  if (options.body !== undefined) {
    init.body = JSON.stringify(options.body);
  }
  const res = await authFetch(path, init);
  const text = await res.text();
  let data: Record<string, unknown> = {};
  if (text) {
    try {
      data = JSON.parse(text) as Record<string, unknown>;
    } catch {
      throw new Error(`Unexpected response from server (${res.status}).`);
    }
  }
  if (!res.ok) {
    throw new Error(typeof data.error === 'string' ? data.error : `Request failed (${res.status}).`);
  }
  return data as T;
}
