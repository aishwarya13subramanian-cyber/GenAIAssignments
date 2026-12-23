"use strict";

const MODES = {
  focus: { label: "Focus Time", buttonLabel: "Start focus", durationMs: 25 * 60 * 1000 },
  break: { label: "Short Break", buttonLabel: "Start break", durationMs: 5 * 60 * 1000 }
};

const elements = {
  timerRing: document.getElementById("timer-ring"),
  timeDisplay: document.getElementById("time-display"),
  sessionLabel: document.getElementById("session-label"),
  timerState: document.getElementById("timer-state"),
  statusDot: document.getElementById("status-dot"),
  startButton: document.getElementById("start-button"),
  pauseButton: document.getElementById("pause-button"),
  resetButton: document.getElementById("reset-button"),
  focusMode: document.getElementById("focus-mode"),
  breakMode: document.getElementById("break-mode"),
  sessionCount: document.getElementById("session-count"),
  errorMessage: document.getElementById("error-message")
};

let currentState = null;
let renderTimerId = null;

function sendCommand(type, payload = {}) {
  return new Promise((resolve, reject) => {
    chrome.runtime.sendMessage({ type, ...payload }, (response) => {
      const runtimeError = chrome.runtime.lastError;
      if (runtimeError) {
        reject(new Error(runtimeError.message));
        return;
      }
      if (!response || !response.ok) {
        reject(new Error(response?.error || "The timer could not complete that action."));
        return;
      }
      resolve(response.state);
    });
  });
}

function getRemainingMs(state) {
  if (state.status === "running" && state.endTime) {
    return Math.max(0, state.endTime - Date.now());
  }
  return Math.max(0, state.remainingMs);
}

function formatTime(milliseconds) {
  const totalSeconds = Math.ceil(milliseconds / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

function render() {
  if (!currentState) return;

  const mode = MODES[currentState.mode] || MODES.focus;
  const remainingMs = getRemainingMs(currentState);
  const progress = currentState.durationMs > 0
    ? Math.max(0, Math.min(1, 1 - remainingMs / currentState.durationMs))
    : 0;

  elements.timeDisplay.textContent = formatTime(remainingMs);
  elements.sessionLabel.textContent = mode.label;
  elements.startButton.textContent = mode.buttonLabel;
  elements.startButton.disabled = currentState.status === "running";
  elements.pauseButton.disabled = currentState.status !== "running";
  elements.focusMode.disabled = currentState.status === "running";
  elements.breakMode.disabled = currentState.status === "running";
  elements.statusDot.classList.toggle("is-running", currentState.status === "running");
  elements.timerRing.classList.toggle("is-break", currentState.mode === "break");
  elements.timerRing.style.setProperty("--ring-progress", `${(progress * 360).toFixed(2)}deg`);
  elements.focusMode.classList.toggle("is-active", currentState.mode === "focus");
  elements.breakMode.classList.toggle("is-active", currentState.mode === "break");
  elements.focusMode.setAttribute("aria-pressed", String(currentState.mode === "focus"));
  elements.breakMode.setAttribute("aria-pressed", String(currentState.mode === "break"));

  if (currentState.status === "running") {
    elements.timerState.textContent = "Stay focused — you’ve got this.";
  } else if (currentState.status === "paused") {
    elements.timerState.textContent = "Paused — ready when you are.";
  } else if (remainingMs === 0) {
    elements.timerState.textContent = "Session complete. Take a breath.";
  } else {
    elements.timerState.textContent = "Ready when you are";
  }

  const completed = currentState.completedFocusSessions || 0;
  elements.sessionCount.textContent = completed === 0
    ? "Ready for your first session"
    : `${completed} focus ${completed === 1 ? "session" : "sessions"} completed`;
}

function showError(error) {
  elements.errorMessage.textContent = error instanceof Error ? error.message : "Something went wrong.";
  elements.errorMessage.hidden = false;
}

async function runAction(action) {
  elements.errorMessage.hidden = true;
  try {
    currentState = await action();
    render();
  } catch (error) {
    showError(error);
  }
}

function refreshState() {
  return runAction(() => sendCommand("GET_STATE"));
}

elements.startButton.addEventListener("click", () => runAction(() => sendCommand("START")));
elements.pauseButton.addEventListener("click", () => runAction(() => sendCommand("PAUSE")));
elements.resetButton.addEventListener("click", () => runAction(() => sendCommand("RESET")));
elements.focusMode.addEventListener("click", () => runAction(() => sendCommand("SET_MODE", { mode: "focus" })));
elements.breakMode.addEventListener("click", () => runAction(() => sendCommand("SET_MODE", { mode: "break" })));

chrome.storage.onChanged.addListener((changes, areaName) => {
  if (areaName === "local" && changes.timerState?.newValue) {
    currentState = changes.timerState.newValue;
    render();
  }
});

chrome.runtime.onMessage.addListener((message) => {
  if (message?.type === "STATE_UPDATED" && message.state) {
    currentState = message.state;
    render();
  }
});

refreshState();
renderTimerId = window.setInterval(render, 250);
window.addEventListener("unload", () => window.clearInterval(renderTimerId), { once: true });
