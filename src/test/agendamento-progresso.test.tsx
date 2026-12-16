import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { usePublishWithProgress } from '@/hooks/usePublishWithProgress';
import { shouldOpenPublicationHistory } from '@/lib/manual-create/publicationCompletion';

const scenario = vi.hoisted(() => ({ failFacebook: false }));
vi.mock('@/services/estudio', () => ({ getMarca: async () => null }));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn() } }));
vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    auth: { getSession: async () => ({ data: { session: { user: { id: 'test-owner' } } }, error: null }) },
    from: () => {
      const result = { data: { id: 'test-post', status: 'scheduled', external_post_ids: {} }, error: null };
      const builder = {
        insert: () => builder, update: () => builder, select: () => builder,
        eq: () => builder, single: async () => result,
        then: Promise.resolve(result).then.bind(Promise.resolve(result)),
      };
      return builder;
    },
    storage: { from: () => ({
      upload: async () => ({ error: null }),
      getPublicUrl: () => ({ data: { publicUrl: 'https://example.test/test.png' } }),
    }) },
    functions: { invoke: async (_name: string, options: { body: { format: string } }) => ({
      data: scenario.failFacebook && options.body.format === 'facebook_image'
        ? { success: false, error: 'Falha simulada na rede' }
        : { success: true },
      error: null,
    }) },
  },
}));

describe('Conclusão real do progresso de agendamento', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 16, 10, 0));
    scenario.failFacebook = false;
    vi.spyOn(console, 'log').mockImplementation(() => undefined);
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
  });
  afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

  it('conclui ambas as fases e disponibiliza a tentativa só no fim, incluindo hoje', async () => {
    const { result } = renderHook(() => usePublishWithProgress());
    expect(result.current.getCompletedPublication()).toBeNull();
    await act(async () => {
      await result.current.publish({
        formats: ['linkedin_post'], caption: 'Teste local',
        mediaFiles: [new File(['test'], 'test.png', { type: 'image/png' })],
        scheduledDate: new Date(2026, 11, 16), time: '18:00', scheduleAsap: false,
        skipDuplicateCheck: true,
      });
    });
    expect(result.current.isPublishing).toBe(false);
    expect(result.current.progress.phase1.status).toBe('success');
    expect(result.current.progress.phase2.status).toBe('success');
    expect(shouldOpenPublicationHistory(result.current.getCompletedPublication(), null)).toBe(true);
    act(() => result.current.resetProgress());
    expect(result.current.getCompletedPublication()).toBeNull();
  });

  it('restaura o resumo parcial após reconciliação e não autoriza saída', async () => {
    scenario.failFacebook = true;
    const { result } = renderHook(() => usePublishWithProgress());
    await act(async () => {
      const pending = result.current.publish({
        formats: ['linkedin_post', 'facebook_image'], caption: 'Teste parcial',
        mediaFiles: [new File(['test'], 'test.png', { type: 'image/png' })],
        scheduledDate: new Date(2026, 11, 16), time: '18:00', scheduleAsap: false,
        skipDuplicateCheck: true,
      });
      await vi.runAllTimersAsync();
      expect(await pending).toBe(true); // The legacy return value also means partial success.
    });
    expect(result.current.isPublishing).toBe(false);
    expect(result.current.progress.phase2.status).toBe('partial');
    expect(result.current.progress.phase2.platforms.find(p => p.platform === 'facebook')?.status).toBe('error');
    expect(shouldOpenPublicationHistory(result.current.getCompletedPublication(), null)).toBe(false);
  });
});