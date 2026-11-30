
import "dotenv/config";
import express from "express";
import helmet from "helmet";
import rateLimit from "express-rate-limit";
import multer from "multer";
import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const app = express();
const PORT = process.env.PORT || 3000;
const MODEL = process.env.GROQ_MODEL || "openai/gpt-oss-20b";
const GROQ_URL = "https://api.groq.com/openai/v1/chat/completions";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DATA_DIR = path.join(__dirname, "data");
const STORE_FILE = path.join(DATA_DIR, "store.json");

app.use(helmet({ contentSecurityPolicy: false }));
app.use(express.json({ limit: "100kb" }));
app.use(express.static(path.join(__dirname, "public")));

app.use("/api", rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 60,
  standardHeaders: "draft-8",
  legacyHeaders: false
}));

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 8 * 1024 * 1024 }
});

async function readStore() {
  try {
    return JSON.parse(await fs.readFile(STORE_FILE, "utf8"));
  } catch {
    return { scans: [], chats: [] };
  }
}

async function writeStore(store) {
  await fs.mkdir(DATA_DIR, { recursive: true });
  await fs.writeFile(STORE_FILE, JSON.stringify(store, null, 2));
}

async function askGroq(messages, temperature = 0.2) {
  if (!process.env.GROQ_API_KEY) {
    throw new Error("GROQ_API_KEY is missing from your .env file.");
  }

  const response = await fetch(GROQ_URL, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${process.env.GROQ_API_KEY}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      model: MODEL,
      messages,
      temperature,
      max_tokens: 1200
    })
  });

  const data = await response.json();

  if (!response.ok) {
    console.error("Groq error:", data);
    throw new Error(data.error?.message || "AI service request failed.");
  }

  return data.choices?.[0]?.message?.content || "";
}

