(() => {
  const MAX_ERRORS = 20;
  const errors = [];

  function pushError(entry) {
    const clean = String(entry || "").trim();
    if (!clean) return;
    errors.push(clean.slice(0, 300));
    if (errors.length > MAX_ERRORS) errors.shift();
  }

  const origConsoleError = console.error;
  console.error = function (...args) {
    try {
      pushError(`[console.error] ${args.map(String).join(" ")}`);
    } catch {}
    return origConsoleError.apply(this, args);
  };

  window.addEventListener("error", (ev) => {
    pushError(`[window.error] ${ev.message || "Script error"}`);
  });

  window.addEventListener("unhandledrejection", (ev) => {
    pushError(`[unhandledrejection] ${ev.reason ? String(ev.reason) : "Promise rejected"}`);
  });

  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (msg && msg.type === "SIGNOFF_COLLECT_TELEMETRY") {
      sendResponse({
        sourceUrl: window.location.href,
        viewport: `${window.innerWidth}x${window.innerHeight}`,
        width: window.innerWidth,
        height: window.innerHeight,
        browserVersion: navigator.userAgent,
        consoleErrors: [...errors],
        title: document.title || window.location.hostname,
      });
    }
  });
})();
