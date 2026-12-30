package com.deceenexus.deceesphereai

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Intent
import android.content.BroadcastReceiver
import android.content.IntentFilter
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.IBinder
import android.speech.RecognitionListener
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import android.Manifest
import android.content.pm.PackageManager
import android.content.Context
import androidx.core.app.NotificationCompat
import java.util.Locale

class WakeWordService : Service() {
    companion object {
        const val ACTION_START_APP = "com.deceenexus.deceesphereai.START_APP_WAKE"
        const val ACTION_START_BACKGROUND = "com.deceenexus.deceesphereai.START_BACKGROUND_WAKE"
        const val ACTION_STOP = "com.deceenexus.deceesphereai.STOP_WAKE"
        const val ACTION_APP_PAUSED = "com.deceenexus.deceesphereai.APP_PAUSED"
        const val ACTION_STATUS = "com.deceenexus.deceesphereai.WAKE_STATUS"
        const val ACTION_COMMAND = "com.deceenexus.deceesphereai.WAKE_COMMAND"
        const val EXTRA_COMMAND = "command"
        const val EXTRA_MODE = "mode"
        private const val CHANNEL_ID = "deceesphere_voice"
        private const val NOTIFICATION_ID = 4107
        private const val MODE_APP = "APP_OPEN"
        private const val MODE_BACKGROUND = "BACKGROUND"
    }

    private var speechRecognizer: SpeechRecognizer? = null
    private var mode = MODE_APP
    private var awaitingCommand = false
    private var recognitionRunning = false
    private var destroyed = false

    private val appPausedReceiver = object : BroadcastReceiver() {
        override fun onReceive(context: Context?, intent: Intent?) {
            if (intent?.action == ACTION_APP_PAUSED && mode == MODE_APP) stopSelf()
        }
    }

    override fun onCreate() {
        super.onCreate()
        createNotificationChannel()
        val filter = IntentFilter(ACTION_APP_PAUSED)
        if (Build.VERSION.SDK_INT >= 33) registerReceiver(appPausedReceiver, filter, Context.RECEIVER_NOT_EXPORTED)
        else registerReceiver(appPausedReceiver, filter)
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        when (intent?.action) {
            ACTION_STOP -> { stopSelf(); return START_NOT_STICKY }
            ACTION_APP_PAUSED -> {
                if (mode == MODE_APP) stopSelf()
                return START_NOT_STICKY
            }
            ACTION_START_BACKGROUND -> mode = MODE_BACKGROUND
            ACTION_START_APP -> mode = MODE_APP
        }

        if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
            sendStatus("Microphone permission is required")
            stopSelf()
            return START_NOT_STICKY
        }

