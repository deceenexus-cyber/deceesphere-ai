const form = document.querySelector("#chat-form");
const input = document.querySelector("#message-input");
const messages = document.querySelector("#messages");
const micButton = document.querySelector("#mic-button");
const micLabel = document.querySelector("#mic-label");
const stateLabel = document.querySelector("#assistant-state");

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

function getDemoReply(message) {
  const text = message.toLowerCase();
  if (/hello|hi|hey|good morning|good afternoon/.test(text)) {
    return "Hello, Dream Chaser. I'm ready to help. We're still building my full AI brain, but the voice and chat interface are working as a prototype.";
  }
  if (/your name|who are you/.test(text)) {
    return "I'm DECEESPHERE AI, your personal assistant project powered by DECEE NEXUS.";
  }
  if (/decee nexus/.test(text)) {
    return "DECEE NEXUS is the creative and technology brand behind this assistant. We can build tools for your work, learning and ideas.";
  }
  if (/time|date/.test(text)) {
    return `Your device says it is ${new Date().toLocaleString()}.`;
  }
  if (/help|what can you do/.test(text)) {
    return "Right now I can demonstrate chat, browser speech recognition (where supported), and text-to-speech. Next we'll connect a secure AI backend and then explore Android actions.";
  }
  return "I received your message. My full AI connection isn't configured yet, so I can't intelligently answer that just yet. That's one of the next build stages.";
}

function speak(text) {
  if (!("speechSynthesis" in window)) return;
  window.speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.rate = 1;
  utterance.pitch = 1;
  window.speechSynthesis.speak(utterance);
}

function sendMessage(message) {
  const clean = message.trim();
  if (!clean) return;
  addMessage(clean, "user");
  input.value = "";
  stateLabel.textContent = "PROCESSING";
  window.setTimeout(() => {
    const reply = getDemoReply(clean);
    addMessage(reply, "assistant");
    stateLabel.textContent = "READY WHEN YOU ARE";
    speak(reply);
  }, 450);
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
    if (stateLabel.textContent === "I'M LISTENING") stateLabel.textContent = "READY WHEN YOU ARE";
  });
  recognition.addEventListener("error", (event) => {
    micButton.classList.remove("listening");
    micLabel.textContent = "TAP TO SPEAK";
    stateLabel.textContent = event.error === "not-allowed" ? "MICROPHONE PERMISSION NEEDED" : "VOICE INPUT UNAVAILABLE";
  });
} else {
  micButton.disabled = true;
  micLabel.textContent = "VOICE NOT SUPPORTED";
  micButton.title = "Try a browser that supports speech recognition.";
}

if (!("speechSynthesis" in window)) {
  document.querySelector(".panel-hint").textContent = "Chat works here; speech output is not supported by this browser.";
}