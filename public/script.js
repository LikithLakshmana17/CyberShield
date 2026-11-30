
const $ = id => document.getElementById(id);

const API = {
  analyze: "/api/analyze",
  dashboard: "/api/dashboard",
  history: "/api/history",
  chat: "/api/chat"
};

async function apiRequest(url, options = {}) {
  const response = await fetch(url, {
    headers: { "Content-Type": "application/json", ...(options.headers || {}) },
    ...options
  });

  const data = await response.json();

  if (!response.ok) {
    throw new Error(data.error || "Request failed");
  }

  return data;
}

// NAVIGATION
const menuToggle = $("menuToggle");
const navLinks = $("navLinks");

if (menuToggle && navLinks) {
  menuToggle.addEventListener("click", () => {
    navLinks.classList.toggle("open");
  });

  navLinks.querySelectorAll("a").forEach(link => {
    link.addEventListener("click", () => navLinks.classList.remove("open"));
  });
}

// SENIOR MODE
const seniorModeToggle = $("seniorModeToggle");

if (seniorModeToggle) {
  seniorModeToggle.addEventListener("click", () => {
    document.body.classList.toggle("senior-mode");
    seniorModeToggle.textContent =
      document.body.classList.contains("senior-mode")
        ? "Disable Senior Mode"
        : "Senior Mode";
  });
}

// MESSAGE SCANNER
const userInput = $("userInput");
const scanButton = $("scanButton");
const clearButton = $("clearButton");
const charCount = $("charCount");
const result = $("result");

if (userInput) {
  userInput.addEventListener("input", () => {
    if (charCount) charCount.textContent = `${userInput.value.length} / 12000`;
  });
}

if (clearButton && userInput) {
  clearButton.addEventListener("click", () => {
    userInput.value = "";
    if (charCount) charCount.textContent = "0 / 12000";
    if (result) result.classList.add("hidden");
  });
}

if ($("suspiciousExample")) {
  $("suspiciousExample").addEventListener("click", () => {
    userInput.value =
      "Your bank account will be blocked today. Verify your details immediately using this link.";
    userInput.dispatchEvent(new Event("input"));
  });
}

if ($("normalExample")) {
  $("normalExample").addEventListener("click", () => {
    userInput.value = "Hi, your appointment is confirmed for tomorrow at 10 AM. Thank you.";
    userInput.dispatchEvent(new Event("input"));
  });
}

if (scanButton) {
  scanButton.addEventListener("click", analyseMessage);
}

async function analyseMessage() {
  const message = userInput?.value.trim();

  if (!message) {
    alert("Please enter a message to analyse.");
    return;
  }

  scanButton.disabled = true;
  if ($("scanButtonText")) $("scanButtonText").textContent = "Analysing...";

  try {
    const data = await apiRequest(API.analyze, {
      method: "POST",
      body: JSON.stringify({ message })
    });

    displayAnalysis(data);
    await loadDashboard();
  } catch (error) {
    alert(error.message);
  } finally {
    scanButton.disabled = false;
    if ($("scanButtonText")) $("scanButtonText").textContent = "Analyse message";
  }
}

function displayAnalysis(data) {
  if (!result) return;

  result.classList.remove("hidden");

  const score = Number(data.riskScore) || 0;
  const risk = data.riskLevel || "Medium";

  if ($("riskTitle")) $("riskTitle").textContent = `${risk} risk detected`;
  if ($("riskText")) $("riskText").textContent = data.summary || "Analysis completed.";
  if ($("riskScore")) $("riskScore").textContent = score;
  if ($("riskCategory")) $("riskCategory").textContent = data.category || "General";
  if ($("riskRecommendation")) {
    $("riskRecommendation").textContent =
      data.recommendation || "Verify independently.";
  }

  if ($("riskMeterFill")) {
    $("riskMeterFill").style.width = `${Math.max(0, Math.min(100, score))}%`;
  }

  const reasons = $("riskReasons");
  if (reasons) {
    reasons.innerHTML = "";
    (data.indicators || []).forEach(reason => {
      const li = document.createElement("li");
      li.textContent = reason;
      reasons.appendChild(li);
    });
  }

  result.scrollIntoView({ behavior: "smooth", block: "start" });
}

// URL CHECKER
const urlCheckForm = $("urlCheckForm");

if (urlCheckForm) {
  urlCheckForm.addEventListener("submit", checkUrl);
}

