const baseUrlInput = document.getElementById("base-url");
const tokenInput = document.getElementById("token");
const projectSelect = document.getElementById("project");
const loadBtn = document.getElementById("load-projects");
const captureBtn = document.getElementById("capture-btn");
const statusEl = document.getElementById("status");

chrome.storage.local.get(["signoffBaseUrl", "signoffToken"], (res) => {
  if (res.signoffBaseUrl) baseUrlInput.value = res.signoffBaseUrl;
  if (res.signoffToken) {
    tokenInput.value = res.signoffToken;
    void fetchProjects();
  }
});

async function fetchProjects() {
  const baseUrl = baseUrlInput.value.trim().replace(/\/+$/, "");
  const token = tokenInput.value.trim();
  if (!token) {
    statusEl.textContent = "Paste your Extension Token from SignOff Settings first.";
    return;
  }
  await chrome.storage.local.set({ signoffBaseUrl: baseUrl, signoffToken: token });
  statusEl.textContent = "Loading projects...";
  try {
    const res = await fetch(`${baseUrl}/api/extension/capture`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(json.error || "Invalid token");
    projectSelect.innerHTML = "";
    (json.projects || []).forEach((p) => {
      const opt = document.createElement("option");
      opt.value = p.id;
      opt.textContent = p.title;
      projectSelect.appendChild(opt);
    });
    statusEl.textContent = `Loaded ${(json.projects || []).length} active project(s).`;
  } catch (err) {
    statusEl.textContent = err.message || "Could not load projects.";
  }
}

loadBtn.addEventListener("click", () => {
  void fetchProjects();
});

captureBtn.addEventListener("click", () => {
  const projectId = projectSelect.value;
  if (!projectId) {
    statusEl.textContent = "Select a target project first.";
    return;
  }
  captureBtn.disabled = true;
  statusEl.textContent = "Capturing & uploading to SignOff...";

  chrome.runtime.sendMessage(
    {
      type: "SIGNOFF_CAPTURE_AND_UPLOAD",
      baseUrl: baseUrlInput.value.trim(),
      token: tokenInput.value.trim(),
      projectId,
      captureDesktop: document.getElementById("cap-desktop").checked,
      captureMobile: document.getElementById("cap-mobile").checked,
      notes: document.getElementById("notes").value.trim(),
    },
    (reply) => {
      captureBtn.disabled = false;
      if (!reply || !reply.ok) {
        statusEl.textContent = (reply && reply.error) || "Upload failed.";
        return;
      }
      statusEl.textContent = `Uploaded ${reply.version ? reply.version.label : "new version"} successfully.`;
    }
  );
});
