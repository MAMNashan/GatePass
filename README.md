# GatePass – Employee Access Control Mobile Application

GatePass is a React Native CLI + TypeScript mobile application for site access control, employee attendance tracking, and real-time emergency evacuation alerts.

---

## Main Features

1. **Worker Pass (`WorkerPassScreen`)**
   - Displays sample employee profile details (`workerId`, `siteId`, role, department, and current attendance status).
   - Generates a dynamic QR code containing `{ workerId, siteId, issuedAt, expiresAt }`.
   - Automatically expires and regenerates every **30 seconds** with a live countdown bar and timer cleanup.
2. **Gate Scanner (`GateScannerScreen`)**
   - Uses `react-native-vision-camera` (`useCodeScanner`) on a physical iPhone camera.
   - Validates QR JSON format, required fields, timestamp integrity, `siteId`, and 30-second expiration via pure validation logic (`src/utils/qr-validator.ts`).
   - A floating result card shows **CHECKED IN** (green), **CHECKED OUT** (blue) or **DENIED** (red with exact reason). It closes after 5 s, and a new scan replaces it at once.
   - **Manual check-in** finds a worker or known visitor by name or ID and checks them in or out without a QR, under the same site rule. The **Gate activity** card switches between **Recent** scans and **Today active**, everyone on site now.
   - Each pass is **single-use**: scanning an already-accepted pass again (e.g. a screenshot) is DENIED with _"Pass already used"_.
   - The camera keeps scanning while a result is shown. A worker who was just accepted is ignored until their phone has been out of view for 2.5 s, even if their QR refreshes meanwhile; **Scan next pass** resets this manually.
   - Handles camera permission denial: if iOS permission was already denied, **Open iPhone Settings** is shown straight away (iOS does not show the prompt twice).
3. **Check-In / Check-Out & Activity Log (`useGateStore` + `ActivityLogScreen`)**
   - Alternates valid scans: `CHECK_IN` → `CHECK_OUT` → `CHECK_IN`.
   - Denied scans never modify attendance status.
   - Persists attendance status and latest-first activity history using Zustand `persist` + `@react-native-async-storage/async-storage` so logs survive app restarts (capped at the latest 500 events).
   - If saved data cannot be read, the screen shows a storage error instead of loading forever.
   - Activity Log is its own tab, grouped by day (Today / Yesterday / date), with "On site now" and "Today" counters.
   - Managers can tap a counter to open its worker list, search by name / worker ID / site, filter by status (including not arrived today) and open any worker's trips, hours and timeline. Workers see only their own shift summary.
   - An accepted scan is also sent (QoS 1) to `gatepass-nashan/site-1/attendance/<workerId>`, so the worker's own phone updates live. The message holds the entry ID, worker ID, site, action and time. The manager's phone also publishes the site totals (on site now, checked in today) as a retained message on `gatepass-nashan/site-1/occupancy`; workers see these two numbers and never who they are.
   - Manager phones share scans with each other: each scan is broadcast on `gatepass-nashan/site-1/manager/attendance-feed`, and the scan log (up to 500 entries, worker IDs but no names) is retained on `gatepass-nashan/site-1/manager/attendance-log` so a phone that connects late catches up. Entries are merged by ID. The app only subscribes manager accounts to these two topics.
   - On the public practice broker anyone can read or publish on these topics, so production needs an authenticated broker with per-worker and manager-only topic permissions.
