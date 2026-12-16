import { describe, expect, it } from 'vitest';
import { shouldOpenPublicationHistory, isScheduledPublication, type CompletedPublication } from '@/lib/manual-create/publicationCompletion';

const success: CompletedPublication = {
  id: 'attempt-1', scheduled: true, persisted: true, total: 2, succeeded: 2, failed: 0,
};

describe('Destino após agendamento', () => {
  it('abre o Histórico após agendamento com sucesso total', () => {
    expect(shouldOpenPublicationHistory(success, null)).toBe(true);
  });
  it('não sai perante um resultado parcial', () => {
    expect(shouldOpenPublicationHistory({ ...success, succeeded: 1, failed: 1 }, null)).toBe(false);
  });
  it('não sai perante falha total', () => {
    expect(shouldOpenPublicationHistory({ ...success, succeeded: 0, failed: 2 }, null)).toBe(false);
  });
  it('não sai enquanto houver redes por concluir', () => {
    expect(shouldOpenPublicationHistory({ ...success, succeeded: 1 }, null)).toBe(false);
  });
  it('não sai antes de terminar a execução', () => {
    expect(shouldOpenPublicationHistory(null, null)).toBe(false);
  });
  it('não sai nas publicações imediatas', () => {
    expect(shouldOpenPublicationHistory({ ...success, scheduled: false }, null)).toBe(false);
  });
  it('não repete a transição para a mesma tentativa', () => {
    expect(shouldOpenPublicationHistory(success, 'attempt-1')).toBe(false);
    expect(shouldOpenPublicationHistory({ ...success, id: 'attempt-2' }, 'attempt-1')).toBe(true);
  });
  it('não sai sem confirmação de gravação do registo', () => {
    expect(shouldOpenPublicationHistory({ ...success, persisted: false }, null)).toBe(false);
  });
  it('não confunde zero redes com sucesso', () => {
    expect(shouldOpenPublicationHistory({ ...success, total: 0, succeeded: 0 }, null)).toBe(false);
  });
});
describe('Modo da tentativa submetida', () => {
  const today = new Date(2026, 11, 16, 0, 0);
  const now = new Date(2026, 11, 16, 10, 0);
  it('reconhece agendamento para hoje com hora futura', () => {
    expect(isScheduledPublication(false, today, '18:00', now)).toBe(true);
  });
  it('mantém modo imediato mesmo com data futura no formulário', () => {
    expect(isScheduledPublication(true, today, '18:00', now)).toBe(false);
  });
  it('não confunde hora passada com agendamento futuro', () => {
    expect(isScheduledPublication(false, today, '09:00', now)).toBe(false);
  });
});
