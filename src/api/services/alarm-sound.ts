import { Image, NativeModules, Platform, Vibration } from 'react-native';
import alarmSoundAsset from '../../assets/sounds/alarm-sound.mp3';

export const ALARM_SOUND_INTERVAL_MS = 1_600;
export const ALARM_SOUND_ASSET: number = alarmSoundAsset;
export const ALARM_SOUND_BUNDLE_FILENAME = 'alarm-sound.mp3';
export const ALARM_SOUND_ANDROID_RESOURCE = 'alarm_sound';

const ANDROID_VIBRATION_PATTERN = [0, 450, 250, 450];

export interface AlarmSoundSource {
  asset: number;
  bundleFilename: string;
  androidResourceName: string;
  resolvedUri: string | null;
}

export interface AlarmAudioEngine {
  startLoop?: (source: AlarmSoundSource) => void;
  playPulse: () => void;
  stop: () => void;
}

export interface NativeAlarmSoundModule {
  playLoopingAlarm?: (soundName?: string) => void;
  playAlertPulse?: (soundName?: string) => void;
  stopAlarm?: () => void;
}

function getNativeAlarmSoundModule(): NativeAlarmSoundModule | null {
  const modules = NativeModules as
    | { GatePassAlarmSound?: NativeAlarmSoundModule }
    | undefined;
  return modules?.GatePassAlarmSound ?? null;
}

export function getAlarmSoundSource(): AlarmSoundSource {
  let resolvedUri: string | null = null;
  try {
    const resolved = Image.resolveAssetSource?.(ALARM_SOUND_ASSET);
    if (
      resolved &&
      typeof resolved.uri === 'string' &&
      resolved.uri.length > 0
    ) {
      resolvedUri = resolved.uri;
    }
  } catch {
    resolvedUri = null;
  }

  return {
    asset: ALARM_SOUND_ASSET,
    bundleFilename: ALARM_SOUND_BUNDLE_FILENAME,
    androidResourceName: ALARM_SOUND_ANDROID_RESOURCE,
    resolvedUri,
  };
}

export function getPlatformAlarmSoundName(
  source: AlarmSoundSource = getAlarmSoundSource(),
): string {
  return Platform.OS === 'android'
    ? source.androidResourceName
    : source.bundleFilename;
}

function createDefaultAlarmAudioEngine(): AlarmAudioEngine {
  return {
    startLoop: (source: AlarmSoundSource) => {
      const nativeModule = getNativeAlarmSoundModule();
      if (!nativeModule?.playLoopingAlarm) {
        return;
      }

      try {
        nativeModule.playLoopingAlarm(getPlatformAlarmSoundName(source));
      } catch {
        // Keep vibration fallback running if native audio fails to initialize.
      }
    },
    playPulse: () => {
      const nativeModule = getNativeAlarmSoundModule();
      if (!nativeModule?.playLoopingAlarm && nativeModule?.playAlertPulse) {
        try {
          nativeModule.playAlertPulse(getPlatformAlarmSoundName());
        } catch {
          // Ignore native pulse errors so vibration fallback still runs.
        }
      }

      try {
        if (Platform.OS === 'android') {
          Vibration.vibrate(ANDROID_VIBRATION_PATTERN, false);
        } else {
          Vibration.vibrate();
        }
      } catch {
        // Ignore vibration failures on simulators or restricted devices.
      }
    },
    stop: () => {
      const nativeModule = getNativeAlarmSoundModule();
      if (nativeModule?.stopAlarm) {
        try {
          nativeModule.stopAlarm();
        } catch {
          // Always continue to cancel vibration even if native audio stop throws.
        }
      }

      try {
        Vibration.cancel();
      } catch {
        // Ignore cancel errors on platforms without vibration hardware.
      }
    },
  };
}

let activeEngine: AlarmAudioEngine = createDefaultAlarmAudioEngine();
let loopTimer: ReturnType<typeof setInterval> | null = null;
let isPlaying = false;

/**
 * Starts the looping emergency alarm audio (`alarm-sound.mp3`) alongside a
 * repeating haptic vibration pulse. Idempotent: calling repeatedly while
 * already playing will not spawn duplicate loops.
 */
export function startAlarmSound(
  intervalMs: number = ALARM_SOUND_INTERVAL_MS,
): boolean {
  if (isPlaying) {
    return false;
  }

  isPlaying = true;
  const source = getAlarmSoundSource();
  activeEngine.startLoop?.(source);
  activeEngine.playPulse();
  loopTimer = setInterval(() => {
    if (!isPlaying) {
      return;
    }
    activeEngine.playPulse();
  }, intervalMs);

  return true;
}

/**
 * Immediately stops active alarm audio and haptic vibration, releasing the
 * interval timer. Safe to call repeatedly even when already stopped.
 */
export function stopAlarmSound(): void {
  const wasPlaying = isPlaying || loopTimer !== null;
  isPlaying = false;

  if (loopTimer !== null) {
    clearInterval(loopTimer);
    loopTimer = null;
  }

  if (wasPlaying) {
    activeEngine.stop();
  }
}

export function isAlarmSoundPlaying(): boolean {
  return isPlaying;
}

export function setAlarmSoundEngine(engine: AlarmAudioEngine): void {
  stopAlarmSound();
  activeEngine = engine;
}

export function resetAlarmSoundForTests(): void {
  stopAlarmSound();
  activeEngine = createDefaultAlarmAudioEngine();
}
