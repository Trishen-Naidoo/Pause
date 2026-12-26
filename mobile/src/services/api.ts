import { auth } from './firebase';

const REQUEST_TIMEOUT_MS = 45_000;
const API_URL = (process.env.EXPO_PUBLIC_API_URL ?? '').replace(/\/+$/, '');

function readErrorMessage(data: unknown): string | null {
  const message = (data as { error?: unknown } | null)?.error;
  return typeof message === 'string' ? message : null;
}

/** Calls a signed-in API endpoint and throws an Error with a user-friendly message on failure. */
export async function postApi<T>(path: string, body: unknown): Promise<T> {
  const user = auth.currentUser;
  if (!user) throw new Error('Please sign in to use this feature.');
  if (!API_URL) throw new Error('AI features are not set up in this build of the app.');

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const token = await user.getIdToken();
    const res = await fetch(`${API_URL}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      signal: controller.signal,
      body: JSON.stringify(body),
    }).catch(() => {
      throw new Error('Could not reach Pause. Check your connection and try again.');
    });
    const data: unknown = await res.json().catch(() => null);
    if (!res.ok) {
      throw new Error(
        readErrorMessage(data) ?? `The server returned an error (${res.status}). Please try again.`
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
