/** Display-only state: a stored date alone is not proof of an accepted schedule. */
export interface PublicacaoCalendario {
  status: string;
  scheduled_date?: string | null;
  published_at?: string | null;
  failed_at?: string | null;
}
export type EstadoCalendario = 'scheduled' | 'published' | 'publishing' | 'failed' | 'draft' | 'pending';
const labels: Record<EstadoCalendario, string> = {
  scheduled: 'Agendada', published: 'Publicada', publishing: 'A publicar',
  failed: 'Falhou', draft: 'Rascunho', pending: 'Por confirmar',
};
function validDate(value?: string | null): Date | null {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}
export function diaLisboa(date: Date): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Lisbon', year: 'numeric', month: '2-digit', day: '2-digit' }).format(date);
}
export function horaLisboa(date: Date): string {
  return new Intl.DateTimeFormat('pt-PT', { timeZone: 'Europe/Lisbon', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(date);
}
export function estadoPublicacao(post: PublicacaoCalendario, fallback: Date, now = new Date()) {
  const scheduled = validDate(post.scheduled_date);
  let estado: EstadoCalendario = 'pending';
  if (post.status === 'published') estado = 'published';
  else if (post.status === 'failed' || post.status === 'requires_attention') estado = 'failed';
  else if (post.status === 'draft') estado = 'draft';
  else if (post.status === 'publishing') estado = 'publishing';
  else if (post.status === 'scheduled' || (post.status === 'approved' && scheduled && scheduled > now)) estado = 'scheduled';
  const date = (estado === 'published' ? validDate(post.published_at) : estado === 'failed' ? validDate(post.failed_at) : scheduled) || fallback;
  const day = diaLisboa(date) === diaLisboa(now) ? 'hoje' : new Intl.DateTimeFormat('pt-PT', { timeZone: 'Europe/Lisbon', day: '2-digit', month: '2-digit', year: 'numeric' }).format(date);
  const time = horaLisboa(date);
  const label = estado === 'pending' && scheduled && scheduled > now ? 'Agendamento por confirmar' : labels[estado];
  const descricao = `${label}${estado === 'scheduled' ? ' para' : estado === 'draft' ? ' de' : ''} ${day} às ${time}`;
  const minutes = Math.ceil((date.getTime() - now.getTime()) / 60000);
  const detalhe = estado === 'scheduled'
    ? minutes > 0 ? `Faltam ${minutes >= 60 ? `${Math.floor(minutes / 60)} h ` : ''}${minutes % 60} min` : 'Hora prevista ultrapassada. A publicação ainda não está confirmada.'
    : estado === 'pending' ? 'O envio ainda não está confirmado. Não é uma publicação concluída.' : '';
  return { estado, label, date, time, descricao, detalhe };
}
