package com.deceenexus.deceesphereai

import android.app.Activity
import android.Manifest
import android.content.BroadcastReceiver
import android.content.IntentFilter
import android.os.Build
import android.speech.tts.TextToSpeech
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
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.text.DecimalFormat
import java.util.UUID
import java.util.Locale
import java.util.concurrent.TimeUnit

private const val CHAT_ENDPOINT = "https://deceesphere-ai-api.deceenexus.workers.dev/chat"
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
data class ChatMessage(val role: String, val content: String)

class MainActivity : ComponentActivity() {
    override fun onStop() {
        sendBroadcast(Intent(WakeWordService.ACTION_APP_PAUSED).setPackage(packageName))
        super.onStop()
    }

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
    return appOps.checkOpNoThrow("android:get_usage_stats", android.os.Process.myUid(), context.packageName) == android.app.AppOpsManager.MODE_ALLOWED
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
                AppActivity(label, android.text.format.DateUtils.getRelativeTimeSpanString(item.lastTimeUsed, now, android.text.format.DateUtils.MINUTE_IN_MILLIS).toString(), duration(item.totalTimeInForeground))
            }
    } else emptyList()
    return PhoneReport(bytes(total), bytes(free), usedStorage, bytes(memory.totalMem), bytes(memory.availMem), usedRam,
        if (batteryPct >= 0) "$batteryPct%" else "Unavailable", batteryPct,
        android.os.Build.MANUFACTURER + " " + android.os.Build.MODEL,
        "Android " + android.os.Build.VERSION.RELEASE, apps, granted)
}

private fun phoneContext(report: PhoneReport): String = buildString {
    append("Current phone telemetry (read locally with permission): ")
    append("device=${report.model}; OS=${report.androidVersion}; battery=${report.battery}; ")
    append("storage total=${report.totalStorage}, free=${report.freeStorage}, used=${(report.storageUsed * 100).toInt()}%; ")
    append("RAM total=${report.ramTotal}, available=${report.ramAvailable}, used=${(report.ramUsed * 100).toInt()}%; ")
    append("usage access=${report.usagePermission}. ")
    if (report.recentApps.isNotEmpty()) {
        append("Recent app activity in the last 24 hours: ")
        append(report.recentApps.take(8).joinToString("; ") { "${it.name}: last used ${it.lastUsed}, foreground ${it.foreground}" })
    } else append("Recent app activity is unavailable or no records were returned.")
}

private suspend fun askDeceesphere(context: Context, history: List<ChatMessage>, question: String, report: PhoneReport): String =
    withContext(Dispatchers.IO) {
        val prefs = context.getSharedPreferences("deceesphere_ai", Context.MODE_PRIVATE)
        val deviceId = prefs.getString("device_id", null) ?: UUID.randomUUID().toString().also { prefs.edit().putString("device_id", it).apply() }
        val array = JSONArray()
        val recent = (history + ChatMessage("user", question)).takeLast(10)
        recent.forEachIndexed { index, message ->
            val content = if (index == recent.lastIndex && Regex("\\b(phone|device|battery|storage|ram|memory|apps|application)\\b", RegexOption.IGNORE_CASE).containsMatchIn(question)) {
                question + "\\n\\n" + phoneContext(report)
            } else message.content
            array.put(JSONObject().put("role", message.role).put("content", content.take(1200)))
        }
        val payload = JSONObject().put("messages", array).put("deviceId", deviceId)
        val connection = (URL(CHAT_ENDPOINT).openConnection() as HttpURLConnection).apply {
            requestMethod = "POST"
            connectTimeout = 15000
            readTimeout = 65000
            doOutput = true
            setRequestProperty("Content-Type", "application/json; charset=utf-8")
        }
        try {
            connection.outputStream.use { it.write(payload.toString().toByteArray(Charsets.UTF_8)) }
            val code = connection.responseCode
            val stream = if (code in 200..299) connection.inputStream else connection.errorStream
            val body = stream.bufferedReader().use { it.readText() }
            val result = JSONObject(body)
            if (code !in 200..299) throw Exception(result.optString("error", "The AI service returned error $code."))
            result.optString("reply").takeIf { it.isNotBlank() } ?: throw Exception("The AI returned an empty response.")
        } finally { connection.disconnect() }
    }

