package com.deceenexus.deceesphere

import android.app.Activity
import android.app.usage.UsageStatsManager
import android.content.Context
import android.content.Intent
import android.os.BatteryManager
import android.os.Bundle
import android.os.Environment
import android.os.StatFs
import android.provider.Settings
import android.app.ActivityManager
import android.content.pm.PackageManager
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.*\nimport androidx.compose.ui.platform.LocalLifecycleOwner\nimport androidx.lifecycle.Lifecycle\nimport androidx.lifecycle.LifecycleEventObserver\nimport androidx.compose.runtime.DisposableEffect
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import java.text.DecimalFormat

private val Navy = Color(0xFF030B16)
private val Panel = Color(0xFF0A1B2B)
private val Cyan = Color(0xFF63E5FF)
private val Muted = Color(0xFF91AFC2)

data class PhoneReport(
    val totalStorage: String, val freeStorage: String, val ramTotal: String,
    val ramAvailable: String, val battery: String, val model: String,
    val androidVersion: String, val recentApps: List<String>, val usagePermission: Boolean
)

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContent { DeceesphereScreen(this) }
    }

    override fun onResume() {
        super.onResume()
        // Compose refreshes when the user returns from Usage Access settings.
    }
}

private fun bytes(value: Long): String {
    if (value <= 0) return "Unavailable"
    val gb = value / 1024.0 / 1024.0 / 1024.0
    return if (gb >= 1) DecimalFormat("0.00").format(gb) + " GB"
    else DecimalFormat("0").format(value / 1024.0 / 1024.0) + " MB"
}

private fun usageGranted(context: Context): Boolean {
    val appOps = context.getSystemService(Context.APP_OPS_SERVICE) as android.app.AppOpsManager
    val mode = appOps.checkOpNoThrow("android:get_usage_stats", android.os.Process.myUid(), context.packageName)
    return mode == android.app.AppOpsManager.MODE_ALLOWED
}

private fun collect(context: Context): PhoneReport {
    val stat = StatFs(Environment.getDataDirectory().path)
    val total = stat.totalBytes
    val free = stat.availableBytes
    val manager = context.getSystemService(Context.ACTIVITY_SERVICE) as ActivityManager
    val memory = ActivityManager.MemoryInfo()
    manager.getMemoryInfo(memory)
    val batteryIntent = context.registerReceiver(null, android.content.IntentFilter(Intent.ACTION_BATTERY_CHANGED))
    val level = batteryIntent?.getIntExtra(BatteryManager.EXTRA_LEVEL, -1) ?: -1
    val scale = batteryIntent?.getIntExtra(BatteryManager.EXTRA_SCALE, 100) ?: 100
    val battery = if (level >= 0 && scale > 0) "${(level * 100) / scale}%" else "Unavailable"
    val granted = usageGranted(context)
    val apps = if (granted) {
        val usage = context.getSystemService(Context.USAGE_STATS_SERVICE) as UsageStatsManager
        val now = System.currentTimeMillis()
        usage.queryUsageStats(UsageStatsManager.INTERVAL_DAILY, now - 24 * 60 * 60 * 1000L, now)
            .orEmpty().filter { it.totalTimeInForeground > 0 && it.packageName != context.packageName }
            .sortedByDescending { it.lastTimeUsed }.distinctBy { it.packageName }.take(8)
            .map { item ->
                val label = try {
                    val info = context.packageManager.getApplicationInfo(item.packageName, 0)
                    context.packageManager.getApplicationLabel(info).toString()
                } catch (_: PackageManager.NameNotFoundException) { item.packageName }
                label + " · " + android.text.format.DateUtils.getRelativeTimeSpanString(item.lastTimeUsed, now, android.text.format.DateUtils.MINUTE_IN_MILLIS)
            }
    } else emptyList()
    return PhoneReport(
        bytes(total), bytes(free), bytes(memory.totalMem), bytes(memory.availMem), battery,
        android.os.Build.MANUFACTURER + " " + android.os.Build.MODEL,
        "Android " + android.os.Build.VERSION.RELEASE, apps, granted
    )
}

@Composable
private fun DeceesphereScreen(activity: Activity) {
    var report by remember { mutableStateOf(collect(activity)) }
    val context = activity
    MaterialTheme(colorScheme = darkColorScheme(primary = Cyan, background = Navy, surface = Panel)) {
        Column(Modifier.fillMaxSize().background(Navy).padding(18.dp)) {
            Text("DECEESPHERE", color = Cyan, fontSize = 12.sp, letterSpacing = 3.sp)
            Text("NATIVE DEVICE SCAN", color = Color.White, fontSize = 23.sp)
            Text("ANDROID COMPANION // LOCAL TELEMETRY", color = Muted, fontSize = 10.sp)
            Spacer(Modifier.height(18.dp))
            LazyColumn(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                item { MetricCard("DEVICE", report.model + "\n" + report.androidVersion) }
                item { MetricCard("INTERNAL STORAGE", "Total: ${report.totalStorage}\nAvailable: ${report.freeStorage}") }
                item { MetricCard("PHYSICAL MEMORY (RAM)", "Total: ${report.ramTotal}\nAvailable: ${report.ramAvailable}") }
                item { MetricCard("BATTERY LEVEL", report.battery) }
                item {
                    MetricCard("RECENT APP ACTIVITY · LAST 24 HOURS",
                        if (report.usagePermission) report.recentApps.joinToString("\n").ifBlank { "No recent usage records returned." }
                        else "Permission required to read recent app usage.")
                }
                item {
                    Button(onClick = {
                        if (!report.usagePermission) {
                            context.startActivity(Intent(Settings.ACTION_USAGE_ACCESS_SETTINGS))
                        } else report = collect(context)
                    }, modifier = Modifier.fillMaxWidth()) {
                        Text(if (report.usagePermission) "REFRESH PHONE REVIEW" else "GRANT USAGE ACCESS")
                    }
                }
                item {
                    OutlinedButton(onClick = { report = collect(context) }, modifier = Modifier.fillMaxWidth()) {
                        Text("RESCAN DEVICE")
                    }
                }
                item { Text("Privacy: scans run locally on this phone. Recent app activity is only read after you grant Android Usage Access. No readings are uploaded.", color = Muted, fontSize = 10.sp) }
            }
        }
    }
}

@Composable
private fun MetricCard(title: String, value: String) {
    Card(colors = CardDefaults.cardColors(containerColor = Panel), shape = RoundedCornerShape(14.dp), modifier = Modifier.fillMaxWidth()) {
        Column(Modifier.padding(15.dp)) {
            Text(title, color = Cyan, fontSize = 10.sp, letterSpacing = 1.4.sp)
            Spacer(Modifier.height(7.dp))
            Text(value, color = Color.White, fontSize = 14.sp, lineHeight = 21.sp)
        }
    }
}
