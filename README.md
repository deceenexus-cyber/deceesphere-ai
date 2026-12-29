# DECEESPHERE AI

**A personal AI voice assistant powered by DECEE NEXUS.**

A mobile-first assistant interface designed to be edited and tested in SPCK Editor on Android.

## Current build

- Responsive dark blue / cyan assistant interface
- Real AI chat through a secure Cloudflare Worker
- Workers AI model: `@cf/google/gemma-4-26b-a4b-it`
- Temporary conversation context held in the browser session
- Browser speech recognition where supported
- Text-to-speech responses where supported
- No AI provider API key in the frontend

## Architecture

- `index.html`, `style.css`, `script.js`: browser interface
- `worker.js`: Cloudflare Worker backend
- Worker endpoint: `https://deceesphere-ai-api.deceenexus.workers.dev/chat`
- AI is called through the Worker AI binding; the browser never receives Cloudflare credentials.

## Usage and safeguards

- The Worker limits message length, conversation history and generated response length.
- A basic per-isolate request throttle is included for early testing. It is not a substitute for production-grade distributed rate limiting.
- The Worker currently allows the GitHub Pages origin and common local SPCK preview origins. If your preview uses a different origin, update the allowlist in `worker.js` and redeploy.
- Workers AI usage is metered in Neurons. The Free Workers plan includes 10,000 Neurons per day. On a Paid Workers plan, usage above the daily free allocation is billed. Monitor usage in the Cloudflare dashboard.
- Do not upgrade to a paid plan unless you have decided to do so.

## Run it

1. Pull the latest `main` branch into SPCK Editor.
2. Open `index.html` in the preview/browser.
3. Allow microphone permission if you want to use voice input.
4. Send a short test message to check the AI connection.

Voice recognition support depends on the browser and may require HTTPS.

## Current limitations

- Conversation history is temporary and held in the current browser session; it is not durable personal memory.
- The assistant cannot access phone apps or perform Android actions yet.
- Web search, external tools, user accounts and long-term memory are not connected yet.

## Identity

- Project: DECEESPHERE AI
- Creator/brand: DECEE NEXUS
- Build: 0.2.0
