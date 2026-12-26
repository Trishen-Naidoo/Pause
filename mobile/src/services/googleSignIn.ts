import { GoogleSignin, statusCodes } from '@react-native-google-signin/google-signin';
import { GoogleAuthProvider, signInWithCredential, signOut } from 'firebase/auth';
import { auth, googleWebClientId } from './firebase';

GoogleSignin.configure({ webClientId: googleWebClientId });

function getErrorCode(err: unknown): string {
  return typeof err === 'object' && err !== null && 'code' in err ? String(err.code) : '';
}

/** Opens Google sign-in. Does nothing if the user closes it. */
export async function signInWithGoogle(): Promise<void> {
  try {
    await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
    const response = await GoogleSignin.signIn();
    if (response.type !== 'success') return;
    if (!response.data.idToken) throw new Error('Google did not return a sign-in token.');
    await signInWithCredential(auth, GoogleAuthProvider.credential(response.data.idToken));
  } catch (err) {
    const code = getErrorCode(err);
    if (code === statusCodes.IN_PROGRESS || code === statusCodes.SIGN_IN_CANCELLED) return;
    console.warn('Google sign-in failed:', code || 'unknown error');
    throw new Error(
      code === statusCodes.PLAY_SERVICES_NOT_AVAILABLE
        ? 'Update Google Play services, then try again.'
        : 'Could not sign in right now. Check your connection and try again.'
    );
  }
}

export async function signOutOfGoogle(): Promise<void> {
  await signOut(auth);
  // Lets the user choose a different Google account next time.
  await GoogleSignin.signOut().catch(() => console.warn('Google sign-out failed.'));
}
