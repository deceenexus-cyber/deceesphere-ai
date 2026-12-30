const API_BASE = "https://deceesphere-ai-api.deceenexus.workers.dev";
const API_URL = `${API_BASE}/chat`;
const MEMORY_URL = `${API_BASE}/memory`;

const form = document.querySelector("#chat-form");
const input = document.querySelector("#message-input");
const messages = document.querySelector("#messages");
const micButton = document.querySelector("#mic-button");
const micLabel = document.querySelector("#mic-label");
const stateLabel = document.querySelector("#assistant-state");
const stateObserver = new MutationObserver(() => {
  const state = (stateLabel?.textContent || "").toLowerCase();
  document.body.classList.toggle("ai-thinking", state.includes("thinking") || state.includes("scanning"));
  document.body.classList.toggle("ai-speaking", state.includes("speaking"));
});
if (stateLabel) stateObserver.observe(stateLabel, { childList:true, characterData:true, subtree:true });
const sendButton = form.querySelector(".send-button");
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
const deviceMetrics = document.querySelector("#device-metrics");
const deviceReport = document.querySelector("#device-report");
const deviceScanButton = document.querySelector("#scan-device");
const deviceScanStatus = document.querySelector("#device-scan-status");
const hudClock = document.querySelector("#hud-clock");
const hudDate = document.querySelector("#hud-date");
const networkStatus = document.querySelector("#network-status");
const voiceStatus = document.querySelector("#voice-status");
const systemStatus = document.querySelector("#system-status");
const backendStatus = document.querySelector("#backend-status");
async function updateBackendStatus() {
  if (!backendStatus) return;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);
  backendStatus.textContent = "CHECKING...";
  try {
    const response = await fetch(API_BASE + "/health", { cache: "no-store", signal: controller.signal });
    const data = await response.json().catch(() => ({}));
    if (!response.ok || !data.ok || !data.aiConfigured) {
      backendStatus.textContent = "API DEGRADED";
      backendStatus.dataset.state = "offline";
    } else {
      backendStatus.textContent = data.memoryConfigured ? "API ONLINE" : "AI ONLINE · MEMORY OFF";
      backendStatus.dataset.state = data.memoryConfigured ? "online" : "partial";
    }
  } catch {
    backendStatus.textContent = "API UNREACHABLE";
    backendStatus.dataset.state = "offline";
  } finally {
    clearTimeout(timeout);
  }
}

function updateHudTelemetry() {
  const now = new Date();
  if (hudClock) hudClock.textContent = now.toLocaleTimeString([], { hour12:false });
  if (hudDate) hudDate.textContent = now.toLocaleDateString([], { weekday:"short", day:"2-digit", month:"short", year:"numeric" }).toUpperCase();
  const online = navigator.onLine;
  if (networkStatus) networkStatus.innerHTML = '<i></i> ' + (online ? "BROWSER ONLINE" : "OFFLINE");
  if (systemStatus) {
    systemStatus.classList.toggle("offline", !online);
    const label = systemStatus.querySelector("span");
    if (label) label.textContent = online ? "SYSTEM ONLINE" : "NETWORK OFFLINE";
  }
  const voiceAvailable = Boolean(window.SpeechRecognition || window.webkitSpeechRecognition);
  if (voiceStatus) voiceStatus.textContent = voiceAvailable ? "VOICE READY" : "VOICE UNAVAILABLE";
}
updateHudTelemetry();
updateBackendStatus();
setInterval(updateHudTelemetry, 1000);
setInterval(updateBackendStatus, 30000);
window.addEventListener("online", updateHudTelemetry);
window.addEventListener("offline", updateHudTelemetry);


