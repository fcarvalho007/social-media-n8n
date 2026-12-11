// Getlate 4xx answers are explicit refusals: nothing was posted, so a new attempt is safe.
// 2xx with hidden errors, 408/429, 5xx and network failures stay uncertain.
const DEFINITIVOS = new Set([400, 401, 403, 404, 422]);

export function recusaDefinitiva(status: number | undefined, rateLimit?: boolean): boolean {
  return typeof status === 'number' && DEFINITIVOS.has(status) && !rateLimit;
}

export function mensagemRecusa(erro: string): { code: string; message: string } {
  if (/ACCOUNT_DISCONNECTED|disconnected|token expired|revoked/i.test(erro)) {
    return { code: 'ACCOUNT_DISCONNECTED', message: 'A conta desta rede está desligada no Getlate. Volta a ligá-la e tenta outra vez; nada foi publicado.' };
  }
  return { code: 'PUBLICATION_REFUSED', message: 'O Getlate recusou o envio e nada foi publicado. Corrige o indicado e tenta outra vez.' };
}
