import { ActivityLogEntry, AttendanceAction } from './gatepass';

export type ActivityActionFilter = 'ALL' | AttendanceAction;

export type ActivityDateRangeFilter = 'ALL' | 'TODAY' | 'LAST_7_DAYS';

export type ActivitySyncStatus = 'SYNCED' | 'PENDING';

export interface ActivityDaySection {
  title: string;
  dateKey?: string;
  data: ActivityLogEntry[];
}

export interface ActivityFilterCriteria {
  action: ActivityActionFilter;
  siteId: string;
  dateRange: ActivityDateRangeFilter;
}
