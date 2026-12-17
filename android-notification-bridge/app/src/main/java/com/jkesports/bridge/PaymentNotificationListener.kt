package com.jkesports.bridge
import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification
import org.json.JSONArray
import org.json.JSONObject
import java.util.Locale
class PaymentNotificationListener:NotificationListenerService() {
 override fun onNotificationPosted(sbn:StatusBarNotification?) {
  if(sbn==null) return
  val prefs=getSharedPreferences("bridge_settings",MODE_PRIVATE)
  val allowed=runCatching { JSONArray(prefs.getString("allowed_packages","[]")).let { a -> (0 until a.length()).map { a.getString(it) }.toSet() } }.getOrDefault(emptySet())
  if(sbn.packageName !in allowed) return
  val e=sbn.notification.extras
  val title=e.getCharSequence("android.title")?.toString().orEmpty()
  val body=e.getCharSequence("android.text")?.toString().orEmpty()+" "+e.getCharSequence("android.bigText")?.toString().orEmpty()
  val combined="$title $body".lowercase(Locale.ROOT)
  if(listOf("upi","credited","received","payment","paid","transaction","debited","successful").none { combined.contains(it) }) return
  val amount=Regex("(?:₹|inr\\s?|rs\\.?\\s?)([0-9,]+(?:\\.[0-9]{1,2})?)",RegexOption.IGNORE_CASE).find("$title $body")?.groupValues?.getOrNull(1)?.replace(",","")?.toDoubleOrNull()
  val event=JSONObject().apply {
   put("sourcePackage",sbn.packageName); put("observedAtMs",sbn.postTime)
   put("amountInr",amount ?: JSONObject.NULL)
   put("hasPaymentReference",Regex("\\b[0-9]{8,}\\b").containsMatchIn("$title $body"))
   put("verificationState","PENDING_VERIFICATION")
  }
  synchronized(LOCK) {
   val store=getSharedPreferences("bridge_events",MODE_PRIVATE)
   val old=runCatching { JSONArray(store.getString("events","[]")) }.getOrDefault(JSONArray())
   val next=JSONArray().put(event)
   for(i in 0 until minOf(old.length(),49)) next.put(old.getJSONObject(i))
   store.edit().putString("events",next.toString()).putInt("count",next.length()).apply()
  }
 }
 companion object { private val LOCK=Any() }
}
