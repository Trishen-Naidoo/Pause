# Pause mobile app

Expo SDK 57 with React Native. Check the versioned docs (`https://docs.expo.dev/versions/v57.0.0/`) before using an Expo API, because APIs change between SDKs.

- Install packages with `npx expo install <package>`.
- Navigation uses React Navigation (`src/navigation`), not Expo Router.
- Money math, types and rules shared with the server live in `../shared`. Import them with the `.ts` extension.
- Never create `ios/` or `android/` by hand. Change `app.json` or `app.config.ts`.
- Run `npm run typecheck` and `npx expo-doctor` before calling work done.
- Google sign-in does not work in Expo Go. It needs a development or preview build.
