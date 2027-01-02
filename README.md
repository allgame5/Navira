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
- **Virenprüfung:** Ist unter *Settings → Secrets and variables → Actions* ein `VT_API_KEY` hinterlegt, schickt die
  Action jeden Installer nach dem Veröffentlichen an VirusTotal. Die Download-Seite der Website verlinkt den Bericht
  über die Prüfsumme der Datei. Ohne Schlüssel entfällt der Schritt, das Release läuft unverändert durch.

Das Repository steht in der `package.json` unter `repository` und muss öffentlich sein.

Nur Installationen, die schon mit eingetragenem Repository gebaut wurden, finden Updates. Ohne Release oder ohne
Internet startet der Launcher normal.

## Navira-Instanzen

Die Instanzen stehen im Repository [Navira_Instances](https://github.com/allgame5/Navira_Instances), nicht im Launcher. Neue
und geänderte erscheinen dort ohne neues Release, wie das geht, steht in dessen README.

- Der Launcher lädt nur die Liste. Die Mods einer Instanz lädt er erst, wenn man sie installiert.
- Beim Start der Instanz und alle 30 Minuten vergleicht er die `revision` aus der Liste mit der installierten. Nur bei einem
  Unterschied lädt er Geändertes neu und entfernt, was nicht mehr dazugehört.
- Eigene und abgeschaltete Mods bleiben, wie sie sind. Hat jemand Minecraft-Version oder Loader geändert, fasst der Launcher
  die Instanz nicht mehr an.

- Voreinstellungen (Speicher, Grafik, Tasten, Einstellungen der Mods) stehen ebenfalls dort, im Ordner `presets/`. Sie gelten nur am
  Anfang und überschreiben nie, was der Spieler geändert hat.

## Garderobe und Musik

Launcher und Mods teilen sich den Ordner `~/.navira` (oder `NAVIRA_SHARED_DIR`):

| Datei | Inhalt |
| --- | --- |
| `wardrobe/index.json` und `<sha1>.png` | Outfits, auch von Navira Menus gelesen und geändert |
| `playing/now.json`, `cover.png` | Was gerade läuft, schreibt der Launcher |
| `playing/command.json` | Befehle aus dem Spiel: Pause, vor, zurück |
| `discord.json` | Verbundenes Discord-Konto: ID, Name, Bild |

- Was läuft, fragt der Launcher unter Windows über die Mediensteuerung von Windows ab, unter Linux über MPRIS. Nichts davon verlässt den PC.
- Das Discord-Konto kommt von der geöffneten Discord-App, ohne Passwort und ohne eigene Anmeldung.

## Aus anderen Launchern übernehmen

`src/main/services/import/` liest die Daten der anderen Launcher und kopiert Welten, Mods und Einstellungen in eine neue Instanz.
Das Original bleibt unverändert, übernommene Instanzen landen in einer Gruppe mit dem Namen des Launchers.

| Datei | Launcher |
| --- | --- |
| `norisk.ts` | NoRisk Client, ohne die Mods, die nur im NoRisk Launcher laufen |
| `launchers.ts` | Minecraft Launcher, SKLauncher, Prism, PolyMC, MultiMC, CurseForge, Modrinth App, ATLauncher |
| `more-launchers.ts` | GDLauncher, XMCL, FTB App, Technic, HMCL, BetaCraft, TLauncher, TL Legacy, MojoLauncher |
| `clients.ts` | Lunar, Feather, LabyMod, Badlion |
| `discover.ts`, `guess.ts` | alle anderen: durchsucht den PC und erkennt Instanzen und ihre Version am Inhalt |
| `names.ts` | schönere Namen für bekannte Ordner, ohne Eintrag gilt der Ordnername |
| `sources.ts` | wo gesucht wird und was in einem selbst gewählten Ordner steckt |

- PojavLauncher, MojoLauncher und MCinaBox laufen nur auf Android. Ihren Ordner kopiert man auf den PC und wählt ihn aus.
- Feather, LabyMod und Badlion spielen im Ordner von Minecraft und verraten die Version nicht immer. Dann fragt die Oberfläche.

## In allen Instanzen gleich

Vor dem Start und nach dem Beenden gleicht `services/sync.ts` ab, was gemeinsam sein soll: Tasten und Einstellungen über NaviraCORE,
die Serverliste (`shared-servers.ts`, liegt im gemeinsamen Ordner und geht über Sync auch auf andere PCs) sowie Resource Packs und
Shader (`shared-packs.ts`, harte Links aus `shared/`, Gelöschtes bleibt 30 Tage in `shared/removed/`). Modpacks und eigene Spielordner
machen nicht mit, Packs aus übernommenen Instanzen auch nicht. Je Instanz lässt sich das umstellen.

## Direkt auf einen Server

Das Server-Symbol neben „Launch“ startet eine Instanz und tritt gleich einem Server bei. Zur Wahl stehen die Server aus der Serverliste
oder eine eigene Adresse. Unter Einstellungen → Server gilt das auf Wunsch für jeden Start, jede Instanz kann davon abweichen.
`services/join.ts` baut die Argumente: ab Minecraft 1.20 Quick Play, davor `--server` und `--port`. Vor 1.6 geht es nicht.

## Einrichtung

Bei einer neuen Installation führt `views/Setup.tsx` einmal durch Design, Übernahme, erste Instanz und Sync. Ob das erledigt ist, steht
als `setupDone` in den Einstellungen.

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
jenes Repository. Die Anbindung steht in `src/main/services/sync.ts`, die Adresse des Sync-Servers in `sync-config.ts`
daneben. `node scripts/check-sync.ts` prüft, ob er erreichbar ist. Zum Testen gegen einen lokalen Server `NAVIRA_CORE_SERVER=localhost:8080` setzen.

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
      content.ts           Mods, Resource Packs, Shader und Datapacks von Modrinth: suchen, installieren, aktualisieren
      content-info.ts      Installierte Dateien erkennen, Übersicht zu Projekten, Updates mit Changelog
      modpack.ts           Modpacks von Modrinth als eigene Instanz
      import/              Instanzen aus anderen Launchern finden und kopieren
      navira/              Instanzen aus Navira_Instances: Liste, Dateien, Installieren und Aktualisieren
      socials.ts           NaviraSocials: Verbindung, Nachrichten, Freunde
      profiles.ts, settings.ts, crashes.ts
  preload/index.ts         Gibt nur die freigegebenen Methoden weiter
  renderer/src/            React-Oberfläche: views/, components/, store.ts; splash.ts für den Ladescreen
electron-builder.config.cjs  Installer und Update-Kanal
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