        val notification = buildNotification()
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            startForeground(NOTIFICATION_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE)
        } else {
            startForeground(NOTIFICATION_ID, notification)
        }
        sendStatus("Starting wake-word listener")
        beginRecognition()
        return START_STICKY
    }

    private fun beginRecognition() {
        if (destroyed) return
        if (!SpeechRecognizer.isRecognitionAvailable(this)) {
            sendStatus("Speech recognition is unavailable on this phone")
            return
        }
        if (speechRecognizer == null) {
            speechRecognizer = SpeechRecognizer.createSpeechRecognizer(this).also { recognizer ->
                recognizer.setRecognitionListener(object : RecognitionListener {
                    override fun onReadyForSpeech(params: android.os.Bundle?) {
                        recognitionRunning = true
                        sendStatus(if (awaitingCommand) "Listening for your command" else "Listening for Hey Decee AI")
                    }
                    override fun onBeginningOfSpeech() {}
                    override fun onRmsChanged(rmsdB: Float) {}
                    override fun onBufferReceived(buffer: ByteArray?) {}
                    override fun onEndOfSpeech() { recognitionRunning = false }
                    override fun onError(error: Int) {
                        recognitionRunning = false
                        if (!destroyed) restartRecognition(1100L)
                    }
                    override fun onResults(results: android.os.Bundle?) {
                        recognitionRunning = false
                        val transcript = results?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)
                            ?.firstOrNull().orEmpty()
                        handleTranscript(transcript)
                        if (!destroyed) restartRecognition(650L)
                    }
                    override fun onPartialResults(partialResults: android.os.Bundle?) {
                        val partial = partialResults?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)
                            ?.firstOrNull().orEmpty()
                        if (partial.isNotBlank()) handlePartialWake(partial)
                    }
                    override fun onEvent(eventType: Int, params: android.os.Bundle?) {}
                })
            }
        }
        restartRecognition(250L)
    }

    private fun restartRecognition(delay: Long) {
        android.os.Handler(mainLooper).postDelayed({
            if (destroyed || recognitionRunning || checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) return@postDelayed
            try {
                val request = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
                    putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
                    putExtra(RecognizerIntent.EXTRA_LANGUAGE, Locale.US.toLanguageTag())
                    putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true)
                    putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 3)
                    putExtra(RecognizerIntent.EXTRA_PREFER_OFFLINE, true)
                    putExtra(RecognizerIntent.EXTRA_CALLING_PACKAGE, packageName)
                }
                speechRecognizer?.startListening(request)
                recognitionRunning = true
            } catch (_: Exception) {
                recognitionRunning = false
                if (!destroyed) restartRecognition(1800L)
            }
        }, delay)
    }

    private fun handlePartialWake(text: String) {
        if (awaitingCommand) return
        val normalized = text.lowercase(Locale.ROOT)
        if (normalized.contains("hey decee ai") || normalized.contains("hey dc ai") || normalized.contains("hey decee")) {
            sendStatus("Wake phrase detected")
        }
    }

    private fun handleTranscript(raw: String) {
        val transcript = raw.trim()
        if (transcript.isBlank()) return
        if (awaitingCommand) {
            awaitingCommand = false
            dispatchCommand(transcript)
            return
        }
        val pattern = Regex("(?i)\\bhey\\s+(?:decee|dc)\\s+ai\\b")
        val match = pattern.find(transcript) ?: return
        val command = transcript.substring(match.range.last + 1).trim().trim(',', '.', '!', '?')
        awaitingCommand = command.isBlank()
        sendStatus(if (awaitingCommand) "Wake phrase heard — speak your command" else "Command received")
        if (command.isNotBlank()) dispatchCommand(command)
        try {
            startActivity(Intent(this, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP))
        } catch (_: Exception) {
            // Android may block background activity launches; the persistent notification remains available.
        }
    }

    private fun dispatchCommand(command: String) {
        sendBroadcast(Intent(ACTION_COMMAND).setPackage(packageName).putExtra(EXTRA_COMMAND, command))
        sendStatus("Command received — processing")
    }

    private fun sendStatus(status: String) {
        sendBroadcast(Intent(ACTION_STATUS).setPackage(packageName)
            .putExtra("status", status).putExtra(EXTRA_MODE, mode))
        val manager = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        manager.notify(NOTIFICATION_ID, buildNotification(status))
    }

    private fun createNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val channel = NotificationChannel(CHANNEL_ID, "DECEESPHERE AI voice assistant", NotificationManager.IMPORTANCE_LOW)
            channel.description = "Shown while wake-word listening is active"
            (getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager).createNotificationChannel(channel)
        }
    }

    private fun buildNotification(status: String = "Say “Hey Decee AI” to activate"): Notification {
        val openApp = PendingIntent.getActivity(
            this, 4107, Intent(this, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        return NotificationCompat.Builder(this, CHANNEL_ID)
            .setSmallIcon(android.R.drawable.ic_btn_speak_now)
            .setContentTitle("DECEESPHERE AI is listening")
            .setContentText(status)
            .setContentIntent(openApp)
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setCategory(NotificationCompat.CATEGORY_SERVICE)
            .build()
    }

    override fun onDestroy() {
        destroyed = true
        recognitionRunning = false
        try { speechRecognizer?.cancel(); speechRecognizer?.destroy() } catch (_: Exception) {}
        speechRecognizer = null
        try { unregisterReceiver(appPausedReceiver) } catch (_: Exception) {}
        (getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager).cancel(NOTIFICATION_ID)
        sendBroadcast(Intent(ACTION_STATUS).setPackage(packageName).putExtra("status", "Wake listening stopped").putExtra(EXTRA_MODE, "OFF"))
        super.onDestroy()
    }

    override fun onBind(intent: Intent?): IBinder? = null
}
