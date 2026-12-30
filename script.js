const API_BASE = "https://deceesphere-ai-api.deceenexus.workers.dev";
const API_URL = `${API_BASE}/chat`;

const form = document.querySelector("#chat-form");
const input = document.querySelector("#message-input");
const messages = document.querySelector("#messages");
const micButton = document.querySelector("#mic-button");
const micLabel = document.querySelector("#mic-label");
const stateLabel = document.querySelector("#assistant-state");
const sendButton = form.querySelector(".send-button");
const memoryForm = document.querySelector("#memory-form");
const memoryInput = document.querySelector("#memory-input");
const memoryList = document.querySelector("#memory-list");
const memoryCount = document.querySelector("#memory-count");
const stopSpeakingButton = document.querySelector("#stop-speaking");
const voiceToggleButton = document.querySelector("#toggle-voice");
const clearChatButton = document.querySelector("#clear-chat");
const installButton = document.querySelector("#install-app");
const taskForm = document.querySelector("#task-form");
const taskTitle = document.querySelector("#task-title");
const taskDue = document.querySelector("#task-due");
const taskList = document.querySelector("#task-list");
const taskCount = document.querySelector("#task-count");
const notificationButton = document.querySelector("#enable-notifications");
const notificationStatus = document.querySelector("#notification-status");

let conversationHistory = [];
let savedMemories = [];
let deferredInstallPrompt = null;
const VOICE_ENABLED_KEY = "deceesphere_voice_enabled";
let voiceEnabled = localStorage.getItem(VOICE_ENABLED_KEY) !== "false";
let deviceId = localStorage.getItem("deceesphere_device_id");
if (!deviceId) {
  deviceId = crypto.randomUUID();
  localStorage.setItem("deceesphere_device_id", deviceId);
}
const CHAT_STORAGE_KEY = "deceesphere_chat_" + deviceId;
const TASK_STORAGE_KEY = "deceesphere_tasks_" + deviceId;
let tasks = [];


