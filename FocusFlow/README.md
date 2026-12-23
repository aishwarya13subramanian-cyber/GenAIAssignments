# FocusFlow — Pomodoro Timer

FocusFlow is a lightweight Manifest V3 browser extension for Chrome and Microsoft Edge. It offers a 25-minute focus timer and a 5-minute short break, keeps its state when its popup closes, and sends a browser notification when a session ends.

## Project structure

- `manifest.json` declares the extension, its permissions, popup, icons, and background service worker.
- `popup.html` contains the accessible timer interface and its controls.
- `popup.css` provides the responsive, minimalist popup styling.
- `popup.js` renders the timer, handles button clicks, and exchanges messages with the service worker.
- `background.js` owns the timer state, schedules alarms, persists state, and sends completion notifications.
- `icons/` contains the extension artwork at the sizes requested by Chromium browsers.

## How it works

The popup sends commands (`GET_STATE`, `START`, `PAUSE`, `RESET`, or `SET_MODE`) to the background service worker with `chrome.runtime.sendMessage`. The worker responds with the latest state. It also broadcasts state changes while the popup is open, and the popup listens for updates from both runtime messages and `chrome.storage.onChanged`.

The timer's authoritative state is stored in `chrome.storage.local`. While a session runs, that state includes an absolute end timestamp. The service worker schedules a one-shot `chrome.alarms` alarm for that timestamp. Alarms are managed by the browser, so the countdown is not dependent on a popup or a JavaScript interval remaining alive. When the worker starts or the popup requests the state, it reconciles the saved end time and recreates a missing alarm when needed. The small interval in `popup.js` only refreshes the visible digits; it does not power the background timer.

FocusFlow uses only the Chromium `chrome.*` extension APIs and plain HTML, CSS, and JavaScript. No build step or external dependencies are needed. Current Chrome and Edge releases are recommended because Chromium enforces a minimum delay for alarms.

## Install in Google Chrome

1. Keep the project files together in one folder and verify that `manifest.json` is at its root.
2. Open `chrome://extensions`.
3. Turn on **Developer mode**.
4. Select **Load unpacked** and choose the FocusFlow project folder.
5. Pin the FocusFlow icon from the Extensions menu if desired, then select it to open the popup.

## Install in Microsoft Edge

1. Open `edge://extensions`.
2. Turn on **Developer mode**.
3. Select **Load unpacked** and choose the same FocusFlow project folder.
4. Pin the extension from the toolbar or Extensions menu to make it easy to open.

The same source folder can be loaded by both browsers; no browser-specific build is needed.

## Test the timer

1. Open the popup and confirm it starts at **25:00** in **Focus Time**.
2. Select **Start focus** and check that the display counts down.
3. Close the popup, wait briefly, then reopen it. The remaining time should reflect the elapsed time.
4. Select **Pause**, wait, and confirm the time remains unchanged. Select **Start focus** to resume.
5. Select the reset icon and confirm the selected session returns to its full duration.
6. Pause or reset the timer, select **Short Break**, and verify it starts at **05:00**. Switch back to **Focus** to restore **25:00**.
7. To test a completion notification quickly, temporarily change the appropriate duration in `background.js` and `popup.js` to about one minute, reload the extension, start a session, and wait for it to finish. Restore the standard durations afterward. (Chromium may delay alarms slightly; do not use very short test durations.)
8. Repeat the basic flow in the other browser.

When code changes are made, use the extension's **Reload** control on the browser's extensions page before testing again. Reloading the extension resets its service worker context, but the saved timer state is recovered from local storage.

## Troubleshooting

- **The extension does not load:** Make sure you select the project folder itself, not its parent, and that `manifest.json` is directly inside it. Check the extensions page for syntax errors.
- **The popup is blank or controls do not work:** Open the popup, right-click it, choose **Inspect**, and check the Console. Also inspect the extension's service worker from its card on the extensions page.
- **No notification appears:** Check the browser/operating-system notification settings, ensure notifications are allowed, and verify that the alarm has reached its end time. Keep in mind that alarms may fire later than requested, especially when a device is asleep.
- **The timer appears to have paused after closing the popup:** Closing the popup should not pause it. Reopen the popup and check its remaining time; the worker relies on the saved end timestamp and browser alarm rather than the popup remaining open.
- **The session mode will not change:** Pause the running timer first. Switching modes intentionally resets the selected mode to its full duration.
- **The icon is missing:** Confirm all three PNG files exist inside `icons/` at the exact names referenced by `manifest.json`.

## Timer behavior notes

- Focus is 25 minutes; Short Break is 5 minutes.
- Changing the session type while paused or idle resets it to that type's full duration.
- A completed focus session increments the completed-session count. Completion does not automatically start or switch to a break; choose Short Break when ready.
- Pause and reset are available while the popup is open. The timer itself continues in the background when the popup is closed.
