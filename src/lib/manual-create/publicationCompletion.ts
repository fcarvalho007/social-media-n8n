import { combineDateAndTime } from '@/lib/scheduling/time';

export interface CompletedPublication {
  id: string;
  scheduled: boolean;
  persisted: boolean;
  total: number;
  succeeded: number;
  failed: number;
}

// Only a settled, persisted and fully successful scheduling attempt may leave the editor.
export function shouldOpenPublicationHistory(
  completed: CompletedPublication | null,
  lastRedirectedId: string | null,
): completed is CompletedPublication {
  return !!completed && completed.id !== lastRedirectedId && completed.scheduled &&
    completed.persisted && completed.total > 0 &&
    completed.succeeded === completed.total && completed.failed === 0;
}
export function isScheduledPublication(scheduleAsap: boolean, date: Date | undefined, time: string, now = new Date()): boolean {
  const submittedAt = combineDateAndTime(date, time);
  return !scheduleAsap && !!submittedAt && submittedAt > now;
}