4. **Emergency Management & Edge Cases (`useAlarmStore`, `mqttService`, `EmergencyOverlay`)**
   - Connects over WebSockets to `wss://broker.hivemq.com:8884/mqtt` using `mqtt` with `buffer`, `process`, and `react-native-url-polyfill` loaded before `App` in `index.js`.
   - Subscribes to `gatepass-nashan/site-1/evacuation` and displays a full-screen evacuation modal when an alarm arrives.
   - **Checking in as safe:** the red alert tells workers to check in with their Site Manager at the assembly point. In dev builds a small shield icon at the bottom right marks the worker safe for testing, after a confirmation; set `SHOW_DEV_SELF_MARK_SAFE` to `false` in `src/constants/config.ts` to hide it.
   - **Mark Safe** publishes `{ workerId, time }` with QoS 1 to `gatepass-nashan/site-1/safe` and only marks the response **Confirmed** after broker `PUBACK` acknowledgement.
   - **Manager scan at the assembly point:** an accepted evacuation QR shows **MARKED SAFE** on the manager's phone and sends `{ alarmId, workerId, time }` (QoS 1) to `gatepass-nashan/site-1/safe-confirmed/<workerId>`. That worker's phone checks both IDs, stops the alarm and turns green, and **Go to My Pass** then returns to the normal screen. On the public practice broker anyone could fake this message and silence an alarm, so production needs a broker where only managers can publish to this topic.
   - **Headcount and manual mark safe:** during an evacuation the scanner shows **Remaining on site** (checked in, not yet safe) and **Marked safe**, and a manager can mark someone safe without their QR after confirming who they are. Tapping someone on the **Marked as Safe** list shows their details and how they were marked. Both QR and manual markings are also sent to `gatepass-nashan/site-1/safe`, so every manager's phone shows the same people.
   - **Ending an evacuation:** the manager's phone replaces the retained alarm with `{ alarmId, siteId, issuedAt, sequence, status: "CLEARED", scope: "SITE" }`. Every worker's phone stops its alarm, shows a green **All clear** for 3 seconds and returns to the normal app, including phones that reconnect later. If the manager is offline, the message is saved and sent on reconnect, unless a newer evacuation has started.
   - **Edge Cases Covered:**
     - **Offline / Reconnecting Banner:** `@react-native-community/netinfo` + MQTT status events display an offline/reconnecting banner and trigger automatic reconnection without creating duplicate MQTT clients.
     - **Duplicate Alarm Prevention:** Tracks received `alarmId` values and ignores duplicates. Numeric ids (`"alarmId": 1`) are accepted and treated the same as `"1"`.
     - **No alarm dropped for missing text:** an alarm without `message` still shows, with a default evacuation instruction.
     - **Persistent MQTT session (`clean: false`):** QoS 1 alarms sent during a short network drop are delivered by the broker after reconnecting.
     - **Second Alarm Queueing:** Queues incoming distinct alarms in a FIFO queue so a second emergency is never dropped while another alert is active.
     - **Camera Permission Denied:** Clear explanation, retry request, and direct link to iOS Settings.

5. **Visitor Management System (`VisitorKioskScreen`)**
   - Opened from **Visitor check-in** on the welcome screen without staff login. Responsive across Tablet (`width >= 768`, centered `maxWidth: 920` kiosk shell, balanced 3-column navy brand header with centered GatePass logo/wordmark & `Exit Kiosk`, 2x2 hub cards, 2-column split views) and Phone (single-column vertical flow with sticky bottom action bar and `>= 48px` touch targets).
   - **Kiosk Hub:** Calm, uncluttered executive layout with 4 cards (**New Visitor** primary accent, **Pre-registered** with subtle `3 today` text, **Sign Out**, and **Help** sheet with reception & emergency evacuation guidance).
   - **New Visitor (5 steps):** Individual or Group (`groupSize >= 2` + optional co-visitor names) → mobile lookup (returning visitor profile with last visit + `Use Saved Profile` / `Edit Details`, or mock OTP `123456` via `OtpCodeInput`) → strict inline-validated details (name, company, optional email, host list + custom input, purpose) → scrollable Terms & Conditions gating `Generate Pass` → Digital QR Badge (`VIS-...`, `Checked In`, `SITE-1`, mocked Share / Print feedback).
   - **Pre-registered:** 3 seeded bookings (`BK-1001`, `BK-1002`, `BK-1003`) searchable by booking code, phone, email, or name, with preview, T&C confirmation, and active QR badge generation.
   - **Sign Out:** Search active visits by pass ID or phone, or select directly from the live on-site visitors list, confirm sign-out, and record `signedOutAt`.
   - Persisted locally via Zustand + AsyncStorage (`src/store/use-visitor-store.ts`) with seeded returning visitors (`077 123 4567`, `071 234 5678`, `076 555 0123`). Existing MQTT reliability logic, Mark Safe queue, and WatermelonDB `evacuation_qr_tokens` remain untouched.

---

## Design, Logo & Splash Screen

- **Design system:** `src/constants/theme.ts`: navy brand colour for security, blue for actions, green for ALLOWED, red for DENIED/emergency. Spacing, radius and type scale are shared by every screen.
- **Icons:** `src/components/icon.tsx`: a small line-icon set drawn with `react-native-svg` (no icon-font package needed).
- **Logo:** `src/components/gate-pass-logo.tsx`: a shield (security) with a gate doorway and a green check (access granted).
- **App icon & launch image:** generated from the same geometry by `scripts/generate-icons.swift` (macOS CoreGraphics, no npm packages):
  ```bash
  swift scripts/generate-icons.swift   # writes AppIcon.appiconset + LaunchLogo.imageset
  ```
- **Splash:** the native `LaunchScreen.storyboard` shows the logo centred on navy. `src/components/splash-screen.tsx` continues it seamlessly (same logo, same position), fades in the name, then fades out as soon as saved data has loaded (minimum 0.9 s, no artificial long delay). Emergency alarms are shown above the splash.
- **Navigation:** 4 tabs with icons: **My Pass · Scanner · Activity · Alerts** (red badge = active + queued alarms).

---

## Technology Stack

