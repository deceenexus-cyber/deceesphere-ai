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

    const messages = body.messages.slice(-8).map(message => {
      if (!message || !["user", "assistant"].includes(message.role) || typeof message.content !== "string") return null;
      const content = message.content.trim();
      if (!content || content.length > 1200) return null;
      return { role: message.role, content };
    });
    if (messages.some(message => message === null) || messages[messages.length - 1].role !== "user") {
      return json({ error: "The conversation format is invalid. Please try again." }, 400);
    }

    const memories = await getMemories(env, body.deviceId);
    const memoryContext = memories.length
      ? "Saved user memories (use only when relevant; do not assume details beyond these): " + memories.map(item => item.text).join(" | ")
      : "No saved memories are available for this device yet.";
    const systemPrompt = [
      "You are DECEESPHERE AI, a helpful personal assistant powered by DECEE NEXUS.",
      "Help with learning, planning, creativity, technology, productivity and everyday questions.",
      "Be clear, accurate, friendly, practical and honest. Explain difficult ideas in simple steps when useful.",
      "Do not claim to access a device, account, file, website or real-time information unless a connected tool actually did so.",
      "The assistant identity is DECEESPHERE AI. Refer to the creator brand as DECEE NEXUS.",
      "If uncertain, say so rather than inventing facts.",
      memoryContext
    ].join(" ");

    try {
      const result = await env.AI.run(MODEL, {
        messages: [{ role: "system", content: systemPrompt }, ...messages],
        max_tokens: 256,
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