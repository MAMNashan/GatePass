#!/usr/bin/env node
/* eslint-env node */
'use strict';

/**
 * W2-02 Standalone MQTT Practice Script
 *
 * Tests 4 core MQTT reliability mechanisms against a public broker:
 *   1. QoS 0 vs QoS 1 offline delivery behavior
 *   2. Retained messages (set, immediate delivery to new subscriber, clear)
 *   3. Last Will and Testament (LWT) on abrupt socket drop
 *   4. Persistent session (clean: false + fixed clientId)
 *
 * Usage:
 *   node scripts/mqtt-w2-02-practice.js
 *   MQTT_BROKER_URL=mqtt://test.mosquitto.org:1883 node scripts/mqtt-w2-02-practice.js
 */

const crypto = require('crypto');
const mqtt = require('mqtt');

const BROKER_URL =
  process.env.MQTT_BROKER_URL || 'mqtt://broker.hivemq.com:1883';
const RUN_ID = crypto.randomBytes(3).toString('hex');
const TOPIC_PREFIX = `gatepass/practice/nashan-w2-02/${RUN_ID}`;
const DEFAULT_TIMEOUT_MS = 12_000;

const activeClients = new Set();

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

function withTimeout(promise, ms, label) {
  let timer = null;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => {
      reject(new Error(`Timed out after ${ms}ms waiting for: ${label}`));
    }, ms);
  });

  return Promise.race([promise, timeout]).finally(() => {
    if (timer) {
      clearTimeout(timer);
    }
  });
}

function connectClient(name, options) {
  const client = mqtt.connect(BROKER_URL, {
    protocolVersion: 4, // MQTT 3.1.1 for consistent clean: false sessions
    connectTimeout: DEFAULT_TIMEOUT_MS,
    reconnectPeriod: 0, // Manual control for deterministic tests
    keepalive: 15,
    ...options,
  });
  activeClients.add(client);

  return withTimeout(
    new Promise((resolve, reject) => {
      client.once('connect', connack => {
        resolve({ client, connack });
      });
      client.once('error', err => {
        reject(new Error(`[${name}] connection error: ${err.message}`));
      });
    }),
    DEFAULT_TIMEOUT_MS,
    `${name} connect`,
  );
}

function subscribeAsync(client, topic, qos = 1) {
  return withTimeout(
    new Promise((resolve, reject) => {
      client.subscribe(topic, { qos }, (err, granted) => {
        if (err) {
          reject(err);
          return;
        }
        resolve(granted);
      });
    }),
    DEFAULT_TIMEOUT_MS,
    `subscribe ${topic}`,
  );
}

function publishAsync(client, topic, payload, options = {}) {
  return withTimeout(
    new Promise((resolve, reject) => {
      client.publish(topic, payload, options, err => {
        if (err) {
          reject(err);
          return;
        }
        resolve();
      });
    }),
    DEFAULT_TIMEOUT_MS,
    `publish ${topic}`,
  );
}

function disconnectClean(client) {
  if (!client) {
    return Promise.resolve();
  }
  activeClients.delete(client);
  return new Promise(resolve => {
    client.end(false, {}, () => resolve());
    setTimeout(resolve, 1_500);
  });
}

function forceDestroyClient(client) {
  if (!client) {
    return;
  }
  activeClients.delete(client);
  // Destroy the underlying TCP socket abruptly without sending MQTT DISCONNECT.
  // This forces the broker to publish the configured Last Will and Testament.
  if (client.stream && typeof client.stream.destroy === 'function') {
    client.stream.destroy();
  }
  client.end(true);
}

function waitForMessage(client, predicate, timeoutMs, label) {
  return withTimeout(
    new Promise(resolve => {
      const handler = (topic, payloadBuffer, packet) => {
        const text = payloadBuffer.toString('utf8');
        if (predicate({ topic, text, packet })) {
          client.off('message', handler);
          resolve({ topic, text, packet });
        }
      };
      client.on('message', handler);
    }),
    timeoutMs,
    label,
  );
}

async function clearPersistentSession(clientId) {
  const { client } = await connectClient(`cleanup-${clientId}`, {
    clientId,
    clean: true,
  });
  await disconnectClean(client);
}

/**
 * Scenario 1: QoS 0 vs QoS 1 offline delivery
 */