async function collectDeviceReport() {
  const report = { capturedAt:new Date().toLocaleString(), browser:navigator.userAgent||"Not exposed", platform:navigator.userAgentData?.platform||navigator.platform||"Not exposed", language:navigator.language||"Not exposed", online:navigator.onLine, screen:screen.width+" × "+screen.height+" pixels", viewport:innerWidth+" × "+innerHeight+" pixels", pixelRatio:window.devicePixelRatio||"Not exposed", cores:navigator.hardwareConcurrency||null, memoryGB:navigator.deviceMemory||null, connection:navigator.connection||navigator.mozConnection||navigator.webkitConnection||null, storage:null, battery:null };
  try { if(navigator.storage?.estimate){const e=await navigator.storage.estimate();report.storage={usage:Number.isFinite(e.usage)?e.usage:null,quota:Number.isFinite(e.quota)?e.quota:null};} } catch {}
  try { if(navigator.getBattery){const b=await navigator.getBattery();report.battery={level:Math.round(b.level*100),charging:b.charging};} } catch {}
  if(report.connection){report.connection={type:report.connection.type||null,effectiveType:report.connection.effectiveType||null,downlink:Number.isFinite(report.connection.downlink)?report.connection.downlink:null,rtt:Number.isFinite(report.connection.rtt)?report.connection.rtt:null,saveData:Boolean(report.connection.saveData)};}
  return report;
}
function formatBytes(bytes){if(!Number.isFinite(bytes))return "Unavailable";const units=["B","KB","MB","GB","TB"];let v=bytes,i=0;while(v>=1024&&i<units.length-1){v/=1024;i++;}return v.toFixed(i>1?2:0)+" "+units[i];}
function renderDeviceReport(r){
  const network=r.connection?[r.connection.effectiveType||r.connection.type,r.connection.downlink?r.connection.downlink+" Mbps estimate":null,r.connection.rtt?r.connection.rtt+" ms RTT estimate":null].filter(Boolean).join(" · ")||"Connected; details unavailable":r.online?"Online · details unavailable":"Offline";
  const metrics=[["DEVICE STATUS",r.online?"ONLINE":"OFFLINE"],["NETWORK",r.online?(r.connection?.effectiveType||"CONNECTED"):"OFFLINE"],["BROWSER STORAGE",r.storage?.quota?formatBytes(r.storage.quota):"UNAVAILABLE"]];
  deviceMetrics.replaceChildren();metrics.forEach(([k,v])=>{const d=document.createElement("div");d.className="device-metric";const s=document.createElement("small");s.textContent=k;const b=document.createElement("strong");b.textContent=v;d.append(s,b);deviceMetrics.append(d);});
  const rows=[["Platform",r.platform],["Browser",r.browser],["Language",r.language],["Display",r.screen+" · "+r.pixelRatio+"× pixel ratio"],["Viewport",r.viewport],["Processor threads (reported)",r.cores?String(r.cores):"Restricted / unavailable"],["Memory hint",r.memoryGB?"Approximately "+r.memoryGB+" GB (coarse browser hint)":"Restricted / unavailable"],["Browser storage",r.storage?.quota?formatBytes(r.storage.usage)+" used / "+formatBytes(r.storage.quota)+" quota":"Estimate unavailable"],["Network",network],["Battery",r.battery?r.battery.level+"% · "+(r.battery.charging?"charging":"not charging"):"Not exposed by this browser"],["Scan time",r.capturedAt]];
  deviceReport.replaceChildren();rows.forEach(([k,v])=>{const d=document.createElement("div");d.className="device-report-row";const s=document.createElement("span");s.textContent=k;const b=document.createElement("strong");b.textContent=v||"Unavailable";d.append(s,b);deviceReport.append(d);});
  deviceReport.hidden=false;deviceScanStatus.textContent="SCAN COMPLETE · LOCAL DATA";
  return rows.map(([k,v])=>k+": "+(v||"Unavailable")).join("\n");
}


const MAX_CONTEXT_MESSAGES = 10;
const MAX_CONTEXT_CHARS = 1000;
let conversationHistory = [];

function normalizeConversation(items) {
  if (!Array.isArray(items)) return [];
  const normalized = [];
  for (const item of items) {
    if (!item || !["user", "assistant"].includes(item.role) || typeof item.content !== "string") continue;
    const content = item.content.trim().slice(0, MAX_CONTEXT_CHARS);
    if (!content) continue;
    if (normalized.length && normalized[normalized.length - 1].role === item.role) {
      normalized[normalized.length - 1] = { role: item.role, content };
    } else {
      normalized.push({ role: item.role, content });
    }
  }
  while (normalized.length && normalized[0].role !== "user") normalized.shift();
  while (normalized.length && normalized[normalized.length - 1].role !== "assistant") normalized.pop();
  return normalized.slice(-40);
}

function persistConversation() {
  try { localStorage.setItem(CHAT_STORAGE_KEY, JSON.stringify(conversationHistory)); } catch {}
}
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
const MAX_LOCAL_TASKS = 100;