function inspectUrls(text) {
  const matches = text.match(/https?:\/\/[^\s<>"']+/gi) || [];

  return [...new Set(matches)].slice(0, 10).map((raw) => {
    const cleaned = raw.replace(/[),.!?;]+$/, "");

    try {
      const url = new URL(cleaned);
      const warnings = [];

      if (url.protocol !== "https:") warnings.push("Not using HTTPS");
      if (url.username || url.password) warnings.push("Contains embedded login details");
      if (/^\d{1,3}(\.\d{1,3}){3}$/.test(url.hostname)) warnings.push("Uses an IP address instead of a domain");
      if (url.hostname.startsWith("xn--") || url.hostname.includes(".xn--")) {
        warnings.push("Contains an internationalised domain name");
      }

      if (["bit.ly", "tinyurl.com", "t.co", "is.gd", "cutt.ly"].includes(url.hostname)) {
        warnings.push("Uses a URL-shortening service");
      }

      return {
        url: cleaned,
        hostname: url.hostname,
        warnings,
        status: warnings.length ? "Review recommended" : "No obvious structural warning"
      };
    } catch {
      return {
        url: cleaned,
        hostname: "Unrecognised",
        warnings: ["Could not parse this URL"],
        status: "Review recommended"
      };
    }
  });
}

function normaliseRisk(value) {
  const risk = String(value || "Medium").toLowerCase();

  if (risk.includes("high") || risk.includes("critical")) return "High";
  if (risk.includes("low")) return "Low";
  return "Medium";
}

function extractJson(text) {
  const cleaned = text.replace(/```json/gi, "").replace(/```/g, "").trim();
  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");

  if (start === -1 || end === -1) {
    throw new Error("AI returned an unexpected response.");
  }

  return JSON.parse(cleaned.slice(start, end + 1));
}

app.get("/api/health", (req, res) => {
  res.json({
    status: "online",
    service: "CyberShield",
    aiConfigured: Boolean(process.env.GROQ_API_KEY)
  });
});

app.post("/api/analyze", async (req, res) => {
  try {
    const message = String(req.body?.message || "").trim();

    if (!message) {
      return res.status(400).json({ error: "Please enter a message to analyse." });
    }

    if (message.length > 12000) {
      return res.status(400).json({ error: "Message is too long. Maximum 12,000 characters." });
    }

    console.log("Starting CyberShield analysis...");

    const urlChecks = inspectUrls(message);

    const prompt = `
You are CyberShield, a careful cybersecurity awareness assistant.

Analyse the supplied message for possible scams, phishing, impersonation,
financial fraud, suspicious links, fake jobs, fake KYC requests, OTP requests,
UPI fraud, delivery scams and social engineering.

Do not claim certainty without evidence. A suspicious message is not automatically
proof of fraud. Give practical, calm, defensive advice.

Return ONLY valid JSON in this exact structure:
{
  "riskLevel": "Low, Medium, or High",
  "riskScore": 0,
  "category": "Short category",
  "summary": "Two or three clear sentences",
  "indicators": ["indicator 1", "indicator 2"],
  "recommendation": "Practical next steps",
  "confidence": "Low, Medium, or High"
}

Risk score must be an integer from 0 to 100.
Use High for strong scam indicators, Medium for suspicious or unclear signs,
and Low when no meaningful warning signs are found.
Do not invent facts about links or organisations.

MESSAGE TO ANALYSE:
${message}
`;

    const aiText = await askGroq([
      { role: "system", content: "You are a responsible cybersecurity education assistant. Return only valid JSON." },
      { role: "user", content: prompt }
    ]);

    const result = extractJson(aiText);
    const riskLevel = normaliseRisk(result.riskLevel);

    const output = {
      riskLevel,
      riskScore: Math.max(0, Math.min(100, Number(result.riskScore) || 0)),
      category: String(result.category || "General message"),
      summary: String(result.summary || "No summary available."),
      indicators: Array.isArray(result.indicators) ? result.indicators.slice(0, 8).map(String) : [],
      recommendation: String(result.recommendation || "Verify the message through an official channel."),
      confidence: String(result.confidence || "Medium"),
      urlChecks
    };

    const store = await readStore();
    store.scans.unshift({
      id: crypto.randomUUID(),
      createdAt: new Date().toISOString(),
      ...output,
      messagePreview: message.slice(0, 180)
    });
    store.scans = store.scans.slice(0, 200);
    await writeStore(store);

    console.log("Analysis completed.");
    res.json(output);
  } catch (error) {
    console.error("Analysis error:", error.message);
    res.status(500).json({
      error: "CyberShield could not complete the analysis.",
      details: error.message
    });
  }
});

app.post("/api/chat", async (req, res) => {
  try {
    const question = String(req.body?.message || "").trim();
    const history = Array.isArray(req.body?.history) ? req.body.history.slice(-8) : [];

    if (!question) {
      return res.status(400).json({ error: "Please enter a question." });
    }

    const messages = [
      {
        role: "system",
        content: `You are CyberShield Assistant, a friendly cybersecurity awareness guide.
Answer in clear, simple language. Help users recognise scams, phishing,
suspicious messages, account security risks and safe reporting steps.
Never ask for passwords, OTPs, PINs or recovery codes.
Do not encourage users to open suspicious links or download unknown files.
For Indian cyber financial fraud, explain that 1930 and cybercrime.gov.in
are official reporting options. For immediate danger, 112 is the emergency number.
Be honest about uncertainty. Keep answers concise and practical.`
      },
      ...history
        .filter(item =>
          item &&
          ["user", "assistant"].includes(item.role) &&
          typeof item.content === "string"
        )
        .map(item => ({
          role: item.role,
          content: item.content.slice(0, 2000)
        })),
      { role: "user", content: question.slice(0, 4000) }
    ];

    const reply = await askGroq(messages, 0.4);

    const store = await readStore();
    store.chats.unshift({
      id: crypto.randomUUID(),
      createdAt: new Date().toISOString(),
      question: question.slice(0, 500),
      reply: reply.slice(0, 3000)
    });
    store.chats = store.chats.slice(0, 100);
    await writeStore(store);

    res.json({ reply });
  } catch (error) {
    console.error("Chat error:", error.message);
    res.status(500).json({ error: "The assistant could not reply right now." });
  }
});

app.get("/api/dashboard", async (req, res) => {
  const store = await readStore();
  const scans = store.scans || [];

  const categories = {};
  for (const scan of scans) {
    const category = scan.category || "Other";
    categories[category] = (categories[category] || 0) + 1;
  }

  res.json({
    totalScans: scans.length,
    highRisk: scans.filter(s => s.riskLevel === "High").length,
    mediumRisk: scans.filter(s => s.riskLevel === "Medium").length,
    lowRisk: scans.filter(s => s.riskLevel === "Low").length,
    categories,
    recentScans: scans.slice(0, 8)
  });
});

app.get("/api/history", async (req, res) => {
  const store = await readStore();
  res.json({ scans: store.scans || [] });
});

app.delete("/api/history", async (req, res) => {
  await writeStore({ scans: [], chats: [] });
  res.json({ success: true });
});

// Optional reputation checks. URLs are sent to external providers only
// after the frontend explicitly sends consent: true.
app.post("/api/threat-check", async (req, res) => {
  try {
    if (req.body?.consent !== true) {
      return res.status(400).json({ error: "Explicit consent is required." });
    }

    const url = String(req.body?.url || "").trim();

    let parsed;
    try {
      parsed = new URL(url);
      if (!["http:", "https:"].includes(parsed.protocol)) throw new Error();
    } catch {
      return res.status(400).json({ error: "Please provide a valid HTTP or HTTPS URL." });
    }

    const checks = [];

    if (process.env.GOOGLE_SAFE_BROWSING_KEY) {
      const response = await fetch(
        `https://safebrowsing.googleapis.com/v4/threatMatches:find?key=${encodeURIComponent(process.env.GOOGLE_SAFE_BROWSING_KEY)}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            client: { clientId: "cybershield", clientVersion: "2.0" },
            threatInfo: {
              threatTypes: ["MALWARE", "SOCIAL_ENGINEERING", "UNWANTED_SOFTWARE"],
              platformTypes: ["ANY_PLATFORM"],
              threatEntryTypes: ["URL"],
              threatEntries: [{ url }]
            }
          })
        }
      );

      const data = await response.json();
      checks.push({
        provider: "Google Safe Browsing",
        status: data.matches?.length ? "Threat match returned" : "No threat match returned"
      });
    }

    if (process.env.VIRUSTOTAL_API_KEY) {
      const encodedUrl = Buffer.from(url).toString("base64").replace(/=+$/, "");
      const response = await fetch(`https://www.virustotal.com/api/v3/urls/${encodedUrl}`, {
        headers: { "x-apikey": process.env.VIRUSTOTAL_API_KEY }
      });

      if (response.ok) {
        const data = await response.json();
        const stats = data.data?.attributes?.last_analysis_stats || {};
        checks.push({
          provider: "VirusTotal",
          status: "Analysis available",
          stats
        });
      } else {
        checks.push({ provider: "VirusTotal", status: "No result available for this URL" });
      }
    }

    if (!checks.length) {
      return res.status(503).json({
        error: "No reputation provider is configured. Add provider keys to .env first."
      });
    }

    res.json({
      hostname: parsed.hostname,
      checks,
      note: "Reputation results are indicators, not a guarantee of safety."
    });
  } catch (error) {
    console.error("Threat check error:", error.message);
    res.status(500).json({ error: "Threat check failed." });
  }
});

