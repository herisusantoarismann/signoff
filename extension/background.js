async function collectTelemetry(tabId) {
  try {
    return await chrome.tabs.sendMessage(tabId, { type: "SIGNOFF_COLLECT_TELEMETRY" });
  } catch {
    return {
      sourceUrl: "",
      viewport: "1440x900",
      width: 1440,
      height: 900,
      browserVersion: navigator.userAgent,
      consoleErrors: [],
      title: "Page Capture",
    };
  }
}

async function captureActiveTab(tab, label, includeMobileWidth = false) {
  const telemetry = await collectTelemetry(tab.id);
  let restoredBounds = null;

  if (includeMobileWidth && tab.windowId) {
    try {
      const win = await chrome.windows.get(tab.windowId);
      restoredBounds = { width: win.width, height: win.height };
      await chrome.windows.update(tab.windowId, { width: 410, height: 860 });
      await new Promise((r) => setTimeout(r, 350));
    } catch {}
  }

  const dataUrl = await chrome.tabs.captureVisibleTab(tab.windowId, { format: "png" });

  if (restoredBounds && tab.windowId) {
    try {
      await chrome.windows.update(tab.windowId, restoredBounds);
    } catch {}
  }

  return {
    title: `${telemetry.title || "Page"} (${label})`.slice(0, 120),
    imageBase64: dataUrl,
    width: includeMobileWidth ? 390 : telemetry.width || 1440,
    height: includeMobileWidth ? 844 : telemetry.height || 900,
    sourceUrl: telemetry.sourceUrl || tab.url || "",
    viewport: includeMobileWidth ? "Mobile 390x844" : `Desktop ${telemetry.viewport || "1440x900"}`,
    browserVersion: telemetry.browserVersion || navigator.userAgent,
    consoleErrors: telemetry.consoleErrors || [],
  };
}

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (!msg || msg.type !== "SIGNOFF_CAPTURE_AND_UPLOAD") return false;

  (async () => {
    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (!tab || !tab.id) throw new Error("No active tab available.");

      const captures = [];
      if (msg.captureDesktop !== false) {
        captures.push(await captureActiveTab(tab, "Desktop", false));
      }
      if (msg.captureMobile) {
        captures.push(await captureActiveTab(tab, "Mobile 390px", true));
      }

      const cleanBase = String(msg.baseUrl || "https://signoff.id").replace(/\/+$/, "");
      const res = await fetch(`${cleanBase}/api/extension/capture`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${msg.token}`,
        },
        body: JSON.stringify({
          projectId: msg.projectId,
          notes: msg.notes || "Captured via SignOff Chrome Extension",
          captures,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || `Upload failed (${res.status})`);
      sendResponse({ ok: true, version: json.version });
    } catch (err) {
      sendResponse({ ok: false, error: err && err.message ? err.message : "Upload failed" });
    }
  })();

  return true;
});
