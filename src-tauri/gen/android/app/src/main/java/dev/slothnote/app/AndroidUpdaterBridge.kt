package dev.slothnote.app

import android.app.Activity
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.provider.Settings
import android.webkit.JavascriptInterface
import android.webkit.WebView
import androidx.core.content.FileProvider
import org.json.JSONObject
import java.io.File
import java.io.FileOutputStream
import java.net.HttpURLConnection
import java.net.URL
import java.security.MessageDigest
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicBoolean

/**
 * In-app APK updater for direct-distributed Android builds (outside Play Store).
 * Downloads the APK to app cache, verifies optional SHA-256 in streaming mode,
 * requests unknown-sources permission if needed, and launches the system installer.
 */
class AndroidUpdaterBridge(
  private val activity: Activity,
  private val webView: WebView,
) {
  private val executor = Executors.newSingleThreadExecutor()
  private val busy = AtomicBoolean(false)
  @Volatile private var downloadedApk: File? = null

  @JavascriptInterface
  fun isSupported(): Boolean = true

  @JavascriptInterface
  fun canInstallPackages(): Boolean {
    return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      activity.packageManager.canRequestPackageInstalls()
    } else {
      true
    }
  }

  @JavascriptInterface
  fun openInstallPermissionSettings() {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      val intent = Intent(
        Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
        Uri.parse("package:${activity.packageName}"),
      ).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      activity.startActivity(intent)
    }
  }

  @JavascriptInterface
  fun installDownloaded(): Boolean {
    val file = downloadedApk ?: return false
    if (!file.exists()) return false
    if (!canInstallPackages()) {
      emit(phase = "permission_required", percent = 100)
      return false
    }
    launchInstaller(file)
    return true
  }

  @JavascriptInterface
  fun downloadAndInstall(urlString: String, expectedSha256: String?) {
    if (!busy.compareAndSet(false, true)) return
    val expected = expectedSha256?.trim()?.lowercase()?.takeIf { it.length == 64 }

    executor.execute {
      try {
        emit(phase = "downloading", percent = 0)
        val dir = File(activity.cacheDir, "updates").apply { mkdirs() }
        val target = File(dir, "sloth-note-update.apk")
        val temp = File(dir, "sloth-note-update.apk.part")
        if (temp.exists()) temp.delete()

        val connection = openFollowingRedirects(urlString)
        val total = connection.contentLengthLong
        val digest = MessageDigest.getInstance("SHA-256")
        var downloaded = 0L
        var lastPercent = -1

        connection.inputStream.use { input ->
          FileOutputStream(temp).use { output ->
            val buffer = ByteArray(16 * 1024)
            while (true) {
              val read = input.read(buffer)
              if (read <= 0) break
              output.write(buffer, 0, read)
              digest.update(buffer, 0, read)
              downloaded += read
              if (total > 0L) {
                val pct = ((downloaded * 100L) / total).toInt().coerceIn(0, 100)
                if (pct != lastPercent) {
                  lastPercent = pct
                  emit(phase = "downloading", percent = pct)
                }
              }
            }
          }
        }
        connection.disconnect()

        emit(phase = "verifying", percent = 100)
        if (expected != null) {
          val actual = digest.digest().joinToString("") { "%02x".format(it) }
          if (actual != expected) {
            temp.delete()
            emit(phase = "error", message = "sha256_mismatch")
            return@execute
          }
        }

        if (target.exists()) target.delete()
        if (!temp.renameTo(target)) {
          temp.copyTo(target, overwrite = true)
          temp.delete()
        }
        downloadedApk = target

        if (!canInstallPackages()) {
          emit(phase = "permission_required", percent = 100)
          return@execute
        }

        emit(phase = "installing", percent = 100)
        launchInstaller(target)
      } catch (err: Exception) {
        emit(phase = "error", message = err.message ?: "download_failed")
      } finally {
        busy.set(false)
      }
    }
  }

  private fun openFollowingRedirects(initialUrl: String): HttpURLConnection {
    var current = initialUrl
    repeat(6) {
      val conn = (URL(current).openConnection() as HttpURLConnection).apply {
        instanceFollowRedirects = false
        connectTimeout = 15_000
        readTimeout = 30_000
        setRequestProperty("User-Agent", "SlothNote-Android")
      }
      val code = conn.responseCode
      if (code in 300..399) {
        val location = conn.getHeaderField("Location")
          ?: throw IllegalStateException("Redirect sem destino")
        conn.disconnect()
        current = URL(URL(current), location).toString()
      } else if (code in 200..299) {
        return conn
      } else {
        conn.disconnect()
        throw IllegalStateException("HTTP $code")
      }
    }
    throw IllegalStateException("Muitos redirecionamentos")
  }

  private fun launchInstaller(file: File) {
    activity.runOnUiThread {
      val uri = FileProvider.getUriForFile(
        activity,
        "${activity.packageName}.fileprovider",
        file,
      )
      val intent = Intent(Intent.ACTION_VIEW).apply {
        setDataAndType(uri, "application/vnd.android.package-archive")
        addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      }
      activity.startActivity(intent)
      emit(phase = "ready", percent = 100)
    }
  }

  private fun emit(phase: String, percent: Int? = null, message: String? = null) {
    val payload = JSONObject().apply {
      put("phase", phase)
      if (percent != null) put("percent", percent)
      if (message != null) put("message", message)
    }.toString()
    activity.runOnUiThread {
      webView.evaluateJavascript(
        "window.__slothAndroidUpdateEvent && window.__slothAndroidUpdateEvent($payload);",
        null,
      )
    }
  }
}
