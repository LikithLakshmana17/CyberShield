
const $ = id => document.getElementById(id);

const API = {
  analyze: "/api/analyze",
  dashboard: "/api/dashboard",
  history: "/api/history",
  chat: "/api/chat"
};

/* =========================================================
   API HELPERS
========================================================= */

async function apiRequest(url, options = {}) {
  const response = await fetch(url, {
    headers: {
      "Content-Type": "application/json",
      ...(options.headers || {})
    },
    ...options
  });

  let data;
  try {
    data = await response.json();
  } catch {
    data = {};
  }

  if (!response.ok) {
    throw new Error(data.error || data.message || `Request failed (${response.status})`);
  }

  return data;
}

/* =========================================================
   SAFE HTML / MARKDOWN FORMATTER
========================================================= */

function escapeHTML(value) {
  return String(value ?? "").replace(/[&<>"']/g, char => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  }[char]));
}

function formatChatMessage(message) {
  let text = escapeHTML(message);

  text = text.replace(/```([\s\S]*?)```/g, (_, code) =>
    `<pre><code>${code.trim()}</code></pre>`
  );

  text = text.replace(/`([^`]+)`/g, "<code>$1</code>");
  text = text.replace(/\*\*(.*?)\*\*/g, "<strong>$1</strong>");
  text = text.replace(/\*(.*?)\*/g, "<em>$1</em>");

  const lines = text.split("\n");
  let result = [];
  let inList = false;

  for (const line of lines) {
    if (/^\s*[-*]\s+/.test(line)) {
      if (!inList) {
        result.push("<ul>");
        inList = true;
      }
      result.push(`<li>${line.replace(/^\s*[-*]\s+/, "")}</li>`);
    } else {
      if (inList) {
        result.push("</ul>");
        inList = false;
      }

      if (/^\s*\d+\.\s+/.test(line)) {
        result.push(`<p>${line.replace(/^\s*\d+\.\s+/, "")}</p>`);
      } else if (line.trim()) {
        result.push(`<p>${line}</p>`);
      }
    }
  }

  if (inList) result.push("</ul>");

  return result.join("");
}

function show(element) {
  if (element) element.classList.remove("hidden");
}

function hide(element) {
  if (element) element.classList.add("hidden");
}

/* =========================================================
   MESSAGE SCANNER
========================================================= */

const analyzeButton = $("analyzeButton");
const userInput = $("userInput");
const resultSection = $("resultSection");

if (analyzeButton) {
  analyzeButton.addEventListener("click", analyzeMessage);
}

async function analyzeMessage() {
  const message = userInput?.value.trim();

  if (!message) {
    alert("Please enter a message to analyse.");
    return;
  }

  if (analyzeButton) {
    analyzeButton.disabled = true;
    analyzeButton.textContent = "Analysing...";
  }

  try {
    const data = await apiRequest(API.analyze, {
      method: "POST",
      body: JSON.stringify({ message })
    });

    displayAnalysis(data);
    loadDashboard();
  } catch (error) {
    alert("Analysis failed: " + error.message);
  } finally {
    if (analyzeButton) {
      analyzeButton.disabled = false;
      analyzeButton.textContent = "Analyse message →";
    }
  }
}

function displayAnalysis(data) {
  show(resultSection);

  const title = $("riskTitle");
  const score = $("riskScore");
  const description = $("riskDescription");
  const details = $("resultDetails");

  const risk =
    data.risk ||
    data.level ||
    data.classification ||
    data.verdict ||
    "Unknown";

  const numericScore =
    data.score ??
    data.riskScore ??
    data.risk_score ??
    "--";

  if (title) title.textContent = risk;
  if (score) score.textContent = numericScore;
  if (description) {
    description.textContent =
      data.summary ||
      data.explanation ||
      data.description ||
      "Review the analysis carefully.";
  }

  if (details) {
    details.innerHTML = "";

    const detailItems = [
      ["Analysis", data.analysis || data.reasoning || data.explanation],
      ["Warning signs", data.redFlags || data.red_flags || data.flags],
      ["Recommendations", data.recommendations || data.advice || data.actions]
    ];

    detailItems.forEach(([heading, content]) => {
      if (!content) return;

      const box = document.createElement("div");
      box.className = "detail-box";

      const label = document.createElement("div");
      label.className = "detail-label";
      label.textContent = heading;

      const body = document.createElement("div");

      if (Array.isArray(content)) {
        body.innerHTML = content.map(item =>
          `<p>${escapeHTML(item)}</p>`
        ).join("");
      } else {
        body.innerHTML = formatChatMessage(content);
      }

      box.append(label, body);
      details.appendChild(box);
    });

    if (details.innerHTML === "") {
      details.innerHTML = formatChatMessage(
        data.details || data.message || JSON.stringify(data, null, 2)
      );
    }
  }

  resultSection.scrollIntoView({ behavior: "smooth", block: "start" });
}

/* EXAMPLES */

document.querySelectorAll(".example-btn[data-example]").forEach(button => {
  button.addEventListener("click", () => {
    const examples = {
      phishing:
        "URGENT: Your bank account will be blocked today! Verify your account immediately using this link and enter your details.",

      job:
        "Congratulations! You have been selected for a remote job earning ₹50,000 per week. Pay a registration fee to secure your position.",

      prize:
        "Congratulations! You won a prize. Send your bank details and OTP to claim your reward."
    };

    if (userInput) {
      userInput.value = examples[button.dataset.example] || "";
      userInput.focus();
    }
  });
});

/* CLEAR MESSAGE */

$("clearButton")?.addEventListener("click", () => {
  if (userInput) userInput.value = "";
  hide(resultSection);
});

/* =========================================================
   URL CHECKER
========================================================= */

const urlForm = $("urlCheckForm");

if (urlForm) {
  urlForm.addEventListener("submit", async event => {
    event.preventDefault();

    const url = $("urlInput")?.value.trim();
    const button = $("urlCheckButton");
    const result = $("urlResult");

    if (!url) {
      alert("Enter a URL to check.");
      return;
    }

    if (button) {
      button.disabled = true;
      button.textContent = "Checking...";
    }

    try {
      const data = await apiRequest("/api/threat-check", {
        method: "POST",
        body: JSON.stringify({ url })
      });

      show(result);

      $("urlRiskTitle").textContent =
        data.risk || data.level || data.verdict || "Analysis complete";

      $("urlRiskText").textContent =
        data.summary || data.explanation || data.message || "";

      const reasons = $("urlRiskReasons");
      if (reasons) {
        reasons.innerHTML = "";

        const items =
          data.reasons ||
          data.flags ||
          data.redFlags ||
          data.red_flags ||
          [];

        if (Array.isArray(items)) {
          items.forEach(item => {
            const li = document.createElement("li");
            li.textContent = typeof item === "string"
              ? item
              : JSON.stringify(item);
            reasons.appendChild(li);
          });
        }
      }

      result.scrollIntoView({ behavior: "smooth" });
      loadDashboard();
    } catch (error) {
      show(result);
      $("urlRiskTitle").textContent = "Check failed";
      $("urlRiskText").textContent = error.message;
      if ($("urlRiskReasons")) $("urlRiskReasons").innerHTML = "";
    } finally {
      if (button) {
        button.disabled = false;
        button.textContent = "Check URL →";
      }
    }
  });
}

/* =========================================================
   DASHBOARD
========================================================= */

async function loadDashboard() {
  try {
    const data = await apiRequest(API.dashboard);

    const total =
      data.totalScans ??
      data.total ??
      data.scans ??
      data.count ??
      0;

    const highRisk =
      data.highRiskScans ??
      data.highRisk ??
      data.high_risk ??
      0;

    if ($("totalScans")) $("totalScans").textContent = total;
    if ($("highRiskScans")) $("highRiskScans").textContent = highRisk;

    const activity = $("recentActivity");

    if (activity) {
      const recent = data.recentActivity || data.recent || data.activity || [];

      if (Array.isArray(recent)) {
        activity.innerHTML = recent.length
          ? recent.slice(0, 5).map(item =>
              `<p>${escapeHTML(item.message || item.type || item.risk || "Scan completed")}</p>`
            ).join("")
          : "<p>No recent activity.</p>";
      }
    }
  } catch (error) {
    console.error("Dashboard:", error.message);
  }

  loadHistory();
}

async function loadHistory() {
  try {
    const data = await apiRequest(API.history);
    const historyContainer = $("scanHistory");

    if (!historyContainer) return;

    const history = Array.isArray(data)
      ? data
      : data.history || data.scans || data.items || [];

    historyContainer.innerHTML = "";

    if (!history.length) {
      historyContainer.textContent = "No scan history available.";
      return;
    }

    history.slice(0, 20).forEach(item => {
      const entry = document.createElement("div");
      entry.className = "history-item";

      const heading = document.createElement("strong");
      heading.textContent =
        item.risk || item.level || item.verdict || item.type || "Scan";

      const content = document.createElement("p");
      content.textContent =
        item.message || item.url || item.input || item.summary || "";

      const date = document.createElement("small");
      date.textContent = item.date || item.timestamp || item.createdAt || "";

      entry.append(heading, content, date);
      historyContainer.appendChild(entry);
    });
  } catch (error) {
    console.error("History:", error.message);
  }
}

$("clearHistoryButton")?.addEventListener("click", async () => {
  if (!confirm("Clear your scan history?")) return;

  try {
    await apiRequest(API.history, { method: "DELETE" });
    loadDashboard();
  } catch (error) {
    alert("Could not clear history: " + error.message);
  }
});

/* =========================================================
   AI ASSISTANT
========================================================= */

const chatForm = $("chatForm");
const chatInput = $("chatInput");
const chatMessages = $("chatMessages");

function appendChat(sender, message) {
  if (!chatMessages) return;

  const element = document.createElement("div");
  element.className =
    sender === "user" ? "user-message" : "assistant-message";

  if (sender === "user") {
    element.textContent = message;
  } else {
    element.innerHTML = formatChatMessage(message);
  }

  chatMessages.appendChild(element);
  chatMessages.scrollTop = chatMessages.scrollHeight;
}

if (chatForm) {
  chatForm.addEventListener("submit", async event => {
    event.preventDefault();

    const message = chatInput?.value.trim();
    if (!message) return;

    appendChat("user", message);
    chatInput.value = "";

    const button = $("chatSendButton");
    if (button) {
      button.disabled = true;
      button.textContent = "Thinking...";
    }

    try {
      const data = await apiRequest(API.chat, {
        method: "POST",
        body: JSON.stringify({ message })
      });

      const reply =
        data.reply ||
        data.response ||
        data.answer ||
        data.message ||
        "I couldn't generate a response.";

      appendChat("assistant", reply);
    } catch (error) {
      appendChat("assistant", "Error: " + error.message);
    } finally {
      if (button) {
        button.disabled = false;
        button.textContent = "Send →";
      }
    }
  });
}

/* CHAT SUGGESTIONS */

document.querySelectorAll(".chat-suggestions [data-question]").forEach(button => {
  button.addEventListener("click", () => {
    if (!chatInput) return;
    chatInput.value = button.dataset.question;
    chatInput.focus();
  });
});

/* =========================================================
   SENIOR MODE
========================================================= */

$("seniorModeToggle")?.addEventListener("click", () => {
  document.body.classList.toggle("senior-mode");

  const enabled = document.body.classList.contains("senior-mode");

  $("seniorModeToggle").textContent =
    enabled ? "Normal Mode" : "Senior Mode";
});

/* =========================================================
   MOBILE NAVIGATION
========================================================= */

$("menuToggle")?.addEventListener("click", () => {
  $("navLinks")?.classList.toggle("active");
});

document.querySelectorAll(".nav-links a").forEach(link => {
  link.addEventListener("click", () => {
    $("navLinks")?.classList.remove("active");
  });
});

/* =========================================================
   SCAM LEARNING ACADEMY
========================================================= */

const academyLessons = {

  phishing: {
    title: "Phishing Scams",
    category: "MESSAGES",
    intro: "Phishing is a type of fraud in which someone impersonates a trusted organisation or person to trick you into sharing information, clicking suspicious links or taking an unsafe action.",
    sections: [
      {
        heading: "How it works",
        content: "Scammers send messages pretending to be banks, delivery services, government departments or online platforms. Their messages may try to make you act without thinking."
      },
      {
        heading: "Warning signs",
        bullets: [
          "Unexpected messages asking you to verify an account.",
          "Urgent threats about account suspension.",
          "Unusual links or unfamiliar sender addresses.",
          "Requests for passwords, OTPs or sensitive information.",
          "Unexpected attachments."
        ]
      },
      {
        heading: "How to protect yourself",
        bullets: [
          "Verify the message through the organisation's official website or app.",
          "Avoid clicking unexpected links.",
          "Never disclose OTPs or passwords.",
          "Report suspicious messages."
        ]
      },
      {
        heading: "Example",
        content: "A message claims your bank account will be blocked unless you verify it immediately through a link. Instead of following the link, contact your bank through its official app or number."
      }
    ],
    quiz: [
      {
        question: "You receive a message claiming your bank account will be blocked unless you click a link. What should you do?",
        options: [
          "Click immediately",
          "Verify through your bank's official app or website",
          "Send your OTP",
          "Forward it to friends"
        ],
        answer: 1,
        explanation: "Verify the claim independently using an official channel."
      },
      {
        question: "Which is a common phishing warning sign?",
        options: [
          "A familiar contact with no unusual request",
          "An urgent request for credentials through an unexpected link",
          "A saved offline document",
          "A normal calendar reminder"
        ],
        answer: 1,
        explanation: "Urgency combined with credential requests and unexpected links is a common warning sign."
      },
      {
        question: "What should you do with a suspicious link?",
        options: [
          "Open it to see what happens",
          "Share it publicly",
          "Verify the sender and destination independently",
          "Enter your details"
        ],
        answer: 2,
        explanation: "Don't trust links just because a message appears familiar."
      }
    ]
  },

  "digital-arrest": {
    title: "Digital Arrest Scams",
    category: "IMPERSONATION",
    intro: "Digital arrest scams involve fraudsters impersonating law enforcement or government officials to intimidate people using fabricated legal accusations.",
    sections: [
      {
        heading: "How it works",
        content: "Fraudsters use calls or video calls and pretend to represent authorities. They may claim that a person is involved in a crime and try to manipulate them through fear."
      },
      {
        heading: "Warning signs",
        bullets: [
          "Threats of immediate arrest through a video call.",
          "Demands to transfer money to prove innocence.",
          "Instructions to keep the conversation secret.",
          "Pressure to remain on a call.",
          "Claims that money must be deposited for verification."
        ]
      },
      {
        heading: "How to protect yourself",
        bullets: [
          "Do not transfer money because of threats.",
          "End suspicious calls.",
          "Verify claims independently with the relevant authority.",
          "Discuss the situation with someone you trust.",
          "Report cyber fraud through official channels."
        ]
      },
      {
        heading: "Remember",
        content: "A video call or official-looking identity is not proof that the person is a genuine official."
      }
    ],
    quiz: [
      {
        question: "Someone claiming to be police demands money over a video call. What should you do?",
        options: [
          "Transfer the money",
          "Follow every instruction",
          "End the call and verify independently",
          "Share your banking password"
        ],
        answer: 2,
        explanation: "Threats and money demands through suspicious calls are warning signs. Verify independently."
      },
      {
        question: "Why is a video call not proof of an official identity?",
        options: [
          "Video calls are always secure",
          "Identities and video appearances can be manipulated",
          "Officials never use phones",
          "Every video call is recorded"
        ],
        answer: 1,
        explanation: "Appearances and identity claims can be manipulated."
      },
      {
        question: "What is a warning sign of this scam?",
        options: [
          "Being encouraged to verify independently",
          "Being told to keep the situation secret and transfer money",
          "Being given time to contact a trusted person",
          "Being advised to use official channels"
        ],
        answer: 1,
        explanation: "Secrecy, intimidation and payment demands are common manipulation tactics."
      }
    ]
  },

  upi: {
    title: "UPI & Payment Scams",
    category: "PAYMENTS",
    intro: "UPI and payment scams manipulate people into approving transactions, revealing credentials or believing that they have received money.",
    sections: [
      {
        heading: "How it works",
        content: "Scammers may pretend to be buyers, sellers, customer support agents or people sending money. They exploit confusion about payment notifications and transaction approval."
      },
      {
        heading: "Warning signs",
        bullets: [
          "Someone asks you to approve a payment to receive money.",
          "A payment screenshot is presented as proof without verification.",
          "A QR code is used with misleading instructions.",
          "A caller claims to be payment support.",
          "Someone asks for an OTP or PIN."
        ]
      },
      {
        heading: "How to protect yourself",
        bullets: [
          "Check transactions in your official payment app.",
          "Never disclose your UPI PIN.",
          "Remember that receiving money does not require entering your UPI PIN.",
          "Do not trust screenshots alone.",
          "Verify the recipient before approving payments."
        ]
      },
      {
        heading: "Remember",
        content: "A UPI PIN is used to authorise certain transactions, not to receive money."
      }
    ],
    quiz: [
      {
        question: "Someone says you must enter your UPI PIN to receive money. Is this correct?",
        options: [
          "Yes",
          "No, receiving money does not require your UPI PIN",
          "Only if the amount is large",
          "Only at night"
        ],
        answer: 1,
        explanation: "A UPI PIN is not required simply to receive money."
      },
      {
        question: "What is the best way to verify a payment?",
        options: [
          "Trust a screenshot",
          "Check the transaction in your payment app",
          "Trust the sender",
          "Check a forwarded message"
        ],
        answer: 1,
        explanation: "Verify transactions directly in your payment app."
      },
      {
        question: "What should you do with a QR code from an unknown person?",
        options: [
          "Scan and approve without checking",
          "Verify what the transaction is for",
          "Share your PIN",
          "Ignore the app's warnings"
        ],
        answer: 1,
        explanation: "QR codes may initiate transactions or open unexpected destinations."
      }
    ]
  },

  banking: {
    title: "OTP & Banking Scams",
    category: "BANKING",
    intro: "Banking scams attempt to gain access to financial accounts by manipulating people into revealing authentication details or approving transactions.",
    sections: [
      {
        heading: "How it works",
        content: "Scammers impersonate bank staff or customer support. They may claim that your account needs an urgent update, verification or security check."
      },
      {
        heading: "Warning signs",
        bullets: [
          "Requests for OTPs.",
          "Requests for passwords or PINs.",
          "Unexpected account verification calls.",
          "Pressure to install unknown applications.",
          "Claims that your account will be blocked unless you act."
        ]
      },
      {
        heading: "How to protect yourself",
        bullets: [
          "Never share OTPs or banking credentials.",
          "Use your bank's official app or website.",
          "Avoid installing apps at a stranger's request.",
          "Enable transaction notifications.",
          "Contact your bank immediately if suspicious activity occurs."
        ]
      },
      {
        heading: "Remember",
        content: "Never disclose your OTP, PIN or banking password to another person."
      }
    ],
    quiz: [
      {
        question: "A caller claiming to be bank staff asks for your OTP. What should you do?",
        options: [
          "Share it",
          "Ask for their identity and share it",
          "Never share the OTP",
          "Send it by text"
        ],
        answer: 2,
        explanation: "OTPs are confidential authentication information."
      },
      {
        question: "How should you handle an unexpected account-blocking warning?",
        options: [
          "Click the provided link",
          "Contact the bank using official channels",
          "Send your credentials",
          "Install an app the caller recommends"
        ],
        answer: 1,
        explanation: "Independent verification helps avoid impersonation scams."
      },
      {
        question: "Why should you avoid installing unknown banking-related apps?",
        options: [
          "They may expose sensitive data or device access",
          "They are always free",
          "They improve banking",
          "They are required for every transaction"
        ],
        answer: 0,
        explanation: "Unknown apps may compromise device privacy and security."
      }
    ]
  },

  jobs: {
    title: "Job Scams",
    category: "CAREERS",
    intro: "Job scams use fake recruitment opportunities to trick people into paying fees, sharing personal information or participating in fraudulent activities.",
    sections: [
      {
        heading: "How it works",
        content: "Fraudulent recruiters may advertise attractive salaries or easy remote jobs. They may request registration payments, training fees or personal documents."
      },
      {
        heading: "Warning signs",
        bullets: [
          "Unrealistic salaries for very little work.",
          "Payment required to secure a job.",
          "Recruitment through unofficial channels only.",
          "Pressure to provide sensitive documents.",
          "No verifiable company information."
        ]
      },
      {
        heading: "How to protect yourself",
        bullets: [
          "Verify the company and recruiter.",
          "Check official career pages.",
          "Avoid paying suspicious recruitment fees.",
          "Be careful with identity documents.",
          "Research the company before accepting."
        ]
      },
      {
        heading: "Remember",
        content: "A professional-looking offer letter does not guarantee a genuine job."
      }
    ],
    quiz: [
      {
        question: "A recruiter asks you to pay a fee to secure a job. What is the safest action?",
        options: [
          "Pay immediately",
          "Verify the recruiter and company independently",
          "Share your banking password",
          "Send the payment to a personal account"
        ],
        answer: 1,
        explanation: "Verify the offer independently before paying or sharing information."
      },
      {
        question: "Which is a job-scam warning sign?",
        options: [
          "A verifiable employer",
          "A normal interview process",
          "An unrealistic salary and upfront payment demand",
          "A published company careers page"
        ],
        answer: 2,
        explanation: "Unrealistic offers combined with payment demands are suspicious."
      },
      {
        question: "Where should you verify a job opening?",
        options: [
          "Only a forwarded message",
          "The company's official careers page",
          "A random link",
          "An unknown social media account"
        ],
        answer: 1,
        explanation: "The official careers page is a useful verification source."
      }
    ]
  },

  investment: {
    title: "Investment Scams",
    category: "INVESTMENTS",
    intro: "Investment scams promise attractive returns while concealing risks, using fake platforms or manipulating people into transferring money.",
    sections: [
      {
        heading: "How it works",
        content: "Fraudsters may advertise trading opportunities, cryptocurrency investments or investment groups with claims of unusually high profits."
      },
      {
        heading: "Warning signs",
        bullets: [
          "Guaranteed profits.",
          "Pressure to invest immediately.",
          "Requests to transfer money to unknown accounts.",
          "Fake investment dashboards.",
          "Difficulty withdrawing funds.",
          "Claims that risk does not exist."
        ]
      },
      {
        heading: "How to protect yourself",
        bullets: [
          "Verify financial advisers and platforms.",
          "Research independently.",
          "Never rely only on testimonials.",
          "Do not invest because of pressure.",
          "Understand the risks before investing."
        ]
      },
      {
        heading: "Remember",
        content: "Promises of guaranteed high returns should be treated with extreme caution."
      }
    ],
    quiz: [
      {
        question: "An investment platform promises guaranteed high returns. What should you do?",
        options: [
          "Invest immediately",
          "Verify the platform and claims independently",
          "Borrow money to invest",
          "Share the offer with everyone"
        ],
        answer: 1,
        explanation: "Unrealistic guarantees are a common warning sign."
      },
      {
        question: "What is a suspicious investment warning sign?",
        options: [
          "Transparent risk disclosures",
          "Independent verification",
          "Pressure to invest immediately",
          "A regulated provider"
        ],
        answer: 2,
        explanation: "Pressure tactics can prevent careful decision-making."
      },
      {
        question: "Why should testimonials not be your only source of information?",
        options: [
          "They may be fake or manipulated",
          "They are always genuine",
          "They guarantee profits",
          "They replace financial verification"
        ],
        answer: 0,
        explanation: "Testimonials can be fabricated or misleading."
      }
    ]
  },

  social: {
    title: "Social Media Scams",
    category: "SOCIAL MEDIA",
    intro: "Social media scams involve fake accounts, impersonation, deceptive links, account theft or fraudulent requests sent through online platforms.",
    sections: [
      {
        heading: "How it works",
        content: "Scammers may impersonate friends, influencers, brands or support teams. They can use fake profiles and compromised accounts to gain trust."
      },
      {
        heading: "Warning signs",
        bullets: [
          "Unexpected requests for money.",
          "Messages asking for login codes.",
          "Suspicious account recovery links.",
          "Accounts with inconsistent identity information.",
          "Unusual messages from familiar accounts."
        ]
      },
      {
        heading: "How to protect yourself",
        bullets: [
          "Verify requests through another communication channel.",
          "Enable two-factor authentication.",
          "Never share login codes.",
          "Use unique passwords.",
          "Report impersonation accounts."
        ]
      },
      {
        heading: "Remember",
        content: "A familiar profile is not proof that the person behind it is genuine."
      }
    ],
    quiz: [
      {
        question: "A friend's account messages you asking for money urgently. What should you do?",
        options: [
          "Send money immediately",
          "Verify through another channel",
          "Send your login code",
          "Click every link"
        ],
        answer: 1,
        explanation: "Verify unusual financial requests independently."
      },
      {
        question: "Which helps protect your social media account?",
        options: [
          "Sharing login codes",
          "Using a reused password",
          "Enabling two-factor authentication",
          "Using unknown recovery links"
        ],
        answer: 2,
        explanation: "Two-factor authentication provides an additional layer of security."
      },
      {
        question: "What should you do if you find an impersonation account?",
        options: [
          "Report it through the platform",
          "Send it your password",
          "Pay the account",
          "Share your OTP"
        ],
        answer: 0,
        explanation: "Use the platform's reporting process."
      }
    ]
  },

  shopping: {
    title: "Shopping Scams",
    category: "ONLINE SHOPPING",
    intro: "Shopping scams use fake stores, misleading advertisements, counterfeit goods or deceptive payment methods to trick online shoppers.",
    sections: [
      {
        heading: "How it works",
        content: "Fraudulent sellers may advertise products at unusually low prices, collect payments and fail to deliver, or provide counterfeit products."
      },
      {
        heading: "Warning signs",
        bullets: [
          "Prices that seem unrealistically low.",
          "No reliable contact information.",
          "Pressure to pay outside the platform.",
          "Only unusual payment methods accepted.",
          "Poorly verified seller details."
        ]
      },
      {
        heading: "How to protect yourself",
        bullets: [
          "Check seller reviews and reputation.",
          "Use established payment methods.",
          "Avoid off-platform payments.",
          "Check return and refund policies.",
          "Verify store contact information."
        ]
      },
      {
        heading: "Remember",
        content: "A professional-looking website does not guarantee that the seller is genuine."
      }
    ],
    quiz: [
      {
        question: "An unknown online shop offers a product at an unusually low price. What should you do?",
        options: [
          "Pay immediately",
          "Research the seller and payment protections",
          "Ignore all reviews",
          "Send money outside the platform"
        ],
        answer: 1,
        explanation: "Verify the seller and protections before purchasing."
      },
      {
        question: "What is a shopping-scam warning sign?",
        options: [
          "Verified seller information",
          "Clear refund policies",
          "Pressure to pay through an unusual method",
          "Independent reviews"
        ],
        answer: 2,
        explanation: "Unusual payment requests may increase risk."
      },
      {
        question: "Why should you avoid off-platform payments?",
        options: [
          "They may reduce buyer protection",
          "They always guarantee refunds",
          "They verify the seller automatically",
          "They are always safer"
        ],
        answer: 0,
        explanation: "Off-platform payments may leave you without marketplace protections."
      }
    ]
  },

  "tech-support": {
    title: "Tech Support Scams",
    category: "TECH SUPPORT",
    intro: "Tech support scams involve fake technicians or alerts that claim your device has a problem to manipulate you into paying money or granting access.",
    sections: [
      {
        heading: "How it works",
        content: "Fraudsters may impersonate technology companies or display deceptive warnings. They attempt to convince people that their device is compromised."
      },
      {
        heading: "Warning signs",
        bullets: [
          "Unexpected warnings asking you to call a number.",
          "Claims that your device is infected without verification.",
          "Requests for remote access.",
          "Requests for payment to fix a fabricated issue.",
          "Pressure to ignore normal security protections."
        ]
      },
      {
        heading: "How to protect yourself",
        bullets: [
          "Do not call numbers displayed in unexpected alerts.",
          "Use official support websites.",
          "Do not grant remote access to unknown people.",
          "Close suspicious pages.",
          "Use trusted security tools."
        ]
      },
      {
        heading: "Remember",
        content: "A pop-up warning is not proof that a genuine technician has contacted you."
      }
    ],
    quiz: [
      {
        question: "A pop-up claims your device is infected and asks you to call a number. What should you do?",
        options: [
          "Call immediately",
          "Use independently verified official support",
          "Share your passwords",
          "Pay the displayed amount"
        ],
        answer: 1,
        explanation: "Unexpected pop-up support numbers may be fraudulent."
      },
      {
        question: "An unknown technician requests remote access to your computer. What should you do?",
        options: [
          "Grant access",
          "Provide banking details",
          "Verify the support request independently",
          "Share your passwords"
        ],
        answer: 2,
        explanation: "Remote access can expose sensitive data."
      },
      {
        question: "What should you do with a suspicious tech-support pop-up?",
        options: [
          "Trust it automatically",
          "Follow every instruction",
          "Avoid interacting and seek trusted support",
          "Enter your payment details"
        ],
        answer: 2,
        explanation: "Avoid interacting with deceptive warnings."
      }
    ]
  },

  deepfake: {
    title: "AI & Deepfake Scams",
    category: "ARTIFICIAL INTELLIGENCE",
    intro: "AI-assisted scams use generated or manipulated voices, images, videos or text to impersonate people and create convincing fraudulent requests.",
    sections: [
      {
        heading: "How it works",
        content: "Fraudsters may imitate someone's voice or appearance, create fake content or use AI-generated messages to make requests seem genuine."
      },
      {
        heading: "Warning signs",
        bullets: [
          "Unexpected urgent requests for money.",
          "Requests that cannot be independently verified.",
          "Unusual communication patterns.",
          "Pressure to act immediately.",
          "Claims that you must keep a request secret."
        ]
      },
      {
        heading: "How to protect yourself",
        bullets: [
          "Verify requests using a separate communication channel.",
          "Use a family verification phrase if appropriate.",
          "Do not rely on voice or video alone.",
          "Avoid sharing sensitive information.",
          "Take time before making financial decisions."
        ]
      },
      {
        heading: "Remember",
        content: "Voice and video are no longer sufficient on their own to verify someone's identity."
      }
    ],
    quiz: [
      {
        question: "You receive a voice message from someone you know requesting money urgently. What should you do?",
        options: [
          "Send money immediately",
          "Verify with the person through another channel",
          "Share your PIN",
          "Trust the voice alone"
        ],
        answer: 1,
        explanation: "AI can imitate voices. Verify requests independently."
      },
      {
        question: "Why should voice or video alone not be trusted for verification?",
        options: [
          "AI and manipulation can imitate appearances or voices",
          "Videos never work",
          "All voice messages are fake",
          "Only text is reliable"
        ],
        answer: 0,
        explanation: "Manipulated media may imitate people convincingly."
      },
      {
        question: "What is a useful way to verify an urgent request?",
        options: [
          "Use a separate known contact method",
          "Reply to the suspicious message",
          "Transfer money first",
          "Share authentication codes"
        ],
        answer: 0,
        explanation: "Use a communication channel you independently know is genuine."
      }
    ]
  }
};

/* =========================================================
   ACADEMY STATE
========================================================= */

let currentLesson = null;
let currentQuizIndex = 0;
let currentQuizScore = 0;
let quizAnswered = false;

const academyStorageKey = "cybershield_academy_completed";

function getCompletedLessons() {
  try {
    return JSON.parse(localStorage.getItem(academyStorageKey)) || [];
  } catch {
    return [];
  }
}

function saveCompletedLesson(id) {
  const completed = getCompletedLessons();

  if (!completed.includes(id)) {
    completed.push(id);
    localStorage.setItem(academyStorageKey, JSON.stringify(completed));
  }

  updateAcademyProgress();
}

function updateAcademyProgress() {
  const completed = getCompletedLessons();
  const total = Object.keys(academyLessons).length;

  if ($("academyProgressText")) {
    $("academyProgressText").textContent =
      `${completed.length} / ${total} completed`;
  }

  if ($("academyProgressFill")) {
    $("academyProgressFill").style.width =
      `${Math.min(100, completed.length / total * 100)}%`;
  }

  document.querySelectorAll(".academy-open").forEach(button => {
    const id = button.dataset.lesson;

    button.textContent = completed.includes(id)
      ? "Review lesson →"
      : "Start lesson →";

    const card = button.closest(".academy-card");

    if (card) {
      card.classList.toggle("lesson-completed", completed.includes(id));
    }
  });
}

/* =========================================================
   LESSON RENDERING
========================================================= */

document.querySelectorAll(".academy-open").forEach(button => {
  button.addEventListener("click", () => {
    openAcademyLesson(button.dataset.lesson);
  });
});

function openAcademyLesson(id) {
  const lesson = academyLessons[id];
  if (!lesson) return;

  currentLesson = id;

  hide($("academyLessons"));
  hide($("academyQuizView"));
  show($("academyLessonView"));

  const content = $("academyLessonContent");
  if (!content) return;

  content.innerHTML = `
    <div class="lesson-content">
      <span class="eyebrow">${escapeHTML(lesson.category)}</span>
      <h2>${escapeHTML(lesson.title)}</h2>
      <p class="lesson-intro">${escapeHTML(lesson.intro)}</p>

      ${lesson.sections.map(section => `
        <div class="lesson-section">
          <h3>${escapeHTML(section.heading)}</h3>
          ${section.content
            ? `<p>${escapeHTML(section.content)}</p>`
            : ""}
          ${section.bullets
            ? `<ul>${section.bullets.map(item =>
                `<li>${escapeHTML(item)}</li>`
              ).join("")}</ul>`
            : ""}
        </div>
      `).join("")}
    </div>
  `;

  $("academyLessonView")?.scrollIntoView({
    behavior: "smooth",
    block: "start"
  });
}

$("academyBackButton")?.addEventListener("click", () => {
  hide($("academyLessonView"));
  hide($("academyQuizView"));
  show($("academyLessons"));

  currentLesson = null;

  $("awareness")?.scrollIntoView({ behavior: "smooth" });
});

/* =========================================================
   QUIZ ENGINE
========================================================= */

$("academyQuizStart")?.addEventListener("click", startAcademyQuiz);

function startAcademyQuiz() {
  if (!currentLesson) return;

  currentQuizIndex = 0;
  currentQuizScore = 0;
  quizAnswered = false;

  hide($("academyLessonView"));
  show($("academyQuizView"));

  renderAcademyQuizQuestion();
}

function renderAcademyQuizQuestion() {
  const lesson = academyLessons[currentLesson];
  const question = lesson.quiz[currentQuizIndex];

  if (!question) {
    finishAcademyQuiz();
    return;
  }

  quizAnswered = false;

  $("academyQuizProgress").textContent =
    `Question ${currentQuizIndex + 1} of ${lesson.quiz.length}`;

  $("academyQuizQuestion").textContent = question.question;

  const optionsContainer = $("academyQuizOptions");
  if (!optionsContainer) return;

  optionsContainer.innerHTML = "";

  question.options.forEach((option, index) => {
    const button = document.createElement("button");
    button.className = "quiz-option";
    button.textContent = option;

    button.addEventListener("click", () => {
      answerAcademyQuiz(index);
    });

    optionsContainer.appendChild(button);
  });

  $("academyQuizFeedback").innerHTML = "";
  hide($("academyQuizNext"));

  $("academyQuizView")?.scrollIntoView({
    behavior: "smooth",
    block: "start"
  });
}

function answerAcademyQuiz(selectedIndex) {
  if (quizAnswered) return;

  quizAnswered = true;

  const lesson = academyLessons[currentLesson];
  const question = lesson.quiz[currentQuizIndex];
  const buttons = $("academyQuizOptions")?.querySelectorAll("button");

  buttons?.forEach(button => {
    button.disabled = true;
  });

  if (selectedIndex === question.answer) {
    currentQuizScore++;

    if (buttons?.[selectedIndex]) {
      buttons[selectedIndex].classList.add("correct");
    }
  } else {
    if (buttons?.[selectedIndex]) {
      buttons[selectedIndex].classList.add("incorrect");
    }

    if (buttons?.[question.answer]) {
      buttons[question.answer].classList.add("correct");
    }
  }

  const feedback = $("academyQuizFeedback");

  if (feedback) {
    feedback.innerHTML = `
      <div class="quiz-feedback">
        <strong>${selectedIndex === question.answer
          ? "Correct!"
          : "Not quite."}</strong>
        <p>${escapeHTML(question.explanation)}</p>
      </div>
    `;
  }

  const nextButton = $("academyQuizNext");
  if (nextButton) {
    show(nextButton);

    nextButton.textContent =
      currentQuizIndex === lesson.quiz.length - 1
        ? "See results →"
        : "Next question →";
  }
}

$("academyQuizNext")?.addEventListener("click", () => {
  const lesson = academyLessons[currentLesson];

  currentQuizIndex++;

  if (currentQuizIndex >= lesson.quiz.length) {
    finishAcademyQuiz();
  } else {
    renderAcademyQuizQuestion();
  }
});

function finishAcademyQuiz() {
  const lesson = academyLessons[currentLesson];
  const total = lesson.quiz.length;

  if (currentQuizScore >= Math.ceil(total * 0.7)) {
    saveCompletedLesson(currentLesson);
  }

  const container = $("academyQuizOptions");
  const feedback = $("academyQuizFeedback");

  if (container) container.innerHTML = "";

  $("academyQuizProgress").textContent = "Quiz completed";

  $("academyQuizQuestion").textContent =
    `You scored ${currentQuizScore} out of ${total}`;

  if (feedback) {
    feedback.innerHTML = `
      <div class="quiz-feedback">
        <h3>${currentQuizScore >= Math.ceil(total * 0.7)
          ? "Lesson completed!"
          : "Keep learning!"}</h3>

        <p>
          ${currentQuizScore >= Math.ceil(total * 0.7)
            ? "You passed this lesson. Your progress has been saved."
            : "Review the lesson and try again. You need at least 70% to mark it completed."}
        </p>
      </div>
    `;
  }

  const nextButton = $("academyQuizNext");

  if (nextButton) {
    show(nextButton);
    nextButton.textContent = "Back to lessons →";

    nextButton.onclick = () => {
      hide($("academyQuizView"));
      hide($("academyLessonView"));
      show($("academyLessons"));

      currentLesson = null;

      updateAcademyProgress();

      $("awareness")?.scrollIntoView({
        behavior: "smooth"
      });
    };
  }
}

$("academyQuizBack")?.addEventListener("click", () => {
  hide($("academyQuizView"));
  show($("academyLessonView"));
});

/* =========================================================
   INITIAL LOAD
========================================================= */

updateAcademyProgress();
loadDashboard();
