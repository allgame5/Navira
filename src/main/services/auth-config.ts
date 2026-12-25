/** Daten der Azure-App-Registrierung. Öffentlicher Client mit PKCE: Es gibt kein Client-Secret, die ID ist nicht geheim. */
export const MS_CLIENT_ID: string = '44ba17fb-661c-4d49-900a-86a0d11dadb0'
/** consumers = nur persönliche Microsoft-Konten */
export const MS_AUTHORITY = 'https://login.microsoftonline.com/consumers/oauth2/v2.0'
/** Muss genau so in Azure unter „Mobilgerät- und Desktopanwendungen“ eingetragen sein. */
export const MS_REDIRECT_URI = 'http://localhost:3000/callback'
