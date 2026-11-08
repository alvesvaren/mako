// Learn more https://docs.expo.dev/guides/customizing-metro
const path = require('node:path');
const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);

/**
 * The web build is a layout preview against the mock server, started with `pnpm web`. These shims
 * stand in for the TV APIs that react-native-web lacks and for the native secure store. Imports from
 * inside web/ resolve to the real modules.
 */
const webShims = {
  'react-native': path.resolve(__dirname, 'web/react-native.ts'),
  // On the web, Babel rewrites each named import from react-native to react-native-web's own file for
  // it, and sends names react-native-web lacks, such as TVFocusGuideView, to its index.
  'react-native-web/dist/index': path.resolve(__dirname, 'web/react-native.ts'),
  'expo-secure-store': path.resolve(__dirname, 'web/secure-store.ts'),
};

const resolveRequest = config.resolver.resolveRequest;
config.resolver.resolveRequest = (context, moduleName, platform) => {
  const shim = platform === 'web' && webShims[moduleName];
  if (shim && !context.originModulePath.startsWith(path.resolve(__dirname, 'web'))) {
    return { type: 'sourceFile', filePath: shim };
  }
  return (resolveRequest ?? context.resolveRequest)(context, moduleName, platform);
};

module.exports = config;
