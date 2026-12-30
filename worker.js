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

async function searchFreeKnowledge(query) {
  const endpoint = new URL("https://en.wikipedia.org/w/api.php");
  endpoint.searchParams.set("action", "query");
  endpoint.searchParams.set("generator", "search");
  endpoint.searchParams.set("gsrsearch", query.slice(0, 300));
  endpoint.searchParams.set("gsrlimit", "5");
  endpoint.searchParams.set("prop", "extracts|info");
  endpoint.searchParams.set("exintro", "1");
  endpoint.searchParams.set("explaintext", "1");
  endpoint.searchParams.set("inprop", "url");
  endpoint.searchParams.set("format", "json");
  endpoint.searchParams.set("origin", "*");

  const response = await fetch(endpoint, {
    headers: {
      "Accept": "application/json",
      "User-Agent": "DECEESPHERE-AI/1.0 (personal learning assistant)"
    },
    signal: AbortSignal.timeout(7000)
  });
  if (!response.ok) throw new Error("Knowledge search returned HTTP " + response.status);
  const data = await response.json();
  const pages = Object.values(data?.query?.pages || {}).slice(0, 5);
  return pages.map(page => ({
    title: page.title || "Untitled",
    url: page.fullurl || ("https://en.wikipedia.org/?curid=" + page.pageid),
    description: page.extract || ""
  })).filter(page => page.description);
}

function getKnowledgeQuery(message) {
  const text = message.trim();
  const explicit = /^(please\\s+)?(search|google|browse|look up|find online|check online|research online)\\b/i.test(text);
  const current = /\\b(latest|current|currently|today|tonight|yesterday|recent|this week|this month|2026|2027|now)\\b/i.test(text);
  if (!explicit && !current) return null;
  return text
    .replace(/^(please\\s+)?(search( the web)?( for)?|google|browse( for)?|look up|find online|check online|research online)\\s*/i, "")
    .trim() || text;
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
      "You are a general-purpose AI assistant first. Use your trained knowledge and reasoning for ordinary questions even when they are not in saved memories.",
      "Saved memories are supplementary personal context, not your knowledge base or a restriction on what you can answer. Use them only when relevant to the user's identity, preferences, goals, projects or earlier decisions.",
      "For questions about public people, names, concepts, products, places and organizations, answer from general knowledge when you can identify the subject. For private people or DECEESPHERE community members, never invent identity or membership details.",
      "Use the web_search tool when the user asks you to search/browse/check online, or when the answer depends on current, recent, changing or otherwise up-to-date information. Do not use it for ordinary stable knowledge questions that you can answer reliably.",
      "When you use web_search, base current factual claims on the returned results. Mention uncertainty if sources are weak or conflicting. Include useful source links in Markdown as [Source title](URL). Never invent sources or URLs.",
      "If web search is unavailable or fails, say that live search could not be completed and clearly distinguish your general-knowledge answer from verified current information.",
      "When the user asks what you know about them, inspect saved memories and answer directly using relevant details. Do not ask them to repeat information already saved.",
      "Do not claim to access a device, account, file, website, GitHub repository or live information unless a connected tool actually did so.",
      "The assistant identity is DECEESPHERE AI. The creator brand is DECEE NEXUS.",
      "If uncertain, explain what is ambiguous rather than fabricating facts.",
      memoryContext
    ].join(" ");

    try {
      const lastUserMessage = messages[messages.length - 1].content;
      const knowledgeQuery = getKnowledgeQuery(lastUserMessage);
      let sources = [];
      let knowledgeContext = "";
      if (knowledgeQuery) {
        try {
          const pages = await searchFreeKnowledge(knowledgeQuery);
          sources = pages.map(page => ({ title: page.title, url: page.url }));
          knowledgeContext = pages.length
            ? "Free reference lookup results from Wikipedia (not a full web search; may not include breaking news):\\n" +
              pages.map((page, index) => (index + 1) + ". " + page.title + "\\n" + page.description.slice(0, 1800) + "\\nSource: " + page.url).join("\\n\\n")
            : "The free reference lookup returned no matching Wikipedia articles. Do not claim a full web search was completed. Answer from general knowledge only if appropriate and state that no live web search was available.";
        } catch (searchError) {
          console.error("Free knowledge lookup failed:", searchError?.message || "Unknown error");
          knowledgeContext = "The free reference lookup failed. Do not claim a live web search was completed. Answer from general knowledge only if appropriate and be transparent about current facts.";
        }
      }

      const conversation = [
        { role: "system", content: systemPrompt + (knowledgeContext ? "\\n\\n" + knowledgeContext : "") },
        ...messages
      ];
      const result = await env.AI.run(MODEL, {
        messages: conversation,
        max_tokens: knowledgeQuery ? 900 : 640,
        temperature: 0.6,
        top_p: 0.9,
        chat_template_kwargs: { enable_thinking: false }
      });

      const reply = (result?.choices?.[0]?.message?.content ?? result?.response ?? result?.output_text ?? "").trim();
      if (!reply) {
        console.error("Workers AI returned no text. Result keys:", Object.keys(result || {}));
        return json({ error: "The AI model did not provide text. Please try again." }, 502);
      }
      return json({ reply, sources, model: MODEL, memoryCount: memories.length });
    } catch (error) {
      console.error("Workers AI request failed:", error?.message || "Unknown error");
      return json({ error: "DECEESPHERE couldn't complete that request. Please try again shortly." }, 502);
    }
  }
};