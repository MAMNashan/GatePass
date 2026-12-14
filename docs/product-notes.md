# IGT Mobile Product Walkthrough — Product Notes (W1-01)

- Date: Mon 14 Dec 2026

## 1. Worker Check-in & Check-out

- **Purpose:** Record workers entering and exiting the site via QR code, handheld scan, or face scan.
- **Key flows:** Check-in/check-out timestamps, access status (granted/denied), and daily activity history.

## 2. Gates & Access Control

- **Purpose:** Allow only authorized workers and visitors through designated gates.
- **Key flows:** OTP authentication, invalid/expired pass detection, and immediate grant/deny feedback.

## 3. Visitors Flow

- **Purpose:** Register new or pre-registered visitors and issue temporary QR badges.
- **Key flows:** Visitor details form, T&C acceptance, QR badge generation, and quick sign-out by scan.

## 4. Handheld Devices (Site Lead Mode)

- **Purpose:** Enable site leads to quickly search or scan workers on a handheld device for check-in/out.
- **Key flows:** Fast search across large worker lists (1,000+), QR scanning, and instant status updates.

## 5. Evacuation & Emergency Alarms

- **Purpose:** Alert all workers immediately during emergencies and confirm safety ("Mark Safe").
- **Key flows:** Offline queueing so "Mark Safe" is never lost without network, and real-time alarm delivery in foreground, background, and killed states.
