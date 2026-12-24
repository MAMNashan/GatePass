export {
  ALARM_SOUND_ANDROID_RESOURCE,
  ALARM_SOUND_ASSET,
  ALARM_SOUND_BUNDLE_FILENAME,
  ALARM_SOUND_INTERVAL_MS,
  getAlarmSoundSource,
  getPlatformAlarmSoundName,
  isAlarmSoundPlaying,
  resetAlarmSoundForTests,
  setAlarmSoundEngine,
  startAlarmSound,
  stopAlarmSound,
} from '../api/services/alarm-sound';
export type {
  AlarmAudioEngine,
  AlarmSoundSource,
  NativeAlarmSoundModule,
} from '../api/services/alarm-sound';
