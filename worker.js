const MODEL = "@cf/google/gemma-4-26b-a4b-it";
const requestLog = new Map();

function corsHeaders(origin) {
  return {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "POST, GET, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Max-Age": "86400",
    "Vary": "Origin"
  };
}

function json(data, status, origin) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      ...corsHeaders(origin)
    }
  });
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
      return Response.json({ ok: true, service: "DECEESPHERE AI", provider: "Cloudflare Workers AI" }, {
        headers: { "Cache-Control": "no-store" }
      });
    }

    const origin = request.headers.get("Origin") || "*";

    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: corsHeaders(origin) });
    }

    if (request.method !== "POST" || url.pathname !== "/chat") {
      return json({ error: "Not found" }, 404, origin);
    }

    const ip = request.headers.get("CF-Connecting-IP") || "unknown";
    if (!withinRequestLimit(ip)) {
      return json({ error: "Too many requests. Please wait a minute and try again." }, 429, origin);
    }

    const length = Number(request.headers.get("Content-Length") || 0);
    if (length > 12_000) {
      return json({ error: "Message is too large. Please shorten it." }, 413, origin);
    }

    let body;
    try {
      body = await request.json();
    } catch {
      return json({ error: "Please send a valid JSON request." }, 400, origin);
    }

    if (!Array.isArray(body.messages) || body.messages.length === 0) {
      return json({ error: "A conversation message is required." }, 400, origin);
    }

    const messages = body.messages.slice(-8).map((message) => {
      if (!message || !["user", "assistant"].includes(message.role) || typeof message.content !== "string") {
        return null;
      }
      const content = message.content.trim();
      if (!content || content.length > 1200) return null;
      return { role: message.role, content };
    });

    if (messages.some((message) => message === null) || messages[messages.length - 1].role !== "user") {
      return json({ error: "The conversation format is invalid. Please try again." }, 400, origin);
    }

    const systemPrompt = [
      "You are DECEESPHERE AI, a helpful personal assistant powered by DECEE NEXUS.",
      "Help with learning, planning, creativity, technology, productivity and everyday questions.",
      "Be clear, accurate, friendly, practical and honest. Explain difficult ideas in simple steps when useful.",
      "Do not claim to access a device, account, file, website or real-time information unless a connected tool actually did so.",
      "Do not claim to remember information across sessions. The current chat history is temporary and supplied by the browser.",
      "The assistant identity is DECEESPHERE AI. Refer to the creator brand as DECEE NEXUS.",
      "If uncertain, say so rather than inventing facts."
    ].join(" ");

    try {
      const result = await env.AI.run(MODEL, {
        messages: [{ role: "system", content: systemPrompt }, ...messages],
        max_tokens: 256,
        temperature: 0.6,
        top_p: 0.9,
        chat_template_kwargs: { enable_thinking: false }
      });

      // Gemma's chat-completion response uses choices[0].message.content.
      // Keep result.response as a fallback for models using the Workers AI legacy shape.
      const reply = (
        result?.choices?.[0]?.message?.content ??
        result?.response ??
        result?.output_text ??
        ""
      ).trim();

      if (!reply) {
        console.error("Workers AI returned no text. Result keys:", Object.keys(result || {}));
        return json({ error: "The AI model did not provide text. Please try again." }, 502, origin);
      }
      return json({ reply, model: MODEL }, 200, origin);
    } catch (error) {
      console.error("Workers AI request failed:", error?.message || "Unknown error");
      return json({ error: "DECEESPHERE couldn't complete that request. Please try again shortly." }, 502, origin);
    }
  }
};