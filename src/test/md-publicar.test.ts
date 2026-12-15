/* eslint-disable @typescript-eslint/no-explicit-any -- provider payloads are untyped JSON in these fakes */
import { describe, expect, it } from 'vitest';
import { criarServico, type Armazem, type PostMd, type RespostaZernio } from '../../supabase/functions/_shared/md/servico';

const DONO = '11111111-2222-3333-4444-555555555555';
const UUID = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee';
const VIDEO = `${DONO}/motion-director/ano-2026/v4-${UUID}.mp4`;
const CAPA = `${DONO}/motion-director/ano-2026/v4-${UUID}.jpg`;
const AGORA = new Date('2026-06-20T10:00:00Z');
const CONTAS = { instagram: 'ig', youtube: 'yt', tiktok: 'tt', facebook: 'fb', linkedin: 'li' };

type Chamada = { metodo: string; caminho: string; corpo?: any; cabecalhos?: Record<string, string> };

function montar(responder: (c: Chamada) => RespostaZernio = () => ({ status: 201, dados: { post: { _id: 'z1', status: 'scheduled' } } })) {
  const posts: (PostMd & Record<string, unknown>)[] = [];
  const rascunhos: Record<string, any>[] = [];
  const envios: { w: string; estado: string; em: string }[] = [];
  const ficheiros: Record<string, { bytes: number; tipo: string }> = {
    [VIDEO]: { bytes: 30_000_000, tipo: 'video/mp4' },
    [CAPA]: { bytes: 400_000, tipo: 'image/jpeg' },
  };
  const chamadas: Chamada[] = [];
  let agora = AGORA;
  let n = 0;
  const ATIVOS = ['publishing', 'scheduled', 'published'];
  const armazem: Armazem = {
    assinarUpload: async (c) => `https://hub.example/upload/${c}?token=t`,
    urlPublico: (c) => `https://hub.example/public/${c}`,
    ficheiro: async (c) => ficheiros[c] ?? null,
    postAtivo: async (w) => posts.find((p) => p.workflow_id === w && ATIVOS.includes(p.status)) ?? null,
    postUltimo: async (w) => [...posts].reverse().find((p) => p.workflow_id === w) ?? null,
    postPorId: async (id) => posts.find((p) => p.id === id) ?? null,
    envioAtivo: async (w) => envios.some((e) => e.w === w && e.estado === 'ativo'),
    reservarEnvio: async (w, desde, limite) => {
      if (envios.some((e) => e.w === w && e.estado === 'ativo')) return 'repetido';
      if (envios.filter((e) => e.em >= desde).length >= limite) return 'limite';
      envios.push({ w, estado: 'ativo', em: agora.toISOString() });
      return 'ok';
    },
    fecharEnvio: async (w, estado) => { envios.filter((e) => e.w === w && e.estado === 'ativo').forEach((e) => { e.estado = estado; }); },
    inserirPost: async (linha) => {
      if (posts.some((p) => p.workflow_id === linha.workflow_id && ATIVOS.includes(p.status))) return 'repetido';
      const p = { ...linha, id: `post-${++n}`, created_at: agora.toISOString(), external_post_ids: {} } as PostMd & Record<string, unknown>;
      posts.push(p);
      return { id: p.id, created_at: p.created_at };
    },
    atualizarPost: async (id, campos) => { Object.assign(posts.find((p) => p.id === id)!, campos); },
    apagarPost: async (id) => { posts.splice(posts.findIndex((p) => p.id === id), 1); },
    postsPorReconciliar: async (iso) => posts.filter((p) => ['publishing', 'scheduled'].includes(p.status) && (p.scheduled_date ?? '') <= iso),
    rascunho: async (v, ver) => rascunhos.find((r) => r.origem.video_id === v && r.origem.versao === ver) as { id: string } | undefined ?? null,
    inserirRascunho: async (linha) => { const r = { ...linha, id: `draft-${++n}` }; rascunhos.push(r); return { id: r.id }; },
    atualizarRascunho: async (id, campos) => { Object.assign(rascunhos.find((r) => r.id === id)!, campos); },
  };
  const servico = criarServico({
    dono: DONO, armazem, contas: CONTAS, agora: () => agora, uuid: () => UUID, link: (c) => `https://hub.example${c}`,
    zernio: async (metodo, caminho, corpo, cabecalhos) => { const c = { metodo, caminho, corpo, cabecalhos }; chamadas.push(c); return responder(c); },
  });
  return { servico, posts, rascunhos, chamadas, ficheiros, avancar: (ms: number) => { agora = new Date(agora.getTime() + ms); } };
}

