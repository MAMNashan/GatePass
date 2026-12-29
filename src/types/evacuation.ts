/**
 * Where an evacuation stands on this phone. `clearing` is the short all-clear
 * between the red alert and the normal app.
 */
export type EvacuationPhase = 'active' | 'clearing' | 'ended';

/** Set once an evacuation is over. While one is running there is none. */
export interface EvacuationTransition {
  phase: Exclude<EvacuationPhase, 'active'>;
  /** Null when the alarm was never sent, so it had no ID. */
  alarmId: string | null;
  endedAt: number;
}

/**
 * How a manager marked someone safe. Missing when the worker reported it
 * themselves from the red alert.
 */
export type MarkSafeMethod = 'qr_scan' | 'manual_confirmed';

/** Tells every phone that all alarms at the site are over. */
export interface EvacuationEndPayload {
  alarmId: string;
  siteId: string;
  issuedAt: number;
  sequence?: number;
  status: 'CLEARED';
  scope: 'SITE';
}

/** Who a worker is, for the evacuation sheets. */
export interface WorkerProfile {
  workerId: string;
  name: string;
  siteId: string;
  /** Unknown for visitors without a saved profile. */
  jobTitle?: string;
  department?: string;
}
