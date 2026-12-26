import fs from 'fs';
import path from 'path';
import type { ConfigContext, ExpoConfig } from 'expo/config';

const ANDROID_CONFIG = './google-services.json';
const IOS_CONFIG = './GoogleService-Info.plist';
const exists = (file: string): boolean => fs.existsSync(path.join(__dirname, file));

/** Adds the Firebase app files to app.json once they have been downloaded from the Firebase console. */
export default ({ config }: ConfigContext): ExpoConfig => {
  const hasAndroid = exists(ANDROID_CONFIG);
  const hasIos = exists(IOS_CONFIG);
  return {
    ...config,
    name: config.name ?? 'Pause',
    slug: config.slug ?? 'pause',
    android: { ...config.android, ...(hasAndroid ? { googleServicesFile: ANDROID_CONFIG } : {}) },
    ios: { ...config.ios, ...(hasIos ? { googleServicesFile: IOS_CONFIG } : {}) },
    plugins: [
      ...(config.plugins ?? []),
      // This plugin stops the build if a Firebase file is missing.
      ...(hasAndroid && hasIos ? ['@react-native-google-signin/google-signin'] : []),
    ],
  };
};