const pedido = (extra: Record<string, unknown> = {}) => ({
  op: 'enviar', modo: 'agendar', quando: '2026-07-01T19:00:00+01:00', video_id: 'ano-2026', versao: 'v4',
  titulo: 'O ano em Pesquisa', video_caminho: VIDEO, capa_caminho: CAPA,
  redes: ['instagram', 'youtube', 'tiktok', 'facebook', 'linkedin'], legenda: 'Legenda geral',
  legendas_por_rede: { linkedin: 'Legenda LinkedIn' }, youtube_titulo: 'Título YouTube',
  primeiro_comentario: { linkedin: 'Comentário' }, feito_com_ia: false, ...extra,
});
const criacoes = (c: Chamada[]) => c.filter((x) => x.metodo === 'POST' && x.caminho === '/v1/posts');

describe('md-publicar: validação', () => {
  it('recusa caminhos fora da pasta do Motion Director com 422', async () => {
    const { servico, posts, chamadas } = montar();
    for (const caminho of ['outro-dono/motion-director/a/v1.mp4', `${DONO}/outra-pasta/a.mp4`, `${DONO}/motion-director/../x.mp4`, 'https://exemplo.pt/video.mp4']) {
      const r = await servico.tratar(pedido({ video_caminho: caminho }));
      expect(r.status).toBe(422);
      expect(r.corpo.codigo).toBe('caminho_invalido');
    }
    expect(posts).toHaveLength(0);
    expect(chamadas).toHaveLength(0);
  });

  it('recusa «quando» sem desvio horário, no passado ou longe demais com 422', async () => {
    const { servico, posts } = montar();
    for (const quando of ['2026-07-01T19:00:00', '2026-06-20T09:00:00+00:00', '2026-06-20T10:03:00Z', '2026-12-01T10:00:00Z', undefined]) {
      const r = await servico.tratar(pedido({ quando }));
      expect(r.status).toBe(422);
      expect(r.corpo.codigo).toBe('quando_invalido');
    }
    expect(posts).toHaveLength(0);
  });

  it('exige o título do YouTube e o ficheiro carregado', async () => {
    const { servico, ficheiros } = montar();
    expect((await servico.tratar(pedido({ youtube_titulo: undefined }))).status).toBe(422);
    delete ficheiros[CAPA];
    const r = await servico.tratar(pedido());
    expect(r.status).toBe(422);
    expect(r.corpo.codigo).toBe('ficheiro_em_falta');
  });

  it('pedir-upload só aceita mp4 até 200 MB e capa jpeg/png até 8 MB', async () => {
    const { servico } = montar();
    const base = { op: 'pedir-upload', video_id: 'ano-2026', versao: 'v4' };
    const bom = await servico.tratar({ ...base, ficheiros: [{ papel: 'video', tipo: 'video/mp4', bytes: 31_732_637 }, { papel: 'capa', tipo: 'image/jpeg', bytes: 400_000 }] });
    expect(bom.status).toBe(200);
    expect((bom.corpo.ficheiros as any[])[0].caminho).toBe(VIDEO);
    expect((await servico.tratar({ ...base, ficheiros: [{ papel: 'video', tipo: 'video/quicktime', bytes: 10 }] })).status).toBe(422);
    expect((await servico.tratar({ ...base, ficheiros: [{ papel: 'video', tipo: 'video/mp4', bytes: 200 * 1024 * 1024 + 1 }] })).status).toBe(422);
    expect((await servico.tratar({ ...base, ficheiros: [{ papel: 'capa', tipo: 'image/webp', bytes: 10 }] })).status).toBe(422);
    expect((await servico.tratar({ ...base, video_id: 'Com Espaços', ficheiros: [{ papel: 'capa', tipo: 'image/png', bytes: 10 }] })).status).toBe(422);
  });
});

