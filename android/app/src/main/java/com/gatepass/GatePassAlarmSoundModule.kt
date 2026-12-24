package com.gatepass

import android.media.AudioAttributes
import android.media.MediaPlayer
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod

class GatePassAlarmSoundModule(
  private val reactContext: ReactApplicationContext,
) : ReactContextBaseJavaModule(reactContext) {

  private val playerLock = Any()
  private var mediaPlayer: MediaPlayer? = null

  override fun getName(): String = "GatePassAlarmSound"

  @ReactMethod
  fun playLoopingAlarm(soundName: String?) {
    startPlayback(soundName, looping = true)
  }

  @ReactMethod
  fun playAlertPulse(soundName: String?) {
    startPlayback(soundName, looping = false)
  }

  @ReactMethod
  fun stopAlarm() {
    synchronized(playerLock) {
      releasePlayerLocked()
    }
  }

  override fun invalidate() {
    stopAlarm()
    super.invalidate()
  }

  private fun startPlayback(soundName: String?, looping: Boolean) {
    synchronized(playerLock) {
      releasePlayerLocked()

      val resourceId = resolveRawResourceId(soundName)
      if (resourceId == 0) {
        return
      }

      try {
        val afd = reactContext.resources.openRawResourceFd(resourceId) ?: return
        val player = MediaPlayer()
        player.setAudioAttributes(
          AudioAttributes.Builder()
            .setUsage(AudioAttributes.USAGE_ALARM)
            .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
            .build(),
        )
        player.setDataSource(afd.fileDescriptor, afd.startOffset, afd.length)
        afd.close()
        player.isLooping = looping
        player.prepare()
        player.start()
        mediaPlayer = player
      } catch (_: Exception) {
        releasePlayerLocked()
      }
    }
  }

  private fun resolveRawResourceId(soundName: String?): Int {
    val sanitized =
      (soundName ?: "alarm_sound")
        .substringBeforeLast('.')
        .replace('-', '_')
        .lowercase()
        .ifBlank { "alarm_sound" }

    val primaryId =
      reactContext.resources.getIdentifier(sanitized, "raw", reactContext.packageName)
    if (primaryId != 0) {
      return primaryId
    }

    return reactContext.resources.getIdentifier("alarm_sound", "raw", reactContext.packageName)
  }

  private fun releasePlayerLocked() {
    val current = mediaPlayer ?: return
    mediaPlayer = null
    try {
      if (current.isPlaying) {
        current.stop()
      }
    } catch (_: IllegalStateException) {
      // Ignore stop errors if MediaPlayer was already stopped.
    } finally {
      try {
        current.release()
      } catch (_: Exception) {
        // Ignore release errors during cleanup.
      }
    }
  }
}