function normalizeTasks(items) {
  if (!Array.isArray(items)) return [];
  return items
    .filter(item => item && typeof item === "object" &&
      typeof item.id === "string" && item.id.length > 0 &&
      typeof item.title === "string" && item.title.trim().length > 0 &&
      typeof item.completed === "boolean")
    .slice(0, MAX_LOCAL_TASKS)
    .map(item => ({
      id: item.id.slice(0, 100),
      title: item.title.trim().slice(0, 180),
      dueAt: typeof item.dueAt === "string" && Number.isFinite(Date.parse(item.dueAt))
        ? new Date(item.dueAt).toISOString() : null,
      completed: item.completed,
      notified: Boolean(item.notified),
      createdAt: typeof item.createdAt === "string" && Number.isFinite(Date.parse(item.createdAt))
        ? new Date(item.createdAt).toISOString() : new Date().toISOString()
    }));
}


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

async function handleMemoryCommand(message) {
  const rememberMatch = message.match(/^(?:please\s+)?(?:remember\s+that\s+|remember:\s*|keep\s+in\s+mind\s+that\s+|save\s+this(?:\s+to\s+memory)?\s*:\s*)(.+)$/i);
  const forgetAll = /^(?:please\s+)?(?:forget|delete|clear)\s+(?:all|everything)(?:\s+(?:of\s+)?(?:my\s+)?memories)?[.!]?$/i.test(message);
  const forgetMatch = message.match(/^(?:please\s+)?(?:forget|delete)\s+(?:that\s+)?(.+)$/i);
  if (!rememberMatch && !forgetAll && !forgetMatch) return false;

  addMessage(message, "user");
  input.value = "";
  input.disabled = true;
  sendButton.disabled = true;
  stateLabel.textContent = "UPDATING PERSONAL CONTEXT...";
  let reply = "";

  try {
    let response;
    if (rememberMatch) {
      const memory = rememberMatch[1].trim().replace(/[.!?]+$/, "");
      if (!memory || memory.length > 240) {
        throw new Error("Please keep a saved note between 1 and 240 characters.");
      }
      response = await fetch(MEMORY_URL + "?deviceId=" + encodeURIComponent(deviceId), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ memory })
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || "I couldn't save that information.");
      reply = data.message === "That memory is already saved."
        ? "I already have that information saved. I'll keep using it when it's relevant."
        : "Got it. I'll remember that and use it when it's relevant.";
    } else if (forgetAll) {
      response = await fetch(MEMORY_URL + "?deviceId=" + encodeURIComponent(deviceId), {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ clearAll: true })
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || "I couldn't clear saved information.");
      reply = "I've cleared the saved personal context for this browser.";
    } else {
      const target = forgetMatch[1].trim().replace(/[.!?]+$/, "").toLowerCase();
      response = await fetch(MEMORY_URL + "?deviceId=" + encodeURIComponent(deviceId));
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || "I couldn't check saved information.");
      const matches = (Array.isArray(data.memories) ? data.memories : []).filter(item =>
        item && typeof item.text === "string" &&
        (item.text.toLowerCase() === target || item.text.toLowerCase().includes(target))
      );
      if (matches.length === 0) {
        reply = "I couldn't find a saved note matching that description, so nothing was deleted.";
      } else if (matches.length > 1) {
        reply = "I found more than one matching note. Please describe the exact information you want me to forget.";
      } else {
        response = await fetch(MEMORY_URL + "?deviceId=" + encodeURIComponent(deviceId), {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id: matches[0].id })
        });
        const deleted = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(deleted.error || "I couldn't delete that saved information.");
        reply = "Okay. I've removed that saved information.";
      }
    }
  } catch (error) {
    reply = "I couldn't update saved personal context: " + error.message;
  }

  addMessage(reply, "assistant");
  speak(reply);
  conversationHistory = normalizeConversation([...conversationHistory, { role: "user", content: message }, { role: "assistant", content: reply }]);
  persistConversation();
  stateLabel.textContent = "AI READY";
  input.disabled = false;
  sendButton.disabled = false;
  input.focus();
  return true;
}

function parseTaskDue(title) {
  const match = title.match(/\s+(today|tomorrow)\s+at\s+(\d{1,2})(?::(\d{2}))?\s*(am|pm)?\s*$/i);
  if (!match) return { title: title.trim(), dueAt: null };
  let hour = Number(match[2]);
  const minute = Number(match[3] || 0);
  const meridiem = (match[4] || "").toLowerCase();
  if (minute > 59 || hour > 23 || hour < 0 || (meridiem && (hour < 1 || hour > 12))) {
    return { title: title.trim(), dueAt: null };
  }
  if (meridiem === "pm" && hour !== 12) hour += 12;
  if (meridiem === "am" && hour === 12) hour = 0;
  const date = new Date();
  if (match[1].toLowerCase() === "tomorrow") date.setDate(date.getDate() + 1);
  date.setHours(hour, minute, 0, 0);
  return { title: title.slice(0, match.index).trim(), dueAt: date.toISOString() };
}

