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

export type SearchPhase = 'listing' | 'details' | 'emails';
export type SearchErrorCode = 'BLOCKED' | 'FAILED' | 'BUSY' | 'RATE_LIMITED' | 'NETWORK' | 'QUOTA';

/** A signed-in user's daily allowance. Resets at midnight in their own timezone. */
export type Quota = { used: number; limit: number; resetsAt: string; timezone: string };

/** full: signed in, real data · preview: signed out, placeholder data shown blurred */
export type SearchAccess = 'full' | 'preview';
export type SearchError = { code: SearchErrorCode; message: string };

/** What the browser knows about the search it is watching. Built from the streamed events. */
export type SearchState = {
  query: string;
  /** What the visitor asked for. */
  requested: number;
  /** What the server will actually fetch (capped by the preview size or what's left today). */
  limit: number;
  access: SearchAccess | null;
  /** Allowance after this search was reserved (signed-in users only). */
  quota: Quota | null;
  /** starting: request sent · stopped: the user pressed Stop */
  status: 'starting' | 'running' | 'done' | 'failed' | 'stopped';
  phase: SearchPhase | null;
  /** Places found in the result list so far. */
  listed: number;
  places: Place[];
  emailsChecked: number;
  error: SearchError | null;
  /** True when the server finished early to stay inside its time limit. */
  partial: boolean;
  /** Signed-out previews: the real results, encrypted by the server, to unlock after logging in. */
  sealed: string | null;
  /** True when these results came from unlocking a preview after logging in. */
  unlocked?: boolean;
};

/** One line of the NDJSON stream sent by POST /api/search. */
export type SearchEvent =
  | { type: 'access'; access: SearchAccess; limit: number; quota: Quota | null }
  | { type: 'phase'; phase: SearchPhase }
  | { type: 'listed'; count: number }
  | { type: 'place'; place: Place }
  | { type: 'email'; id: string; emails: string[]; status: EmailStatus }
  | { type: 'done'; partial: boolean }
  | { type: 'error'; code: SearchErrorCode; message: string }
  | { type: 'sealed'; token: string }
  | { type: 'ping' };

export const LIMIT_OPTIONS = [10, 25, 50, 100] as const;
export const MAX_LIMIT = 100;
/** Signed-out visitors get a blurred preview of this many results. */
export const PREVIEW_LIMIT = 10;
