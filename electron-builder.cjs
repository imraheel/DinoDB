// Full build: bundles mongosh, mongodump and mongorestore into the app.
// For a build without them, see electron-builder.lite.cjs.

// better-sqlite3 loads prebuilds/<platform>-<arch>.node at runtime (Node-API,
// so it works under Electron without a rebuild). Its C/C++ sources, the bundled
// SQLite amalgamation and node-gyp intermediates are never loaded.
const SQLITE_UNUSED = [
  '!node_modules/better-sqlite3/deps/**',
  '!node_modules/better-sqlite3/src/**',
  '!node_modules/better-sqlite3/build/**',
  '!node_modules/better-sqlite3/binding.gyp'
];

const FILES = [
  'out/**/*',
  'build/icon.png',
  'build/icon.ico',
  '!src/**/*',
  '!docs/**/*',
  '!scripts/**/*',
  '!electron.vite.config.mts',
  '!tsconfig*.json',
  '!vitest.config.ts',
  ...SQLITE_UNUSED
];

/**
 * The shared file list plus exclusions for other platforms' better-sqlite3
 * binaries. A platform-level `files` list must keep the positive patterns:
 * a list of only `!` exclusions makes electron-builder fall back to including everything
 * and package the whole project.
 */
function platformFiles(...excludedPrefixes) {
  return [
    ...FILES,
    ...excludedPrefixes.map((prefix) => `!node_modules/better-sqlite3/prebuilds/${prefix}-*.node`)
  ];
}

/** @param {string} platform */
function bundledTools(platform) {
  return [{ from: `.cache/mongodb-tools/${platform}-\${arch}/mongodb-tools`, to: 'mongodb-tools' }];
}

/** @type {import('electron-builder').Configuration} */
module.exports = {
  appId: 'com.dinodb.app',
  productName: 'DinoDB',
  directories: {
    output: 'dist',
    buildResources: 'build'
  },
  files: FILES,
  asar: true,
  asarUnpack: ['node_modules/better-sqlite3/**/*', 'build/icon.png', 'build/icon.ico'],
  // Explicit file names, matching the Lite pattern in electron-builder.lite.cjs:
  // DinoDB-<version>-<arch>.dmg/.zip and DinoDB-Setup-<version>.exe.
  artifactName: '${productName}-${version}-${arch}.${ext}',
  nsis: { artifactName: '${productName}-Setup-${version}.${ext}' },
  npmRebuild: false,
  // Turn off ways to run the packaged app as a plain Node.js runtime or load
  // code from outside app.asar, and verify app.asar against the hash embedded
  // at build time. resetAdHocDarwinSignature re-signs the unsigned macOS app
  // ad hoc after the binary changes, which Apple silicon requires to launch.
  electronFuses: {
    runAsNode: false,
    enableNodeOptionsEnvironmentVariable: false,
    enableNodeCliInspectArguments: false,
    enableEmbeddedAsarIntegrityValidation: true,
    onlyLoadAppFromAsar: true,
    resetAdHocDarwinSignature: true
  },
  // Downloads and verifies the tools into .cache/mongodb-tools before packaging...
  beforePack: 'scripts/bundle-mongodb-tools.cjs',
  // ...and checks they made it into the packaged app.
  afterPack: 'scripts/verify-packaged-tools.cjs',
  mac: {
    files: platformFiles('linux', 'linuxmusl', 'win32'),
    extraResources: bundledTools('darwin'),
    icon: 'build/icon.icns',
    target: ['dmg', 'zip'],
    category: 'public.app-category.developer-tools',
    identity: null
  },
  win: {
    files: platformFiles('darwin', 'linux', 'linuxmusl'),
    extraResources: bundledTools('win32'),
    icon: 'build/icon.ico',
    target: [{ target: 'nsis', arch: ['x64'] }]
  },
  linux: {
    files: platformFiles('darwin', 'win32'),
    extraResources: bundledTools('linux'),
    icon: 'build/icon.png',
    target: ['AppImage', 'deb'],
    category: 'Development'
  }
};
