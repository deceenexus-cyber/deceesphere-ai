package com.deceenexus.deceesphereai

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
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import java.text.DecimalFormat
import java.util.concurrent.TimeUnit

private val Navy = Color(0xFF030914)
private val Panel = Color(0xFF0B1B2B)
private val PanelLight = Color(0xFF10263A)
private val Cyan = Color(0xFF63E5FF)
private val Blue = Color(0xFF258BFF)
private val Muted = Color(0xFF8CA9BC)
private val Green = Color(0xFF5DE0B1)
private val Amber = Color(0xFFFFC46B)
private val Red = Color(0xFFFF737D)

data class AppActivity(val name: String, val lastUsed: String, val foreground: String)
data class PhoneReport(
    val totalStorage: String, val freeStorage: String, val storageUsed: Float,
    val ramTotal: String, val ramAvailable: String, val ramUsed: Float,
    val battery: String, val batteryPercent: Int, val model: String,
    val androidVersion: String, val recentApps: List<AppActivity>, val usagePermission: Boolean
)

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        window.statusBarColor = android.graphics.Color.rgb(3, 9, 20)
        window.navigationBarColor = android.graphics.Color.rgb(3, 9, 20)
        setContent { DeceesphereScreen(this) }
    }
}

private fun bytes(value: Long): String {
    if (value <= 0) return "Unavailable"
    val gb = value / 1024.0 / 1024.0 / 1024.0
    return if (gb >= 1) DecimalFormat("0.00").format(gb) + " GB"
    else DecimalFormat("0").format(value / 1024.0 / 1024.0) + " MB"
}

private fun duration(ms: Long): String {
    val mins = TimeUnit.MILLISECONDS.toMinutes(ms)
    return when {
        mins < 1 -> "<1 min"
        mins < 60 -> "$mins min"
        else -> "${mins / 60}h ${mins % 60}m"
    }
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
    val usedStorage = if (total > 0) ((total - free).toFloat() / total).coerceIn(0f, 1f) else 0f
    val manager = context.getSystemService(Context.ACTIVITY_SERVICE) as ActivityManager
    val memory = ActivityManager.MemoryInfo()
    manager.getMemoryInfo(memory)
    val usedRam = if (memory.totalMem > 0) ((memory.totalMem - memory.availMem).toFloat() / memory.totalMem).coerceIn(0f, 1f) else 0f
    val batteryIntent = context.registerReceiver(null, android.content.IntentFilter(Intent.ACTION_BATTERY_CHANGED))
    val level = batteryIntent?.getIntExtra(BatteryManager.EXTRA_LEVEL, -1) ?: -1
    val scale = batteryIntent?.getIntExtra(BatteryManager.EXTRA_SCALE, 100) ?: 100
    val batteryPct = if (level >= 0 && scale > 0) (level * 100) / scale else -1
    val granted = usageGranted(context)
    val apps = if (granted) {
        val usage = context.getSystemService(Context.USAGE_STATS_SERVICE) as UsageStatsManager
        val now = System.currentTimeMillis()
        usage.queryUsageStats(UsageStatsManager.INTERVAL_DAILY, now - 24 * 60 * 60 * 1000L, now)
            .orEmpty().filter { it.totalTimeInForeground > 0 && it.packageName != context.packageName }
            .sortedByDescending { it.lastTimeUsed }.distinctBy { it.packageName }.take(12)
            .map { item ->
                val label = try {
                    val info = context.packageManager.getApplicationInfo(item.packageName, 0)
                    context.packageManager.getApplicationLabel(info).toString()
                } catch (_: PackageManager.NameNotFoundException) { "App" }
                AppActivity(label, android.text.format.DateUtils.getRelativeTimeSpanString(
                    item.lastTimeUsed, now, android.text.format.DateUtils.MINUTE_IN_MILLIS
                ).toString(), duration(item.totalTimeInForeground))
            }
    } else emptyList()
    return PhoneReport(
        bytes(total), bytes(free), usedStorage, bytes(memory.totalMem), bytes(memory.availMem), usedRam,
        if (batteryPct >= 0) "$batteryPct%" else "Unavailable", batteryPct,
        android.os.Build.MANUFACTURER + " " + android.os.Build.MODEL,
        "Android " + android.os.Build.VERSION.RELEASE, apps, granted
    )
}

