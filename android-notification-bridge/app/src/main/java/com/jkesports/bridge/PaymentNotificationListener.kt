package com.jkesports.bridge

import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification
import org.json.JSONArray
import org.json.JSONObject
import java.security.MessageDigest
import java.util.Locale

class PaymentNotificationListener : NotificationListenerService() {
  override fun onNotificationPosted(sbn: StatusBarNotification?) {
    if (sbn == null) return
    val prefs = getSharedPreferences("bridge_settings", MODE_PRIVATE)
    val allowed = runCatching {
      JSONArray(prefs.getString("allowed_packages", "[]")).let { a ->
        (0 until a.length()).map { a.getString(it) }.toSet()
      }
    }.getOrDefault(emptySet())
    if (sbn.packageName !in allowed) return

    val extras = sbn.notification.extras
    val title = extras.getCharSequence("android.title")?.toString().orEmpty()
    val body = extras.getCharSequence("android.text")?.toString().orEmpty() + " " +
      extras.getCharSequence("android.bigText")?.toString().orEmpty()
    val raw = "$title $body".trim()
    val normalized = raw.lowercase(Locale.ROOT)

    // Never retain OTPs or unrelated personal messages.
    if (Regex("\\b(otp|one[- ]time password|verification code|login code)\\b", RegexOption.IGNORE_CASE).containsMatchIn(raw)) return

    val isMessages = sbn.packageName == "com.google.android.apps.messaging"
    val paymentLike = if (isMessages) {
      Regex("(upi|payment|credited|debited|transaction|paid to|received from|amount of|₹|\\binr\\b)", RegexOption.IGNORE_CASE).containsMatchIn(raw)
    } else {
      listOf("upi", "credited", "received", "payment", "paid", "transaction", "debited", "successful").any { normalized.contains(it) }
    }
    if (!paymentLike) return

    val amount = Regex("(?:₹|inr\\s?|rs\\.?\\s?)([0-9,]+(?:\\.[0-9]{1,2})?)", RegexOption.IGNORE_CASE)
      .find(raw)?.groupValues?.getOrNull(1)?.replace(",", "")?.toDoubleOrNull()

    // Only accept a reference when it is explicitly labelled; do not guess a random number as UTR.
    val utr = Regex("(?:utr|upi\\s*(?:ref(?:erence)?|txn|transaction)\\s*(?:id|no|number)?|rrn|bank\\s*ref(?:erence)?)\\s*[:#-]?\\s*([A-Za-z0-9-]{10,32})", RegexOption.IGNORE_CASE)
      .find(raw)?.groupValues?.getOrNull(1)?.uppercase(Locale.ROOT)
    val incoming = Regex("\\b(credited|received|deposited|money received)\\b", RegexOption.IGNORE_CASE).containsMatchIn(raw) &&
      !Regex("\\b(debited|sent|paid to|payment to)\\b", RegexOption.IGNORE_CASE).containsMatchIn(raw)
    val eventId = sha256("${sbn.packageName}|${sbn.key}|${sbn.postTime}|$amount|$utr")

    val event = JSONObject().apply {
      put("eventId", eventId)
      put("sourcePackage", sbn.packageName)
      put("observedAtMs", sbn.postTime)
      put("amountInr", amount ?: JSONObject.NULL)
      put("utr", utr ?: JSONObject.NULL)
      put("direction", if (incoming) "INCOMING_CANDIDATE" else "UNKNOWN_OR_OUTGOING")
      put("verificationState", "PENDING_VERIFICATION")
    }

    synchronized(LOCK) {
      val store = getSharedPreferences("bridge_events", MODE_PRIVATE)
      val old = runCatching { JSONArray(store.getString("events", "[]")) }.getOrDefault(JSONArray())
      if ((0 until old.length()).any { old.optJSONObject(it)?.optString("eventId") == eventId }) return
      val next = JSONArray().put(event)
      for (i in 0 until minOf(old.length(), 49)) next.put(old.getJSONObject(i))
      store.edit().putString("events", next.toString()).putInt("count", next.length()).apply()
    }
    BridgeApi.upload(this, event)
  }

  private fun sha256(value: String): String =
    MessageDigest.getInstance("SHA-256").digest(value.toByteArray())
      .joinToString("") { "%02x".format(it) }

  companion object { private val LOCK = Any() }
}
