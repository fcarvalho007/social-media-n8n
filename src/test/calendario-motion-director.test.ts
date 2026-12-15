import { describe, expect, it } from 'vitest';
import { ehMotionDirector, exigeCancelamentoRemoto } from '@/lib/calendario/motionDirector';

describe('calendário: registos do Motion Director', () => {
  it('só os agendados ou em envio têm de ser cancelados no Zernio antes de apagar', () => {
    expect(exigeCancelamentoRemoto({ source: 'motion_director', status: 'scheduled' })).toBe(true);
    expect(exigeCancelamentoRemoto({ source: 'motion_director', status: 'publishing' })).toBe(true);
    expect(exigeCancelamentoRemoto({ source: 'motion_director', status: 'published' })).toBe(false);
    expect(exigeCancelamentoRemoto({ source: 'motion_director', status: 'failed' })).toBe(false);
  });

  it('as outras publicações mantêm o comportamento de sempre', () => {
    expect(ehMotionDirector({ source: 'getlate', status: 'scheduled' })).toBe(false);
    expect(exigeCancelamentoRemoto({ source: 'getlate', status: 'scheduled' })).toBe(false);
    expect(exigeCancelamentoRemoto({ source: null, status: 'scheduled' })).toBe(false);
  });
});