- **Core:** React Native `0.89.0` (React Native CLI, New Architecture), React `19.3.0`, TypeScript `^6.0.3`
- **State & Persistence:** `zustand`, `@react-native-async-storage/async-storage`
- **QR Generation:** `react-native-qrcode-svg`, `react-native-svg`
- **QR Scanning:** `react-native-vision-camera` (`4.7.3`)
- **Real-Time Messaging:** `mqtt` (`5.17.0`), `buffer`, `process`, `react-native-url-polyfill`
- **Network Detection:** `@react-native-community/netinfo`

---

## Project Structure

```text
GatePass/
├── index.js                            # Polyfills (URL, Buffer, process) + AppRegistry
├── App.tsx                             # Root shell, MQTT lifecycle, NetInfo bridge, tabs, EmergencyOverlay
├── __tests__/                          # Jest unit & component tests
├── scripts/generate-icons.swift        # Draws app icons + launch logo
└── src/
    ├── components/
    │   ├── app-button.tsx              # Consolidated reusable action button
    │   ├── app-text-input.tsx          # Labelled input with validation feedback
    │   ├── activity-row.tsx            # Shared check-in/out row
    │   ├── custom-card.tsx
    │   ├── emergency-overlay.tsx
    │   ├── gate-pass-logo.tsx          # Logo mark + wordmark (SVG)
    │   ├── icon.tsx                    # SVG line icons
    │   ├── loading-indicator.tsx
    │   ├── offline-banner.tsx
    │   ├── otp-code-input.tsx          # Six-digit email code entry
    │   ├── screen-header.tsx           # Shared logo + title header
    │   ├── splash-screen.tsx           # Animated splash after native launch screen
    │   └── status-badge.tsx
    ├── constants/
    │   ├── config.ts                   # Site ID, MQTT broker/topics, sample worker data
    │   └── theme.ts                    # Corporate colors, typography, spacing, shadows
    ├── hooks/
    │   ├── use-login.ts                # Email validation and OTP request state
    │   ├── use-otp-verify.ts           # OTP verification and resend countdown
    │   └── use-network-status.ts       # NetInfo subscription hook
    ├── navigation/
    │   └── bottom-tab-navigator.tsx    # Safe-area custom 4-tab bottom bar with icons
    ├── screens/
    │   ├── email-login-screen.tsx      # Email sign-in
    │   ├── email-otp-screen.tsx        # Email OTP verification
    │   ├── activity-log-screen.tsx     # Persisted attendance history grouped by day
    │   ├── emergency-screen.tsx        # Alarm connection status, counters, MQTTX test guide
    │   ├── gate-scanner-screen.tsx     # VisionCamera QR scanner, validation banner, permission recovery
    │   ├── onboarding-screen.tsx       # Signed-out welcome and entry point
    │   └── worker-pass-screen.tsx      # Sample worker card + 30s dynamic QR + countdown
    ├── api/
    │   ├── api-error.ts                # Normalized API/network/HTTP error mapping
    │   ├── mocks/
    │   │   └── mock-api.ts             # Delayed Axios mock routes for auth and workers
    │   └── services/
    │       ├── auth-service.ts         # Typed email OTP and current-worker requests
    │       └── mqtt-service.ts         # Singleton MQTT client, reconnect, QoS 1 Mark Safe publish
    ├── store/
    │   ├── use-auth-store.ts           # Persisted user/token session and restoration
    │   ├── use-alarm-store.ts          # Active alarm, FIFO queue, seenAlarmIds, Mark Safe & MQTT status
    │   └── use-gate-store.ts           # Worker attendance state & persisted activityLog
    ├── types/
    │   ├── auth.ts                     # Email OTP, token, error, and worker API contracts
    │   └── gatepass.ts                 # Shared TypeScript interfaces and union types
    └── utils/
        ├── date-formatter.ts           # Date, time, and countdown helpers
        └── qr-validator.ts             # Pure QR JSON parser & validation rules
```

---

## Installation & Setup

### 1. Install JavaScript Dependencies

```bash
npm install
```

### 2. iOS Setup (Physical iPhone Priority)

1. Install macOS prerequisites if not present:
   ```bash
   brew install watchman cocoapods
   ```
2. Install CocoaPods dependencies:
   ```bash
   cd ios && pod install && cd ..
   ```
3. Open `ios/GatePass.xcworkspace` (**not** `.xcodeproj`) in Xcode.
4. Select target **GatePass → Signing & Capabilities**:
   - Enable **Automatically manage signing** and select your Apple **Team**.
   - Ensure **Bundle Identifier** is unique (configured as `com.nashan.gatepass`).
5. Ensure `NSCameraUsageDescription` is present in `ios/GatePass/Info.plist` (already configured).
6. Connect your physical iPhone via USB, enable **Settings → Privacy & Security → Developer Mode**, and trust your developer certificate under **Settings → General → VPN & Device Management**.