@Composable
private fun DeceesphereScreen(activity: Activity) {
    var report by remember { mutableStateOf(collect(activity)) }
    var input by remember { mutableStateOf("") }
    var busy by remember { mutableStateOf(false) }
    val chat = remember { mutableStateListOf(ChatMessage("assistant", "I'm DECEESPHERE AI, powered by DECEE NEXUS. Ask me anything. I can also analyse the phone readings shown in this app.")) }
    val scope = rememberCoroutineScope()
    var voiceStatus by remember { mutableStateOf("Wake listening is off") }
    var voiceMode by remember { mutableStateOf("OFF") }
    var pendingWakeAction by remember { mutableStateOf(WakeWordService.ACTION_START_APP) }
    val tts = remember { TextToSpeech(activity, null) }
    DisposableEffect(tts) {
        tts.language = Locale.US
        onDispose { tts.stop(); tts.shutdown() }
    }

    val handleVoiceCommand: (String) -> Unit = { command ->
        chat.add(ChatMessage("user", command))
        busy = true
        scope.launch {
            try {
                val answer = askDeceesphere(activity, chat.dropLast(1), command, report)
                chat.add(ChatMessage("assistant", answer))
                if (tts.isSpeaking) tts.stop()
                tts.speak(answer, TextToSpeech.QUEUE_FLUSH, null, "deceesphere-ai-reply")
            } catch (error: Exception) {
                chat.add(ChatMessage("assistant", "I couldn't reach the AI service: ${error.message ?: "Please try again."}"))
            } finally { busy = false }
        }
    }

    val permissionLauncher = rememberLauncherForActivityResult(
        ActivityResultContracts.RequestMultiplePermissions()
    ) { grants ->
        if (grants[Manifest.permission.RECORD_AUDIO] == true) {
            val serviceIntent = Intent(activity, WakeWordService::class.java).setAction(pendingWakeAction)
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) activity.startForegroundService(serviceIntent)
            else activity.startService(serviceIntent)
        } else {
            voiceStatus = "Microphone permission was not granted"
        }
    }

    DisposableEffect(activity) {
        val receiver = object : BroadcastReceiver() {
            override fun onReceive(context: android.content.Context?, intent: Intent?) {
                when (intent?.action) {
                    WakeWordService.ACTION_STATUS -> {
                        voiceStatus = intent.getStringExtra("status") ?: voiceStatus
                        voiceMode = intent.getStringExtra(WakeWordService.EXTRA_MODE) ?: voiceMode
                    }
                    WakeWordService.ACTION_COMMAND -> {
                        val command = intent.getStringExtra(WakeWordService.EXTRA_COMMAND).orEmpty()
                        if (command.isNotBlank()) handleVoiceCommand(command)
                    }
                }
            }
        }
        val filter = IntentFilter().apply {
            addAction(WakeWordService.ACTION_STATUS)
            addAction(WakeWordService.ACTION_COMMAND)
        }
        if (Build.VERSION.SDK_INT >= 33) activity.registerReceiver(receiver, filter, android.content.Context.RECEIVER_NOT_EXPORTED)
        else activity.registerReceiver(receiver, filter)
        onDispose { try { activity.unregisterReceiver(receiver) } catch (_: Exception) {} }
    }

    val listState = rememberLazyListState()
    LaunchedEffect(chat.size, busy) { if (chat.isNotEmpty()) listState.animateScrollToItem(chat.size - 1) }

    MaterialTheme(colorScheme = darkColorScheme(primary = Cyan, background = Navy, surface = Panel)) {
        LazyColumn(
            state = listState,
            modifier = Modifier.fillMaxSize().background(Navy),
            contentPadding = PaddingValues(start = 18.dp, end = 18.dp, top = 18.dp, bottom = 28.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp)
        ) {
            item {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.SpaceBetween, modifier = Modifier.fillMaxWidth()) {
                    Column {
                        Text("DECEESPHERE AI", color = Cyan, fontSize = 12.sp, letterSpacing = 3.sp, fontWeight = FontWeight.Bold)
                        Text("DEVICE INTELLIGENCE", color = Color.White, fontSize = 23.sp, fontWeight = FontWeight.SemiBold)
                        Text("PERSONAL AI // CONNECTED", color = Muted, fontSize = 9.sp, letterSpacing = 1.2.sp)
                    }
                    Box(Modifier.size(42.dp).background(PanelLight, CircleShape), contentAlignment = Alignment.Center) { Text("DN", color = Cyan, fontWeight = FontWeight.Bold) }
                }
            }
            item {
                Card(colors = CardDefaults.cardColors(containerColor = Panel), shape = RoundedCornerShape(20.dp), modifier = Modifier.fillMaxWidth()) {
                    Column(Modifier.padding(15.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.SpaceBetween, modifier = Modifier.fillMaxWidth()) {
                            Text("VOICE ACTIVATION", color = Cyan, fontSize = 11.sp, letterSpacing = 1.5.sp, fontWeight = FontWeight.Bold)
                            Text(voiceMode, color = if (voiceMode == "OFF") Muted else Green, fontSize = 9.sp, fontWeight = FontWeight.Bold)
                        }
                        Text("Say “Hey Decee AI” to wake your assistant. Choose how wake listening should run.", color = Muted, fontSize = 12.sp, lineHeight = 17.sp)
                        Text(voiceStatus, color = if (voiceMode == "OFF") Amber else Green, fontSize = 11.sp)
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.fillMaxWidth()) {
                            Button(
                                onClick = {
                                    pendingWakeAction = WakeWordService.ACTION_START_APP
                                    val permissions = if (Build.VERSION.SDK_INT >= 33)
                                        arrayOf(Manifest.permission.RECORD_AUDIO, Manifest.permission.POST_NOTIFICATIONS)
                                    else arrayOf(Manifest.permission.RECORD_AUDIO)
                                    permissionLauncher.launch(permissions)
                                },
                                modifier = Modifier.weight(1f),
                                colors = ButtonDefaults.buttonColors(containerColor = Blue, contentColor = Color.White),
                                shape = RoundedCornerShape(12.dp),
                                contentPadding = PaddingValues(horizontal = 8.dp, vertical = 12.dp)
                            ) { Text("APP OPEN", fontSize = 10.sp, fontWeight = FontWeight.Bold) }
                            Button(
                                onClick = {
                                    pendingWakeAction = WakeWordService.ACTION_START_BACKGROUND
                                    val permissions = if (Build.VERSION.SDK_INT >= 33)
                                        arrayOf(Manifest.permission.RECORD_AUDIO, Manifest.permission.POST_NOTIFICATIONS)
                                    else arrayOf(Manifest.permission.RECORD_AUDIO)
                                    permissionLauncher.launch(permissions)
                                },
                                modifier = Modifier.weight(1f),
                                colors = ButtonDefaults.buttonColors(containerColor = Cyan, contentColor = Navy),
                                shape = RoundedCornerShape(12.dp),
                                contentPadding = PaddingValues(horizontal = 8.dp, vertical = 12.dp)
                            ) { Text("BACKGROUND", fontSize = 10.sp, fontWeight = FontWeight.Bold) }
                        }
                        OutlinedButton(
                            onClick = { activity.startService(Intent(activity, WakeWordService::class.java).setAction(WakeWordService.ACTION_STOP)) },
                            modifier = Modifier.fillMaxWidth(),
                            shape = RoundedCornerShape(12.dp),
                            border = androidx.compose.foundation.BorderStroke(1.dp, Red.copy(alpha = .55f))
                        ) { Text("STOP VOICE LISTENING", color = Red, fontSize = 10.sp, fontWeight = FontWeight.Bold) }
                        Text("Background mode keeps a microphone foreground service active and shows a notification. Android/TECNO may still suspend it; the manual chat remains available.", color = Muted, fontSize = 10.sp, lineHeight = 15.sp)
                    }
                }
            }
            item {
                Card(colors = CardDefaults.cardColors(containerColor = Panel), shape = RoundedCornerShape(22.dp), modifier = Modifier.fillMaxWidth()) {
                    Column(Modifier.padding(18.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.SpaceBetween, modifier = Modifier.fillMaxWidth()) {
                            Text("DEVICE OVERVIEW", color = Cyan, fontSize = 10.sp, letterSpacing = 1.8.sp, fontWeight = FontWeight.Bold)
                            Text("● LIVE SCAN", color = Green, fontSize = 9.sp)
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
                        if (!report.usagePermission) Text("Grant Usage Access to see recent app activity.", color = Muted, fontSize = 12.sp)
                        else if (report.recentApps.isEmpty()) Text("No app activity records returned.", color = Muted, fontSize = 12.sp)
                        else report.recentApps.forEachIndexed { index, app ->
                            AppActivityRow(index + 1, app)
                            if (index != report.recentApps.lastIndex) HorizontalDivider(color = Color(0xFF1A3449))
                        }
                    }
                }
            }
            item {
                Card(colors = CardDefaults.cardColors(containerColor = Panel), shape = RoundedCornerShape(20.dp), modifier = Modifier.fillMaxWidth()) {
                    Column(Modifier.padding(15.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.SpaceBetween) {
                            Text("ASK DECEESPHERE", color = Cyan, fontSize = 12.sp, letterSpacing = 1.5.sp, fontWeight = FontWeight.Bold)
                            Text(if (busy) "THINKING..." else "AI ONLINE", color = if (busy) Amber else Green, fontSize = 9.sp)
                        }
                        chat.forEach { ChatBubble(it) }
                        if (busy) Text("DECEESPHERE is processing your question…", color = Muted, fontSize = 11.sp)
                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.fillMaxWidth().background(PanelLight, RoundedCornerShape(15.dp)).padding(8.dp)) {
                            BasicTextField(
                                value = input, onValueChange = { input = it }, enabled = !busy,
                                modifier = Modifier.weight(1f).padding(horizontal = 8.dp, vertical = 10.dp),
                                textStyle = androidx.compose.ui.text.TextStyle(color = Color.White, fontSize = 14.sp),
                                cursorBrush = androidx.compose.ui.graphics.SolidColor(Cyan),
                                decorationBox = { inner -> Box { if (input.isEmpty()) Text("Ask me anything...", color = Muted, fontSize = 14.sp); inner() } }
                            )
                            Button(
                                enabled = input.isNotBlank() && !busy,
                                onClick = {
                                    val question = input.trim()
                                    input = ""
                                    chat.add(ChatMessage("user", question))
                                    busy = true
                                    scope.launch {
                                        try {
                                            val answer = askDeceesphere(activity, chat.dropLast(1), question, report)
                                            chat.add(ChatMessage("assistant", answer))
                                        } catch (error: Exception) {
                                            chat.add(ChatMessage("assistant", "I couldn't reach the AI service: ${error.message ?: "Please try again."}"))
                                        } finally { busy = false }
                                    }
                                },
                                colors = ButtonDefaults.buttonColors(containerColor = Cyan, contentColor = Navy),
                                shape = RoundedCornerShape(12.dp), contentPadding = PaddingValues(horizontal = 16.dp, vertical = 12.dp)
                            ) { Text("SEND", fontWeight = FontWeight.Bold, fontSize = 11.sp) }
                        }
                        Text("Try: “How is my phone performing?” or “Explain photosynthesis.”", color = Muted, fontSize = 10.sp)
                    }
                }
            }
            item {
                Row(horizontalArrangement = Arrangement.spacedBy(10.dp), modifier = Modifier.fillMaxWidth()) {
                    Button(onClick = { if (!report.usagePermission) activity.startActivity(Intent(Settings.ACTION_USAGE_ACCESS_SETTINGS)); report = collect(activity) },
                        modifier = Modifier.weight(1f).height(48.dp), shape = RoundedCornerShape(15.dp),
                        colors = ButtonDefaults.buttonColors(containerColor = Cyan, contentColor = Navy)) {
                        Text(if (report.usagePermission) "REFRESH REVIEW" else "USAGE ACCESS", fontSize = 10.sp, fontWeight = FontWeight.Bold)
                    }
                    OutlinedButton(onClick = { report = collect(activity) }, modifier = Modifier.weight(1f).height(48.dp),
                        shape = RoundedCornerShape(15.dp), border = androidx.compose.foundation.BorderStroke(1.dp, Cyan.copy(alpha = .65f))) {
                        Text("RESCAN DEVICE", color = Cyan, fontSize = 10.sp, fontWeight = FontWeight.Bold)
                    }
                }
            }
            item { Text("PRIVACY  /  Phone readings stay on this device until relevant readings are included with your question. Chat messages are sent securely to the DECEESPHERE AI service for a response.", color = Muted, fontSize = 10.sp, lineHeight = 16.sp) }
        }
    }
}

@Composable
private fun ChatBubble(message: ChatMessage) {
    val mine = message.role == "user"
    Row(Modifier.fillMaxWidth(), horizontalArrangement = if (mine) Arrangement.End else Arrangement.Start) {
        Column(Modifier.widthIn(max = 290.dp).background(if (mine) Color(0xFF123957) else PanelLight, RoundedCornerShape(15.dp)).padding(12.dp)) {
            Text(if (mine) "YOU" else "DECEESPHERE", color = if (mine) Cyan else Green, fontSize = 8.sp, letterSpacing = 1.2.sp, fontWeight = FontWeight.Bold)
            Spacer(Modifier.height(5.dp))
            Text(message.content, color = Color.White, fontSize = 13.sp, lineHeight = 19.sp)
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
        Box(Modifier.size(34.dp).background(PanelLight, RoundedCornerShape(11.dp)), contentAlignment = Alignment.Center) { Text(number.toString().padStart(2, '0'), color = Cyan, fontSize = 10.sp, fontWeight = FontWeight.Bold) }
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
