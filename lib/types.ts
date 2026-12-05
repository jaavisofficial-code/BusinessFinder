export type EmailStatus = 'pending' | 'found' | 'none' | 'skipped';

export type Place = {
  id: string;
  name: string;
  category: string;
  address: string;
  phone: string;
  website: string;
  mapsUrl: string;
  rating: number | null;
  reviews: number | null;
  emails: string[];
  emailStatus: EmailStatus;
};

export type JobStatus = 'queued' | 'running' | 'done' | 'failed';
export type JobError = { code: 'BLOCKED' | 'FAILED'; message: string };

export type JobState = {
  id: string;
  query: string;
  limit: number;
  status: JobStatus;
  /** Queue position while queued (1 = next). */
  position: number | null;
  phase: 'listing' | 'details' | 'emails' | null;
  /** Places found in the Maps result list. */
  listed: number;
  places: Place[];
  emailsChecked: number;
  error: JobError | null;
  version: number;
  createdAt: number;
  /** Last write by anyone; used to spot jobs whose worker died. */
  updatedAt: number;
};

export const LIMIT_OPTIONS = [10, 25, 50, 100] as const;
export const MAX_LIMIT = 100;
export const JOB_TTL_SECONDS = 3600;
