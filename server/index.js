import dotenv from "dotenv";
dotenv.config({ path: ".env.local" });
import express from "express";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { GoogleGenAI } from "@google/genai";

const app = express();
app.set("trust proxy", 1);
app.use(express.json({ limit: "50mb" }));

function createRateLimiter({ limit, windowMs, message }) {
  const clients = new Map();
  let lastCleanup = Date.now();
  return (req, res, next) => {
    const now = Date.now();
    if (now - lastCleanup > windowMs) {
      for (const [key, value] of clients) if (now >= value.resetAt) clients.delete(key);
      lastCleanup = now;
    }
    const key = req.ip || req.socket.remoteAddress || "unknown";
    let bucket = clients.get(key);
    if (!bucket || now >= bucket.resetAt) {
      bucket = { count: 0, resetAt: now + windowMs };
      clients.set(key, bucket);
    }
    if (bucket.count >= limit) {
      res.set("Retry-After", String(Math.max(1, Math.ceil((bucket.resetAt - now) / 1000))));
      return res.status(429).json({ error: message });
    }
    bucket.count += 1;
    return next();
  };
}
const chatRateLimit = createRateLimiter({ limit: 60, windowMs: 60_000, message: "Too many tutor requests. Please wait a minute and try again." });
const testRateLimit = createRateLimiter({ limit: 10, windowMs: 15 * 60_000, message: "Too many test-paper requests. Please wait and try again." });
const PORT = Number(process.env.PORT || process.env.AI_SERVER_PORT || 3001);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const MODEL = process.env.GEMINI_MODEL || "gemini-3.5-flash-lite";
const FALLBACK_MODELS = (process.env.GEMINI_FALLBACK_MODELS || "gemini-3.8-flash").split(",").map((model) => model.trim()).filter(Boolean);

app.get("/api/health", (_req, res) => res.json({ ok: true, configured: Boolean(process.env.GEMINI_API_KEY), provider: "Gemini" }));

async function generateWithFallback(contents, systemInstruction, maxOutputTokens = 1200) {
  const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
  const modelsToTry = [MODEL, ...FALLBACK_MODELS.filter((model) => model !== MODEL)];
  let lastError;
  for (const model of modelsToTry) {
    try {
      const result = await ai.models.generateContent({ model, contents, config: { systemInstruction, temperature: 0.35, maxOutputTokens } });
      if (result.text?.trim()) return result.text.trim();
      throw new Error("Gemini returned an empty answer.");
    } catch (error) {
      lastError = error;
      if (![429, 500, 502, 503, 504].includes(Number(error?.status))) throw error;
      console.warn(`Gemini model ${model} unavailable (HTTP ${error?.status}); trying fallback if available.`);
    }
  }
  throw lastError || new Error("All configured Gemini models are unavailable.");
}

app.post("/api/chat", chatRateLimit, async (req, res) => {
  if (!process.env.GEMINI_API_KEY) return res.status(503).json({ error: "Gemini API key is not configured." });
  const incoming = req.body?.messages;
  if (!Array.isArray(incoming) || incoming.length === 0 || incoming.length > 20) return res.status(400).json({ error: "Send between 1 and 20 chat messages." });
  try {
    const contents = incoming.map((message) => {
      if (!["user", "assistant"].includes(message?.role) || typeof message?.text !== "string") throw new Error("Invalid message format.");
      return { role: message.role === "assistant" ? "model" : "user", parts: [{ text: message.text.slice(0, 8000) }] };
    });
    const answer = await generateWithFallback(contents, "You are MindWave, a patient university-level tutor. Give accurate, clearly organized explanations in readable plain text. Never output raw HTML, JSX, UI tags or raw LaTeX. Use Unicode maths where useful. Acknowledge uncertainty and do not invent facts.");
    res.json({ answer });
  } catch (error) {
    console.error("Gemini chat failed:", error?.message || error);
    res.status(502).json({ error: error?.message || "Gemini could not answer right now." });
  }
});

app.post("/api/self-test/generate", testRateLimit, async (req, res) => {
  if (!process.env.GEMINI_API_KEY) return res.status(503).json({ error: "Gemini API key is not configured. Check the server environment settings." });
  const files = req.body?.files || req.body?.images;
  if (!Array.isArray(files) || files.length < 1 || files.length > 5) return res.status(400).json({ error: "Upload between 1 and 5 study files (PDF or images)." });
  try {
    const parts = files.map((dataUrl) => {
      if (typeof dataUrl !== "string" || dataUrl.length > 9_000_000) throw new Error("Each PDF or image must be under approximately 6 MB.");
      const match = dataUrl.match(/^data:(application\/pdf|image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=]+)$/);
      if (!match) throw new Error("Only PDF, PNG, JPG and WebP files are supported.");
      return { inlineData: { mimeType: match[1], data: match[2] } };
    });
    parts.push({ text: `Study all uploaded PDFs and images carefully. Create exactly 10 distinct, fair multiple-choice questions using ONLY information supported by the supplied material. Cover key ideas and vary difficulty from basic to challenging. Each question must have exactly 4 plausible options and exactly one correct answer. Do not introduce outside facts. Return ONLY valid JSON with this exact shape: {"questions":[{"question":"...","options":["...","...","...","..."],"correctAnswer":0,"explanation":"..."}]}. correctAnswer must be a zero-based integer from 0 to 3. Keep explanations concise and grounded in the supplied material. No markdown fences or text outside JSON.` });
    const raw = await generateWithFallback([{ role: "user", parts }], "You create accurate exam practice papers strictly from user-provided study images. Output only the requested JSON object, with no markdown.", 3500);
    const cleaned = raw.replace(/^\s*\`\`\`(?:json)?\s*/i, "").replace(/\s*\`\`\`\s*$/, "");
    const parsed = JSON.parse(cleaned);
    if (!Array.isArray(parsed.questions) || parsed.questions.length !== 10) throw new Error("The generated paper did not contain exactly 10 questions. Please try again.");
    for (const q of parsed.questions) {
      if (typeof q.question !== "string" || !Array.isArray(q.options) || q.options.length !== 4 || !Number.isInteger(q.correctAnswer) || q.correctAnswer < 0 || q.correctAnswer > 3 || typeof q.explanation !== "string") throw new Error("The generated question paper had an invalid format. Please try again.");
    }
    res.json({ questions: parsed.questions });
  } catch (error) {
    console.error("Self-test generation failed:", error?.message || error);
    res.status(502).json({ error: error?.message || "Could not generate a paper from those images. Try clearer images." });
  }
});

app.use(express.static(path.resolve(__dirname, "../dist")));
app.get(/.*/, (_req, res) => res.sendFile(path.resolve(__dirname, "../dist/index.html")));

app.use((error, _req, res, _next) => {
  if (error?.type === "entity.too.large") return res.status(413).json({ error: "The uploaded study files are too large. Use smaller files and try again." });
  console.error("Request processing failed:", error?.message || error);
  return res.status(400).json({ error: "The request could not be processed." });
});

app.listen(PORT, "0.0.0.0", () => {
  console.log(`MindWave server listening on port ${PORT}`);
  console.log(`Gemini API key: ${process.env.GEMINI_API_KEY ? "configured" : "not configured yet"}`);
});