function escapeHtml(value) {
  return value.replace(/[&<>"']/g, character => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[character]);
}
function renderMarkdown(markdown) {
  const lines = markdown.replace(/\r\n?/g, "\n").split("\n");
  const output = [];
  let paragraph = [], listType = null, codeLines = [], inCode = false;
  const inline = value => {
    let safe = escapeHtml(value);
    safe = safe.replace(/\x60([^\x60]+)\x60/g, "<code>$1</code>");
    safe = safe.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
    safe = safe.replace(/__([^_]+)__/g, "<strong>$1</strong>");
    safe = safe.replace(/(^|[^*])\*([^*\n]+)\*/g, "$1<em>$2</em>");
    safe = safe.replace(/~~([^~]+)~~/g, "<del>$1</del>");
    safe = safe.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>');
    return safe;
  };
  const flushParagraph = () => {
    if (paragraph.length) { output.push("<p>" + inline(paragraph.join(" ")) + "</p>"); paragraph = []; }
  };
  const closeList = () => {
    if (listType) { output.push(listType === "ul" ? "</ul>" : "</ol>"); listType = null; }
  };
  for (const line of lines) {
    if (line.trim().startsWith("\x60\x60\x60")) {
      flushParagraph(); closeList();
      if (inCode) { output.push("<pre><code>" + escapeHtml(codeLines.join("\n")) + "</code></pre>"); codeLines = []; inCode = false; }
      else inCode = true;
      continue;
    }
    if (inCode) { codeLines.push(line); continue; }
    if (!line.trim()) { flushParagraph(); closeList(); continue; }
    const heading = line.match(/^(#{1,3})\s+(.+)$/);
    if (heading) { flushParagraph(); closeList(); const n = heading[1].length; output.push("<h" + n + ">" + inline(heading[2]) + "</h" + n + ">"); continue; }
    const bullet = line.match(/^\s*[-*+]\s+(.+)$/);
    const numbered = line.match(/^\s*\d+[.)]\s+(.+)$/);
    if (bullet || numbered) {
      flushParagraph(); const next = bullet ? "ul" : "ol";
      if (listType !== next) { closeList(); output.push(next === "ul" ? "<ul>" : "<ol>"); listType = next; }
      output.push("<li>" + inline((bullet || numbered)[1]) + "</li>"); continue;
    }
    const quote = line.match(/^\s*&gt;\s?(.+)$/);
    if (quote) { flushParagraph(); closeList(); output.push("<blockquote>" + inline(quote[1]) + "</blockquote>"); continue; }
    closeList(); paragraph.push(line.trim());
  }
  flushParagraph(); closeList();
  if (inCode) output.push("<pre><code>" + escapeHtml(codeLines.join("\n")) + "</code></pre>");
  return output.join("");
}

function addMessage(text, sender) {
  const article = document.createElement("article");
  article.className = `message ${sender === "user" ? "user-message" : "assistant-message"}`;
  const avatar = document.createElement("span");
  avatar.className = "message-avatar";
  avatar.textContent = sender === "user" ? "Y" : "D";
  const content = document.createElement("div");
  content.className = "message-content";
  const name = document.createElement("small");
  name.textContent = sender === "user" ? "YOU" : "DECEESPHERE";
  const paragraph = document.createElement("div");
  paragraph.className = "message-text";
  if (sender === "assistant") paragraph.innerHTML = renderMarkdown(text);
  else paragraph.textContent = text;
  content.append(name, paragraph);
  article.append(avatar, content);
  messages.append(article);
  messages.scrollTop = messages.scrollHeight;
}

function speak(text) {
  if (!voiceEnabled || !("speechSynthesis" in window)) return;
  window.speechSynthesis.cancel();
  const spokenText = text
    .replace(/\x60\x60\x60[\s\S]*?\x60\x60\x60/g, " Code block omitted. ")
    .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, "$1")
    .replace(/[#*_~>]/g, "")
    .replace(/\n{2,}/g, ". ");
  const utterance = new SpeechSynthesisUtterance(spokenText);
  utterance.rate = Number(document.querySelector("#voice-rate")?.value || 1);
  utterance.pitch = 1;
  const voiceName = document.querySelector("#voice-select")?.value;
  const voice = window.speechSynthesis.getVoices().find(item => item.name === voiceName);
  if (voice) utterance.voice = voice;
  utterance.onstart = () => { stateLabel.textContent = "SPEAKING..."; };
  utterance.onend = () => { if (stateLabel.textContent === "SPEAKING...") stateLabel.textContent = "AI READY"; };
  utterance.onerror = () => { if (stateLabel.textContent === "SPEAKING...") stateLabel.textContent = "AI READY"; };
  window.speechSynthesis.speak(utterance);
}

function loadSpeechVoices() {
  const select = document.querySelector("#voice-select");
  if (!select || !("speechSynthesis" in window)) return;
  const previous = localStorage.getItem("deceesphere_voice_name") || select.value;
  select.replaceChildren(new Option("SYSTEM DEFAULT", ""));
  window.speechSynthesis.getVoices()
    .filter(voice => /^en(-|_)/i.test(voice.lang))
    .forEach(voice => select.append(new Option(voice.name + " (" + voice.lang + ")", voice.name)));
  if ([...select.options].some(option => option.value === previous)) select.value = previous;
  select.onchange = () => localStorage.setItem("deceesphere_voice_name", select.value);
}

async function requestMemory(path = "", options = {}) {
  const response = await fetch(`${API_BASE}/memory${path}`, {
    ...options,
    headers: { "Content-Type": "application/json", ...(options.headers || {}) }
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "Memory request failed.");
  return data;
}

function renderMemories() {
  memoryCount.textContent = `${savedMemories.length} / 30`;
  memoryList.replaceChildren();
  if (!savedMemories.length) {
    const empty = document.createElement("p");
    empty.className = "memory-empty";
    empty.textContent = "No memories saved yet.";
    memoryList.append(empty);
    return;
  }
  savedMemories.forEach(memory => {
    const row = document.createElement("div");
    row.className = "memory-item";
    const text = document.createElement("span");
    text.textContent = memory.text;
    const remove = document.createElement("button");
    remove.type = "button";
    remove.textContent = "DELETE";
    remove.setAttribute("aria-label", "Delete memory");
    remove.addEventListener("click", async () => {
      remove.disabled = true;
      try {
        const data = await requestMemory(`?deviceId=${encodeURIComponent(deviceId)}`, {
          method: "DELETE",
          body: JSON.stringify({ id: memory.id })
        });
        savedMemories = data.memories || [];
        renderMemories();
      } catch (error) {
        remove.disabled = false;
        addMessage(`I couldn't delete that memory: ${error.message}`, "assistant");
      }
    });
    row.append(text, remove);
    memoryList.append(row);
  });
}

async function loadMemories() {
  try {
    const data = await requestMemory(`?deviceId=${encodeURIComponent(deviceId)}`);
    savedMemories = data.memories || [];
    renderMemories();
  } catch (error) {
    memoryList.textContent = "Memory is temporarily unavailable. Please refresh.";
    memoryCount.textContent = "OFFLINE";
  }
}

memoryForm.addEventListener("submit", async event => {
  event.preventDefault();
  const memory = memoryInput.value.trim();
  if (!memory) return;
  const saveButton = memoryForm.querySelector("button");
  saveButton.disabled = true;
  try {
    const data = await requestMemory(`?deviceId=${encodeURIComponent(deviceId)}`, {
      method: "POST",
      body: JSON.stringify({ memory })
    });
    savedMemories = data.memories || [];
    renderMemories();
    memoryInput.value = "";
    addMessage(data.message || "Memory saved. I'll use it when relevant in future chats on this device.", "assistant");
  } catch (error) {
    addMessage(`I couldn't save that memory: ${error.message}`, "assistant");
  } finally {
    saveButton.disabled = false;
  }
});

async function sendMessage(message) {
  const clean = message.trim();
  if (!clean || sendButton.disabled) return;
  if (clean.length > 1200) {
    addMessage("Please keep each message under 1,200 characters so I can process it correctly.", "assistant");
    return;
  }
  addMessage(clean, "user");
  input.value = "";
  input.disabled = true;
  sendButton.disabled = true;
  stateLabel.textContent = "THINKING...";
  // Keep every message within the 1,200-character limit enforced by the Worker.
  // Send complete user/assistant turns only. Some model templates reject
  // histories that begin with an assistant message after the 8-message trim.
  const outgoingHistory = [...conversationHistory, { role: "user", content: clean }]
    .slice(-8)
    .map(item => ({ role: item.role, content: item.content.slice(0, 1200) }));
  while (outgoingHistory.length && outgoingHistory[0].role !== "user") outgoingHistory.shift();
  while (outgoingHistory.length && outgoingHistory[outgoingHistory.length - 1].role !== "user") outgoingHistory.pop();

  const controller = new AbortController();
  const requestTimeout = setTimeout(() => controller.abort(), 60000);
  try {
    const response = await fetch(API_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ messages: outgoingHistory, deviceId }),
      signal: controller.signal
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || `Request failed (${response.status}).`);
    if (typeof data.reply !== "string" || !data.reply.trim()) throw new Error("The AI returned an empty response. Please try again.");
    const reply = data.reply.trim();
    // Keep the full reply visible, but store a safe-length copy for the next request.
    conversationHistory = [...outgoingHistory, { role: "assistant", content: reply }].slice(-40);
    try { localStorage.setItem(CHAT_STORAGE_KEY, JSON.stringify(conversationHistory)); } catch {}
    addMessage(reply, "assistant");
    stateLabel.textContent = "AI READY";
    speak(reply);
  } catch (error) {
    const message = error.name === "AbortError"
      ? "That request took too long. Please try again."
      : error.message;
    conversationHistory = outgoingHistory.slice(-40);
    try { localStorage.setItem(CHAT_STORAGE_KEY, JSON.stringify(conversationHistory)); } catch {}
    addMessage(`I couldn't reach my AI brain: ${message}`, "assistant");
    stateLabel.textContent = "CONNECTION ISSUE";
  } finally {
    clearTimeout(requestTimeout);
    input.disabled = false;
    sendButton.disabled = false;
    input.focus();
  }
}

form.addEventListener("submit", event => {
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
    } catch {
      stateLabel.textContent = "MICROPHONE BUSY";
    }
  });
  recognition.addEventListener("result", event => {
    let transcript = event.results[0][0].transcript.trim();
    micButton.classList.remove("listening");
    micLabel.textContent = "TAP TO SPEAK";
    transcript = transcript.replace(/^(hey\s+)?deceesphere[,\s]*/i, "");
    if (/^(stop|quiet|silence)( speaking)?[.! ]*$/i.test(transcript)) { window.speechSynthesis?.cancel(); stateLabel.textContent = "AI READY"; return; }
    if (transcript) sendMessage(transcript);
  });
  recognition.addEventListener("end", () => {
    micButton.classList.remove("listening");
    micLabel.textContent = "TAP TO SPEAK";
    if (stateLabel.textContent === "I'M LISTENING") stateLabel.textContent = "AI READY";
  });
  recognition.addEventListener("error", event => {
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
const restoreChat = () => {
  try {
    const saved = JSON.parse(localStorage.getItem(CHAT_STORAGE_KEY) || "[]");
    if (Array.isArray(saved) && saved.length) {
      conversationHistory = saved.filter(item => item && ["user", "assistant"].includes(item.role) && typeof item.content === "string").slice(-40);
      messages.replaceChildren();
      conversationHistory.forEach(item => addMessage(item.content, item.role));
    }
  } catch { conversationHistory = []; }
};
restoreChat();
function saveTasks() {
  try { localStorage.setItem(TASK_STORAGE_KEY, JSON.stringify(tasks)); } catch {}
}
function renderTasks() {
  if (!taskList) return;
  taskCount.textContent = tasks.filter(task => !task.completed).length + " ACTIVE";
  taskList.replaceChildren();
  if (!tasks.length) { const empty = document.createElement("p"); empty.className = "memory-empty"; empty.textContent = "No tasks yet."; taskList.append(empty); return; }
  tasks.forEach(task => {
    const row = document.createElement("div"); row.className = "task-item" + (task.completed ? " completed" : "");
    const copy = document.createElement("div"); copy.className = "task-copy";
    const title = document.createElement("strong"); title.textContent = task.title;
    const due = document.createElement("small"); due.textContent = task.dueAt ? new Date(task.dueAt).toLocaleString() : "NO REMINDER TIME";
    copy.append(title, due);
    const done = document.createElement("button"); done.type = "button"; done.textContent = task.completed ? "UNDO" : "DONE"; done.setAttribute("aria-label", task.completed ? "Reopen task" : "Complete task");
    done.addEventListener("click", () => { task.completed = !task.completed; saveTasks(); renderTasks(); });
    const remove = document.createElement("button"); remove.type = "button"; remove.className = "delete-task"; remove.textContent = "DELETE";
    remove.addEventListener("click", () => { tasks = tasks.filter(item => item.id !== task.id); saveTasks(); renderTasks(); });
    row.append(copy, done, remove); taskList.append(row);
  });
}
function checkDueTasks() {
  if (!("Notification" in window) || Notification.permission !== "granted") return;
  const now = Date.now();
  tasks.forEach(task => {
    if (!task.completed && task.dueAt && !task.notified && Date.parse(task.dueAt) <= now) {
      try { new Notification("DECEESPHERE reminder", { body: task.title, icon: "./icon.svg", tag: task.id }); task.notified = true; saveTasks(); } catch {}
    }
  });
}
taskForm?.addEventListener("submit", event => {
  event.preventDefault();
  const title = taskTitle.value.trim();
  if (!title) return;
  tasks.unshift({ id: crypto.randomUUID(), title, dueAt: taskDue.value ? new Date(taskDue.value).toISOString() : null, completed: false, notified: false, createdAt: new Date().toISOString() });
  saveTasks(); renderTasks(); taskForm.reset();
});
notificationButton?.addEventListener("click", async () => {
  if (!("Notification" in window)) { notificationStatus.textContent = "NOT SUPPORTED IN THIS BROWSER"; return; }
  const permission = await Notification.requestPermission();
  notificationStatus.textContent = permission === "granted" ? "NOTIFICATIONS ENABLED" : "NOTIFICATIONS " + permission.toUpperCase();
  if (permission === "granted") checkDueTasks();
});
try { tasks = JSON.parse(localStorage.getItem(TASK_STORAGE_KEY) || "[]"); if (!Array.isArray(tasks)) tasks = []; } catch { tasks = []; }
renderTasks();
if ("Notification" in window) notificationStatus.textContent = "NOTIFICATIONS " + Notification.permission.toUpperCase();
checkDueTasks();
setInterval(checkDueTasks, 15000);
stopSpeakingButton?.addEventListener("click", () => { window.speechSynthesis?.cancel(); stateLabel.textContent = "AI READY"; });
clearChatButton?.addEventListener("click", () => {
  conversationHistory = [];
  localStorage.removeItem(CHAT_STORAGE_KEY);
  messages.replaceChildren();
  addMessage("Conversation cleared. What would you like to work on?", "assistant");
  window.speechSynthesis?.cancel();
});
window.addEventListener("beforeinstallprompt", event => { event.preventDefault(); deferredInstallPrompt = event; if (installButton) installButton.hidden = false; });
installButton?.addEventListener("click", async () => {
  if (!deferredInstallPrompt) return;
  deferredInstallPrompt.prompt();
  await deferredInstallPrompt.userChoice;
  deferredInstallPrompt = null;
  installButton.hidden = true;
});
if ("serviceWorker" in navigator && /^https?:$/.test(location.protocol)) {
  window.addEventListener("load", () => navigator.serviceWorker.register("./service-worker.js").catch(() => {}));
}
if (voiceToggleButton) {
  voiceToggleButton.textContent = "VOICE: " + (voiceEnabled ? "ON" : "OFF");
  voiceToggleButton.addEventListener("click", () => {
    voiceEnabled = !voiceEnabled;
    localStorage.setItem(VOICE_ENABLED_KEY, String(voiceEnabled));
    voiceToggleButton.textContent = "VOICE: " + (voiceEnabled ? "ON" : "OFF");
    if (!voiceEnabled) window.speechSynthesis?.cancel();
  });
}
const savedRate = localStorage.getItem("deceesphere_voice_rate");
if (savedRate && document.querySelector("#voice-rate")) document.querySelector("#voice-rate").value = savedRate;
document.querySelector("#voice-rate")?.addEventListener("change", event => localStorage.setItem("deceesphere_voice_rate", event.target.value));
loadSpeechVoices();
if ("speechSynthesis" in window) window.speechSynthesis.addEventListener?.("voiceschanged", loadSpeechVoices);
loadMemories();
