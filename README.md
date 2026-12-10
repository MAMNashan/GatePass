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
   - Validates QR JSON format, required fields, timestamp integrity, `siteId`, and 30-second expiration via pure validation logic (`src/utils/qrValidator.ts`).
   - Shows **ALLOWED** (green) or **DENIED** (red with exact reason).
   - Uses a scanning lock (`Scan Next Pass`) so one physical QR scan is never processed repeatedly.
   - Handles camera permission denial cleanly with a re-request button and an **Open iPhone Settings** recovery action.
3. **Check-In / Check-Out & Activity Log (`useGateStore` + `ActivityLogScreen`)**
   - Alternates valid scans: `CHECK_IN` → `CHECK_OUT` → `CHECK_IN`.
   - Denied scans never modify attendance status.
   - Persists attendance status and latest-first activity history using Zustand `persist` + `@react-native-async-storage/async-storage` so logs survive app restarts.
4. **Emergency Management & Edge Cases (`useAlarmStore`, `mqttService`, `EmergencyOverlay`)**
   - Connects over WebSockets to `wss://broker.hivemq.com:8884/mqtt` using `mqtt` with `buffer`, `process`, and `react-native-url-polyfill` loaded before `App` in `index.js`.
   - Subscribes to `gatepass-nashan/site-1/evacuation` and displays a full-screen evacuation modal when an alarm arrives.
   - **Mark Safe** publishes `{ workerId, time }` with QoS 1 to `gatepass-nashan/site-1/safe` and only marks the response **Confirmed** after broker `PUBACK` acknowledgement.
   - **Edge Cases Covered:**
     - **Offline / Reconnecting Banner:** `@react-native-community/netinfo` + MQTT status events display an offline/reconnecting banner and trigger automatic reconnection without creating duplicate MQTT clients.
     - **Duplicate Alarm Prevention:** Tracks received `alarmId` values and ignores duplicates.
     - **Second Alarm Queueing:** Queues incoming distinct alarms in a FIFO queue so a second emergency is never dropped while another alert is active.
     - **Camera Permission Denied:** Clear explanation, retry request, and direct link to iOS Settings.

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
└── src/
    ├── components/
    │   ├── CustomButton.tsx
    │   ├── CustomCard.tsx
    │   ├── EmergencyOverlay.tsx
    │   ├── LoadingIndicator.tsx
    │   ├── OfflineBanner.tsx
    │   └── StatusBadge.tsx
    ├── constants/
    │   ├── config.ts                   # Site ID, MQTT broker/topics, sample worker data
    │   └── theme.ts                    # Corporate colors, typography, spacing, shadows
    ├── hooks/
    │   └── useNetworkStatus.ts         # NetInfo subscription hook
    ├── navigation/
    │   └── BottomTabNavigator.tsx      # Safe-area custom 3-tab bottom bar
    ├── screens/
    │   ├── ActivityLogScreen.tsx       # Persisted attendance history & refresh/clear controls
    │   ├── EmergencyScreen.tsx         # MQTT console, queue metrics, MQTTX test guide, Activity Log toggle
    │   ├── GateScannerScreen.tsx       # VisionCamera QR scanner, validation banner, permission recovery
    │   └── WorkerPassScreen.tsx        # Sample worker card + 30s dynamic QR + countdown
    ├── services/
    │   └── mqttService.ts              # Singleton MQTT client, reconnect, QoS 1 Mark Safe publish
    ├── stores/
    │   ├── useAlarmStore.ts            # Active alarm, FIFO queue, seenAlarmIds, Mark Safe & MQTT status
    │   └── useGateStore.ts             # Worker attendance state & persisted activityLog
    ├── types/
    │   └── gatepass.ts                 # Shared TypeScript interfaces and union types
    └── utils/
        ├── dateFormatter.ts            # Date, time, and countdown helpers
        └── qrValidator.ts              # Pure QR JSON parser & validation rules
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
Tapping **MARK SAFE** publishes to `gatepass-nashan/site-1/safe`:
```json
{
  "workerId": "W001",
  "time": 1700000000000
}
```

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

- **QR Security:** Client-generated JSON QR codes are for Day 1 onboarding/practice only. Production must use backend-issued, cryptographically signed tokens (e.g., JWT/HMAC) plugged into `QrTokenVerifier` in `src/utils/qrValidator.ts`.
- **MQTT Security:** `wss://broker.hivemq.com:8884/mqtt` is a public unauthenticated broker for testing only. Production requires a private authenticated TLS broker with topic ACLs.
- **Physical Device Requirement:** `react-native-vision-camera` live QR scanning requires a physical iPhone (iOS Simulator has no hardware camera).
- **Sample Data:** Employee records in `src/constants/config.ts` are placeholder development data.

---

## AI-Assisted Development Disclosure

- **Built with AI assistance (Gemini Agent in Antigravity):**
  - Project architecture (`src/` modular structure, TypeScript interfaces, corporate theme tokens, and reusable UI components).
  - Pure QR validation (`src/utils/qrValidator.ts`), Zustand stores (`useGateStore.ts`, `useAlarmStore.ts`), `mqttService.ts` + `index.js` polyfills, `useNetworkStatus.ts`, screens, `EmergencyOverlay.tsx`, Jest unit tests, and `README.md`.
- **Reviewed & adjusted by developer:**
  - Verified Xcode signing, bundle identifier (`com.nashan.gatepass`), `ENABLE_USER_SCRIPT_SANDBOXING = NO` for physical iPhone builds, and local testing on iPhone 13 Pro Max. *(Update this section with any additional manual tweaks you make before submitting!)*
