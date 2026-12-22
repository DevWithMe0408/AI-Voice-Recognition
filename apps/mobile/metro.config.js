const path = require("path");
const { getDefaultConfig } = require("expo/metro-config");

const projectRoot = __dirname;
const monorepoRoot = path.resolve(projectRoot, "../..");

const config = getDefaultConfig(projectRoot);

// Allow Metro to resolve shared types from packages/shared-schemas
config.watchFolders = [path.resolve(monorepoRoot, "packages/shared-schemas")];
config.resolver.nodeModulesPaths = [
  path.resolve(projectRoot, "node_modules"),
  path.resolve(monorepoRoot, "node_modules"),
];

// Support GGML (.bin) and CoreML (.mil) assets for whisper.rn
config.resolver.assetExts = [...(config.resolver.assetExts || []), "bin", "mil"];

module.exports = config;