describe('md-publicar: envio', () => {
  it('no verão, 19:00+01:00 chega ao Zernio como 18:00 UTC, num só pedido com todas as redes', async () => {
    const { servico, chamadas, posts } = montar();
    const r = await servico.tratar(pedido());
    expect(r.status).toBe(200);
    const envios = criacoes(chamadas);
    expect(envios).toHaveLength(1);
    const corpo = envios[0].corpo;
    expect(corpo.scheduledFor).toBe('2026-07-01T18:00:00.000Z');
    expect(corpo.timezone).toBe('Europe/Lisbon');
    expect(corpo.publishNow).toBeUndefined();
    expect(corpo.platforms.map((p: any) => p.platform)).toEqual(['instagram', 'youtube', 'tiktok', 'facebook', 'linkedin']);
    expect(corpo.platforms[4]).toEqual({ platform: 'linkedin', accountId: 'li', customContent: 'Legenda LinkedIn', platformSpecificData: { firstComment: 'Comentário' } });
    expect(corpo.platforms[1].platformSpecificData.title).toBe('Título YouTube');
    expect(corpo.externalId).toBe('motion-director:ano-2026:v4');
    expect(envios[0].cabecalhos?.['Idempotency-Key']).toBe(posts[0].id);
    expect(posts[0]).toMatchObject({ status: 'scheduled', source: 'motion_director', user_id: DONO, scheduled_date: '2026-07-01T18:00:00.000Z', external_post_ids: { getlate: 'z1' } });
    expect(r.corpo).toMatchObject({ ok: true, estado: 'scheduled', url_hub: 'https://hub.example/calendar' });
  });

  it('«agora» agenda a 2 minutos e nunca usa publishNow', async () => {
    const { servico, chamadas } = montar();
    await servico.tratar(pedido({ modo: 'agora', quando: undefined }));
    const corpo = criacoes(chamadas)[0].corpo;
    expect(corpo.scheduledFor).toBe('2026-06-20T10:02:00.000Z');
    expect('publishNow' in corpo).toBe(false);
  });

  it('o segundo envio do mesmo vídeo e versão dá 409 sem nova chamada ao Zernio', async () => {
    const { servico, chamadas, posts } = montar();
    await servico.tratar(pedido());
    const r = await servico.tratar(pedido());
    expect(r.status).toBe(409);
    expect(r.corpo).toMatchObject({ codigo: 'ja_enviado', quando: '2026-07-01T18:00:00.000Z' });
    expect(r.corpo.redes).toHaveLength(5);
    expect(criacoes(chamadas)).toHaveLength(1);
    expect(posts).toHaveLength(1);
  });

  it('so_validar não cria registos nem publicações', async () => {
    const { servico, chamadas, posts, rascunhos } = montar(() => ({ status: 200, dados: { valid: true } }));
    const r = await servico.tratar(pedido({ so_validar: true }));
    expect(r.status).toBe(200);
    expect(r.corpo.validado).toBe(true);
    expect(chamadas.map((c) => c.caminho)).toEqual(['/v1/tools/validate/post']);
    expect(posts).toHaveLength(0);
    expect(rascunhos).toHaveLength(0);
  });

  it('uma recusa do Zernio fica como falhada, devolve o erro original e permite novo envio', async () => {
    let recusar = true;
    const { servico, posts } = montar(() => recusar
      ? { status: 403, dados: { error: 'Account disconnected', code: 'ACCOUNT_DISCONNECTED' } }
      : { status: 201, dados: { post: { _id: 'z2' } } });
    const r = await servico.tratar(pedido());
    expect(r.status).toBe(403);
    expect(r.corpo.erro).toBe('Account disconnected');
    expect(posts[0]).toMatchObject({ status: 'failed', error_log: 'Account disconnected' });
    recusar = false;
    expect((await servico.tratar(pedido())).status).toBe(200);
  });

  it('sem resposta, procura no Zernio antes de decidir e nunca reenvia', async () => {
    const { servico, chamadas, posts, avancar } = montar((c) => c.metodo === 'POST'
      ? { status: null, dados: null }
      : { status: 200, dados: { posts: [] } });
    const r = await servico.tratar(pedido());
    expect(r.status).toBe(504);
    expect(r.corpo.codigo).toBe('por_confirmar');
    expect(posts[0].status).toBe('publishing');
    expect(chamadas[1].caminho).toContain('externalId=motion-director%3Aano-2026%3Av4');
    expect((await servico.tratar(pedido())).status).toBe(409);
    expect(criacoes(chamadas)).toHaveLength(1);
    // Only a later, successful lookup that finds nothing closes the attempt.
    avancar(16 * 60_000);
    await servico.tratar({ op: 'estado', video_id: 'ano-2026', versao: 'v4' });
    expect(posts[0].status).toBe('failed');
  });

  it('sem resposta mas com a publicação criada no Zernio, adota-a em vez de falhar', async () => {
    const { servico, posts } = montar((c) => c.metodo === 'POST'
      ? { status: null, dados: null }
      : { status: 200, dados: { posts: [{ _id: 'z9', status: 'scheduled', externalId: 'motion-director:ano-2026:v4', createdAt: AGORA.toISOString(), platforms: [] }] } });
    const r = await servico.tratar(pedido());
    expect(r.status).toBe(200);
    expect(posts[0]).toMatchObject({ status: 'scheduled', external_post_ids: { getlate: 'z9' } });
  });

  it('limita a 10 envios por dia', async () => {
    const { servico } = montar();
    for (let i = 0; i < 10; i++) expect((await servico.tratar(pedido({ versao: `v${i}`, video_caminho: VIDEO, capa_caminho: CAPA }))).status).toBe(200);
    const r = await servico.tratar(pedido({ versao: 'v99' }));
    expect(r.status).toBe(429);
  });

  it('o rascunho não chama o Zernio e é atualizado em vez de duplicado', async () => {
    const { servico, chamadas, rascunhos } = montar();
    const a = await servico.tratar(pedido({ modo: 'rascunho' }));
    const b = await servico.tratar(pedido({ modo: 'rascunho', legenda: 'Nova legenda' }));
    expect(a.corpo.id).toBe(b.corpo.id);
    expect(chamadas).toHaveLength(0);
    expect(rascunhos).toHaveLength(1);
    expect(rascunhos[0]).toMatchObject({ user_id: DONO, caption: 'Nova legenda', status: 'draft', scheduled_date: '2026-07-01', scheduled_time: '19:00:00', formats: ['instagram_reel', 'youtube_shorts', 'tiktok_video', 'facebook_reel', 'linkedin_post'] });
  });
});