### 3. Android Setup Notes

- `android/app/src/main/AndroidManifest.xml` includes `INTERNET`, `ACCESS_NETWORK_STATE`, and `CAMERA` permissions.
- With Android Studio SDK + JDK 17 configured (`ANDROID_HOME`), run `npm run android`.

---

## Configuration & MQTT Testing

Configuration lives in `src/constants/config.ts`:

- `CURRENT_SITE_ID`: `'SITE-1'`
- `QR_VALIDITY_MS`: `30_000` (30 seconds)
- `MQTT_PROJECT_ID`: `'nashan'` (change this if your team assigns another identifier)
- **Broker:** `wss://broker.hivemq.com:8884/mqtt`
- **Subscribe Topic:** `gatepass-nashan/site-1/evacuation`
- **Publish Safe Topic:** `gatepass-nashan/site-1/safe`

### Testing Emergency Alerts with MQTTX or HiveMQ Web Client

Publish to `gatepass-nashan/site-1/evacuation`:

```json
{
  "alarmId": "ALARM001",
  "message": "Emergency evacuation"
}
```

Marking yourself safe with the testing icon publishes to `gatepass-nashan/site-1/safe`:

```json
{
  "workerId": "W001",
  "time": 1700000000000
}
```

### Mock Auth and Worker API

`src/api/mocks/mock-api.ts` exports a typed Axios client with a 450 ms mock
response delay. Its routes are described by `src/types/auth.ts`:

- `POST /auth/request-otp` accepts `{ email }` and returns `{ requestId, expiresIn }`.
- `POST /auth/verify-otp` accepts `{ email, otp }`; use `123456` for a successful login response.
- `POST /auth/refresh` accepts `{ refreshToken }` and returns refreshed tokens.
- `GET /workers/me` returns the sample current worker.

Use `validation-error@example.com` and `rate-limit@example.com` to exercise the
request-OTP `400` and `429` responses. The client attaches stored access tokens,
shares one refresh request for concurrent `401` responses, retries failed
requests once, and clears the persisted session if refresh fails. Axios errors
are normalized as `AppApiError` values. This mock API is for development only.
The app flow is splash → onboarding → email → one-time code → GatePass tabs.
For local login, enter any valid email and use OTP `123456`; the session is
restored from AsyncStorage on later launches.

### QR Payload Format

```json
{
  "workerId": "W001",
  "siteId": "SITE-1",
  "issuedAt": 1700000000000,
  "expiresAt": 1700000030000
}
```

---

## Running & Testing

```bash
# Start Metro bundler
npm start

# Run on physical iPhone (or press Cmd + R in Xcode with GatePass.xcworkspace open)
npm run ios

# Type checking, linting, and unit tests
npx tsc --noEmit
npm run lint
npm test -- --watchAll=false
```

---

## Known Limitations & Security Notes

- **QR Security:** Client-generated JSON QR codes are for Day 1 onboarding/practice only. Production must use backend-issued, cryptographically signed tokens (e.g., JWT/HMAC) plugged into `QrTokenVerifier` in `src/utils/qr-validator.ts`.
- **MQTT Security:** `wss://broker.hivemq.com:8884/mqtt` is a public unauthenticated broker for testing only. Production requires a private authenticated TLS broker with topic ACLs.
- **Physical Device Requirement:** `react-native-vision-camera` live QR scanning requires a physical iPhone (iOS Simulator has no hardware camera).
- **Sample Data:** Employee records in `src/constants/config.ts` are placeholder development data.

---

## AI-Assisted Development Disclosure

- **Built with AI assistance (Gemini Agent in Antigravity):**
  - Project architecture (`src/` modular structure, TypeScript interfaces, corporate theme tokens, and reusable UI components).
  - Pure QR validation (`src/utils/qr-validator.ts`), Zustand stores (`use-gate-store.ts`, `use-alarm-store.ts`), `mqtt-service.ts` + `index.js` polyfills, `use-network-status.ts`, screens, `emergency-overlay.tsx`, Jest unit tests, and `README.md`.
- **Day 2 changes made with AI assistance (Claude Code):**
  - Bug fixes: single-use passes, automatic scanner resume, up-front camera-permission detection, numeric `alarmId` / missing `message` handling, persistent MQTT session, storage-hydration fix and log cap (with new Jest tests).
  - UI redesign of all screens, new 4-tab navigation, SVG icon set, logo, app icon generator script, native launch screen and animated splash.
- **Reviewed & adjusted by developer:**
  - Verified Xcode signing, bundle identifier (`com.nashan.gatepass`), `ENABLE_USER_SCRIPT_SANDBOXING = NO` for physical iPhone builds, and local testing on iPhone 13 Pro Max. _(Update this section with further manual tweaks you make before submitting!)_
