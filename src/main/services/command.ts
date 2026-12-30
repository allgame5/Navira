import { delimiter } from 'node:path'
import { APP_VERSION } from '../core/version.ts'
import { paths } from '../core/paths.ts'
import type { Installation } from './installer.ts'
import { buildArguments, currentPlatform, splitArgs, tuningArguments } from './version.ts'

export interface LaunchSession {
  name: string
  uuid: string
  accessToken: string
  xuid: string
  clientId: string
}

export interface LaunchOptions {
  gameDir: string
  ramMb: number
  jvmArgs: string
  width: number
  height: number
  fullscreen: boolean
}

/** Baut die vollständige Java-Kommandozeile aus Installation, Sitzung und Profiloptionen. */
export function buildCommand(inst: Installation, session: LaunchSession, opts: LaunchOptions): { jvm: string[]; mainClass: string; game: string[] } {
  const { version } = inst
  const vars: Record<string, string> = {
    auth_player_name: session.name,
    auth_uuid: session.uuid,
    auth_access_token: session.accessToken,
    auth_session: `token:${session.accessToken}:${session.uuid}`,
    auth_xuid: session.xuid,
    clientid: session.clientId,
    user_type: 'msa',
    user_properties: '{}',
    version_name: version.id,
    version_type: version.type,
    game_directory: opts.gameDir,
    assets_root: inst.assetsRoot,
    game_assets: inst.legacyAssetsDir,
    assets_index_name: version.assetIndex!.id,
    natives_directory: inst.nativesDir,
    launcher_name: 'navira-launcher',
    launcher_version: APP_VERSION,
    classpath: inst.classpath,
    // Forge und NeoForge bauen daraus ihren Modulpfad.
    library_directory: paths.libraries,
    classpath_separator: delimiter,
    resolution_width: String(opts.width),
    resolution_height: String(opts.height)
  }
  const args = buildArguments(version, vars, currentPlatform(), { has_custom_resolution: !opts.fullscreen })
  if (opts.fullscreen) args.game.push('--fullscreen')
  const logging = version.logging?.client
  const own = splitArgs(opts.jvmArgs)
  return {
    jvm: [
      `-Xmx${opts.ramMb}M`,
      `-Xms${Math.min(opts.ramMb, 1024)}M`,
      '-Dfile.encoding=UTF-8',
      '-Dstdout.encoding=UTF-8',
      '-Dstderr.encoding=UTF-8',
      ...tuningArguments(version, currentPlatform(), own),
      ...own,
      ...args.jvm,
      ...(logging && inst.logConfig ? [logging.argument.replace('${path}', inst.logConfig)] : [])
    ],
    mainClass: version.mainClass,
    game: args.game
  }
}