describe('md-publicar: estado e cancelamento', () => {
  it('eliminar a entrada publicada do calendário não liberta o mesmo vídeo e versão', async () => {
    const { servico, posts, chamadas } = montar();
    await servico.tratar(pedido());
    posts[0].status = 'published';
    posts.splice(0, 1); // deleted from the calendar
    const r = await servico.tratar(pedido());
    expect(r.status).toBe(409);
    expect(criacoes(chamadas)).toHaveLength(1);
  });

  it('cancelar liberta a versão mas não devolve o envio ao limite diário', async () => {
    const { servico, posts } = montar((c) => c.metodo === 'DELETE' ? { status: 200, dados: {} }
      : c.metodo === 'GET' ? { status: 200, dados: { post: { _id: 'z1', status: 'scheduled', platforms: [] } } }
      : { status: 201, dados: { post: { _id: 'z1' } } });
    for (let i = 0; i < 10; i++) expect((await servico.tratar(pedido({ versao: `v${i}` }))).status).toBe(200);
    expect((await servico.tratar({ op: 'cancelar', video_id: 'ano-2026', versao: 'v0' })).status).toBe(200);
    expect(posts).toHaveLength(9);
    expect((await servico.tratar(pedido({ versao: 'v0' }))).status).toBe(429);
  });

  it('«partial» conta como publicada, com as redes falhadas no erro e os links guardados', async () => {
    const zPost = { _id: 'z1', status: 'partial', platforms: [
      { platform: 'linkedin', status: 'published', platformPostUrl: 'https://linkedin.com/p/1', publishedAt: '2026-07-01T18:00:30Z' },
      { platform: 'tiktok', status: 'failed', errorMessage: 'Conta desligada' },
    ] };
    const { servico, posts } = montar((c) => c.metodo === 'GET' ? { status: 200, dados: { post: zPost } } : { status: 201, dados: { post: { _id: 'z1' } } });
    await servico.tratar(pedido());
    const r = await servico.tratar({ op: 'estado', video_id: 'ano-2026', versao: 'v4' });
    expect(r.corpo).toMatchObject({ estado: 'published', estado_zernio: 'partial' });
    expect(posts[0]).toMatchObject({ status: 'published', error_log: 'tiktok: Conta desligada', external_post_ids: { getlate: 'z1', linkedin: 'https://linkedin.com/p/1' } });
  });

  it('cancelar apaga só depois de o Zernio confirmar; publicado dá 409', async () => {
    let estadoZ = 'scheduled';
    let apagaOk = false;
    const { servico, posts } = montar((c) => {
      if (c.metodo === 'DELETE') return apagaOk ? { status: 200, dados: {} } : { status: 500, dados: { error: 'falhou' } };
      if (c.metodo === 'GET') return { status: 200, dados: { post: { _id: 'z1', status: estadoZ, platforms: [] } } };
      return { status: 201, dados: { post: { _id: 'z1' } } };
    });
    await servico.tratar(pedido());
    const ref = { op: 'cancelar', video_id: 'ano-2026', versao: 'v4' };
    expect((await servico.tratar(ref)).status).toBe(502);
    expect(posts).toHaveLength(1);
    estadoZ = 'published';
    expect((await servico.tratar(ref)).status).toBe(409);
    expect(posts).toHaveLength(1);
    estadoZ = 'scheduled';
    posts[0].status = 'scheduled';
    apagaOk = true;
    expect((await servico.cancelarPorId(posts[0].id)).status).toBe(200);
    expect(posts).toHaveLength(0);
  });
});
