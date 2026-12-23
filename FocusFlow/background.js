"use strict";

const STORAGE_KEY = "timerState";
const ALARM_NAME = "focusflow-session-end";
const MODES = {
  focus: { durationMs: 25 * 60 * 1000, label: "Focus Time" },
  break: { durationMs: 5 * 60 * 1000, label: "Short Break" }
};

function createInitialState() {
  return {
    mode: "focus",
    status: "idle",
    durationMs: MODES.focus.durationMs,
    remainingMs: MODES.focus.durationMs,
    endTime: null,
    completedFocusSessions: 0
  };
}

async function readState() {
  const stored = await chrome.storage.local.get(STORAGE_KEY);
  return stored[STORAGE_KEY] || null;
}

async function writeState(state) {
  await chrome.storage.local.set({ [STORAGE_KEY]: state });
  broadcastState(state);
  return state;
}

function broadcastState(state) {
  chrome.runtime.sendMessage({ type: "STATE_UPDATED", state }, () => {
    // There is no popup listener when the popup is closed; that is expected.
    void chrome.runtime.lastError;
  });
}

async function clearSessionAlarm() {
  await chrome.alarms.clear(ALARM_NAME);
}

async function scheduleSessionAlarm(endTime) {
  await chrome.alarms.create(ALARM_NAME, { when: endTime });
}

function showCompletionNotification(mode) {
  const isFocus = mode === "focus";
  const title = isFocus ? "Focus session complete" : "Break is over";
  const message = isFocus
    ? "Nice work! Your focus session is complete. Time for a short break."
    : "Your break is complete. Ready to focus again?";

  chrome.notifications.create(`focusflow-${Date.now()}`, {
    type: "basic",
    iconUrl: "icons/icon48.png",
    title,
    message,
    priority: 1
  }, () => {
    if (chrome.runtime.lastError) {
      console.warn("FocusFlow could not show a notification:", chrome.runtime.lastError.message);
    }
  });
}

async function finishSession(state) {
  await clearSessionAlarm();
  const completedState = {
    ...state,
    status: "idle",
    remainingMs: 0,
    endTime: null,
    completedFocusSessions: state.completedFocusSessions + (state.mode === "focus" ? 1 : 0)
  };
  await writeState(completedState);
  showCompletionNotification(state.mode);
  return completedState;
}

async function reconcileState(state) {
  if (!state) {
    const initialState = createInitialState();
    await writeState(initialState);
    return initialState;
  }

  const mode = MODES[state.mode] ? state.mode : "focus";
  const durationMs = MODES[mode].durationMs;
  const normalized = {
    ...createInitialState(),
    ...state,
    mode,
    durationMs,
    completedFocusSessions: Number.isFinite(state.completedFocusSessions)
      ? Math.max(0, state.completedFocusSessions)
      : 0
  };

  if (normalized.status === "running") {
    const endTime = Number(normalized.endTime);
    if (!Number.isFinite(endTime) || endTime <= Date.now()) {
      return finishSession({ ...normalized, mode });
    }
    normalized.endTime = endTime;
    normalized.remainingMs = endTime - Date.now();
    await scheduleSessionAlarm(endTime);
  } else {
    normalized.status = normalized.status === "paused" ? "paused" : "idle";
    normalized.endTime = null;
    normalized.remainingMs = Math.max(0, Math.min(durationMs, Number(normalized.remainingMs) || 0));
    await clearSessionAlarm();
  }

  if (JSON.stringify(normalized) !== JSON.stringify(state)) {
    await writeState(normalized);
  }
  return normalized;
}

async function getCurrentState() {
  return reconcileState(await readState());
}

async function handleCommand(message) {
  let state = await getCurrentState();

  switch (message.type) {
    case "GET_STATE":
      return state;

    case "START": {
      console.log("START command executing");
      if (state.status === "running") return state;
      const remainingMs = state.remainingMs > 0 ? state.remainingMs : state.durationMs;
      state = {
        ...state,
        status: "running",
        remainingMs,
        endTime: Date.now() + remainingMs
      };
      await scheduleSessionAlarm(state.endTime);
      return writeState(state);
    }

    case "PAUSE": {
      if (state.status !== "running") return state;
      const remainingMs = Math.max(0, state.endTime - Date.now());
      await clearSessionAlarm();
      if (remainingMs === 0) return finishSession(state);
      return writeState({ ...state, status: "paused", remainingMs, endTime: null });
    }

    case "RESET": {
      await clearSessionAlarm();
      return writeState({
        ...state,
        status: "idle",
        remainingMs: state.durationMs,
        endTime: null
      });
    }

    case "SET_MODE": {
      if (!MODES[message.mode]) throw new Error("Choose Focus or Short Break.");
      if (state.status === "running") throw new Error("Pause the timer before changing sessions.");
      await clearSessionAlarm();
      return writeState({
        ...state,
        mode: message.mode,
        status: "idle",
        durationMs: MODES[message.mode].durationMs,
        remainingMs: MODES[message.mode].durationMs,
        endTime: null
      });
    }

    default:
      throw new Error("Unknown timer command.");
  }
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  console.log("Message received:", message);
  if (!message || !["GET_STATE", "START", "PAUSE", "RESET", "SET_MODE"].includes(message.type)) {
    return false;
  }

  handleCommand(message)
    .then((state) => sendResponse({ ok: true, state }))
    .catch((error) => {
      console.error("FocusFlow command failed:", error);
      sendResponse({ ok: false, error: error.message || "Unable to update the timer." });
    });
  return true;
});

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name !== ALARM_NAME) return;
  getCurrentState().catch((error) => console.error("FocusFlow alarm handling failed:", error));
});

chrome.runtime.onInstalled.addListener(() => {
  getCurrentState().catch((error) => console.error("FocusFlow initialization failed:", error));
});

chrome.runtime.onStartup.addListener(() => {
  getCurrentState().catch((error) => console.error("FocusFlow startup recovery failed:", error));
});