// This checks file name, extension, size and SHA-256 only.
// It is NOT an antivirus scan and does not execute or upload the file.
app.post("/api/file-check", upload.single("file"), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: "Please select a file." });
    }

    const originalName = path.basename(req.file.originalname);
    const extension = path.extname(originalName).toLowerCase();

    const riskyExtensions = [
      ".exe", ".msi", ".bat", ".cmd", ".ps1",
      ".vbs", ".js", ".scr", ".com", ".jar"
    ];

    const warnings = [];

    if (riskyExtensions.includes(extension)) {
      warnings.push("This file type can run code. Only use it if you trust its source.");
    }

    if (!extension) {
      warnings.push("The file has no extension.");
    }

    res.json({
      fileName: originalName,
      size: req.file.size,
      sha256: crypto.createHash("sha256").update(req.file.buffer).digest("hex"),
      warnings,
      note: "Metadata and hash checks only. This does not prove that a file is safe or malicious."
    });
  } catch (error) {
    console.error("File check error:", error.message);
    res.status(500).json({ error: "File check failed." });
  }
});

// Unknown API routes return JSON; other routes serve the frontend.
app.use((req, res) => {
  if (req.path.startsWith("/api/")) {
    return res.status(404).json({ error: "API endpoint not found." });
  }

  res.sendFile(path.join(__dirname, "public", "index.html"));
});

app.listen(PORT, () => {
  console.log(`CyberShield running at http://localhost:${PORT}`);
  console.log(`Groq AI: ${process.env.GROQ_API_KEY ? "configured" : "API key missing"}`);
});