@Composable
private fun DeceesphereScreen(activity: Activity) {
    var report by remember { mutableStateOf(collect(activity)) }
    MaterialTheme(colorScheme = darkColorScheme(primary = Cyan, background = Navy, surface = Panel)) {
        LazyColumn(
            modifier = Modifier.fillMaxSize().background(Navy),
            contentPadding = PaddingValues(start = 18.dp, end = 18.dp, top = 18.dp, bottom = 28.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp)
        ) {
            item {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.SpaceBetween, modifier = Modifier.fillMaxWidth()) {
                    Column {
                        Text("DECEESPHERE AI", color = Cyan, fontSize = 12.sp, letterSpacing = 3.sp, fontWeight = FontWeight.Bold)
                        Text("DEVICE INTELLIGENCE", color = Color.White, fontSize = 23.sp, fontWeight = FontWeight.SemiBold)
                        Text("LOCAL SYSTEM TELEMETRY  /  ANDROID", color = Muted, fontSize = 9.sp, letterSpacing = 1.2.sp)
                    }
                    Box(Modifier.size(42.dp).background(PanelLight, CircleShape), contentAlignment = Alignment.Center) {
                        Text("DN", color = Cyan, fontWeight = FontWeight.Bold, fontSize = 15.sp)
                    }
                }
            }
            item {
                Card(colors = CardDefaults.cardColors(containerColor = Panel), shape = RoundedCornerShape(22.dp), modifier = Modifier.fillMaxWidth()) {
                    Column(Modifier.padding(18.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.SpaceBetween, modifier = Modifier.fillMaxWidth()) {
                            Text("DEVICE OVERVIEW", color = Cyan, fontSize = 10.sp, letterSpacing = 1.8.sp, fontWeight = FontWeight.Bold)
                            Text("● LIVE SCAN", color = Green, fontSize = 9.sp, letterSpacing = 1.sp)
                        }
                        Text(report.model, color = Color.White, fontSize = 19.sp, fontWeight = FontWeight.SemiBold)
                        Text(report.androidVersion + "  •  Native companion connected", color = Muted, fontSize = 12.sp)
                        Row(horizontalArrangement = Arrangement.spacedBy(10.dp), modifier = Modifier.fillMaxWidth()) {
                            MiniStat("BATTERY", report.battery, if (report.batteryPercent in 0..15) Red else Green, Modifier.weight(1f))
                            MiniStat("STORAGE FREE", report.freeStorage, Cyan, Modifier.weight(1f))
                            MiniStat("RAM FREE", report.ramAvailable, Amber, Modifier.weight(1f))
                        }
                    }
                }
            }
            item { Text("RESOURCE MONITOR", color = Muted, fontSize = 10.sp, letterSpacing = 1.8.sp, fontWeight = FontWeight.Bold) }
            item {
                Row(horizontalArrangement = Arrangement.spacedBy(10.dp), modifier = Modifier.fillMaxWidth()) {
                    ResourceCard("INTERNAL STORAGE", report.storageUsed, report.totalStorage, report.freeStorage, Blue, Modifier.weight(1f))
                    ResourceCard("PHYSICAL RAM", report.ramUsed, report.ramTotal, report.ramAvailable, Cyan, Modifier.weight(1f))
                }
            }
            item {
                Card(colors = CardDefaults.cardColors(containerColor = Panel), shape = RoundedCornerShape(20.dp), modifier = Modifier.fillMaxWidth()) {
                    Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.SpaceBetween, modifier = Modifier.fillMaxWidth()) {
                            Text("APP ACTIVITY", color = Cyan, fontSize = 11.sp, letterSpacing = 1.5.sp, fontWeight = FontWeight.Bold)
                            Text("LAST 24 HOURS", color = Muted, fontSize = 9.sp)
                        }
                        if (!report.usagePermission) {
                            Text("Usage access is needed to display your recent app activity.", color = Muted, fontSize = 12.sp)
                        } else if (report.recentApps.isEmpty()) {
                            Text("No app activity records were returned for this period.", color = Muted, fontSize = 12.sp)
                        } else {
                            report.recentApps.forEachIndexed { index, app ->
                                AppActivityRow(index + 1, app)
                                if (index != report.recentApps.lastIndex) HorizontalDivider(color = Color(0xFF1A3449))
                            }
                        }
                    }
                }
            }
            item {
                Row(horizontalArrangement = Arrangement.spacedBy(10.dp), modifier = Modifier.fillMaxWidth()) {
                    Button(
                        onClick = {
                            if (!report.usagePermission) activity.startActivity(Intent(Settings.ACTION_USAGE_ACCESS_SETTINGS))
                            report = collect(activity)
                        },
                        modifier = Modifier.weight(1f).height(52.dp),
                        shape = RoundedCornerShape(16.dp),
                        colors = ButtonDefaults.buttonColors(containerColor = Cyan, contentColor = Navy)
                    ) { Text(if (report.usagePermission) "REFRESH REVIEW" else "USAGE ACCESS", fontSize = 11.sp, fontWeight = FontWeight.Bold) }
                    OutlinedButton(
                        onClick = { report = collect(activity) },
                        modifier = Modifier.weight(1f).height(52.dp),
                        shape = RoundedCornerShape(16.dp),
                        border = androidx.compose.foundation.BorderStroke(1.dp, Cyan.copy(alpha = .65f))
                    ) { Text("RESCAN DEVICE", color = Cyan, fontSize = 11.sp, fontWeight = FontWeight.Bold) }
                }
            }
            item {
                Text("PRIVACY  /  All readings are processed locally on this phone. Recent app activity is accessed only with your permission. Nothing is uploaded.", color = Muted, fontSize = 10.sp, lineHeight = 16.sp)
            }
        }
    }
}

