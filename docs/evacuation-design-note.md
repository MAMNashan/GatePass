## GatePass Evacuation Module Design Note

## 1. Goal & Scope

Provide reliable real-time evacuation alerts, gate/relay unlock signaling, role-based access (`worker` vs `manager`), and a locked **Evacuation QR** experience that survives low/fluctuating networks without duplicate or out-of-order alarms.

## 2. Role-Based Access (`worker` | `manager`)

Currently, `AuthUser` (`src/types/auth.ts`) stores `{ id, email, name }` and `EmployeeProfile.role` (`src/types/gatepass.ts`) holds a display job title (e.g. `"Field Engineer"`). For W2-01, introduce an explicit, strictly typed access role (`type UserRole = 'worker' | 'manager'`) on the authenticated user/session contract (`AuthUser`, `src/api/mocks/mock-api.ts`, `src/store/use-auth-store.ts`) without breaking the existing display job title.

- **Worker Mode (`worker`):**
  - Normal dynamic QR pass (`WorkerPassScreen`, 30s refresh via `APP_CONFIG.QR_VALIDITY_MS`) and check-in/check-out activity history (`ActivityLogScreen`).
  - When an evacuation is active, the app locks onto the **Evacuation QR Code** screen (rendered through the full-screen `EmergencyOverlay` modal in `App.tsx`, blocking tab and screen navigation until cleared/acknowledged).
- **Manager Mode (`manager`):**
  - Normal dynamic QR pass (30s refresh), **Trigger Evacuation** action (gated behind `ConfirmSheet`), and direct navigation to **Gate Scanner** (`setActiveTab('GateScanner')`) upon trigger confirmation to scan and account for workers.

## 3. Architecture & MQTT Approach

### Current Baseline vs. W2-01 Enhancements

The existing layered architecture already separates broker transport (`src/api/services/mqtt-service.ts`), Zustand state (`src/store/use-alarm-store.ts`), configuration (`src/constants/config.ts`), and UI (`EmergencyOverlay`, `EmergencyScreen`, `OfflineBanner`, `App.tsx`).

- **Single MQTT Client Service (`src/api/services/mqtt-service.ts`):**
  - _Implemented:_ Singleton `clientInstance` guard preventing simultaneous connections, automatic subscription restoration on `connect` (`subscribeToEvacuation` with QoS 1), NetInfo-triggered `reconnectMQTT()` in `App.tsx`, and `disconnectMQTT()` teardown on sign-out.
  - _W2-01 Delta:_
    - Replace fixed `MQTT_RECONNECT_PERIOD_MS` (`4_000` ms) with bounded exponential backoff + jitter so fluctuating cellular/Wi-Fi networks recover cleanly without reconnect storms.
    - Replace random per-session `clientId` (`gatepass-<project>-<random>`) with a stable, persisted per-device/user `clientId` so `clean: false` persistent sessions actually survive disconnects and app restarts.
    - Add manager publish helpers (`publishEvacuationTrigger`, gate/relay unlock command publisher) alongside the existing `publishMarkSafe` (QoS 1 PUBACK).
- **Reliability Settings & Topic Map (`src/constants/config.ts`):**
  - _Current Dev Broker:_ `wss://broker.hivemq.com:8884/mqtt` (practice only; production requires authenticated private TLS broker).
  - _Current Topics (`MQTT_TOPICS`):_
    - Evacuation alerts: `gatepass-nashan/site-1/evacuation` (QoS 1)
    - Worker safety confirmation: `gatepass-nashan/site-1/safe` (QoS 1)
  - _Planned W2-01 Topics & Broker Options:_
    - Gate/relay unlock signaling: `gatepass-<projectId>/<site>/gate/unlock` (QoS 1)
    - Client presence / Last Will and Testament (LWT): `gatepass-<projectId>/<site>/presence/<clientId>` (`will` configured on connect; retained offline status)
    - Retained active evacuation state: align retained flag and explicit clear/resolve event semantics so newly connected clients immediately see an ongoing evacuation without re-triggering cleared alarms.
