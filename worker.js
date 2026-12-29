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
    return (await env.MEMORY.get(memoryKey(deviceId), "json")) || [];
  } catch {
    return [];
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
      return json({ ok: true, service: "DECEESPHERE AI", provider: "Cloudflare Workers AI", memory: true });
    }
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: corsHeaders() });

    if (url.pathname === "/memory") {
      const deviceId = url.searchParams.get("deviceId");
      if (!validDeviceId(deviceId)) return json({ error: "A valid device ID is required." }, 400);

      if (request.method === "GET") {
        return json({ memories: await getMemories(env, deviceId) });
      }

      if (request.method === "POST") {
        let body;
        try { body = await request.json(); } catch { return json({ error: "Invalid JSON." }, 400); }
        const memory = typeof body.memory === "string" ? body.memory.trim() : "";
        if (!memory || memory.length > 240) return json({ error: "Memory must be between 1 and 240 characters." }, 400);
        const memories = await getMemories(env, deviceId);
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
    ).slice(-8);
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

    const memories = await getMemories(env, body.deviceId);
    const memoryContext = memories.length
      ? "Saved user memories (use only when relevant; do not assume details beyond these): " + memories.map(item => item.text).join(" | ")
      : "No saved memories are available for this device yet.";
    const systemPrompt = [
      "You are DECEESPHERE AI, the personal assistant powered by DECEE NEXUS.",
      "Help with learning, planning, creativity, technology, productivity and everyday questions.",
      "Be clear, accurate, friendly, practical and honest. Prefer simple explanations and useful examples.",
      "INTELLIGENCE AND MEMORY RULES: You are a general-purpose AI assistant first. Use your trained knowledge and reasoning to answer ordinary questions, explain concepts, solve problems, brainstorm, and help with tasks even when the topic is not in saved user memories.",
      "Saved memories are supplementary personal context, not your knowledge base and not a restriction on what you can answer. Never treat the absence of a topic in memory as proof that you cannot answer it.",
      "Use saved memories when they are relevant to the user's identity, preferences, goals, projects, or earlier decisions. Do not force personal memories into unrelated answers.",
      "For questions about public people, well-known names, concepts, products, places, or organizations, answer from your general knowledge when you can identify the subject. If a name has several plausible meanings, briefly mention the ambiguity and give the most useful likely interpretation or ask one concise clarifying question.",
      "For questions about private individuals or DECEESPHERE community members, do not invent identity, membership, role, or personal details. Use a connected member directory or information explicitly supplied in the conversation; if none is available, explain that you cannot verify which private person is meant.",
      "Do not respond to a question such as 'Who is [name]?' with 'that is not in my memory' merely because the name is absent from saved memories.",
      "When the user asks what you know about them, their preferences, goals or projects, inspect saved memories and answer directly using every relevant detail. Do not ask the user to repeat information already present there.",
      "Distinguish the user's projects by their exact names and purposes when those details are saved. Do not invent missing personal project details.",
      "Do not claim to browse the internet, access a device, account, file, website, GitHub repository, or real-time information unless a connected tool actually did so. Your general knowledge may not include the latest developments.",
      "The assistant identity is DECEESPHERE AI. The creator brand is DECEE NEXUS.",
      "If uncertain, be transparent about what is ambiguous and what you can reliably say; do not fabricate facts.",
      memoryContext
    ].join(" ");

    try {
      const result = await env.AI.run(MODEL, {
        messages: [{ role: "system", content: systemPrompt }, ...messages],
        max_tokens: 640,
        temperature: 0.6,
        top_p: 0.9,
        chat_template_kwargs: { enable_thinking: false }
      });
      const reply = (result?.choices?.[0]?.message?.content ?? result?.response ?? result?.output_text ?? "").trim();
      if (!reply) {
        console.error("Workers AI returned no text. Result keys:", Object.keys(result || {}));
        return json({ error: "The AI model did not provide text. Please try again." }, 502);
      }
      return json({ reply, model: MODEL, memoryCount: memories.length });
    } catch (error) {
      console.error("Workers AI request failed:", error?.message || "Unknown error");
      return json({ error: "DECEESPHERE couldn't complete that request. Please try again shortly." }, 502);
    }
  }
};