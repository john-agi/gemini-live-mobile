const { getDefaultConfig } = require('expo/metro-config');
const path = require('path');

/** @type {import('expo/metro-config').MetroConfig} */
const config = getDefaultConfig(__dirname);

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

  // Ensure you call the default resolver
  return context.resolveRequest(context, moduleName, platform);
};

module.exports = config;
