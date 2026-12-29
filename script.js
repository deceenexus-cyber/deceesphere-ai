const API_URL = "https://deceesphere-ai-api.deceenexus.workers.dev/chat";

const form = document.querySelector("#chat-form");
const input = document.querySelector("#message-input");
const messages = document.querySelector("#messages");
const micButton = document.querySelector("#mic-button");
const micLabel = document.querySelector("#mic-label");
const stateLabel = document.querySelector("#assistant-state");
const sendButton = form.querySelector(".send-button");

let conversationHistory = [];

function addMessage(text, sender) {
  const article = document.createElement("article");
  article.className = `message ${sender === "user" ? "user-message" : "assistant-message"}`;
  const avatar = document.createElement("span");
  avatar.className = "message-avatar";
  avatar.textContent = sender === "user" ? "Y" : "D";
  const content = document.createElement("div");
  const name = document.createElement("small");
  name.textContent = sender === "user" ? "YOU" : "DECEESPHERE";
  const paragraph = document.createElement("p");
  paragraph.textContent = text;
  content.append(name, paragraph);
  article.append(avatar, content);
  messages.append(article);
  messages.scrollTop = messages.scrollHeight;
}

function speak(text) {
  if (!("speechSynthesis" in window)) return;
  window.speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.rate = 1;
  utterance.pitch = 1;
  window.speechSynthesis.speak(utterance);
}

async function sendMessage(message) {
  const clean = message.trim();
  if (!clean || sendButton.disabled) return;

  addMessage(clean, "user");
  input.value = "";
  input.disabled = true;
  sendButton.disabled = true;
  stateLabel.textContent = "THINKING...";

  const outgoingHistory = [
    ...conversationHistory,
    { role: "user", content: clean }
  ].slice(-8);

  try {
    const response = await fetch(API_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ messages: outgoingHistory })
    });

    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new Error(data.error || `Request failed (${response.status}).`);
    }
    if (typeof data.reply !== "string" || !data.reply.trim()) {
      throw new Error("The AI returned an empty response. Please try again.");
    }

    const reply = data.reply.trim();
    conversationHistory = [
      ...outgoingHistory,
      { role: "assistant", content: reply }
    ].slice(-8);

    addMessage(reply, "assistant");
    stateLabel.textContent = "AI READY";
    speak(reply);
  } catch (error) {
    const message = error.message || "Connection failed.";
    addMessage(
      `I couldn't reach my AI brain: ${message} If you're using SPCK preview and this continues, tell me so I can check its connection permissions.`,
      "assistant"
    );
    stateLabel.textContent = "CONNECTION ISSUE";
  } finally {
    input.disabled = false;
    sendButton.disabled = false;
    input.focus();
  }
}

form.addEventListener("submit", (event) => {
  event.preventDefault();
  sendMessage(input.value);
});

const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
if (SpeechRecognition) {
  const recognition = new SpeechRecognition();
  recognition.lang = navigator.language || "en-US";
  recognition.interimResults = false;
  recognition.maxAlternatives = 1;

  micButton.addEventListener("click", () => {
    try {
      recognition.start();
      micButton.classList.add("listening");
      micLabel.textContent = "LISTENING...";
      stateLabel.textContent = "I'M LISTENING";
    } catch (error) {
      stateLabel.textContent = "MICROPHONE BUSY";
    }
  });

  recognition.addEventListener("result", (event) => {
    const transcript = event.results[0][0].transcript;
    micButton.classList.remove("listening");
    micLabel.textContent = "TAP TO SPEAK";
    sendMessage(transcript);
  });

  recognition.addEventListener("end", () => {
    micButton.classList.remove("listening");
    micLabel.textContent = "TAP TO SPEAK";
    if (stateLabel.textContent === "I'M LISTENING") {
      stateLabel.textContent = "AI READY";
    }
  });

  recognition.addEventListener("error", (event) => {
    micButton.classList.remove("listening");
    micLabel.textContent = "TAP TO SPEAK";
    stateLabel.textContent = event.error === "not-allowed"
      ? "MICROPHONE PERMISSION NEEDED"
      : "VOICE INPUT UNAVAILABLE";
  });
} else {
  micButton.disabled = true;
  micLabel.textContent = "VOICE NOT SUPPORTED";
  micButton.title = "Try a browser that supports speech recognition.";
}

if (!("speechSynthesis" in window)) {
  document.querySelector(".panel-hint").textContent =
    "Chat works here; speech output is not supported by this browser.";
}