async function checkUrl(event) {
  event.preventDefault();

  const input = $("urlInput");
  const output = $("urlResult");
  const button = $("urlCheckButton");

  const raw = input?.value.trim();

  if (!raw) return;

  let url;

  try {
    url = new URL(raw);
    if (!["https:", "http:"].includes(url.protocol)) throw new Error();
  } catch {
    alert("Enter a valid HTTP or HTTPS URL.");
    return;
  }

  button.disabled = true;
  button.textContent = "Checking...";

  try {
    const warnings = [];

    if (url.protocol !== "https:") warnings.push("The website does not use HTTPS.");
    if (/^\d{1,3}(\.\d{1,3}){3}$/.test(url.hostname)) {
      warnings.push("The link uses an IP address.");
    }
    if (url.hostname.startsWith("xn--") || url.hostname.includes(".xn--")) {
      warnings.push("The domain uses internationalised characters.");
    }
    if (["bit.ly", "tinyurl.com", "t.co", "cutt.ly", "is.gd"].includes(url.hostname)) {
      warnings.push("The link uses a URL-shortening service.");
    }
    if (url.username || url.password) {
      warnings.push("The link contains embedded credentials.");
    }

    if (output) {
      output.classList.remove("hidden");
      $("urlRiskTitle").textContent =
        warnings.length ? "Review recommended" : "No obvious URL warning";
      $("urlRiskText").textContent =
        warnings.length
          ? "Some characteristics deserve caution."
          : "No obvious structural warning was detected. This does not prove the website is safe.";

      const list = $("urlRiskReasons");
      list.innerHTML = "";

      if (!warnings.length) {
        const li = document.createElement("li");
        li.textContent = "No obvious structural warning detected.";
        list.appendChild(li);
      } else {
        warnings.forEach(warning => {
          const li = document.createElement("li");
          li.textContent = warning;
          list.appendChild(li);
        });
      }

      output.scrollIntoView({ behavior: "smooth", block: "start" });
    }

    // URL check counter
    let count = Number(localStorage.getItem("cs_urlchecks") || 0);
    count++;
    localStorage.setItem("cs_urlchecks", count);
    if ($("totalUrlChecks")) $("totalUrlChecks").textContent = count;

  } catch (error) {
    alert(error.message);
  } finally {
    button.disabled = false;
    button.textContent = "Check URL";
  }
}

// AI ASSISTANT
const chatForm = $("chatForm");
const chatHistory = [];

if (chatForm) {
  chatForm.addEventListener("submit", sendChat);
}

const chatSuggestions = $("chatSuggestions");

if (chatSuggestions) {
  chatSuggestions.addEventListener("click", event => {
    const button = event.target.closest("[data-question]");
    if (!button) return;

    $("chatInput").value = button.dataset.question;
    $("chatInput").focus();
  });
}

async function sendChat(event) {
  event.preventDefault();

  const input = $("chatInput");
  const message = input?.value.trim();
  const button = $("chatSendButton");

  if (!message) return;

  button.disabled = true;
  button.textContent = "Sending...";

  appendChat("You", message);

  try {
    const data = await apiRequest(API.chat, {
      method: "POST",
      body: JSON.stringify({
        message,
        history: chatHistory
      })
    });

    const reply = data.reply || "No response received.";

    chatHistory.push({ role: "user", content: message });
    chatHistory.push({ role: "assistant", content: reply });

    appendChat("CyberShield", reply);
    input.value = "";
  } catch (error) {
    appendChat("CyberShield", error.message);
  } finally {
    button.disabled = false;
    button.textContent = "Send";
  }
}

