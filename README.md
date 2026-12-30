# Navira Launcher

Schlichter Minecraft-Launcher für Windows und Linux (Linux ist noch nicht getestet).
Electron, React, TypeScript, Tailwind CSS.

## Loslegen

```powershell
npm install
npm run dev
```

| Befehl | Zweck |
| --- | --- |
| `npm run dev` | Entwicklung mit Hot Reload |
| `npm run build` | Typprüfung und Produktions-Build nach `out/` |
| `npm start` | Produktions-Build lokal starten |
| `npm test` | Tests |
| `npm run dist` | Windows-Installer nach `release/` bauen |
| `npm run dist:dir` | Nur die entpackte `.exe`, schneller zum Ausprobieren |
| `npm run release` | Notlösung ohne Action: nur den Windows-Installer vom eigenen PC veröffentlichen |
| `npm run icon` | App-Icon aus dem Logo erzeugen |

## Microsoft-Login

Client-ID, Authority und Redirect-URI stehen in `src/main/services/auth-config.ts`. Eine `.env` oder ein Client-Secret
ist nicht nötig. In der Azure-App-Registrierung muss Folgendes eingestellt sein:

- Kontotypen: **Nur persönliche Microsoft-Konten**
- Plattform **Mobilgerät- und Desktopanwendungen** mit der Umleitungs-URI `http://localhost:3000/callback`
- Freigabe für die Minecraft-API, zu beantragen unter <https://aka.ms/mce-reviewappid>. Bis dahin endet die Anmeldung
  mit dem Hinweis, dass die Client-ID noch nicht freigeschaltet ist.

Während der Anmeldung muss Port 3000 frei sein.

Mit „Ohne Anmeldung fortfahren“ lässt sich der Launcher auch ohne Konto öffnen. Instanzen und Mods gehen dann ganz normal,
beim Start von Minecraft fragt er nach der Anmeldung.

## Updates ausliefern

Der Launcher sucht beim Start und über Einstellungen → Updates nach neuen Releases auf GitHub.

**Jeder Push auf `main` veröffentlicht automatisch eine neue Version.** Die Action baut alle Installer und erstellt daraus
das Release `v<Version>`. Öffentlich wird es erst, wenn Tests und alle Builds geklappt haben und alle Dateien
hochgeladen sind.

| System | Dateien |
| --- | --- |
| Windows | Installer (`.exe`) |
| Linux | `.AppImage`, `.deb`, `.rpm`, `.pacman`, `.tar.gz` |

- **Versionsnummer:** Die letzte Stelle zählt von selbst hoch, also 1.4.0, 1.4.1, 1.4.2. Für einen größeren Sprung die
  Version in der `package.json` erhöhen, zum Beispiel auf 1.5.0.
- **Changelog:** Im Launcher unter „Was ist neu“ erscheinen die Commit-Nachrichten seit dem letzten Release. Ist
  `build/release-notes.md` seitdem geändert, erscheint stattdessen dieser Text.
- **Push ohne Release:** `[skip ci]` in die Commit-Nachricht schreiben.

Das Repository steht in der `package.json` unter `repository` und muss öffentlich sein.

Nur Installationen, die schon mit eingetragenem Repository gebaut wurden, finden Updates. Ohne Release oder ohne
Internet startet der Launcher normal.

## Navira-Instanzen veröffentlichen

Die Startseite zeigt die neueste Instanz aus `instances/navira.json` und dazu die Favoriten. Der Launcher liest die Datei
beim Start direkt von GitHub (Branch `main`), ein neues Release ist dafür nicht nötig. Für eine neue Instanz einen Eintrag
mit neuer `id` und aktuellem Datum in `published` ergänzen und hochladen. Bei jedem Spieler wird sie beim nächsten Start
angelegt und beim ersten Spielen geladen.

- `loader`: `vanilla`, `fabric`, `forge`, `neoforge` oder `quilt`. `loaderVersion: null` nimmt die neueste stabile Version.
- `image`: `preset:` und ein Name aus `src/renderer/src/images.ts`
- `mods`: `{ "modrinth": "projekt" }` oder `{ "github": "allgame5/REPO", "file": "Datei.jar" }`. Bei GitHub-Mods zählt immer
  das neueste Release, der Launcher aktualisiert sie vor jedem Start. Andere GitHub-Konten sind nicht erlaubt.

