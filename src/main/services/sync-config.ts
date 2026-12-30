/**
 * Adresse des Sync-Servers samt Fingerabdruck, nicht geheim. Der Server zeigt sie mit „docker compose logs core“.
 * Ändert sich der Fingerabdruck, wurde das Docker-Volume mit dem Serverschlüssel gelöscht.
 */
export const CORE_SERVER = process.env.NAVIRA_CORE_SERVER ?? '94.75.223.102:6467#f_6Wyhitce4V6GlmS_2CyJeVWGSvYw8Mqz6CbH2ss2A'