// MARKDOWN FORMATTER FOR AI CHAT
function formatChatMessage(message) {
  let formatted = String(message)
    // Escape HTML first for security
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");

  // Code blocks
  formatted = formatted.replace(/```([\s\S]*?)```/g, (_, code) => {
    return `<pre><code>${code.trim()}</code></pre>`;
  });

  // Inline code
  formatted = formatted.replace(/`([^`]+)`/g, "<code>$1</code>");

  // Headings
  formatted = formatted.replace(/^### (.*)$/gm, "<h3>$1</h3>");
  formatted = formatted.replace(/^## (.*)$/gm, "<h2>$1</h2>");
  formatted = formatted.replace(/^# (.*)$/gm, "<h1>$1</h1>");

  // Bold
  formatted = formatted.replace(/\*\*(.*?)\*\*/g, "<strong>$1</strong>");

  // Italic
  formatted = formatted.replace(/(?<!\*)\*([^*]+)\*(?!\*)/g, "<em>$1</em>");

  // Bullet lists
  formatted = formatted.replace(/^\s*[-*]\s+(.*)$/gm, "<li>$1</li>");

  // Numbered lists
  formatted = formatted.replace(/^\s*\d+\.\s+(.*)$/gm, "<li>$1</li>");

  // Blockquotes
  formatted = formatted.replace(/^&gt;\s?(.*)$/gm, "<blockquote>$1</blockquote>");

  // Horizontal lines
  formatted = formatted.replace(/^---$/gm, "<hr>");

  // Line breaks
  formatted = formatted.replace(/\n/g, "<br>");

  return formatted;
}

// APPEND CHAT MESSAGE
function appendChat(sender, message) {
  const container = $("chatMessages");
  if (!container) return;

  const div = document.createElement("div");
  div.className = "chat-message";

  const strong = document.createElement("strong");
  strong.textContent = sender + ": ";

  const text = document.createElement("span");
  text.className = "chat-text";

  if (sender === "CyberShield") {
    text.innerHTML = formatChatMessage(message);
  } else {
    text.textContent = message;
  }

  div.appendChild(strong);
  div.appendChild(text);
  container.appendChild(div);

  container.scrollTop = container.scrollHeight;
}

// DASHBOARD
async function loadDashboard() {
  try {
    const data = await apiRequest(API.dashboard);

    if ($("totalScans")) $("totalScans").textContent = data.totalScans || 0;
    if ($("highRiskScans")) $("highRiskScans").textContent = data.highRisk || 0;

    await loadHistory();
  } catch (error) {
    console.error("Dashboard:", error.message);
  }

  if ($("totalUrlChecks")) {
    $("totalUrlChecks").textContent =
      localStorage.getItem("cs_urlchecks") || 0;
  }
}

async function loadHistory() {
  const container = $("scanHistory");
  if (!container) return;

  try {
    const data = await apiRequest(API.history);
    container.innerHTML = "";

    const scans = data.scans || [];

    if (!scans.length) {
      container.textContent = "No recent activity available.";
      return;
    }

    scans.slice(0, 8).forEach(scan => {
      const item = document.createElement("div");
      item.className = "history-item";

      const heading = document.createElement("strong");
      heading.textContent = `${scan.riskLevel || "Unknown"} risk`;

      const preview = document.createElement("p");
      preview.textContent = scan.messagePreview || scan.summary || "";

      const date = document.createElement("small");
      date.textContent = scan.createdAt
        ? new Date(scan.createdAt).toLocaleString()
        : "";

      item.appendChild(heading);
      item.appendChild(preview);
      item.appendChild(date);

      container.appendChild(item);
    });
  } catch (error) {
    container.textContent = "History could not be loaded.";
  }
}

if ($("clearHistoryButton")) {
  $("clearHistoryButton").addEventListener("click", async () => {
    if (!confirm("Clear all stored scan and chat history?")) return;

    try {
      await apiRequest(API.history, { method: "DELETE" });
      await loadDashboard();
    } catch (error) {
      alert(error.message);
    }
  });
}

// QUIZ
const quiz = [
  {
    question: "A caller claims to be a police officer and demands money to avoid arrest. What should you do?",
    options: [
      "Pay immediately",
      "Follow all instructions",
      "End the call and verify through official channels",
      "Share your bank details"
    ],
    answer: 2,
    explanation: "Real authorities do not conduct arrests or collect money through threats over video calls."
  },
  {
    question: "What should you do with an unexpected link asking for banking details?",
    options: [
      "Click it immediately",
      "Verify through the official website or app",
      "Forward it to everyone",
      "Enter your OTP"
    ],
    answer: 1,
    explanation: "Verify banking requests independently using trusted channels."
  },
  {
    question: "Which information should you never share with strangers?",
    options: [
      "OTP",
      "PIN",
      "Passwords",
      "All of the above"
    ],
    answer: 3,
    explanation: "Never share OTPs, PINs or passwords."
  },
  {
    question: "What is a common sign of a phishing message?",
    options: [
      "Urgent pressure to act",
      "Threats of account closure",
      "Suspicious links",
      "All of the above"
    ],
    answer: 3,
    explanation: "Urgency, threats and suspicious links are common warning signs."
  },
  {
    question: "Where can financial cyber fraud be reported in India?",
    options: [
      "1930",
      "Only social media",
      "Unknown websites",
      "No reporting system exists"
    ],
    answer: 0,
    explanation: "1930 is the national helpline for reporting financial cyber fraud."
  }
];

let quizIndex = 0;
let quizPoints = 0;
let quizAnswered = false;

function renderQuiz() {
  if (!$("quizQuestion")) return;

  const current = quiz[quizIndex];
  quizAnswered = false;

  $("quizProgress").textContent =
    `Question ${quizIndex + 1} of ${quiz.length}`;

  $("quizQuestion").textContent = current.question;
  $("quizFeedback").textContent = "";
  $("quizScore").textContent = "";

  const options = $("quizOptions");
  options.innerHTML = "";

  current.options.forEach((option, index) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "example-btn quiz-option";
    button.textContent = option;

    button.addEventListener("click", () => answerQuiz(index));

    options.appendChild(button);
  });

  $("quizNextButton").textContent =
    quizIndex === quiz.length - 1 ? "Restart quiz" : "Next question";
}

function answerQuiz(index) {
  if (quizAnswered) return;
  quizAnswered = true;

  const current = quiz[quizIndex];

  if (index === current.answer) quizPoints++;

  $("quizFeedback").textContent =
    (index === current.answer ? "Correct! " : "Not quite. ") +
    current.explanation;

  $("quizScore").textContent = `Score: ${quizPoints} / ${quiz.length}`;

  const buttons = $("quizOptions").querySelectorAll("button");
  buttons.forEach(button => button.disabled = true);
}

if ($("quizNextButton")) {
  $("quizNextButton").addEventListener("click", () => {
    if (quizIndex === quiz.length - 1) {
      quizIndex = 0;
      quizPoints = 0;
      renderQuiz();
      return;
    }

    if (!quizAnswered) {
      $("quizFeedback").textContent = "Choose an answer first.";
      return;
    }

    quizIndex++;
    renderQuiz();
  });
}

// INITIALISE
renderQuiz();
loadDashboard();
