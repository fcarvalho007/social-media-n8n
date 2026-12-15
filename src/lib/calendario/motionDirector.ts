// Publications sent by the Motion Director are owned by its server function: their date and
// cancellation live in Zernio, so the calendar must not change them locally.
type Registo = { source?: string | null; status?: string | null };

export const AVISO_ARRASTAR_MD = 'Muda a data a partir do Motion Director';

export const ehMotionDirector = (post: Registo): boolean => post.source === 'motion_director';

/** Motion Director owns the content and schedule of these publications. */
export const permiteEdicaoNoHub = (post: Registo): boolean => !ehMotionDirector(post);

/** Deleting these only in the Hub would leave them scheduled in Zernio and published at the old time. */
export const exigeCancelamentoRemoto = (post: Registo): boolean =>
  ehMotionDirector(post) && (post.status === 'scheduled' || post.status === 'publishing');
