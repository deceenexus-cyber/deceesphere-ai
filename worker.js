const MODEL = "@cf/google/gemma-4-26b-a4b-it";
const requestLog = new Map();

function corsHeaders() {
  return {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "POST, GET, DELETE, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Max-Age": "86400",
    "Vary": "Origin"
  };
}

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...corsHeaders() }
  });
}

function validDeviceId(value) {
  return typeof value === "string" && /^[a-f0-9-]{36}$/i.test(value);
}

function memoryKey(deviceId) {
  return `device:${deviceId}:memories`;
}

async function getMemories(env, deviceId) {
  if (!validDeviceId(deviceId)) return [];
  try {
    const stored = await env.MEMORY.get(memoryKey(deviceId), "json");
    return Array.isArray(stored) ? stored.filter(item =>
      item && typeof item.id === "string" && typeof item.text === "string"
    ) : [];
  } catch (error) {
    console.error("Memory read failed:", error?.message || "Unknown error");
    return null;
  }
}

function withinRequestLimit(ip) {
  const now = Date.now();
  const entry = requestLog.get(ip);
  if (!entry || now - entry.start > 60_000) {
    requestLog.set(ip, { start: now, count: 1 });
    return true;
  }
  if (entry.count >= 8) return false;
  entry.count += 1;
  return true;
}