function finishLocalCommand(userText, reply) {
  addMessage(userText, "user");
  addMessage(reply, "assistant");
  speak(reply);
  conversationHistory = normalizeConversation([...conversationHistory, { role: "user", content: userText }, { role: "assistant", content: reply }]);
  persistConversation();
}

function handleTaskCommand(message) {
  const addMatch = message.match(/^(?:please\s+)?(?:remind me to|add task:|create task:)\s*(.+)$/i);
  const listMatch = /^(?:show|list)\s+(?:all\s+)?my tasks[?!.]*$|^what are my tasks[?!.]*$/i.test(message);
  const completeMatch = message.match(/^(?:complete|finish|mark done)(?:\s+task)?:\s*(.+)$/i);
  const deleteMatch = message.match(/^delete\s+task:\s*(.+)$/i);
  if (!addMatch && !listMatch && !completeMatch && !deleteMatch) return false;

  let reply = "";
  if (addMatch) {
    if (tasks.length >= MAX_LOCAL_TASKS) {
      reply = "Your task list has reached its 100-task limit. Delete an old task before adding another.";
    } else {
    const parsed = parseTaskDue(addMatch[1].trim());
    if (!parsed.title) {
      reply = "Tell me what the task is, and I'll add it.";
    } else {
      tasks.unshift({
        id: crypto.randomUUID(),
        title: parsed.title.slice(0, 180),
        dueAt: parsed.dueAt,
        completed: false,
        notified: false,
        createdAt: new Date().toISOString()
      });
      saveTasks();
      renderTasks();
      reply = parsed.dueAt
        ? "Task added: " + parsed.title + ". I'll remind you at " + new Date(parsed.dueAt).toLocaleString() + " while DECEESPHERE is open and notifications are enabled."
        : "Task added: " + parsed.title + ". No alert time was set; you can add one in the task panel.";
    }
    }
  } else if (listMatch) {
    const active = tasks.filter(task => !task.completed);
    reply = active.length
      ? "You have " + active.length + " active task(s): " + active.slice(0, 6).map((task, index) => (index + 1) + ". " + task.title + (task.dueAt ? " — " + new Date(task.dueAt).toLocaleString() : "")).join("; ") + (active.length > 6 ? "; and " + (active.length - 6) + " more." : ".")
      : "You have no active tasks right now.";
  } else {
    const target = (completeMatch ? completeMatch[1] : deleteMatch[1]).trim().toLowerCase();
    const matches = tasks.filter(task => task.title.toLowerCase().includes(target));
    if (!matches.length) {
      reply = "I couldn't find an active task matching that description.";
    } else if (matches.length > 1) {
      reply = "I found several matching tasks. Use a more specific task title so I change the right one.";
    } else if (completeMatch) {
      matches[0].completed = true;
      saveTasks();
      renderTasks();
      reply = "Marked as complete: " + matches[0].title + ".";
    } else {
      const removed = matches[0];
      tasks = tasks.filter(task => task.id !== removed.id);
      saveTasks();
      renderTasks();
      reply = "Deleted task: " + removed.title + ".";
    }
  }
  finishLocalCommand(message, reply);
  return true;
}

