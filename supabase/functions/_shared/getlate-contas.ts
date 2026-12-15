// Single place for the Getlate/Zernio account ids and base address.
// Update here when an account is reconnected; every publishing function imports it.
export const GETLATE_ACCOUNTS: Record<string, string> = {
  instagram: '695d76684207e06f4ca84330', // @frederico.m.carvalho (reconectado 07/01/2025)
  linkedin: '68fb951d8bbca9c10cbfef93', // Frederico Carvalho
  youtube: '69344efdf43160a0bc99a480', // fredericocarvalho
  facebook: '69344f55f43160a0bc99a481', // fredericodigital
  tiktok: '69344fdef43160a0bc99a484', // frederico.m.carvalho
  googlebusiness: '69666ca62b6dfd227e11c220', // @Frederico Carvalho (reconectado 13/01/2026)
};

// Reverse map: account id -> platform name
export const ACCOUNT_TO_PLATFORM: Record<string, string> = Object.fromEntries(
  Object.entries(GETLATE_ACCOUNTS).map(([k, v]) => [v, k]),
);

export function getlateBase(): string {
  const env = (globalThis as { Deno?: { env: { get(n: string): string | undefined } } }).Deno?.env.get('GETLATE_BASE_URL');
  return (env || 'https://getlate.dev/api').replace(/\/+$/, '');
}