async function runScenario1QosComparison() {
  console.log('\n============================================================');
  console.log('Scenario 1: QoS 0 vs QoS 1 (Offline Publish & Reconnect)');
  console.log('============================================================');

  const topic = `${TOPIC_PREFIX}/qos-test`;
  const subClientId = `gp-w2-02-qos-${RUN_ID}`;

  const { client: sub1 } = await connectClient('qos-sub-initial', {
    clientId: subClientId,
    clean: false,
  });
  await subscribeAsync(sub1, topic, 1);
  console.log(
    `[1.1] Subscribed (${subClientId}, clean: false) to ${topic} at QoS 1.`,
  );

  await disconnectClean(sub1);
  console.log('[1.2] Subscriber disconnected cleanly.');
  await sleep(500);

  const { client: pub } = await connectClient('qos-pub', {
    clientId: `gp-w2-02-qospub-${RUN_ID}`,
    clean: true,
  });

  const qos0Payload = JSON.stringify({
    id: 'MSG-QOS0',
    qos: 0,
    text: 'Fire and forget',
  });
  const qos1Payload = JSON.stringify({
    id: 'MSG-QOS1',
    qos: 1,
    text: 'At least once',
  });

  await publishAsync(pub, topic, qos0Payload, { qos: 0 });
  console.log(`[1.3] Published QoS 0 message while offline: ${qos0Payload}`);
  await publishAsync(pub, topic, qos1Payload, { qos: 1 });
  console.log(`[1.4] Published QoS 1 message while offline: ${qos1Payload}`);
  await disconnectClean(pub);
  await sleep(500);

  const received = [];
  const sub2 = mqtt.connect(BROKER_URL, {
    protocolVersion: 4,
    connectTimeout: DEFAULT_TIMEOUT_MS,
    reconnectPeriod: 0,
    keepalive: 15,
    clientId: subClientId,
    clean: false,
  });
  activeClients.add(sub2);

  sub2.on('message', (_topic, payloadBuffer, packet) => {
    const text = payloadBuffer.toString('utf8');
    received.push({ text, qos: packet.qos });
    console.log(`[1.5] Received on reconnect (qos=${packet.qos}): ${text}`);
  });

  const connack = await withTimeout(
    new Promise((resolve, reject) => {
      sub2.once('connect', ack => resolve(ack));
      sub2.once('error', err => reject(err));
    }),
    DEFAULT_TIMEOUT_MS,
    'qos-sub reconnect',
  );
  console.log(
    `[1.5] Reconnected (sessionPresent=${Boolean(
      connack.sessionPresent,
    )}). Waiting for queued messages...`,
  );

  await sleep(2_500);
  await disconnectClean(sub2);
  await clearPersistentSession(subClientId);

  const gotQos0 = received.some(msg => msg.text.includes('MSG-QOS0'));
  const gotQos1 = received.some(msg => msg.text.includes('MSG-QOS1'));

  console.log(
    `[Result 1] Delivered QoS 0: ${gotQos0} | Delivered QoS 1: ${gotQos1}`,
  );
  if (!gotQos1) {
    throw new Error(
      'Expected QoS 1 message to be delivered on reconnect, but it was not received.',
    );
  }
  return { passed: true, gotQos0, gotQos1 };
}

/**
 * Scenario 2: Retained Message (publish, immediate delivery, clear)
 */
