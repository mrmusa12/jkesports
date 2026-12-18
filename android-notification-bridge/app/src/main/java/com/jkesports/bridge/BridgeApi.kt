package com.jkesports.bridge

import android.content.Context
import android.os.Handler
import android.os.Looper
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

object BridgeApi {
  private const val BASE_URL = "https://jkesports.live"
  private const val PREFS = "bridge_settings"
  private const val KEY_ALIAS = "jkesports_payment_bridge_token"

  fun hasSavedToken(context: Context): Boolean = readToken(context) != null

  fun clearSavedToken(context: Context) {
    context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().remove("device_token_enc").commit()
  }

  fun pair(context: Context, code: String, callback: (Boolean, String) -> Unit) {
    Thread {
      val result = runCatching {
        val body = JSONObject().put("code", code.trim()).put("deviceLabel", android.os.Build.MODEL).toString()
        val response = request("/api/payment-bridge/pair", body, null)
        val token = response.optString("token")
        if (token.isBlank() || response.optBoolean("paired", false).not()) {
          throw IllegalStateException(response.optString("error").ifBlank { "Server did not confirm pairing." })
        }
        saveToken(context, token)
        "Connected to JK ESPORTS website."
      }
      Handler(Looper.getMainLooper()).post {
        result.fold(
          onSuccess = { callback(true, it) },
          onFailure = { callback(false, it.message?.take(180) ?: "Connection failed. Check internet and try again.") }
        )
      }
    }.start()
  }

  fun upload(context: Context, event: JSONObject) {
    val token = readToken(context) ?: return
    Thread { runCatching { request("/api/payment-bridge/events", event.toString(), token) } }.start()
  }

  private fun request(path: String, body: String, token: String?): JSONObject {
    val conn = (URL(BASE_URL + path).openConnection() as HttpURLConnection).apply {
      requestMethod = "POST"
      connectTimeout = 15000
      readTimeout = 15000
      doOutput = true
      setRequestProperty("Accept", "application/json")
      setRequestProperty("Content-Type", "application/json; charset=utf-8")
      if (token != null) setRequestProperty("Authorization", "Bearer $token")
    }
    try {
      conn.outputStream.use { it.write(body.toByteArray(Charsets.UTF_8)) }
      val status = conn.responseCode
      val stream = if (status in 200..299) conn.inputStream else conn.errorStream
      val responseText = stream?.bufferedReader()?.use { it.readText() }.orEmpty()
      val json = try { JSONObject(responseText) } catch (_: Exception) {
        JSONObject().put("error", if (responseText.isBlank()) "Server returned an empty response (HTTP $status)." else "Unexpected server response (HTTP $status).")
      }
      if (status !in 200..299) {
        val message = json.optString("error").ifBlank { "Website returned HTTP $status." }
        throw IllegalStateException(message)
      }
      return json
    } finally {
      conn.disconnect()
    }
  }

  private fun secretKey(): SecretKey {
    val store = java.security.KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
    (store.getKey(KEY_ALIAS, null) as? SecretKey)?.let { return it }
    val generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore")
    generator.init(KeyGenParameterSpec.Builder(KEY_ALIAS, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
      .setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).setRandomizedEncryptionRequired(true).build())
    return generator.generateKey()
  }

  private fun saveToken(context: Context, token: String) {
    val cipher = Cipher.getInstance("AES/GCM/NoPadding")
    cipher.init(Cipher.ENCRYPT_MODE, secretKey())
    val encrypted = cipher.doFinal(token.toByteArray(Charsets.UTF_8))
    val packed = cipher.iv + encrypted
    context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit()
      .putString("device_token_enc", Base64.encodeToString(packed, Base64.NO_WRAP)).commit()
  }

  private fun readToken(context: Context): String? = runCatching {
    val packed = Base64.decode(context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString("device_token_enc", null), Base64.NO_WRAP)
    val iv = packed.copyOfRange(0, 12)
    val cipher = Cipher.getInstance("AES/GCM/NoPadding")
    cipher.init(Cipher.DECRYPT_MODE, secretKey(), GCMParameterSpec(128, iv))
    String(cipher.doFinal(packed.copyOfRange(12, packed.size)), Charsets.UTF_8)
  }.getOrNull()
}
