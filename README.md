# DECEESPHERE AI

**A JARVIS-inspired personal AI assistant powered by DECEE NEXUS.**

A mobile-first Progressive Web App (PWA) designed to work in modern browsers and be installable on supported devices.

## Current capabilities

- Responsive JARVIS-inspired dark blue / cyan command-centre interface
- Separate backend reachability indicator, distinct from the phone's internet connection
- On-demand phone diagnostics using browser-exposed device and connection information
- AI chat through a Cloudflare Worker and Workers AI
- General-purpose answers with personal memory context
- Longer generated responses (up to 1,400 output tokens)
- Markdown formatting for assistant responses
- Browser speech recognition where supported
- Text-to-speech with voice selection and speech-speed controls
- Stop-speaking control
- Optional spoken command prefix: "Hey DECEESPHERE" while voice input is active
- Conversation history saved locally in the current browser (up to 40 messages)
- Up to ten recent messages are used as conversational context
- Retry action for failed AI requests without inserting an unanswered turn into chat history
- Clear-conversation control
- Quiet, explicit conversational memory controls backed by Cloudflare Workers KV (up to 30 entries per browser identity; no Memory Bank screen)
- Local task list with completion and deletion controls
- Natural-language task commands in chat and voice: add tasks, set simple today/tomorrow reminder times, list active tasks, complete tasks and delete tasks
- Browser notifications for due reminders while the app is open
- Installable PWA manifest and offline-cached app shell
- No AI provider API key in frontend code
- Phone readings are collected only when the user presses the scan control or explicitly asks the assistant to analyse the phone; readings are sent to the AI only for that requested analysis

## Native Android companion\n\nAn initial native Android diagnostics app is being added under `android/`. It can read internal storage capacity/free space, physical RAM totals/availability, battery percentage, device details, and recent app usage after the user grants Android Usage Access. Its first version is a separate app and does not yet bridge readings into the PWA chat. A GitHub Actions workflow builds a debug APK artifact.\n\n## Architecture

- `index.html`, `style.css`, `script.js`: browser interface and client features
- `manifest.webmanifest`: installable PWA metadata
- `service-worker.js`: static app-shell caching for offline launch
- `icon.svg`: application icon
- `worker.js`: Cloudflare Worker backend
- Chat endpoint: `https://deceesphere-ai-api.deceenexus.workers.dev/chat`
- Memory endpoint: `https://deceesphere-ai-api.deceenexus.workers.dev/memory`
- Health endpoint: `https://deceesphere-ai-api.deceenexus.workers.dev/health` (reports AI/KV binding configuration; it does not run a live model inference test)
- Workers AI binding: `AI`
- Workers KV binding: `MEMORY`

The browser never receives Cloudflare credentials.

## Memory, chat and task privacy

- A random browser identifier is stored in localStorage and used to associate memories with that browser.
- Memories persist in Cloudflare KV and are supplied to the assistant as relevant context.
- Each browser identity can save up to 30 memory items, each up to 240 characters.
- Conversation history and tasks are stored locally in this browser, not in Cloudflare.
- Users can explicitly save a note by saying `Remember that ...`, `Remember: ...`, `Keep in mind that ...`, or `Save this to memory: ...`. They can say `Forget ...` to remove one matching note, or `Forget everything` to clear saved notes. The memory store stays hidden from the interface.
- This is device-level identification, not an authenticated user account. Do not save passwords, financial details, health records, or other sensitive information.
- Clearing browser site data or localStorage can disconnect the browser from previous memories and erase local chat/tasks. There is no account recovery or cross-device sync yet.

## Conversational task commands

Use these explicit chat or voice phrases to manage the browser-local task list:

- `Remind me to revise Physics tomorrow at 6pm`
- `Add task: finish my presentation`
- `Show my tasks`
- `Complete task: finish my presentation`
- `Delete task: finish my presentation`

Simple reminder parsing supports `today` or `tomorrow` followed by an explicit time. If no time is provided, the task is saved without a notification time. Notifications still require permission and the app page to remain active; they are not guaranteed while the app is closed or suspended.

## Reminders and voice limitations

- Browser notification permission must be granted by the user.
- Reminder checks run while the app page is open. Browser background suspension means this version cannot guarantee alarms when the app is closed or the phone is asleep.
- Speech recognition depends on browser support, microphone permission and HTTPS.
- Text-to-speech voices depend on voices installed by the operating system/browser.
- "Hey DECEESPHERE" is a spoken prefix recognised during an active microphone session; it is not an always-listening background wake word.

## Phone diagnostics and privacy

The phone analysis panel reads only information exposed by the current browser, such as browser/platform identification, display size, online status, coarse processor-thread and memory hints where supported, browser storage estimates, network quality hints, and battery level/charging state only where the browser exposes the Battery Status API. Availability varies by browser and Android version. Browser storage quota is not the phone's total storage capacity. Processor threads and memory hints are not a full hardware benchmark.

A normal chat does not continuously collect phone telemetry. The user must press **RUN PHONE ANALYSIS** or explicitly request a phone/device scan in chat. The resulting readings are included in the AI request only for that requested analysis. A web app cannot reliably inspect CPU temperature, battery health, exact RAM usage, running processes, installed apps, or full device storage, and it cannot control Android system settings. Those capabilities require a native Android companion with separately granted permissions.

## Offline behavior

The service worker caches the app shell so the interface can open offline after its first successful load. AI chat, Cloudflare memory operations and notifications that need active page execution still require the relevant online/browser capabilities.

## Safeguards and usage

- The Worker limits incoming message length, conversation history and generated response length.
- A basic per-isolate request throttle is included for early testing. It is not production-grade distributed rate limiting.
- The API currently uses wildcard CORS to support SPCK preview and GitHub Pages. CORS is not authentication or access control.
- Workers AI usage is metered in Neurons. Check Cloudflare usage and billing before increasing usage.
- Do not upgrade to a paid plan unless you have decided to do so.

## Run it

1. Pull the latest `main` branch into SPCK Editor.
2. Serve the project over HTTPS (GitHub Pages is suitable) or use a local preview for basic interface work.
3. Open `index.html` in a supported browser.
4. Allow microphone permission for speech input.
5. Use the voice controls to choose an available voice and speech speed.
6. Add a task and optionally enable notifications.
7. In chat, try `Remember that I prefer concise explanations.` and then ask a question where that preference is relevant.
8. Try `Forget that I prefer concise explanations.` and confirm that the note is no longer used in later answers.

## Current limitations / next engineering stages

- No authenticated user accounts or cross-device sync.
- No live web-search retrieval integrated into AI responses.
- No native Android companion app or direct device-control actions. Phone diagnostics are limited to browser-exposed readings.
- No guaranteed background wake-word detection.
- Reminder delivery is not guaranteed while the app is closed or suspended.
- Camera/visual understanding and smart-home integrations are not implemented.

## Identity

- Project: DECEESPHERE AI
- Creator/brand: DECEE NEXUS
- Build: 0.4.0
