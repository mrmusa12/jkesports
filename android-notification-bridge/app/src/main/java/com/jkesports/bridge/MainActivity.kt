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

private val paymentApps = listOf(
 "Google Pay" to "com.google.android.apps.nbu.paisa.user",
 "PhonePe" to "com.phonepe.app",
 "Paytm" to "net.one97.paytm",
 "Google Messages (SMS notifications)" to "com.google.android.apps.messaging"
)
class MainActivity : ComponentActivity() {
 override fun onCreate(savedInstanceState: android.os.Bundle?) {
  super.onCreate(savedInstanceState)
  setContent { MaterialTheme { BridgeScreen(this) } }
 }
}
@Composable private fun BridgeScreen(context: Context) {
 val prefs=context.getSharedPreferences("bridge_settings",Context.MODE_PRIVATE)
 val selected= remember { mutableStateListOf<String>().apply {
  runCatching { JSONArray(prefs.getString("allowed_packages","[]")).let { a -> for(i in 0 until a.length()) add(a.getString(i)) } }
 } }
 var enabled by remember { mutableStateOf(accessEnabled(context)) }
 var count by remember { mutableIntStateOf(context.getSharedPreferences("bridge_events",0).getInt("count",0)) }
 Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(20.dp), verticalArrangement=Arrangement.spacedBy(14.dp)) {
  Text("JK ESPORTS Payment Bridge",style=MaterialTheme.typography.headlineSmall)
  Text("Select which app notifications this phone may monitor. Google Messages monitoring observes notifications only; it does not request SMS inbox permission.")
  Text("Notification Access: "+if(enabled) "Enabled" else "Not enabled")
  Button(onClick={context.startActivity(Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))}) { Text("Open Notification Access settings") }
  Text("Apps",style=MaterialTheme.typography.titleMedium)
  paymentApps.forEach { (label,pkg) ->
   Row(Modifier.fillMaxWidth(),verticalAlignment=Alignment.CenterVertically) {
    Checkbox(checked=selected.contains(pkg),onCheckedChange={checked ->
     if(checked && !selected.contains(pkg)) selected.add(pkg)
     if(!checked) selected.remove(pkg)
     val a=JSONArray(); selected.forEach { a.put(it) }
     prefs.edit().putString("allowed_packages",a.toString()).apply()
    })
    Text(label)
   }
  }
  Button(onClick={enabled=accessEnabled(context);count=context.getSharedPreferences("bridge_events",0).getInt("count",0)}) { Text("Refresh status") }
  Text("Captured payment-like alerts: $count")
  Text("Privacy: this prototype stores only app package, time, optional amount and a reference-present flag. It does not upload notification text, read the SMS inbox, access Gmail, or credit wallets.")
  Text("Google Messages notifications may contain unrelated or sensitive messages. Keep that source disabled unless you explicitly want its notification alerts monitored. Every captured alert remains unverified.")
  Text("Wallet credit requires independent bank/payment-provider settlement confirmation.")
 }
}
private fun accessEnabled(context:Context):Boolean {
 val component=ComponentName(context,PaymentNotificationListener::class.java)
 val raw=Settings.Secure.getString(context.contentResolver,"enabled_notification_listeners") ?: return false
 return raw.split(":").any { ComponentName.unflattenFromString(it)==component }
}
