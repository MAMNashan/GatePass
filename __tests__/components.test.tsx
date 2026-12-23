import React from 'react';
import { ActivityIndicator, Text } from 'react-native';
import ReactTestRenderer from 'react-test-renderer';
import Svg from 'react-native-svg';
import { AppButton } from '../src/components/app-button';
import { BottomSheet } from '../src/components/bottom-sheet';
import { EvacuationHistorySummaryCard } from '../src/components/evacuation-history-summary-card';
import { ListRow } from '../src/components/list-row';
import { MqttStatusIndicator } from '../src/components/mqtt-status-indicator';
import {
  StatusBanner,
  StatusBannerVariant,
} from '../src/components/status-banner';

jest.mock('@react-native-async-storage/async-storage', () => ({
  __esModule: true,
  default: {
    getItem: jest.fn(async () => null),
    setItem: jest.fn(async () => undefined),
    removeItem: jest.fn(async () => undefined),
  },
}));

jest.mock('mqtt', () => ({
  __esModule: true,
  default: {
    connect: jest.fn(),
  },
}));

jest.mock(
  'react-native-safe-area-context',
  () => require('react-native-safe-area-context/jest/mock').default,
);

async function render(element: React.ReactElement) {
  let tree!: ReactTestRenderer.ReactTestRenderer;
  await ReactTestRenderer.act(async () => {
    tree = ReactTestRenderer.create(element);
  });
  return tree;
}

async function unmount(tree: ReactTestRenderer.ReactTestRenderer) {
  await ReactTestRenderer.act(async () => {
    tree.unmount();
  });
}

function getText(tree: ReactTestRenderer.ReactTestRenderer): string {
  return tree.root
    .findAllByType(Text)
    .map(node => node.props.children)
    .flat(Infinity)
    .join(' ');
}

describe('AppButton', () => {
  test('uses the clean primary style by default instead of glass decoration', async () => {
    const tree = await render(
      <AppButton label="Continue" onPress={jest.fn()} />,
    );

    expect(tree.root.findAllByType(Svg)).toHaveLength(0);
    await unmount(tree);
  });

  test.each([
    'glass',
    'primary',
    'secondary',
    'danger',
    'outline',
    'ghost',
    'light',
  ] as const)(
    'supports the %s variant and press action',
    async variant => {
      const onPress = jest.fn();
      const tree = await render(
        <AppButton label="Continue" onPress={onPress} variant={variant} />,
      );
      const button = tree.root.findByProps({ accessibilityLabel: 'Continue' });

      expect(button.props.accessibilityState).toEqual({
        disabled: false,
        busy: false,
      });
      await ReactTestRenderer.act(async () => button.props.onPress());
      expect(onPress).toHaveBeenCalledTimes(1);
      await unmount(tree);
    },
  );

  test('renders an optional icon alongside the label', async () => {
    const tree = await render(
      <AppButton label="Continue" icon="mail" onPress={jest.fn()} />,
    );

    expect(getText(tree)).toContain('Continue');
    expect(tree.root.findAllByType(Svg).length).toBeGreaterThan(0);
    await unmount(tree);
  });

  test('shows a spinner and disables press while loading', async () => {
    const tree = await render(
      <AppButton label="Continue" onPress={jest.fn()} loading />,
    );
    const button = tree.root.findByProps({ accessibilityLabel: 'Continue' });

    expect(button.props.accessibilityState).toEqual({
      disabled: true,
      busy: true,
    });
    expect(tree.root.findByType(ActivityIndicator)).toBeTruthy();
    await unmount(tree);
  });

  test('disables press when disabled is set', async () => {
    const tree = await render(
      <AppButton label="Continue" onPress={jest.fn()} disabled />,
    );
    const button = tree.root.findByProps({ accessibilityLabel: 'Continue' });

    expect(button.props.accessibilityState).toEqual({
      disabled: true,
      busy: false,
    });
    await unmount(tree);
  });
});

describe('StatusBanner', () => {
  test.each<StatusBannerVariant>(['offline', 'slow-network', 'error', 'info'])(
    'shows the message and retry action for %s',
    async variant => {
      const onRetry = jest.fn();
      const tree = await render(
        <StatusBanner
          variant={variant}
          message="Connection needs attention."
          onRetry={onRetry}
        />,
      );

      expect(getText(tree)).toContain('Connection needs attention.');
      const retryButton = tree.root.findByProps({
        accessibilityLabel: 'Retry',
      });
      await ReactTestRenderer.act(async () => retryButton.props.onPress());
      expect(onRetry).toHaveBeenCalledTimes(1);
      await unmount(tree);
    },
  );

  test('omits retry action when no handler is provided', async () => {
    const tree = await render(
      <StatusBanner variant="info" message="All systems ready." />,
    );

    expect(getText(tree)).toContain('All systems ready.');
    expect(() =>
      tree.root.findByProps({ accessibilityLabel: 'Retry' }),
    ).toThrow();
    await unmount(tree);
  });
});