async function runScenario2RetainedMessage() {
  console.log('\n============================================================');
  console.log('Scenario 2: Retained Evacuation Message & Clear');
  console.log('============================================================');

  const topic = `${TOPIC_PREFIX}/evacuation-retained`;
  const evacuationPayload = JSON.stringify({
    alarmId: `EVAC-${RUN_ID}`,
    status: 'ACTIVE',
    message: 'Practice evacuation alert — proceed to assembly point',
    issuedAt: Date.now(),
  });

  const { client: pub } = await connectClient('retain-pub', {
    clientId: `gp-w2-02-retpub-${RUN_ID}`,
    clean: true,
  });
  await publishAsync(pub, topic, evacuationPayload, { retain: true, qos: 1 });
  console.log(`[2.1] Published retained evacuation payload to ${topic}.`);

  const { client: sub1 } = await connectClient('retain-sub-1', {
    clientId: `gp-w2-02-retsub1-${RUN_ID}`,
    clean: true,
  });
  const retainedPromise = waitForMessage(
    sub1,
    ({ topic: msgTopic }) => msgTopic === topic,
    DEFAULT_TIMEOUT_MS,
    'retained message delivery',
  );
  await subscribeAsync(sub1, topic, 1);
  const delivered = await retainedPromise;
  console.log(
    `[2.2] Brand-new subscriber received retained message immediately (retain=${Boolean(
      delivered.packet.retain,
    )}): ${delivered.text}`,
  );
  await disconnectClean(sub1);

  if (!delivered.packet.retain || delivered.text !== evacuationPayload) {
    throw new Error('Expected retained flag and exact evacuation payload.');
  }

  // Clear retained message with an empty payload + retain: true
  await publishAsync(pub, topic, '', { retain: true, qos: 1 });
  console.log(
    '[2.3] Cleared retained message by publishing empty payload "" with retain: true.',
  );
  await disconnectClean(pub);
  await sleep(500);

  // Verify a second brand-new subscriber receives nothing
  const { client: sub2 } = await connectClient('retain-sub-2', {
    clientId: `gp-w2-02-retsub2-${RUN_ID}`,
    clean: true,
  });
  let unexpectedAfterClear = false;
  sub2.on('message', (_topic, payloadBuffer) => {
    const text = payloadBuffer.toString('utf8');
    if (text.length > 0) {
      unexpectedAfterClear = true;
      console.log(`[2.4] Unexpected message after clear: ${text}`);
    }
  });
  await subscribeAsync(sub2, topic, 1);
  await sleep(1_500);
  await disconnectClean(sub2);

  console.log(
    `[Result 2] Retained delivered immediately: true | Cleared cleanly: ${!unexpectedAfterClear}`,
  );
  if (unexpectedAfterClear) {
    throw new Error('Retained message was still delivered after clearing.');
  }
  return { passed: true, cleared: !unexpectedAfterClear };
}

/**
 * Scenario 3: Last Will and Testament (LWT)
 */
async function runScenario3LastWill() {
  console.log('\n============================================================');
  console.log('Scenario 3: Last Will and Testament (LWT)');
  console.log('============================================================');

  const presenceTopic = `${TOPIC_PREFIX}/presence/worker-w001`;
  const workerClientId = `gp-w2-02-lwt-worker-${RUN_ID}`;
  const onlinePayload = JSON.stringify({
    status: 'online',
    clientId: workerClientId,
  });
  const willPayload = JSON.stringify({
    status: 'offline',
    clientId: workerClientId,
    source: 'LWT',
  });

  const { client: observer } = await connectClient('lwt-observer', {
    clientId: `gp-w2-02-lwt-obs-${RUN_ID}`,
    clean: true,
  });
  await subscribeAsync(observer, presenceTopic, 1);
  console.log(`[3.1] Observer subscribed to ${presenceTopic}.`);

  const onlineWait = waitForMessage(
    observer,
    ({ text }) => text.includes('"online"'),
    DEFAULT_TIMEOUT_MS,
    'worker online presence',
  );

  const { client: worker } = await connectClient('lwt-worker', {
    clientId: workerClientId,
    clean: true,
    keepalive: 5,
    will: {
      topic: presenceTopic,
      payload: Buffer.from(willPayload, 'utf8'),
      qos: 1,
      retain: true,
    },
  });
  console.log(
    `[3.2] Worker connected with LWT configured on ${presenceTopic}.`,
  );

  await publishAsync(worker, presenceTopic, onlinePayload, {
    qos: 1,
    retain: true,
  });
  const onlineMsg = await onlineWait;
  console.log(`[3.3] Observer confirmed worker online: ${onlineMsg.text}`);

  const lwtWait = waitForMessage(
    observer,
    ({ text }) => text.includes('"offline"'),
    15_000,
    'LWT offline message',
  );

  console.log(
    '[3.4] Force-destroying worker TCP socket abruptly (no clean DISCONNECT)...',
  );
  forceDestroyClient(worker);

  const lwtMsg = await lwtWait;
  console.log(
    `[3.5] Observer received LWT offline message (retain=${Boolean(
      lwtMsg.packet.retain,
    )}): ${lwtMsg.text}`,
  );

  // Clean up retained LWT presence message on broker
  await publishAsync(observer, presenceTopic, '', { retain: true, qos: 1 });
  await disconnectClean(observer);

  console.log(
    '[Result 3] LWT offline message delivered on abrupt disconnect: true',
  );
  return { passed: true, lwtPayload: lwtMsg.text };
}

/**
 * Scenario 4: Persistent Session (clean: false + fixed clientId)
 */
