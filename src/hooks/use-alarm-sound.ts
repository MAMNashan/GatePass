import { useCallback, useEffect, useState } from 'react';
import { startAlarmSound, stopAlarmSound } from '../api/services/alarm-sound';

export interface UseAlarmSoundResult {
  isMuted: boolean;
  toggleMute: () => void;
  setMuted: (muted: boolean) => void;
}

/**
 * Plays the looping emergency alert sound while `isActive` is `true` and not
 * muted, resets mute back to `false` whenever a new `alarmId` arrives, and
 * guarantees clean shutdown when muted, deactivated (Mark Safe / End
 * Evacuation), or unmounted.
 */
export function useAlarmSound(
  isActive: boolean,
  alarmId?: string | null,
): UseAlarmSoundResult {
  const [mutedAlarmId, setMutedAlarmId] = useState<string | null>(null);
  const effectiveAlarmKey = alarmId ?? (isActive ? '__active__' : null);
  const isMuted =
    effectiveAlarmKey !== null && mutedAlarmId === effectiveAlarmKey;
  const shouldPlay = isActive && !isMuted;

  useEffect(() => {
    if (!isActive || effectiveAlarmKey === null) {
      setMutedAlarmId(null);
    }
  }, [effectiveAlarmKey, isActive]);

  useEffect(() => {
    if (!shouldPlay) {
      stopAlarmSound();
      return;
    }

    startAlarmSound();
    return () => {
      stopAlarmSound();
    };
  }, [shouldPlay]);

  const setMuted = useCallback(
    (muted: boolean) => {
      if (effectiveAlarmKey === null) {
        setMutedAlarmId(null);
        return;
      }
      setMutedAlarmId(muted ? effectiveAlarmKey : null);
    },
    [effectiveAlarmKey],
  );

  const toggleMute = useCallback(() => {
    if (effectiveAlarmKey === null) {
      return;
    }
    setMutedAlarmId(current =>
      current === effectiveAlarmKey ? null : effectiveAlarmKey,
    );
  }, [effectiveAlarmKey]);

  return { isMuted, toggleMute, setMuted };
}