export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (request.method === "GET" && url.pathname === "/health") {
      const aiConfigured = Boolean(env.AI);
      const memoryConfigured = Boolean(env.MEMORY);
      return json({
        ok: aiConfigured,
        service: "DECEESPHERE AI",
        provider: "Cloudflare Workers AI",
        aiConfigured,
        memoryConfigured,
        check: "binding configuration only; model inference and KV writes are not tested"
      }, aiConfigured ? 200 : 503);
    }
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: corsHeaders() });

    if (url.pathname === "/memory") {
      const deviceId = url.searchParams.get("deviceId");
      if (!validDeviceId(deviceId)) return json({ error: "A valid device ID is required." }, 400);

      if (request.method === "GET") {
        const memories = await getMemories(env, deviceId);
        if (!memories) return json({ error: "Memory is temporarily unavailable. Your saved information has not been changed." }, 503);
        return json({ memories });
      }

      if (request.method === "POST") {
        let body;
        try { body = await request.json(); } catch { return json({ error: "Invalid JSON." }, 400); }
        const memory = typeof body.memory === "string" ? body.memory.trim() : "";
        if (!memory || memory.length > 240) return json({ error: "Memory must be between 1 and 240 characters." }, 400);
        const memories = await getMemories(env, deviceId);
        if (!memories) return json({ error: "Memory is temporarily unavailable. Please try again shortly." }, 503);
        if (memories.some(item => item.text.toLowerCase() === memory.toLowerCase())) {
          return json({ memories, message: "That memory is already saved." });
        }
        if (memories.length >= 30) return json({ error: "Memory bank is full. Delete an old memory first." }, 400);
        memories.push({ id: crypto.randomUUID(), text: memory, createdAt: new Date().toISOString() });
        await env.MEMORY.put(memoryKey(deviceId), JSON.stringify(memories));
        return json({ memories, message: "Memory saved." });
      }

      if (request.method === "DELETE") {
        let body;
        try { body = await request.json(); } catch { return json({ error: "Invalid JSON." }, 400); }
        const memories = await getMemories(env, deviceId);
        if (!memories) return json({ error: "Memory is temporarily unavailable. Nothing was deleted." }, 503);
        const next = body.clearAll ? [] : memories.filter(item => item.id !== body.id);
        await env.MEMORY.put(memoryKey(deviceId), JSON.stringify(next));
        return json({ memories: next, message: body.clearAll ? "All memories cleared." : "Memory deleted." });
      }
      return json({ error: "Method not allowed." }, 405);
    }

    if (request.method !== "POST" || url.pathname !== "/chat") return json({ error: "Not found" }, 404);

    const ip = request.headers.get("CF-Connecting-IP") || "unknown";
    if (!withinRequestLimit(ip)) return json({ error: "Too many requests. Please wait a minute and try again." }, 429);
    const length = Number(request.headers.get("Content-Length") || 0);
    if (length > 12_000) return json({ error: "Message is too large. Please shorten it." }, 413);

    let body;
    try { body = await request.json(); } catch { return json({ error: "Please send a valid JSON request." }, 400); }
    if (!Array.isArray(body.messages) || body.messages.length === 0) return json({ error: "A conversation message is required." }, 400);

    // Keep only valid, alternating user/assistant turns. The model chat
    // template must begin with a user message and end with the current user message.
    const candidates = body.messages.filter(message =>
      message && ["user", "assistant"].includes(message.role) &&
      typeof message.content === "string" &&
      message.content.trim().length > 0 &&
      message.content.trim().length <= 1200
    ).slice(-10);
    while (candidates.length && candidates[0].role !== "user") candidates.shift();
    const messages = [];
    for (const message of candidates) {
      const content = message.content.trim();
      if (messages.length && messages[messages.length - 1].role === message.role) {
        // Keep the newest message when two consecutive roles are identical.
        messages[messages.length - 1] = { role: message.role, content };
      } else {
        messages.push({ role: message.role, content });
      }
    }
    if (!messages.length || messages[0].role !== "user" ||
        messages[messages.length - 1].role !== "user") {
      return json({ error: "Please start a new message and try again." }, 400);
    }
    // If trimming produced an assistant at the end, discard it defensively.
    while (messages.length && messages[messages.length - 1].role !== "user") messages.pop();

    const loadedMemories = await getMemories(env, body.deviceId);
    const memoryAvailable = Array.isArray(loadedMemories);
    const memories = memoryAvailable ? loadedMemories : [];
    const memoryContext = memories.length
      ? "Saved user memories (use only when relevant; do not assume details beyond these): " + memories.map(item => item.text).join(" | ")
      : "No saved memories are available to use for this request.";
    const systemPrompt = [
      "You are DECEESPHERE AI, the personal assistant powered by DECEE NEXUS.",
      "Help with learning, planning, creativity, technology, productivity and everyday questions.",
      "Be clear, accurate, friendly, practical and honest. Prefer simple explanations and useful examples.",
      "You are a general-purpose AI assistant first. Use your trained knowledge and reasoning for ordinary questions even when they are not in saved memories.",
      "Saved memories are supplementary personal context, not your knowledge base or a restriction on what you can answer. Use them only when relevant to the user's identity, preferences, goals, projects or earlier decisions.",
      "For questions about public people, names, concepts, products, places and organizations, answer from general knowledge when you can identify the subject. For private people or DECEESPHERE community members, never invent identity or membership details.",
      "For ordinary educational, factual, explanatory, creative and technical questions, answer naturally and directly from your knowledge. Do not begin with disclaimers about browsing or live search when the question does not require current information.",
      "Only mention that live browsing or verification is unavailable when the user explicitly requests a real-time web search, current news, latest prices, live status or other information that genuinely requires up-to-date sources. In that case, state the limitation briefly, then still provide any useful background you can.",
      "Never claim to have searched Google, browsed the web or checked a live source unless an available connected tool actually performed that action. Never invent citations or sources.",
      "When the user asks what you know about them, inspect saved memories and answer directly using relevant details. Do not ask them to repeat information already saved.",
      "Do not claim to access a device, account, file, website, GitHub repository or live information unless a connected tool actually did so.",
      "The assistant identity is DECEESPHERE AI. The creator brand is DECEE NEXUS.",
      "Use the recent conversation as active context. Resolve short follow-ups, pronouns and references such as 'it', 'that one', 'the second option' or 'continue' from the preceding turns when the reference is clear. Do not ask the user to repeat details already present in the recent conversation.",
      "Treat the latest user message as the main request, but preserve relevant constraints, decisions and unfinished tasks from earlier turns. If multiple references are plausible, ask one concise clarification instead of guessing.",
      "Give complete answers. For explanations, include a short conclusion and finish every sentence and list item; do not stop mid-sentence. Use enough detail to answer the question, but avoid unnecessary repetition.",
      "If uncertain, explain what is ambiguous rather than fabricating facts.",
      memoryContext
    ].join(" ");

    try {
      const conversation = [
        { role: "system", content: systemPrompt },
        ...messages
      ];
      const result = await env.AI.run(MODEL, {
        messages: conversation,
        max_tokens: 1400,
        temperature: 0.6,
        top_p: 0.9,
        chat_template_kwargs: { enable_thinking: false }
      });

      const reply = (result?.choices?.[0]?.message?.content ?? result?.response ?? result?.output_text ?? "").trim();
      if (!reply) {
        console.error("Workers AI returned no text. Result keys:", Object.keys(result || {}));
        return json({ error: "The AI model did not provide text. Please try again." }, 502);
      }
      return json({ reply, model: MODEL, memoryCount: memories.length, memoryAvailable });
    } catch (error) {
      console.error("Workers AI request failed:", error?.message || "Unknown error");
      return json({ error: "DECEESPHERE couldn't complete that request. Please try again shortly." }, 502);
    }
  }
};