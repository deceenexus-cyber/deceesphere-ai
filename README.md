# DECEESPHERE AI

**A personal AI voice assistant powered by DECEE NEXUS.**

A mobile-first assistant interface designed to be edited and tested in SPCK Editor on Android.

## Current build

- Responsive dark blue / cyan assistant interface
- Real AI chat through a Cloudflare Worker
- Workers AI model: `@cf/google/gemma-4-26b-a4b-it`
- Browser speech recognition where supported
- Text-to-speech responses where supported
- Persistent memory bank backed by Cloudflare Workers KV
- Up to 30 saved memory items per browser identity, with delete controls
- Saved memories are included as context in AI chat requests
- No AI provider API key in the frontend

## Architecture

- `index.html`, `style.css`, `script.js`: browser interface
- `worker.js`: Cloudflare Worker backend
- Chat endpoint: `https://deceesphere-ai-api.deceenexus.workers.dev/chat`
- Memory endpoint: `https://deceesphere-ai-api.deceenexus.workers.dev/memory`
- Health endpoint: `https://deceesphere-ai-api.deceenexus.workers.dev/health`
- Workers AI binding: `AI`
- Workers KV binding: `MEMORY`

The browser never receives Cloudflare credentials.

## Memory and privacy

- A random browser identifier is stored in localStorage and used to associate memories with that browser.
- Memories persist in Cloudflare KV and are supplied to the assistant as relevant context.
- Each browser identity can save up to 30 memories, with a maximum of 240 characters each.
- Users can delete individual memories from the Memory Bank panel.
- This is device-level identification, not an authenticated user account. It is not suitable for passwords, financial details, health records, or other sensitive information.
- Clearing browser site data or localStorage can disconnect the browser from its previous memory key. There is no account recovery or cross-device sync yet.

## Usage and safeguards

- The Worker limits message length, conversation history and generated response length.
- A basic per-isolate request throttle is included for early testing. It is not a substitute for production-grade distributed rate limiting.
- The API currently uses wildcard CORS to support SPCK preview and GitHub Pages. CORS is not authentication or access control.
- Workers AI usage is metered in Neurons. Check the Cloudflare dashboard for current usage and billing details before increasing usage.
- Do not upgrade to a paid plan unless you have decided to do so.

## Run it

1. Pull the latest `main` branch into SPCK Editor.
2. Open `index.html` in the preview/browser.
3. Allow microphone permission if you want to use voice input.
4. Save a test memory in the Memory Bank.
5. Refresh the page and confirm the memory is still listed.
6. Ask DECEESPHERE a question that uses the saved detail.

Voice recognition support depends on the browser and may require HTTPS.

## Current limitations

- Chat transcript is temporary and held in the current browser session.
- Memory is associated with a browser identity, not a login account.
- No cross-device sync, authenticated accounts, web search, or Android device actions yet.

## Identity

- Project: DECEESPHERE AI
- Creator/brand: DECEE NEXUS
- Build: 0.3.0
