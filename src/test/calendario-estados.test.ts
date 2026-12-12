import { describe, expect, it } from 'vitest';
import { diaLisboa, estadoPublicacao } from '@/lib/calendario/estadoPublicacao';
const now = new Date('2026-12-12T14:00:00Z');
const fallback = new Date('2026-12-12T10:00:00Z');
describe('Estado de apresentação do calendário', () => {
  it('não chama agendada a uma publicação concluída com data guardada', () => {
    const state = estadoPublicacao({ status: 'published', scheduled_date: fallback.toISOString(), published_at: '2026-12-12T14:19:00Z' }, fallback, now);
    expect(state.estado).toBe('published');
    expect(state.descricao).toBe('Publicada hoje às 14:19');
  });
  it('mostra hora e tempo até uma publicação agendada para hoje', () => {
    const state = estadoPublicacao({ status: 'scheduled', scheduled_date: '2026-12-12T18:30:00Z' }, fallback, now);
    expect(state.descricao).toBe('Agendada para hoje às 18:30');
    expect(state.detalhe).toBe('Faltam 4 h 30 min');
  });
  it('não trata uma submissão pendente futura como um agendamento confirmado', () => {
    const state = estadoPublicacao({ status: 'pending', scheduled_date: '2026-12-12T18:30:00Z' }, fallback, now);
    expect(state.estado).toBe('pending');
    expect(state.label).toBe('Agendamento por confirmar');
  });
  it('preserva o agendamento legado aprovado futuro', () => {
    expect(estadoPublicacao({ status: 'approved', scheduled_date: '2026-12-12T18:30:00Z' }, fallback, now).estado).toBe('scheduled');
  });
  it('uma falha não passa a agendada por ter data futura', () => {
    expect(estadoPublicacao({ status: 'failed', scheduled_date: '2026-12-13T18:30:00Z' }, fallback, now).estado).toBe('failed');
  });
  it('um rascunho com data não é um agendamento', () => {
    expect(estadoPublicacao({ status: 'draft', scheduled_date: '2026-12-13T18:30:00Z' }, fallback, now).estado).toBe('draft');
  });
  it('assinala agendamento cuja hora passou sem presumir publicação', () => {
    const state = estadoPublicacao({ status: 'scheduled', scheduled_date: fallback.toISOString() }, fallback, now);
    expect(state.estado).toBe('scheduled');
    expect(state.detalhe).toContain('ultrapassada');
  });
  it('usa Lisboa no verão mesmo quando o browser está noutro fuso', () => {
    expect(diaLisboa(new Date('2026-07-01T23:30:00Z'))).toBe('2026-07-02');
    const state = estadoPublicacao({ status: 'published', published_at: '2026-07-01T23:30:00Z' }, fallback, new Date('2026-07-02T12:00:00Z'));
    expect(state.descricao).toBe('Publicada hoje às 00:30');
  });
  it('ignora datas inválidas sem bloquear a janela', () => {
    expect(estadoPublicacao({ status: 'published', published_at: 'invalid' }, fallback, now).time).toBe('10:00');
  });
});
