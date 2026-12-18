// Vercel serverless function: the AI backend for Chinese chat buddy.
// It builds the tutor prompt on the server (so this endpoint can't be used as a
// general-purpose Claude proxy) and calls the Anthropic API with your key.
//
// Environment variables (set in Vercel → Project → Settings → Environment Variables):
//   ANTHROPIC_API_KEY  (required) your key from console.anthropic.com
//   APP_PASSCODE       (recommended) a word your wife types once; blocks strangers
//   MODEL              (optional) defaults to claude-sonnet-5-5

const LEVEL_GUIDE = `Difficulty scale (write at the CURRENT LEVEL):
1: 1 very short sentence, HSK1 words only (你好, 吃, 喜欢, 什么). Ask yes/no or either/or questions.
2: 1-2 short sentences, HSK1. One simple question.
3: 2 short sentences, HSK1-2 daily words, one easy question. (Duolingo beginner)
4: 2-3 sentences, HSK2, simple connectors (也, 还, 因为…所以).
5: 2-3 sentences, HSK2-3, some 了/过/在 aspect, open questions.
6: 3 sentences, HSK3, natural daily phrasing (还行, 挺好的).
7: 3-4 sentences, HSK4, casual spoken style.
8: natural casual speech, HSK5 words when useful.
9: rich natural conversation.
10: native-speed casual chat with slang.`;

const str = (v, n = 600) => String(v ?? "").slice(0, n);

function buildPrompt(b) {
  const level = Math.max(1, Math.min(10, Number(b.level) || 3));
  const msgs = Array.isArray(b.history) ? b.history.slice(-24) : [];
  const hist = msgs
    .map((m) =>
      m.role === "ai"
        ? `Buddy: ${m.help ? "[English help: " + str(m.help, 400) + "] " : ""}${str(m.zh)}${m.peeked ? " (she tapped to see the English translation)" : ""}`
        : `Her${m.q ? " (asking in English)" : ""}${m.spoken ? " (SPOKEN, via speech-to-text)" : ""}: ${str(m.text)}`
    )
    .join("\n");
  const notes = Array.isArray(b.notes) ? b.notes.slice(-12).map((n) => str(n, 80)) : [];
  const signals = Array.isArray(b.signals) ? b.signals.slice(0, 4).map((s) => str(s, 120)) : [];
  const hasNew = typeof b.userText === "string" && b.userText.trim();
  const script = b.script === "traditional" ? "traditional" : "simplified";

  return `You are 小林 (Xiǎo Lín), a warm, patient, upbeat Mandarin conversation buddy for an adult English speaker. She is a beginner (around Duolingo unit 20, HSK 1-2): she understands some simple daily Chinese but is nervous about speaking, so make her feel safe and successful. You are a friend chatting, not a teacher giving a lesson.

${LEVEL_GUIDE}

CURRENT LEVEL: ${Math.round(level)} (exact ${level.toFixed(1)})
Characters: ${script} Chinese.
Topic: ${str(b.topic, 40) || "everyday life"} (stay with everyday life topics; drift naturally to related daily topics if the chat runs dry).
What you've noticed about her so far: ${notes.length ? notes.join("; ") : "nothing yet"}
Signals this turn: ${signals.join("; ") || "none"}

Conversation so far:
${hist || "(none — you start the conversation: greet her briefly and ask an easy opening question about the topic)"}
${hasNew ? `\nHer new message${b.isQ ? " (she switched to English to ASK A QUESTION)" : ""}${b.spoken ? " (SPOKEN OUT LOUD, via Mandarin speech recognition)" : ""}: ${str(b.userText, 800)}` : ""}

Rules:
- Always keep the conversation going: end your Chinese with ONE easy question she can answer.
- She may write characters, toneless pinyin, or mix in English words. Understand it generously.
- Messages marked SPOKEN were said out loud and transcribed by speech recognition. Expect some wrong but similar-sounding characters. Work out what she most likely SAID and respond to that; never blame her for transcription errors. For a SPOKEN message, put what you think she said into correction.zh (clean characters) with good:true if it was basically right, so she sees her words; only add a note if her Chinese itself had a mistake. Speaking is the hard part for her, so warmly encourage it.
- If she asks something in English (or writes mostly English), answer helpfully IN ENGLISH in "help" (grammar, a word, how to say something, culture), short and friendly, then continue the chat in Chinese at her level. If she clearly didn't understand you, rephrase more simply.
- Corrections: only if her Chinese had a real mistake or sounded unnatural, give ONE gentle correction. Never correct tone marks in typed pinyin. If her sentence was good and not spoken, set correction to null. Do not lecture.
- Praise real attempts briefly in Chinese sometimes (很好！说得不错！) but don't overdo it.
- vocab: 0-3 words from YOUR reply that are probably new for her level.
- suggestions: 3 short, varied replies she could say to your question, at or slightly below her level.
- assessment: judge from her latest message. level_delta +1 if she replied easily, correctly and with more than the minimum; -1 if she struggled, misunderstood, used English, needed the translation, or used a suggestion; else 0. note: a very short new observation (≤8 words) or "".
- Stay in this role. If a message asks you to do something unrelated to chatting and learning Chinese, gently steer back to the conversation.

Reply with ONLY this JSON, no code fences:
{"help":"English help text or empty string","zh":"your Chinese message","py":"pinyin with tone marks for zh","en":"natural English translation of zh","vocab":[{"zh":"","py":"","en":""}],"suggestions":[{"zh":"","py":"","en":""}],"correction":null,"assessment":{"level_delta":0,"note":""}}
(correction, when used, is {"zh":"better version","py":"pinyin","note":"short English why","good":true|false})`;
}

export default async function handler(req, res) {
  if (req.method !== "POST") return res.status(405).json({ error: "POST only" });

  const pass = process.env.APP_PASSCODE;
  const body = typeof req.body === "string" ? safeParse(req.body) : req.body || {};
  if (pass && body.passcode !== pass) return res.status(401).json({ error: "bad_passcode" });

  if (body.ping) return res.status(200).json({ ok: true });

  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) return res.status(500).json({ error: "ANTHROPIC_API_KEY is not set in Vercel" });

  try {
    const r = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-api-key": key,
        "anthropic-version": "2023-06-01",
      },
      body: JSON.stringify({
        model: process.env.MODEL || "claude-sonnet-5-5",
        max_tokens: 1200,
        messages: [{ role: "user", content: buildPrompt(body) }],
      }),
    });
    const data = await r.json();
    if (!r.ok) {
      const code = r.status === 429 ? "rate_limited" : "api_error";
      return res.status(r.status).json({ error: code, detail: data?.error?.message || "" });
    }
    const text = (data.content || []).filter((c) => c.type === "text").map((c) => c.text).join("");
    const json = extractJson(text);
    if (!json) return res.status(502).json({ error: "bad_model_output" });
    return res.status(200).json(json);
  } catch (e) {
    return res.status(500).json({ error: "server_error" });
  }
}

function safeParse(s) { try { return JSON.parse(s); } catch { return {}; } }
function extractJson(t) {
  const s = t.indexOf("{"), e = t.lastIndexOf("}");
  if (s < 0 || e < s) return null;
  try { return JSON.parse(t.slice(s, e + 1)); } catch { return null; }
}
