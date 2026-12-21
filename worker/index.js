const corsHeaders = (origin) => ({
  "Access-Control-Allow-Origin": origin || "null",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, X-App-Code",
  "Vary": "Origin"
});

export default {
  async fetch(request, env) {
    const origin = request.headers.get("Origin") || "";
    const allowed = (env.ALLOWED_ORIGIN || "").trim();
    const corsOrigin = allowed || origin || "*";
    const headers = corsHeaders(corsOrigin);

    if (allowed && origin !== allowed) return new Response("Origin not allowed", { status: 403 });
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers });
    const url = new URL(request.url);
    if (url.pathname !== "/api/chat" || request.method !== "POST") {
      return new Response("Not found", { status: 404, headers });
    }
    if (!env.OPENAI_API_KEY || !env.SHIV_AI_ACCESS_CODE) {
      return json({ error: "Backend is not configured. Add the required Worker secrets." }, 500, headers);
    }
    if (request.headers.get("X-App-Code") !== env.SHIV_AI_ACCESS_CODE) {
      return json({ error: "Access code incorrect. Check Settings." }, 401, headers);
    }

    let body;
    try { body = await request.json(); }
    catch { return json({ error: "Invalid JSON body." }, 400, headers); }

    if (!Array.isArray(body.messages) || body.messages.length < 1 || body.messages.length > 20) {
      return json({ error: "Send between 1 and 20 chat messages." }, 400, headers);
    }
    const messages = [];
    for (const m of body.messages) {
      if (!m || !["user", "assistant"].includes(m.role) || typeof m.content !== "string" || !m.content.trim() || m.content.length > 6000) {
        return json({ error: "Invalid message format or message too long." }, 400, headers);
      }
      messages.push({ role: m.role, content: m.content.trim() });
    }

    const style = ["smart", "concise", "detailed"].includes(body.style) ? body.style : "smart";
    const language = body.hinglish === false
      ? "Reply in clear English unless the user requests another language."
      : "Reply naturally in Hinglish (Hindi + English in Roman script). Match the user's language if they clearly use Hindi, Marathi or English.";
    const stylePrompt = style === "concise" ? "Keep answers concise and direct." :
      style === "detailed" ? "Explain step by step with useful examples when appropriate." :
      "Be smart, friendly, practical and conversational. Be concise for casual questions and detailed when the question needs it.";
    const instructions = `You are SHIV AI, a helpful personal daily assistant. ${language} ${stylePrompt}
Answer casual questions naturally. Be honest about uncertainty and do not invent current facts. For medical, legal, financial or safety topics, give careful general information and encourage appropriate professional help where needed. Never claim you can control the user's phone or apps unless a connected capability actually exists.`;

    try {
      const upstream = await fetch("https://api.openai.com/v1/responses", {
        method: "POST",
        headers: { "Authorization": `Bearer ${env.OPENAI_API_KEY}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          model: env.OPENAI_MODEL || "gpt-6.3-astra",
          instructions,
          input: messages.map(m => ({ role: m.role, content: m.content })),
          max_output_tokens: 1200
        })
      });
      const data = await upstream.json();
      if (!upstream.ok) {
        const msg = data?.error?.message || "AI provider request failed.";
        return json({ error: msg }, upstream.status >= 500 ? 502 : upstream.status, headers);
      }
      const reply = extractText(data);
      if (!reply) return json({ error: "No text response was returned." }, 502, headers);
      return json({ reply }, 200, headers);
    } catch (e) {
      return json({ error: "Could not connect to AI provider. Try again." }, 502, headers);
    }
  }
};

function extractText(data) {
  if (typeof data.output_text === "string" && data.output_text.trim()) return data.output_text.trim();
  const parts = [];
  for (const item of data.output || []) {
    if (item.type === "message") {
      for (const c of item.content || []) if (c.type === "output_text" && c.text) parts.push(c.text);
    }
  }
  return parts.join("\n").trim();
}
function json(value, status, headers) {
  return new Response(JSON.stringify(value), {
    status,
    headers: { ...headers, "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" }
  });
}
