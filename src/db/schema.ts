import { appSchema, tableSchema } from '@nozbe/watermelondb';

export const GATEPASS_SCHEMA_VERSION = 1;

export const TABLE_NAMES = {
  profiles: 'profiles',
  authentications: 'authentications',
  checkInOutHistory: 'check_in_out_history',
  evacuationHistory: 'evacuation_history',
  evacuationQrTokens: 'evacuation_qr_tokens',
} as const;

export type GatepassTableName = (typeof TABLE_NAMES)[keyof typeof TABLE_NAMES];

export const gatepassSchema = appSchema({
  version: GATEPASS_SCHEMA_VERSION,
  tables: [
    tableSchema({
      name: TABLE_NAMES.profiles,
      columns: [
        { name: 'profile_id', type: 'string', isIndexed: true },
        { name: 'worker_id', type: 'string', isIndexed: true },
        { name: 'email', type: 'string', isIndexed: true },
        { name: 'name', type: 'string' },
        { name: 'role', type: 'string', isIndexed: true },
        { name: 'job_title', type: 'string' },
        { name: 'department', type: 'string' },
        { name: 'site_id', type: 'string', isIndexed: true },
        { name: 'active', type: 'boolean' },
        { name: 'created_at', type: 'number' },
        { name: 'updated_at', type: 'number' },
      ],
    }),
    tableSchema({
      name: TABLE_NAMES.authentications,
      columns: [
        { name: 'profile_id', type: 'string', isIndexed: true },
        { name: 'email', type: 'string', isIndexed: true },
        { name: 'role', type: 'string' },
        { name: 'access_token', type: 'string', isIndexed: true },
        { name: 'refresh_token', type: 'string', isIndexed: true },
        { name: 'token_type', type: 'string' },
        { name: 'expires_in', type: 'number' },
        { name: 'otp_request_id', type: 'string', isOptional: true },
        { name: 'status', type: 'string', isIndexed: true },
        { name: 'authenticated_at', type: 'number' },
        { name: 'updated_at', type: 'number' },
      ],
    }),
    tableSchema({
      name: TABLE_NAMES.checkInOutHistory,
      columns: [
        { name: 'entry_id', type: 'string', isIndexed: true },
        { name: 'worker_id', type: 'string', isIndexed: true },
        { name: 'worker_name', type: 'string', isOptional: true },
        { name: 'site_id', type: 'string', isIndexed: true },
        { name: 'action', type: 'string', isIndexed: true },
        { name: 'result', type: 'string' },
        { name: 'scanned_at', type: 'number', isIndexed: true },
      ],
    }),
    tableSchema({
      name: TABLE_NAMES.evacuationHistory,
      columns: [
        { name: 'alarm_id', type: 'string', isIndexed: true },
        { name: 'site_id', type: 'string', isIndexed: true },
        { name: 'message', type: 'string' },
        { name: 'status', type: 'string', isIndexed: true },
        { name: 'sequence', type: 'number', isOptional: true },
        { name: 'triggered_by', type: 'string', isOptional: true },
        { name: 'issued_at', type: 'number', isOptional: true },
        { name: 'received_at', type: 'number', isIndexed: true },
        { name: 'cleared_at', type: 'number', isOptional: true },
        { name: 'safe_workers_json', type: 'string', isOptional: true },
      ],
    }),
    tableSchema({
      name: TABLE_NAMES.evacuationQrTokens,
      columns: [
        { name: 'token_id', type: 'string', isIndexed: true },
        { name: 'token_kind', type: 'string', isIndexed: true },
        { name: 'alarm_id', type: 'string', isOptional: true, isIndexed: true },
        { name: 'worker_id', type: 'string', isIndexed: true },
        { name: 'name', type: 'string' },
        { name: 'email', type: 'string', isIndexed: true },
        { name: 'site_id', type: 'string', isIndexed: true },
        { name: 'payload_json', type: 'string' },
        { name: 'issued_at', type: 'number', isIndexed: true },
        { name: 'expires_at', type: 'number', isOptional: true },
        { name: 'consumed_at', type: 'number', isOptional: true },
        { name: 'status', type: 'string', isIndexed: true },
      ],
    }),
  ],
});
