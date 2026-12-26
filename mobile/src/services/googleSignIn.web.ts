import { signOut } from 'firebase/auth';
import { auth } from './firebase';

// The browser build is only a development preview.
export async function signInWithGoogle(): Promise<void> {
  throw new Error('Sign in from the Android or iOS app.');
}

export async function signOutOfGoogle(): Promise<void> {
  await signOut(auth);
}
