# Pause for iOS and Android

Expo SDK 57 app. It shares money math and types with the server through `../shared`.

## See it in a browser

This opens the app with made-up data and no sign-in. Nothing is saved.

```powershell
npm install
$env:EXPO_PUBLIC_PREVIEW = '1'
npm run preview
```

## Set up a phone build

1. In the [Firebase console](https://console.firebase.google.com), open the existing Pause project and add an
   Android app and an iOS app. Both use the ID `com.pausebudget.app`. You cannot change this ID after publishing.
2. Download `google-services.json` and `GoogleService-Info.plist` into this folder and commit them. EAS only uploads
   committed files. Google sign-in stays off until both files are here.
3. Create the build key with `npx eas-cli@latest credentials`, then copy its SHA-1 fingerprint into the Android app's
   settings in Firebase. Download `google-services.json` again afterwards.
4. Host the server from the main folder and note its https address.
5. In the Expo project settings, add `EXPO_PUBLIC_API_URL` with that address to the `preview` and `production`
   environments.
6. Build an Android APK to install directly on a phone:

```powershell
npx eas-cli@latest build --platform android --profile preview
```

An iPhone build also needs a paid Apple Developer account.

## Bank linking

Bank linking is a demo with made-up payments. Turn it on with `BANK_PROVIDER=demo` on the server. To add a licensed
provider, implement `BankProvider` in `../server/bank.ts`; it will also need a consent step in the app.

## Checks

```powershell
npm run typecheck
npx expo-doctor
```
