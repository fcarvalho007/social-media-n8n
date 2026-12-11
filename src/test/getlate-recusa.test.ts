import { describe, it, expect } from 'vitest';
import { recusaDefinitiva, mensagemRecusa } from '../../supabase/functions/_shared/getlate-recusa';

describe('classificação de recusas do Getlate', () => {
  it('conta desligada (403) é recusa definitiva e pode repetir', () => {
    expect(recusaDefinitiva(403)).toBe(true);
    expect(mensagemRecusa('{"code":"ACCOUNT_DISCONNECTED"}').code).toBe('ACCOUNT_DISCONNECTED');
  });
  it('erros ambíguos continuam por confirmar', () => {
    expect(recusaDefinitiva(undefined)).toBe(false);
    expect(recusaDefinitiva(500)).toBe(false);
    expect(recusaDefinitiva(200)).toBe(false);
    expect(recusaDefinitiva(400, true)).toBe(false);
  });
});
