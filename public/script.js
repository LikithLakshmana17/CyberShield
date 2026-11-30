
const messageInput = document.getElementById("messageInput");
const analyzeBtn = document.getElementById("analyzeBtn");
const analyzeBtnText = document.getElementById("analyzeBtnText");
const clearBtn = document.getElementById("clearBtn");
const charCount = document.getElementById("charCount");
const resultSection = document.getElementById("resultSection");

messageInput.addEventListener("input", () => {
  charCount.textContent = `${messageInput.value.length} / 3000 characters`;
});

document.querySelectorAll(".example-btn").forEach(button => {
  button.addEventListener("click", () => {
    messageInput.value = button.dataset.example;
    messageInput.dispatchEvent(new Event("input"));
    messageInput.focus();
  });
});

clearBtn.addEventListener("click", () => {
  messageInput.value = "";
  messageInput.dispatchEvent(new Event("input"));
  resultSection.classList.add("hidden");
  messageInput.focus();
});

analyzeBtn.addEventListener("click", analyzeMessage);

async function analyzeMessage() {
  const message = messageInput.value.trim();

  if (!message) {
    alert("Please paste a message before analysing.");
    messageInput.focus();
    return;
  }

  analyzeBtn.disabled = true;
  analyzeBtnText.textContent = "Analysing...";
  resultSection.classList.add("hidden");

  try {
    const response = await fetch("/api/analyze", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message })
    });

    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.error || "Analysis failed.");
    }

    displayResult(data);

  } catch (error) {
    alert(error.message || "Could not connect to the analysis server.");
  } finally {
    analyzeBtn.disabled = false;
    analyzeBtnText.textContent = "Analyse message";
  }
}

function displayResult(data) {
  document.getElementById("riskScore").textContent = data.riskScore;
  document.getElementById("riskLevel").textContent = data.riskLevel;
  document.getElementById("riskSummary").textContent = data.summary;
  document.getElementById("riskCategory").textContent = data.category;
  document.getElementById("riskRecommendation").textContent = data.recommendation;

  const badge = document.getElementById("riskBadge");
  badge.textContent = data.riskLevel.toUpperCase();
  badge.className = "risk-badge " + data.riskLevel.toLowerCase();

  const indicators = document.getElementById("riskIndicators");
  indicators.replaceChildren();

  const items = Array.isArray(data.indicators) ? data.indicators : [];

  if (items.length === 0) {
    const li = document.createElement("li");
    li.textContent = "No specific warning signs identified.";
    indicators.appendChild(li);
  } else {
    items.forEach(item => {
      const li = document.createElement("li");
      li.textContent = item;
      indicators.appendChild(li);
    });
  }

  resultSection.classList.remove("hidden");
  resultSection.scrollIntoView({ behavior: "smooth", block: "start" });
}

// Subtle reveal animation
const revealObserver = new IntersectionObserver(entries => {
  entries.forEach(entry => {
    if (entry.isIntersecting) {
      entry.target.classList.add("revealed");
      revealObserver.unobserve(entry.target);
    }
  });
}, { threshold: 0.12 });

document.querySelectorAll(".reveal").forEach(element => {
  revealObserver.observe(element);
});

console.log("CyberShield application started.");
