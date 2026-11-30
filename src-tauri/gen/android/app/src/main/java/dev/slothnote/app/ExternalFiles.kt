package dev.slothnote.app

import android.content.ContentResolver
import android.content.Context
import android.content.Intent
import android.net.Uri
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.nio.ByteBuffer
import java.nio.charset.CharacterCodingException
import java.nio.charset.CodingErrorAction

/**
 * Markdown and text files opened in place from another app ("Open with"), as on the desktop
 * (ADR 0001 and 0055). The page reaches only URIs registered here when the user opened them.
 * A write happens only while the file still holds the text Sloth Note last saw there.
 */
object ExternalFiles {
  private const val PREFS = "external_files"
  private const val KEY = "uris"
  // Same limit as the desktop (src-tauri/src/vault.rs).
  private const val MAX_BYTES = 5 * 1024 * 1024

  class Failure(val code: String) : Exception(code)

  fun code(error: Exception): String = when (error) {
    is Failure -> error.code
    is SecurityException -> "permission"
    is CharacterCodingException -> "encoding"
    is java.io.FileNotFoundException -> "missing"
    else -> "unreadable"
  }

  /** Runs [block] and answers JSON for the page: {ok:true, text?} or {ok:false, error}. */
  fun answer(block: () -> String?): String = try {
    val text = block()
    JSONObject().put("ok", true).apply { if (text != null) put("text", text) }.toString()
  } catch (error: Exception) {
    JSONObject().put("ok", false).put("error", code(error)).toString()
  }

  fun read(resolver: ContentResolver, uri: Uri): String {
    val bytes = resolver.openInputStream(uri)?.use { stream ->
      val buffer = ByteArrayOutputStream()
      val chunk = ByteArray(64 * 1024)
      while (true) {
        val read = stream.read(chunk)
        if (read < 0) break
        buffer.write(chunk, 0, read)
        if (buffer.size() > MAX_BYTES) throw Failure("too-large")
      }
      buffer.toByteArray()
    } ?: throw Failure("unreadable")
    val decoder = Charsets.UTF_8.newDecoder()
      .onMalformedInput(CodingErrorAction.REPORT)
      .onUnmappableCharacter(CodingErrorAction.REPORT)
    return decoder.decode(ByteBuffer.wrap(bytes)).toString()
      .removePrefix("﻿")
      .replace("\r\n", "\n")
  }

  fun write(resolver: ContentResolver, uri: Uri, contents: String, expected: String) {
    val bytes = contents.toByteArray(Charsets.UTF_8)
    if (bytes.size > MAX_BYTES) throw Failure("too-large")
    if (read(resolver, uri) != expected) throw Failure("changed")
    val stream = resolver.openOutputStream(uri, "wt") ?: throw Failure("permission")
    stream.use { it.write(bytes) }
  }

  /** Keeps access after a restart when the provider allows it. False when it does not. */
  fun keepAccess(resolver: ContentResolver, uri: Uri): Boolean = try {
    resolver.takePersistableUriPermission(
      uri,
      Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_GRANT_WRITE_URI_PERMISSION,
    )
    true
  } catch (_: Exception) {
    false
  }

  fun canWrite(context: Context, uri: Uri): Boolean =
    context.checkCallingOrSelfUriPermission(uri, Intent.FLAG_GRANT_WRITE_URI_PERMISSION) ==
      android.content.pm.PackageManager.PERMISSION_GRANTED

  private fun stored(context: Context): Set<String> =
    context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getStringSet(KEY, emptySet())
      ?: emptySet()

  @Synchronized
  fun register(context: Context, uri: Uri) {
    val next = stored(context) + uri.toString()
    context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putStringSet(KEY, next).apply()
  }

  fun registered(context: Context, uri: String?): Uri {
    if (uri.isNullOrBlank() || uri !in stored(context)) throw Failure("not-opened")
    return Uri.parse(uri)
  }

  @Synchronized
  fun release(context: Context, uri: String?) {
    if (uri.isNullOrBlank()) return
    val before = stored(context)
    if (uri !in before) return
    context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit()
      .putStringSet(KEY, before - uri).apply()
    try {
      context.contentResolver.releasePersistableUriPermission(
        Uri.parse(uri),
        Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_GRANT_WRITE_URI_PERMISSION,
      )
    } catch (_: Exception) {
    }
  }
}
