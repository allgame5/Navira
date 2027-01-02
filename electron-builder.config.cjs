const pkg = require('./package.json')

// Update-Kanal: kommt aus "repository" in der package.json, z. B. "github:name/repo".
const source = typeof pkg.repository === 'string' ? pkg.repository : (pkg.repository?.url ?? '')
const [, owner, repo] = /(?:github:|github\.com[/:])([\w.-]+)\/([\w.-]+?)(?:\.git)?$/.exec(source) ?? []
if (!repo) console.warn('Hinweis: Kein GitHub-Repository in der package.json, dieser Build erhält keine Auto-Updates.')

/** @type {import('electron-builder').Configuration} */
module.exports = {
  appId: 'app.navira.launcher',
  productName: 'Navira Launcher',
  directories: { output: 'release', buildResources: 'build' },
  files: ['out/**/*', 'package.json'],
  // Abschalten, was die fertige App nicht braucht: Sonst ließe sie sich von anderen Programmen als nacktes Node starten
  // und käme so an die gespeicherte Anmeldung. Veränderte Programmdateien (app.asar) starten nicht mehr.
  electronFuses: {
    runAsNode: false,
    enableNodeOptionsEnvironmentVariable: false,
    enableNodeCliInspectArguments: false,
    enableEmbeddedAsarIntegrityValidation: true,
    onlyLoadAppFromAsar: true,
    resetAdHocDarwinSignature: true
  },
  publish: repo ? { provider: 'github', owner, repo, releaseType: 'release' } : null,
  // Der Changelog landet in der latest.yml und damit im Update-Banner.
  releaseInfo: { releaseNotesFile: 'release-notes.md' },
  win: {
    target: [{ target: 'nsis', arch: ['x64'] }],
    icon: 'build/icon.png'
  },
  nsis: {
    oneClick: false,
    allowToChangeInstallationDirectory: true,
    perMachine: false,
    createDesktopShortcut: true,
    createStartMenuShortcut: true,
    shortcutName: 'Navira Launcher',
    installerSidebar: 'build/installerSidebar.bmp',
    installerHeader: 'build/installerHeader.bmp',
    include: 'build/installer.nsh',
    installerLanguages: ['de_DE', 'en_US'],
    displayLanguageSelector: true,
    // Ohne Leerzeichen, weil GitHub sie in Dateinamen ersetzt und der Updater die Datei sonst nicht findet.
    artifactName: 'Navira-Launcher-Setup-${version}.${ext}'
  },
  mac: { target: 'dmg', category: 'public.app-category.games', icon: 'build/icon.png' },
  linux: { target: 'AppImage', category: 'Game', icon: 'build/icon.png' }
}
