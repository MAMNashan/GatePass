import {
  extractHostFromScriptUrl,
  isLoopbackHost,
  isPlaceholderLanHost,
  resolveMqttBrokerUrl,
} from '../src/config/mqtt-config';

describe('mqtt-config broker URL resolution', () => {
  test('extracts hosts from Metro HTTP/HTTPS script URLs and ignores file URLs', () => {
    expect(
      extractHostFromScriptUrl(
        'http://192.168.1.42:8081/index.bundle?platform=ios&dev=true',
      ),
    ).toBe('192.168.1.42');
    expect(
      extractHostFromScriptUrl('http://localhost:8081/index.bundle'),
    ).toBe('localhost');
    expect(extractHostFromScriptUrl('file:///var/mobile/main.jsbundle')).toBe(
      null,
    );
    expect(extractHostFromScriptUrl(null)).toBe(null);
  });

  test('identifies loopback and placeholder LAN hosts', () => {
    expect(isLoopbackHost('localhost')).toBe(true);
    expect(isLoopbackHost('127.0.0.1')).toBe(true);
    expect(isLoopbackHost('192.168.1.42')).toBe(false);

    expect(isPlaceholderLanHost('192.168.x.x')).toBe(true);
    expect(isPlaceholderLanHost('')).toBe(true);
    expect(isPlaceholderLanHost('192.168.1.42')).toBe(false);
  });

  test('resolves explicit targets for simulator, emulator, physical-device, and public', () => {
    expect(resolveMqttBrokerUrl('ios-simulator')).toBe(
      'ws://localhost:8000/mqtt',
    );
    expect(resolveMqttBrokerUrl('android-emulator')).toBe(
      'ws://10.0.2.2:8000/mqtt',
    );
    expect(resolveMqttBrokerUrl('public')).toBe(
      'wss://broker.hivemq.com:8884/mqtt',
    );
    expect(
      resolveMqttBrokerUrl('physical-device', { lanHost: '192.168.1.42' }),
    ).toBe('ws://192.168.1.42:8000/mqtt');
    expect(
      resolveMqttBrokerUrl('physical-device', {
        lanHost: '192.168.x.x',
        scriptURL: 'http://192.168.1.88:8081/index.bundle',
      }),
    ).toBe('ws://192.168.1.88:8000/mqtt');
    expect(
      resolveMqttBrokerUrl('physical-device', {
        lanHost: '192.168.x.x',
        scriptURL: null,
      }),
    ).toBe('wss://broker.hivemq.com:8884/mqtt');
  });

  test('resolves auto target for iOS Simulator, Android Emulator, physical Wi-Fi dev, and Release builds', () => {
    // iOS Simulator connected to Metro on localhost
    expect(
      resolveMqttBrokerUrl('auto', {
        platformOS: 'ios',
        scriptURL: 'http://localhost:8081/index.bundle?platform=ios',
        lanHost: '192.168.x.x',
        isDev: true,
      }),
    ).toBe('ws://localhost:8000/mqtt');

    // Android Emulator connected to Metro on localhost
    expect(
      resolveMqttBrokerUrl('auto', {
        platformOS: 'android',
        scriptURL: 'http://localhost:8081/index.bundle?platform=android',
        lanHost: '192.168.x.x',
        isDev: true,
      }),
    ).toBe('ws://10.0.2.2:8000/mqtt');

    // Physical iPhone / Android connected to Metro over Wi-Fi LAN IP
    expect(
      resolveMqttBrokerUrl('auto', {
        platformOS: 'ios',
        scriptURL: 'http://192.168.1.55:8081/index.bundle?platform=ios',
        lanHost: '192.168.x.x',
        isDev: true,
      }),
    ).toBe('ws://192.168.1.55:8000/mqtt');

    // Detached/standalone dev build with pinned LAN_HOST
    expect(
      resolveMqttBrokerUrl('auto', {
        platformOS: 'ios',
        scriptURL: 'file:///app/main.jsbundle',
        lanHost: '192.168.1.77',
        isDev: true,
      }),
    ).toBe('ws://192.168.1.77:8000/mqtt');

    // Detached/standalone dev build without LAN_HOST falls back to public TLS
    expect(
      resolveMqttBrokerUrl('auto', {
        platformOS: 'ios',
        scriptURL: 'file:///app/main.jsbundle',
        lanHost: '192.168.x.x',
        isDev: true,
      }),
    ).toBe('wss://broker.hivemq.com:8884/mqtt');

    // Release builds always use TLS public broker rather than cleartext ws://
    expect(
      resolveMqttBrokerUrl('auto', {
        platformOS: 'ios',
        scriptURL: 'http://192.168.1.55:8081/index.bundle',
        lanHost: '192.168.1.55',
        isDev: false,
      }),
    ).toBe('wss://broker.hivemq.com:8884/mqtt');
  });
});