describe('ListRow', () => {
  test('renders row content and invokes its optional press handler', async () => {
    const onPress = jest.fn();
    const tree = await render(
      <ListRow
        title="Site entry"
        subtitle="Main gate"
        rightText="10:30 AM"
        badge="Checked in"
        badgeTone="success"
        onPress={onPress}
      />,
    );
    const row = tree.root.findByProps({ accessibilityRole: 'button' });

    expect(getText(tree)).toContain('Site entry Main gate 10:30 AM Checked in');
    await ReactTestRenderer.act(async () => row.props.onPress());
    expect(onPress).toHaveBeenCalledTimes(1);
    await unmount(tree);
  });

  test('renders as a non-pressable row when onPress is omitted', async () => {
    const tree = await render(
      <ListRow title="Site entry" subtitle="Main gate" />,
    );

    expect(getText(tree)).toContain('Site entry Main gate');
    expect(() =>
      tree.root.findByProps({ accessibilityRole: 'button' }),
    ).toThrow();
    await unmount(tree);
  });
});

describe('BottomSheet', () => {
  test('renders its title and content and closes from the scrim', async () => {
    const onClose = jest.fn();
    const tree = await render(
      <BottomSheet visible title="Entry details" onClose={onClose}>
        <Text>Sheet body</Text>
      </BottomSheet>,
    );

    expect(getText(tree)).toContain('Entry details');
    expect(getText(tree)).toContain('Sheet body');
    const scrim = tree.root.findByProps({ accessibilityLabel: 'Close sheet' });
    await ReactTestRenderer.act(async () => scrim.props.onPress());
    expect(onClose).toHaveBeenCalledTimes(1);
    await unmount(tree);
  });

  test('closes from the close (X) button', async () => {
    const onClose = jest.fn();
    const tree = await render(
      <BottomSheet visible title="Entry details" onClose={onClose}>
        <Text>Sheet body</Text>
      </BottomSheet>,
    );

    const closeButton = tree.root.findByProps({ accessibilityLabel: 'Close' });
    await ReactTestRenderer.act(async () => closeButton.props.onPress());
    expect(onClose).toHaveBeenCalledTimes(1);
    await unmount(tree);
  });

  test('renders no content while hidden', async () => {
    const tree = await render(
      <BottomSheet visible={false} title="Entry details" onClose={jest.fn()}>
        <Text>Sheet body</Text>
      </BottomSheet>,
    );

    expect(getText(tree)).not.toContain('Sheet body');
    await unmount(tree);
  });
});

describe('MqttStatusIndicator', () => {
  test.each([
    ['connected', 'Connected'],
    ['connecting', 'Reconnecting'],
    ['reconnecting', 'Reconnecting'],
    ['disconnected', 'Offline'],
    ['error', 'Offline'],
  ] as const)(
    'renders %s status as %s indicator',
    async (status, expectedLabel) => {
      const tree = await render(<MqttStatusIndicator status={status} />);

      expect(getText(tree)).toContain(expectedLabel);
      expect(
        tree.root.findByProps({ testID: 'mqtt-status-indicator' }).props
          .accessibilityLabel,
      ).toBe(`MQTT ${expectedLabel}`);
      await unmount(tree);
    },
  );
});

describe('EvacuationHistorySummaryCard', () => {
  test('renders read-only multi-evacuation token summary counts', async () => {
    const tree = await render(
      <EvacuationHistorySummaryCard
        summaries={[
          {
            alarmId: 'EVAC-EVENING-02',
            evacuationId: 'EVAC-EVENING-02',
            siteId: 'SITE-1',
            status: 'CLEARED',
            message: 'Evening drill',
            receivedAt: 1_798_230_000_000,
            clearedAt: 1_798_230_060_000,
            safeWorkerCount: 2,
            tokenCounts: {
              total: 9,
              active: 0,
              consumed: 2,
              revoked: 7,
              expired: 0,
            },
            tokens: [],
          },
        ]}
      />,
    );

    const text = getText(tree);
    expect(text).toContain('Evacuation token history');
    expect(text).toContain('1 events');
    expect(text).toContain('EVAC-EVENING-02');
    expect(text).toContain('Ended');
    expect(text).toContain('2 marked safe');
    expect(text).toContain('QR tokens (9): 2 consumed · 7 revoked · 0 active');
    await unmount(tree);
  });
});