@Composable
private fun MiniStat(label: String, value: String, tint: Color, modifier: Modifier = Modifier) {
    Column(modifier.background(PanelLight, RoundedCornerShape(13.dp)).padding(10.dp)) {
        Text(label, color = Muted, fontSize = 8.sp, letterSpacing = .8.sp, maxLines = 1)
        Text(value, color = tint, fontSize = 14.sp, fontWeight = FontWeight.Bold, maxLines = 1, overflow = TextOverflow.Ellipsis)
    }
}

@Composable
private fun ResourceCard(title: String, progress: Float, total: String, free: String, tint: Color, modifier: Modifier = Modifier) {
    Card(modifier = modifier, colors = CardDefaults.cardColors(containerColor = Panel), shape = RoundedCornerShape(18.dp)) {
        Column(Modifier.padding(13.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Text(title, color = Muted, fontSize = 9.sp, letterSpacing = .8.sp, minLines = 2)
            Text("${(progress * 100).toInt()}%", color = Color.White, fontSize = 24.sp, fontWeight = FontWeight.SemiBold)
            LinearProgressIndicator(progress = { progress }, modifier = Modifier.fillMaxWidth().height(6.dp), color = tint, trackColor = PanelLight)
            Text("TOTAL  $total", color = Muted, fontSize = 9.sp)
            Text("FREE  $free", color = tint, fontSize = 10.sp, fontWeight = FontWeight.Medium)
        }
    }
}

@Composable
private fun AppActivityRow(number: Int, app: AppActivity) {
    Row(Modifier.fillMaxWidth().padding(vertical = 7.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(11.dp)) {
        Box(Modifier.size(34.dp).background(PanelLight, RoundedCornerShape(11.dp)), contentAlignment = Alignment.Center) {
            Text(number.toString().padStart(2, '0'), color = Cyan, fontSize = 10.sp, fontWeight = FontWeight.Bold)
        }
        Column(Modifier.weight(1f)) {
            Text(app.name, color = Color.White, fontSize = 13.sp, fontWeight = FontWeight.Medium, maxLines = 1, overflow = TextOverflow.Ellipsis)
            Text("Last used  •  ${app.lastUsed}", color = Muted, fontSize = 10.sp)
        }
        Column(horizontalAlignment = Alignment.End) {
            Text(app.foreground, color = Cyan, fontSize = 11.sp, fontWeight = FontWeight.SemiBold)
            Text("FOREGROUND", color = Muted, fontSize = 7.sp, letterSpacing = .5.sp)
        }
    }
}
