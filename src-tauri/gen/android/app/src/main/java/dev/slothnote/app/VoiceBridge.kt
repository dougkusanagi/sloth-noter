package dev.slothnote.app

import android.Manifest
import android.content.pm.PackageManager
import android.media.AudioFormat
import android.media.AudioRecord
import android.media.MediaRecorder
import android.speech.tts.TextToSpeech
import android.util.Base64
import android.webkit.JavascriptInterface
import java.io.ByteArrayOutputStream
import kotlin.concurrent.thread

class VoiceBridge(private val activity: MainActivity) {
  @Volatile private var recorder: AudioRecord? = null
  private var worker: Thread? = null
  private val buffer = ByteArrayOutputStream()
  private var speech: TextToSpeech? = null
  @Volatile private var ready = false

  @JavascriptInterface fun prepare() {
    activity.runOnUiThread {
      if (speech == null) speech = TextToSpeech(activity) { ready = it == TextToSpeech.SUCCESS }
    }
  }

  @JavascriptInterface fun speak(text: String, language: String): Boolean {
    val engine = speech ?: return false
    if (!ready || text.length > 3500) return false
    val voice = engine.voices?.firstOrNull {
      it.locale.language == language && !it.isNetworkConnectionRequired &&
        (language != "pt" || it.locale.country == "BR")
    } ?: return false
    if (engine.setVoice(voice) != TextToSpeech.SUCCESS) return false
    return engine.speak(text, TextToSpeech.QUEUE_FLUSH, null, "note") == TextToSpeech.SUCCESS
  }

  @JavascriptInterface fun speaking() = speech?.isSpeaking == true
  @JavascriptInterface fun silence() { speech?.stop() }

  @JavascriptInterface @Synchronized fun start(): String {
    if (activity.checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
      activity.runOnUiThread { activity.requestMicrophone() }
      return "permission"
    }
    if (worker?.isAlive == true || !activity.hasWindowFocus()) return "busy"
    buffer.reset()
    return try {
      val channel = AudioFormat.CHANNEL_IN_MONO
      val format = AudioFormat.ENCODING_PCM_16BIT
      val input = AudioRecord(MediaRecorder.AudioSource.MIC, 16000, channel, format,
        maxOf(8192, AudioRecord.getMinBufferSize(16000, channel, format)))
      recorder = input
      input.startRecording()
      worker = thread {
        val chunk = ByteArray(3200)
        try {
          while (recorder === input && buffer.size() < 960000) {
            val count = input.read(chunk, 0, chunk.size)
            if (count <= 0) break
            buffer.write(chunk, 0, minOf(count, 960000 - buffer.size()))
          }
        } finally {
          input.release()
        }
      }
      "ok"
    } catch (_: Exception) {
      recorder?.release()
      recorder = null
      "failed"
    }
  }

  @JavascriptInterface @Synchronized fun finish(): String {
    recorder = null
    worker?.join(500)
    val result = if (worker?.isAlive == true) "" else Base64.encodeToString(buffer.toByteArray(), Base64.NO_WRAP)
    buffer.reset()
    return result
  }

  @JavascriptInterface @Synchronized fun cancel() {
    recorder = null
    buffer.reset()
    silence()
  }

  fun close() {
    cancel()
    speech?.shutdown()
    speech = null
  }
}