- **Deduplication & Ordering (`src/store/use-alarm-store.ts`):**
  - _Implemented:_ `receiveAlarm` deduplicates by `alarmId` (`seenAlarmIds`) and queues concurrent alarms FIFO (`alarmQueue`).
  - _W2-01 Delta:_
    - Extend `EmergencyAlarm` (`src/types/gatepass.ts`) with `sequence?: number` and `issuedAt?: number` (and `status?: 'ACTIVE' | 'CLEARED'`).
    - Reject stale or out-of-order evacuation payloads when `sequence` (or `issuedAt` fallback) is older than the latest processed event for the site.
    - Persist `seenAlarmIds` and active evacuation metadata (AsyncStorage) so duplicate retained/redelivered alarms are never re-shown across app restarts.
- **Backend/Mock Alignment:**
  - Keep role resolution, auth responses, and evacuation contracts inside `src/types/`, `src/api/mocks/mock-api.ts`, `src/api/services/`, and Zustand stores (`use-auth-store.ts`, `use-alarm-store.ts`, `use-gate-store.ts`) with strict TypeScript (zero `any`) and the consolidated `AppButton` component.
- **Dev Tooling:**
  - Extend existing `__DEV__` triggers in `EmergencyScreen` with a developer menu / dev-tools action (e.g., via React Native `DevSettings.addMenuItem` in `__DEV__`) to fire mock evacuation alarms and toggle `worker` / `manager` role locally from any screen.

## 4. Key UI States

- **MQTT Connection Indicator:** Compact status indicator aligned with `MqttConnectionStatus` (`src/types/gatepass.ts`):
  - **Connected:** Green (`COLORS.success`)
  - **Connecting / Reconnecting:** Amber (`COLORS.warning`)
  - **Disconnected / Error:** Gray / Red (`COLORS.textMuted` / `COLORS.danger`)
  - Works alongside the existing `OfflineBanner` and `StatusBanner` for degraded connectivity.
- **Normal Active State:** Role-appropriate tabs and dynamic 30s QR pass (`WorkerPassScreen`).
- **Evacuation Triggered (Manager):** **Trigger Evacuation** button → `ConfirmSheet` confirmation → publish evacuation + gate unlock command → immediate navigation to **Gate Scanner** (`GateScannerScreen`) to scan/account for workers.
- **Evacuation Active / Locked (Worker):** Full-screen critical alarm (`EmergencyOverlay`) displaying the worker's **Evacuation QR** + **Mark Safe** action; tab and screen navigation remain blocked until cleared/acknowledged per spec.
- **Degraded / Offline Network:** Clear warning banner (`OfflineBanner` / `StatusBanner`); pending triggers and worker safety confirmations are queued and retried automatically once MQTT reconnects so updates are never silently lost.

## 5. Test Plan

- **Unit Tests (Jest + RNTL in `__tests__/`):**
  - Extend `__tests__/useAlarmStore.test.ts` for `alarmId` deduplication, out-of-order `sequence`/`issuedAt` rejection, active-to-cleared transitions, and FIFO queueing.
  - Add `mqtt-service` unit tests covering singleton guard, exponential backoff reconnect, LWT config, and automatic resubscription on `connect`.
  - Add role-based UI gating tests (`worker` locked Evacuation QR vs. `manager` Trigger Evacuation + scanner navigation).
- **Resilience Checks:**
  - Simulate Wi-Fi/NetInfo drops, broker disconnects, and reconnect bursts; verify subscription restoration, queued publish retry, and zero duplicate alarm overlays.
- **Two-Device Verification:**
  - Physical iPhone (`worker`) + iOS Simulator (`manager`) end-to-end verification of evacuation trigger, gate unlock signal, worker Evacuation QR lock screen, manager auto-navigation to `GateScannerScreen`, and network drop/reconnect recovery.

## 6. Open Questions / Risks

- **Contract Finalization:** Exact production MQTT topic names, payload schema (`sequence`, `issuedAt`, `status`, gate relay IDs), and backend auth/database contract for `worker` vs. `manager` role assignment.
- **Worker Unlock Conditions:** Exact rule to exit the Worker locked **Evacuation QR** screen (e.g., manager/broker `CLEARED` event only, Mark Safe PUBACK + manager scan, or both).
- **Lifecycle & Offline Persistence:** Push/background/killed-state alarm handoff (`W2-05`–`W2-07`) and durable offline Mark Safe / evacuation trigger queue persistence (`W2-08`).
