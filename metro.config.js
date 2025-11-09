const { getDefaultConfig } = require('expo/metro-config');
const path = require('path');

/** @type {import('expo/metro-config').MetroConfig} */
const config = getDefaultConfig(__dirname);

// Save the original resolver
const defaultResolver = config.resolver.resolveRequest;

// Alias @google/genai to use the web build for React Native compatibility
// This ensures React Native uses the web build instead of Node.js build
config.resolver.resolveRequest = (context, moduleName, platform) => {
  // Redirect @google/genai to the web build's index.mjs file
  if (moduleName === '@google/genai') {
    const webIndexPath = path.resolve(
      __dirname,
      'node_modules/@google/genai/dist/web/index.mjs'
    );
    return {
      type: 'sourceFile',
      filePath: webIndexPath,
    };
  }

  // Call the default resolver
  if (defaultResolver) {
    return defaultResolver(context, moduleName, platform);
  }

  // Fallback to default resolution
  return context.resolveRequest(context, moduleName, platform);
};

module.exports = config;