async function sendMessage(message, deviceContext = null) {
  const clean = message.trim();
  if (!clean || sendButton.disabled) return;
  if (!deviceContext && await handleMemoryCommand(clean)) return;
  if (!deviceContext && handleTaskCommand(clean)) return;
  if (!deviceContext && /\b(analy[sz]e|scan|review|check)\b.{0,35}\b(my )?(phone|device|mobile)\b|\b(phone|device)\b.{0,35}\b(analy[sz]e|scan|review|check)\b/i.test(clean)) {
    stateLabel.textContent = "SCANNING DEVICE...";
    try { const report = await collectDeviceReport(); await sendMessage(clean, renderDeviceReport(report)); }
    catch { await sendMessage(clean + " (Device scan unavailable in this browser.)", "scan-unavailable"); }
    return;
  }
  if (clean.length > 1200) {
    addMessage("Please keep each message under 1,200 characters so I can process it correctly.", "assistant");
    return;
  }
  addMessage(clean, "user");
  input.value = "";
  input.disabled = true;
  sendButton.disabled = true;
  stateLabel.textContent = "THINKING...";
  // Keep ten recent messages (five complete turns) within the Worker request limit.
  // The current user message is always retained and the history starts on a user turn.
  const messageForAI = deviceContext
    ? clean.slice(0, 180) + "\n\nThe user explicitly requested a phone analysis. Analyse only these browser-exposed readings; explain limitations and do not infer unavailable hardware data:\n" + deviceContext.slice(0, 650)
    : clean;
  const outgoingHistory = [...conversationHistory, { role: "user", content: messageForAI }]
    .slice(-MAX_CONTEXT_MESSAGES)
    .map(item => ({ role: item.role, content: item.content.slice(0, MAX_CONTEXT_CHARS) }));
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
    // Keep the full reply visible; bound saved context to keep future requests quick.
    conversationHistory = normalizeConversation([...outgoingHistory, { role: "assistant", content: reply }]);
    persistConversation();
    addMessage(reply, "assistant");
    stateLabel.textContent = "AI READY";
    speak(reply);
  } catch (error) {
    const message = error.name === "AbortError"
      ? "That request took too long. Please try again."
      : error.message;
    // Do not store an unanswered user turn: it can corrupt the next chat template.
    addMessage(`I couldn't complete that request: ${message}`, "assistant");
    const errorBubble = messages.lastElementChild;
    const retryButton = document.createElement("button");
    retryButton.type = "button";
    retryButton.className = "utility-button retry-button";
    retryButton.textContent = "RETRY REQUEST";
    retryButton.addEventListener("click", () => {
      const failedBubble = errorBubble.previousElementSibling;
      failedBubble?.remove();
      errorBubble.remove();
      sendMessage(clean, deviceContext);
    }, { once: true });
    errorBubble?.querySelector(".message-content")?.append(retryButton);
    stateLabel.textContent = "CONNECTION ISSUE";
  } finally {
    clearTimeout(requestTimeout);
    input.disabled = false;
    sendButton.disabled = false;
    input.focus();
  }
}

deviceScanButton?.addEventListener("click",async()=>{deviceScanButton.disabled=true;deviceScanStatus.textContent="READING AVAILABLE DEVICE SIGNALS...";stateLabel.textContent="SCANNING DEVICE...";try{renderDeviceReport(await collectDeviceReport());stateLabel.textContent="AI READY";}catch{deviceScanStatus.textContent="SCAN UNAVAILABLE";stateLabel.textContent="AI READY";}finally{deviceScanButton.disabled=false;}});
form.addEventListener("submit", event => {
  event.preventDefault();
  const value=input.value;
  if (/\b(analy[sz]e|scan|review|check)\b.{0,35}\b(my )?(phone|device|mobile)\b|\b(phone|device)\b.{0,35}\b(analy[sz]e|scan|review|check)\b/i.test(value)) {
    input.value="";stateLabel.textContent="SCANNING DEVICE...";
    collectDeviceReport().then(report=>sendMessage(value,renderDeviceReport(report))).catch(()=>sendMessage(value+" (Device scan unavailable in this browser.)"));
    return;
  }
  sendMessage(value);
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
      conversationHistory = normalizeConversation(saved);
      messages.replaceChildren();
      conversationHistory.forEach(item => addMessage(item.content, item.role));
    }
  } catch { conversationHistory = []; }
};
restoreChat();
function saveTasks() {
  tasks = normalizeTasks(tasks);
  try { localStorage.setItem(TASK_STORAGE_KEY, JSON.stringify(tasks)); } catch {}
}
function renderTasks() {
  if (!taskList) return;
  if (taskCount) taskCount.textContent = tasks.filter(task => !task.completed).length + " ACTIVE";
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
  if (tasks.length >= MAX_LOCAL_TASKS) { notificationStatus.textContent = "TASK LIMIT REACHED · DELETE AN OLD TASK"; return; }
  tasks.unshift({ id: crypto.randomUUID(), title, dueAt: taskDue.value ? new Date(taskDue.value).toISOString() : null, completed: false, notified: false, createdAt: new Date().toISOString() });
  saveTasks(); renderTasks(); taskForm.reset();
});
notificationButton?.addEventListener("click", async () => {
  if (!("Notification" in window)) { notificationStatus.textContent = "NOT SUPPORTED IN THIS BROWSER"; return; }
  const permission = await Notification.requestPermission();
  notificationStatus.textContent = permission === "granted" ? "NOTIFICATIONS ENABLED" : "NOTIFICATIONS " + permission.toUpperCase();
  if (permission === "granted") checkDueTasks();
});
try { tasks = normalizeTasks(JSON.parse(localStorage.getItem(TASK_STORAGE_KEY) || "[]")); } catch { tasks = []; }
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