async function runScenario4PersistentSession() {
  console.log('\n============================================================');
  console.log('Scenario 4: Persistent Session (clean: false + fixed clientId)');
  console.log('============================================================');

  const topic = `${TOPIC_PREFIX}/persistent-evacuation`;
  const fixedClientId = `gp-w2-02-persist-${RUN_ID}`;

  const { client: sub1, connack: ack1 } = await connectClient('persist-sub-1', {
    clientId: fixedClientId,
    clean: false,
  });
  console.log(
    `[4.1] Connected with fixed clientId=${fixedClientId}, clean=false (sessionPresent=${Boolean(
      ack1.sessionPresent,
    )}).`,
  );
  await subscribeAsync(sub1, topic, 1);
  console.log(`[4.2] Subscribed to ${topic} at QoS 1.`);

  await disconnectClean(sub1);
  console.log('[4.3] Subscriber disconnected cleanly.');
  await sleep(500);

  const queuedPayload = JSON.stringify({
    alarmId: `EVAC-PERSIST-${RUN_ID}`,
    message: 'Queued evacuation alert sent while worker was offline',
    issuedAt: Date.now(),
  });
  const { client: pub } = await connectClient('persist-pub', {
    clientId: `gp-w2-02-ppub-${RUN_ID}`,
    clean: true,
  });
  await publishAsync(pub, topic, queuedPayload, { qos: 1 });
  console.log(
    `[4.4] Published QoS 1 message while subscriber was offline: ${queuedPayload}`,
  );
  await disconnectClean(pub);
  await sleep(500);

  const sub2 = mqtt.connect(BROKER_URL, {
    protocolVersion: 4,
    connectTimeout: DEFAULT_TIMEOUT_MS,
    reconnectPeriod: 0,
    keepalive: 15,
    clientId: fixedClientId,
    clean: false,
  });
  activeClients.add(sub2);

  // Attach message listener BEFORE connect completes so broker-flushed queued
  // packets arriving immediately after CONNACK are captured without subscribing again.
  const queuedMessagePromise = waitForMessage(
    sub2,
    ({ topic: msgTopic, text }) =>
      msgTopic === topic && text.includes(`EVAC-PERSIST-${RUN_ID}`),
    DEFAULT_TIMEOUT_MS,
    'queued persistent-session message',
  );

  const ack2 = await withTimeout(
    new Promise((resolve, reject) => {
      sub2.once('connect', ack => resolve(ack));
      sub2.once('error', err => reject(err));
    }),
    DEFAULT_TIMEOUT_MS,
    'persist-sub reconnect',
  );
  console.log(
    `[4.5] Reconnected with same clientId & clean=false (sessionPresent=${Boolean(
      ack2.sessionPresent,
    )}) — NO re-subscribe called.`,
  );

  const delivered = await queuedMessagePromise;
  console.log(
    `[4.6] Queued QoS 1 message arrived automatically: ${delivered.text}`,
  );

  await disconnectClean(sub2);
  await clearPersistentSession(fixedClientId);

  console.log(
    `[Result 4] sessionPresent on reconnect: ${Boolean(
      ack2.sessionPresent,
    )} | Queued message delivered: true`,
  );
  return {
    passed: true,
    sessionPresentOnReconnect: Boolean(ack2.sessionPresent),
  };
}

async function main() {
  console.log('GatePass W2-02 MQTT Reliability Practice');
  console.log(`Broker:       ${BROKER_URL}`);
  console.log(`Topic Prefix: ${TOPIC_PREFIX}`);

  const results = {};
  try {
    results.qos = await runScenario1QosComparison();
    results.retained = await runScenario2RetainedMessage();
    results.lwt = await runScenario3LastWill();
    results.persistent = await runScenario4PersistentSession();

    console.log(
      '\n============================================================',
    );
    console.log('Summary: All 4 W2-02 MQTT Scenarios Completed Successfully');
    console.log('============================================================');
    console.log(
      `1. QoS 0 vs QoS 1:     PASS (QoS0=${results.qos.gotQos0}, QoS1=${results.qos.gotQos1})`,
    );
    console.log(
      `2. Retained Message:   PASS (cleared=${results.retained.cleared})`,
    );
    console.log(
      '3. Last Will (LWT):    PASS (offline received on abrupt drop)',
    );
    console.log(
      `4. Persistent Session: PASS (sessionPresent=${results.persistent.sessionPresentOnReconnect})`,
    );
  } finally {
    const remaining = [...activeClients];
    await Promise.all(remaining.map(client => disconnectClean(client)));
  }
}

main().catch(err => {
  console.error('\n[FAILED]', err instanceof Error ? err.message : err);
  const remaining = [...activeClients];
  Promise.all(remaining.map(client => disconnectClean(client))).finally(() => {
    process.exit(1);
  });
});