## Sprache

Texte stehen auf Deutsch im Code als `t('…')`, die englische Fassung in `src/shared/en.ts`. `npm test` meldet fehlende
Übersetzungen.

## NaviraSocials

Der Launcher spricht dasselbe Protokoll wie die Mod und benutzt denselben Schlüssel aus `~/.navirasocials`. Adresse und
Fingerabdruck des Servers stehen in `src/main/services/socials.ts` und müssen zu `default_server` der Mod passen.
Zum Testen gegen einen lokalen Server die Umgebungsvariable `NAVIRA_SOCIALS_SERVER` setzen.

## NaviraCORE

Der Launcher hält über [NaviraCORE](https://github.com/allgame5/NaviraCORE) Einstellungen, Design und Schlüssel mit den Mods
und mit anderen PCs gleich. `src/main/naviracore/` ist eine Kopie des Ordners `launcher/` von dort, Änderungen gehören in
jenes Repository. Die Anbindung steht in `src/main/services/sync.ts`, dort gehört auch die Adresse des Sync-Servers hinein
(`CORE_SERVER`). Zum Testen gegen einen lokalen Server `NAVIRA_CORE_SERVER=localhost:8080` setzen.

## Aufbau

```
src/
  shared/brand.ts          Name und Logo
  shared/types.ts          Typen und die vollständige IPC-Schnittstelle
  shared/i18n.ts, en.ts    Sprachumschaltung und englische Texte
  main/
    index.ts               Startablauf mit Ladescreen, Lebenszyklus, Ereignisse
    windows.ts             Ladescreen und Hauptfenster
    ipc.ts                 Einzige Brücke zwischen Oberfläche und Diensten
    core/                  Pfade, JSON-Ablage, Downloads mit SHA-1, Logs, Datenumzug, Update-Texte
    services/
      auth-config.ts       Client-ID, Authority, Redirect-URI
      auth.ts              Microsoft → Xbox → Minecraft (OAuth mit PKCE)
      accounts.ts          Verschlüsselte Ablage, automatische Token-Erneuerung
      manifest.ts          Mojang-Manifest
      loaders.ts, forge.ts Fabric, Quilt, Forge und NeoForge finden und einrichten
      version.ts           Regeln, Zusammenführen mit dem Loader, Startargumente
      installer.ts         Client, Bibliotheken, Assets, Natives
      java.ts              Java finden oder Mojang-Laufzeit laden
      command.ts, game.ts  Startbefehl, Prozess, Spielzeit, Abstürze
      discord.ts           Discord-Status, App-ID und Bildname in discord-config.ts
      updater.ts           Auto-Updates über GitHub Releases
      content.ts           Mods, Resource Packs, Shader und Datapacks von Modrinth
      modpack.ts           Modpacks von Modrinth als eigene Instanz
      navira.ts            Veröffentlichte Navira-Instanzen
      socials.ts           NaviraSocials: Verbindung, Nachrichten, Freunde
      profiles.ts, settings.ts, crashes.ts
  preload/index.ts         Gibt nur die freigegebenen Methoden weiter
  renderer/src/            React-Oberfläche: views/, components/, store.ts; splash.ts für den Ladescreen
electron-builder.config.cjs  Installer und Update-Kanal
instances/navira.json      Veröffentlichte Navira-Instanzen
tests/                     Tests für Kernlogik, Login und Updates
```

## Daten

Alles liegt in `%APPDATA%\Navira Launcher`: `config/` (Profile und Einstellungen als JSON, Accounts verschlüsselt),
`minecraft/` (gemeinsame Spieldateien) und `instances/<id>/` (Welten, Mods und Einstellungen je Instanz).
Mit der Umgebungsvariable `NAVIRA_DATA_DIR` nutzt der Launcher einen anderen Ordner.
Daten aus `%APPDATA%\Nivra Launcher` oder `%APPDATA%\Basalt Launcher` übernimmt der Launcher beim ersten Start automatisch.

## Weitergeben

Der Installer ist nicht signiert, daher warnt Windows SmartScreen beim ersten Start. Dagegen hilft nur ein
Code-Signing-Zertifikat.

Kein offizielles Minecraft-Produkt. Nicht von Mojang oder Microsoft genehmigt oder mit ihnen verbunden.
