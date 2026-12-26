import { auth } from '../firebase.ts';

const REQUEST_TIMEOUT_MS = 45_000;

/** Calls a signed-in API endpoint and throws an Error with a user-friendly message on failure. */
export async function postApi<T>(path: string, body: unknown): Promise<T> {
  const user = auth.currentUser;
  if (!user) throw new Error('Please sign in to use this feature.');

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const token = await user.getIdToken();
    const res = await fetch(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      signal: controller.signal,
      body: JSON.stringify(body),
    });
    const data: unknown = await res.json().catch(() => null);
    if (!res.ok) {
      const message = (data as { error?: unknown } | null)?.error;
      throw new Error(
        typeof message === 'string' ? message : `The server returned an error (${res.status}). Please try again.`
      );
    }
    if (!data || typeof data !== 'object') {
      throw new Error('Received an unexpected reply from the server. Please try again.');
    }
    return data as T;
  } catch (err) {
    if (controller.signal.aborted) {
      throw new Error('This is taking longer than expected. Please try again.');
    }
    throw err;
  } finally {
    clearTimeout(timeoutId);
  }
}
