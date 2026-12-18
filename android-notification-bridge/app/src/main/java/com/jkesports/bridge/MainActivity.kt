package com.jkesports.bridge
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.provider.Settings
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import org.json.JSONArray
import org.json.JSONObject
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
private val paymentApps = listOf(
 "Google Pay" to "com.google.android.apps.nbu.paisa.user",
 "PhonePe" to "com.phonepe.app",
 "Paytm" to "net.one97.paytm",
 "BHIM" to "in.org.npci.upiapp",
 "Amazon Pay" to "in.amazon.mShop.android.shopping",
 "CRED" to "com.dreamplug.androidapp",
 "MobiKwik" to "com.mobikwik_new",
 "Freecharge" to "com.freecharge.android",
 "Airtel Thanks" to "com.myairtel",
 "WhatsApp" to "com.whatsapp",
 "Google Messages (Airtel SMS)" to "com.google.android.apps.messaging"
)
class MainActivity : ComponentActivity() {
 override fun onCreate(savedInstanceState: android.os.Bundle?) { super.onCreate(savedInstanceState); setContent { MaterialTheme { BridgeScreen(this) } } }
}
@Composable private fun BridgeScreen(context: Context) {
 val prefs=context.getSharedPreferences("bridge_settings",Context.MODE_PRIVATE)
 val selected=remember { mutableStateListOf<String>().apply { runCatching { JSONArray(prefs.getString("allowed_packages","[]")).let { a -> for(i in 0 until a.length()) add(a.getString(i)) } } } }
 val events=remember { mutableStateListOf<JSONObject>().apply { addAll(readEvents(context)) } }
 var enabled by remember { mutableStateOf(accessEnabled(context)) }
 fun refresh() { enabled=accessEnabled(context); events.clear(); events.addAll(readEvents(context)) }
 Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(20.dp),verticalArrangement=Arrangement.spacedBy(12.dp)) {
  Text("JK ESPORTS Payment Bridge",style=MaterialTheme.typography.headlineSmall)
  Text("Merchant UPI ID: mir-mohsin@ptyes",style=MaterialTheme.typography.titleMedium)
  Text("SMS filter: Google Messages notifications from AX-AIRBNK-S only. Matching credit alerts need an Rs amount and Txn ID.")
  Text("Enable every UPI/payment app used by customers. Paytm QR can be paid from any UPI app; the payer's app sends the payment notification.")
  Text("Choose which app notifications this phone may monitor. Google Messages monitoring observes notifications only; it does not request SMS inbox permission.")
  Text("Notification Access: "+if(enabled) "Enabled" else "Not enabled")
  Button(onClick={context.startActivity(Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))}) { Text("Open Notification Access settings") }
  Text("Apps",style=MaterialTheme.typography.titleMedium)
  paymentApps.forEach { (label,pkg) -> Row(Modifier.fillMaxWidth(),verticalAlignment=Alignment.CenterVertically) {
   Checkbox(checked=selected.contains(pkg),onCheckedChange={checked -> if(checked && !selected.contains(pkg)) selected.add(pkg); if(!checked) selected.remove(pkg); val a=JSONArray(); selected.forEach { a.put(it) }; prefs.edit().putString("allowed_packages",a.toString()).apply() })
   Text(label)
  } }
  Row(horizontalArrangement=Arrangement.spacedBy(8.dp)) {
   Button(onClick={refresh()}) { Text("Refresh") }
   OutlinedButton(onClick={context.getSharedPreferences("bridge_events",0).edit().putString("events","[]").putInt("count",0).apply(); events.clear()}) { Text("Clear local history") }
  }
  Text("Recent payment-like alerts (${events.size})",style=MaterialTheme.typography.titleMedium)
  if(events.isEmpty()) Text("No alerts recorded yet.")
  events.forEach { event ->
   val pkg=event.optString("sourcePackage"); val label=paymentApps.firstOrNull { it.second==pkg }?.first ?: "Unknown app"
   val amount=event.optDouble("amountInr",Double.NaN)
   val time=SimpleDateFormat("dd MMM, hh:mm a",Locale.getDefault()).format(Date(event.optLong("observedAtMs")))
   Card(Modifier.fillMaxWidth()) { Column(Modifier.padding(12.dp),verticalArrangement=Arrangement.spacedBy(4.dp)) {
    Text(label,style=MaterialTheme.typography.titleSmall)
    if(event.has("senderId")) Text("Sender: "+event.optString("senderId"),style=MaterialTheme.typography.bodySmall)
    Text(if(amount.isNaN()) "Amount not detected" else "Amount: ₹"+String.format(Locale.US,"%.2f",amount))
    Text(time,style=MaterialTheme.typography.bodySmall)
    Text(if(event.isNull("utr")) "UTR not extracted" else "UTR: "+event.optString("utr"),style=MaterialTheme.typography.bodySmall)
    Text("Direction: "+event.optString("direction","UNKNOWN"),style=MaterialTheme.typography.bodySmall)
    Text("PENDING VERIFICATION",style=MaterialTheme.typography.labelSmall)
   } }
  }
  Text("Privacy: only app package, time, optional amount, explicitly labelled UTR and direction candidate are stored locally. Raw notification text is not saved or uploaded. This app does not read the SMS inbox, access Gmail, upload evidence, or credit wallets.")
  Text("Google Messages can show OTPs and personal messages. Enable it only if you explicitly consent. Only AX-AIRBNK-S matching credit alerts are retained; OTP-like notifications are ignored.")
  Text("Every alert is unverified. Wallet credit requires independent bank/payment-provider settlement confirmation.")
 }
}
private fun readEvents(context:Context):List<JSONObject> {
 val raw=context.getSharedPreferences("bridge_events",0).getString("events","[]") ?: "[]"
 return runCatching { JSONArray(raw).let { a -> (0 until a.length()).map { a.getJSONObject(it) } } }.getOrDefault(emptyList())
}
private fun accessEnabled(context:Context):Boolean {
 val component=ComponentName(context,PaymentNotificationListener::class.java)
 val raw=Settings.Secure.getString(context.contentResolver,"enabled_notification_listeners") ?: return false
 return raw.split(":").any { ComponentName.unflattenFromString(it)==component }
}
