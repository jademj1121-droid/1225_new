export default async function handler(req, res) {
  // 只允许 POST
  if (req.method === "OPTIONS") {
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
    return res.status(204).end();
  }

  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method Not Allowed" });
  }

  const key = process.env.OPENAI_API_KEY;
  if (!key) {
    return res.status(500).json({ error: "Missing OPENAI_API_KEY" });
  }

  let payload;
  try {
    payload = req.body ?? {};
  } catch {
    return res.status(400).json({ error: "Invalid JSON" });
  }

  const personaPrompt = String(payload.personaPrompt || "").trim();
  const conversation = String(payload.conversation || "").trim();
  if (!conversation) return res.status(400).json({ error: "Missing conversation" });

  const prompt = [
    "你将根据用户给出的对话内容，生成 3 条可直接发送的中文回复。",
    "要求：每条尽量<=60字；符合人设语气；不要解释原因。",
    "只输出严格 JSON：{\"replies\":[\"...\",\"...\",\"...\"]}",
    `人设：${personaPrompt || "自然礼貌得体"}`,
    `对话：\n${conversation}`
  ].join("\n");

  try {
    const r = await fetch("https://api.openai.com/v1/responses", {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${key}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        model: "gpt-5.2",
        input: prompt
      })
    });

    const text = await r.text();
    if (!r.ok) {
      return res.status(500).json({ error: `OpenAI error ${r.status}`, detail: text });
    }

    const out = JSON.parse(text);
    const outputText = String(out.output_text || "").trim();

    // 尝试 JSON 解析
    const parsed = safeParseJson(outputText);
    if (parsed?.replies?.length) {
      return res.status(200).json({ replies: parsed.replies.slice(0, 3) });
    }

    // 兜底：按行拆
    const fallback = outputText.split("\n").map(s => s.trim()).filter(Boolean).slice(0, 3);
    return res.status(200).json({ replies: fallback });
  } catch (e) {
    return res.status(500).json({ error: e?.message || "Server exception" });
  }
}

function safeParseJson(text) {
  try {
    const cleaned = text
      .replace(/^```json\s*/i, "")
      .replace(/^```\s*/i, "")
      .replace(/```$/i, "")
      .trim();
    return JSON.parse(cleaned);
  } catch {
    return null;
  }
}
