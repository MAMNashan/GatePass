# W2-02: MQTT Reliability Practice Notes

Ran `scripts/mqtt-w2-02-practice.js` against `mqtt://broker.hivemq.com:1883` (21 Dec 2026) to verify the broker behavior before touching `mqtt-service.ts`.

What I checked:

- QoS 0 vs QoS 1: offline QoS 0 got dropped, QoS 1 came through after reconnect.
- Retained messages: new subscriber got the active alert right away; sending `""` with `retain: true` cleared it.
- Last Will: killing the socket (`stream.destroy()`) sent the offline will to the observer.
- Persistent session: reusing the same `clientId` with `clean: false` gave `sessionPresent=true` and replayed queued QoS 1 messages.

What to change in `src/api/services/mqtt-service.ts`:

- Stop generating a random `clientId` on every connect; persist a stable ID so `clean: false` actually works.
- Keep QoS 1 for evacuation, safe ack, and unlock messages.
- Add LWT on the presence topic (and skip/clear it on normal disconnect).
- Clear retained evacuation topics with an empty retained message when reset.
