function createPanel() {
  if (document.getElementById("helpbot-panel")) return true

  let panel = document.createElement("div")
  panel.id = "helpbot-panel"
  panel.style.display = "none"
  panel.innerHTML = `
    <div id="helpbot-header">
      <div id="helpbot-header-icon"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"/></svg></div>
      <div id="helpbot-header-text">
        <div id="helpbot-header-title">HelpBot</div>
        <div id="helpbot-header-subtitle">Assistant formulaire intelligent</div>
      </div>
      <div id="helpbot-settings-btn" title="Configuration"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg></div>
      <div id="helpbot-close">✕</div>
    </div>
    <div id="helpbot-settings-view">
      <div class="helpbot-settings-title">Configuration Serveur</div>
      <div class="helpbot-settings-group">
        <div class="helpbot-settings-label">URL du Portail Client (Cible)</div>
        <input id="helpbot-setting-app-url" class="helpbot-settings-input" type="text" placeholder="https://portal.client.com" />
      </div>
      <div class="helpbot-settings-group">
        <div class="helpbot-settings-label">URL du Serveur API (Proxy)</div>
        <input id="helpbot-setting-url" class="helpbot-settings-input" type="text" />
      </div>
      <div class="helpbot-settings-group">
        <div class="helpbot-settings-label">Jeton Client (API Token)</div>
        <input id="helpbot-setting-token" class="helpbot-settings-input" type="text" />
      </div>
      <div class="helpbot-settings-actions">
        <button id="helpbot-settings-save-btn" class="helpbot-settings-save">Enregistrer</button>
        <span id="helpbot-settings-status-text" class="helpbot-settings-status"></span>
      </div>
    </div>
    <div id="helpbot-messages"></div>
    <div id="helpbot-files-list" style="display:none; padding:6px; border-top:1px solid #333; max-height:120px; overflow:auto;"></div>
    <div id="helpbot-input-area">
      <input id="helpbot-input" type="text" placeholder="Votre réponse..." />
      <button id="helpbot-upload-btn" title="Upload attachments"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21.44 11.05l-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48"/></svg></button>
      <input id="helpbot-file-input" type="file" multiple style="display:none" />
      <button id="helpbot-attach-btn" title="Attach uploaded files">Attacher</button>
      <button id="helpbot-send" title="Envoyer"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="22" y1="2" x2="11" y2="13"/><polygon points="22 2 15 22 11 13 2 9 22 2"/></svg></button>
    </div>
  `

  let mountPoint = document.body || document.documentElement
  if (!mountPoint || typeof mountPoint.appendChild !== "function") {
    return false
  }

  try {
    mountPoint.appendChild(panel)
  } catch(e) {
    console.warn("HelpBot: failed to attach panel, will retry:", e.message)
    return false
  }

  (function(){
    const uploadBtn = document.getElementById('helpbot-upload-btn')
    const fileInput = document.getElementById('helpbot-file-input')
    const filesList = document.getElementById('helpbot-files-list')
    const attachBtn = document.getElementById('helpbot-attach-btn')

    window.__helpbot_files = window.__helpbot_files || []
    window.__helpbot_upload_enabled = false

    function renderFiles() {
      if (!window.__helpbot_files || window.__helpbot_files.length === 0) {
        if (filesList) filesList.style.display = 'none'
        return
      }
      if (filesList) {
        filesList.style.display = 'block'
        filesList.innerHTML = window.__helpbot_files.map(f => `<div class="helpbot-file-item">${f.name} (${Math.round(f.size/1024)} KB)</div>`).join('')
      }
    }

    function setEnabled(v) {
      window.__helpbot_upload_enabled = !!v
      if (uploadBtn) uploadBtn.disabled = !v
      if (attachBtn) attachBtn.disabled = !v
      if (!v && filesList) filesList.style.display = 'none'
      if (v) renderFiles()
    }

    setEnabled(false)

    if (uploadBtn && fileInput) uploadBtn.addEventListener('click', () => { if (!window.__helpbot_upload_enabled) return; fileInput.click() })
    if (fileInput) fileInput.addEventListener('change', (e) => {
      try { window.__helpbot_files = Array.from(e.target.files) } catch(err) { window.__helpbot_files = [] }
      renderFiles()
    })

    if (attachBtn) attachBtn.addEventListener('click', () => {
      if (!window.__helpbot_upload_enabled) { try { window.alert('Upload désactivé. Attendez que le bot demande des pièces jointes.') } catch(e) {}
        return
      }
      window.dispatchEvent(new CustomEvent('helpbot_request_attach_files'))
    })

    window.addEventListener('helpbot_enable_upload', () => setEnabled(true))
    window.addEventListener('helpbot_disable_upload', () => setEnabled(false))

    renderFiles()
  })()

  const settingsBtn = document.getElementById("helpbot-settings-btn")
  const settingsView = document.getElementById("helpbot-settings-view")
  const messagesView = document.getElementById("helpbot-messages")
  const inputArea = document.getElementById("helpbot-input-area")
  const saveBtn = document.getElementById("helpbot-settings-save-btn")
  const urlInput = document.getElementById("helpbot-setting-url")
  const tokenInput = document.getElementById("helpbot-setting-token")
  const statusText = document.getElementById("helpbot-settings-status-text")

  settingsBtn.addEventListener("click", () => {
    if (settingsView.style.display === "flex") {
      settingsView.style.display = "none"
      messagesView.style.display = "flex"
      inputArea.style.display = "flex"
    } else {
      settingsView.style.display = "flex"
      messagesView.style.display = "none"
      inputArea.style.display = "none"

      if (typeof HELPBOT_CONFIG !== "undefined") {
        document.getElementById("helpbot-setting-app-url").value = HELPBOT_CONFIG.portalUrl || ""
        urlInput.value = HELPBOT_CONFIG.serverUrl || ""
        tokenInput.value = HELPBOT_CONFIG.clientToken || ""
      }
      statusText.className = "helpbot-settings-status"
      statusText.textContent = ""
    }
  })

  saveBtn.addEventListener("click", async () => {
    const appUrl = document.getElementById("helpbot-setting-app-url").value.trim()
    const url = urlInput.value.trim()
    const token = tokenInput.value.trim()

    if (!appUrl || !url || !token) {
      statusText.className = "helpbot-settings-status error"
      statusText.textContent = "Champs requis."
      return
    }

    statusText.className = "helpbot-settings-status"
    statusText.textContent = "Validation..."

    try {
      const res = await fetch(`${url}/validate-token.php`, {
        method: "GET",
        headers: { "Authorization": "Bearer " + token, "ngrok-skip-browser-warning": "true" }
      })

      const data = await res.json()

      if (res.ok && data.success) {
        chrome.storage.local.set({ portalUrl: appUrl, serverUrl: url, clientToken: token }, () => {
          if (typeof refreshHelpBotConfig === "function") {
            refreshHelpBotConfig()
          }
          statusText.className = "helpbot-settings-status success"
          statusText.textContent = `Validé ! (${data.company})`

          setTimeout(() => {
            settingsView.style.display = "none"
            messagesView.style.display = "flex"
            inputArea.style.display = "flex"
          }, 1500)
        })
      } else {
        statusText.className = "helpbot-settings-status error"
        statusText.textContent = data.error || "Jeton invalide."
      }
    } catch (e) {
      statusText.className = "helpbot-settings-status error"
      statusText.textContent = "Connexion serveur échouée."
    }
  })

  document.getElementById("helpbot-close").addEventListener("click", () => {
    panel.style.display = "none"
  })

  document.getElementById("helpbot-send").addEventListener("click", sendMessage)
  document.getElementById("helpbot-input").addEventListener("keypress", (e) => {
    if (e.key === "Enter") sendMessage()
  })

  return true
}

function sendMessage() {
  let input = document.getElementById("helpbot-input")
  let text = input.value.trim()
  if (!text) return
  addMessage(text, "user")
  input.value = ""
  if (typeof handleUserAnswer === "function") handleUserAnswer(text)
}

function addMessage(text, type, panelId) {
  let messages = document.getElementById(panelId || "helpbot-messages")
  if (!messages) return
  let msg = document.createElement("div")
  msg.className = `helpbot-msg-${type}`
  if (type !== "user" && type !== "typing") {
    text = String(text || "")
      .replace(/\*\*([^*]+)\*\*/g, "$1")
      .replace(/__([^_]+)__/g, "$1")
      .replace(/`([^`]+)`/g, "$1")
      .replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}\u{1F1E6}-\u{1F1FF}\u{FE0F}\u{2705}\u{274C}\u{2757}\u{2764}]/gu, "")
      .replace(/\s{2,}/g, " ")
      .trim()
  }
  msg.textContent = text
  messages.appendChild(msg)
  messages.scrollTop = messages.scrollHeight
}

function sendMainMessage() {
  let input = document.getElementById("helpbot-main-input")
  let text = input.value.trim()
  if (!text) return
  addMessage(text, "user", "helpbot-main-messages")
  input.value = ""
  if (typeof handleMainPageAnswer === "function") handleMainPageAnswer(text)
}

function createMainBubble() {
  if (document.getElementById("helpbot-main-bubble")) return true
  let mountPoint = document.body || document.documentElement
  if (!mountPoint || typeof mountPoint.appendChild !== "function") return false

  let bubble = document.createElement("div")
  bubble.id = "helpbot-main-bubble"
  bubble.title = "HelpBot — remplir un formulaire"
  bubble.innerHTML = `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"/></svg>`
  bubble.style.display = "none"
  bubble.addEventListener("click", toggleMainPanel)

  try { mountPoint.appendChild(bubble) } catch(e) { return false }
  return true
}

function createMainPanel() {
  if (document.getElementById("helpbot-main-panel")) return true
  let mountPoint = document.body || document.documentElement
  if (!mountPoint || typeof mountPoint.appendChild !== "function") return false

  let panel = document.createElement("div")
  panel.id = "helpbot-main-panel"
  panel.style.display = "none"
  panel.innerHTML = `
    <div id="helpbot-main-header">
      <div id="helpbot-header-icon"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"/></svg></div>
      <div id="helpbot-header-text">
        <div id="helpbot-header-title">HelpBot</div>
        <div id="helpbot-header-subtitle">Quel formulaire voulez-vous remplir ?</div>
      </div>
      <div id="helpbot-main-close">✕</div>
    </div>
    <div id="helpbot-main-messages"></div>
    <div id="helpbot-main-input-area">
      <input id="helpbot-main-input" type="text" placeholder="Ex: déclarer une non conformité..." />
      <button id="helpbot-main-send" title="Envoyer"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="22" y1="2" x2="11" y2="13"/><polygon points="22 2 15 22 11 13 2 9 22 2"/></svg></button>
    </div>
  `

  try { mountPoint.appendChild(panel) } catch(e) { return false }

  document.getElementById("helpbot-main-close").addEventListener("click", () => {
    panel.style.display = "none"
  })
  document.getElementById("helpbot-main-send").addEventListener("click", sendMainMessage)
  document.getElementById("helpbot-main-input").addEventListener("keypress", (e) => {
    if (e.key === "Enter") sendMainMessage()
  })

  return true
}

function installPanelScrollIsolation() {
  const HELP_MARKERS = "#helpbot-panel, #helpbot-main-panel, #helpbot-files-list"
  const handler = (e) => {
    let t = e.target
    if (t && t.closest && t.closest(HELP_MARKERS)) {
      e.stopPropagation()
    }
  }
  window.addEventListener("wheel", handler, true)
  window.addEventListener("mousewheel", handler, true)
  window.addEventListener("touchmove", handler, true)
}

function isFormPage() {
  return document.querySelectorAll(".dhx_toolbar_btn.def").length > 0
}

function syncMainBubbleVisibility() {
  let bubble = document.getElementById("helpbot-main-bubble")
  if (!bubble) return
  if (isFormPage()) {
    bubble.style.display = "none"
    let panel = document.getElementById("helpbot-main-panel")
    if (panel) panel.style.display = "none"
  } else {
    bubble.style.display = ""
  }
}

function toggleMainPanel() {
  let panel = document.getElementById("helpbot-main-panel")
  if (!panel) return
  let isHidden = panel.style.display === "none"
  panel.style.display = isHidden ? "flex" : "none"
  if (isHidden) {
    document.getElementById("helpbot-main-messages").innerHTML = ""
    if (typeof startMainPageConversation === "function") startMainPageConversation()
  }
}

function togglePanel() {
  let panel = document.getElementById("helpbot-panel")
  if (!panel) return
  let isHidden = panel.style.display === "none"
  panel.style.display = isHidden ? "flex" : "none"
  if (isHidden) {
    document.getElementById("helpbot-messages").innerHTML = ""
    if (typeof startConversation === "function") startConversation()
  }
}

function injectButton() {
  if (document.getElementById("helpbot-btn")) return false

  let toolbarBtns = document.querySelectorAll(".dhx_toolbar_btn.def")
  if (!toolbarBtns.length) return false

  let btn = document.createElement("div")
  btn.id = "helpbot-btn"
  btn.className = "dhx_toolbar_btn def"
  btn.title = "HelpBot"
  btn.innerHTML = `
    <span style="font-size:14px; line-height:1;"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"/></svg></span>
    <div>HelpBot</div>
  `
  btn.style.cursor = "pointer"
  btn.addEventListener("click", togglePanel)

  let lastBtn = toolbarBtns[toolbarBtns.length - 1]
  lastBtn.parentElement.insertBefore(btn, lastBtn.nextSibling)

  return true
}

function watchForForms() {
  let lastSrc = ""

  setInterval(() => {
    syncMainBubbleVisibility()

    if (!document.getElementById("helpbot-btn")) {
      injectButton()
    }

    if (!document.getElementById("helpbot-panel")) {
      createPanel()
    }

    let frame = typeof getFormFrame === "function" ? getFormFrame() : null
    let src = frame ? frame.src : ""

    if (src && src !== lastSrc && src !== "javascript:false;") {
      lastSrc = src
      setTimeout(() => {
        let panel = document.getElementById("helpbot-panel")
        if (panel) {
          panel.style.display = "flex"
          let msgs = document.getElementById("helpbot-messages")
          if (msgs) msgs.innerHTML = ""
          if (typeof startConversation === "function") startConversation()
        }
      }, 2500)
    }

    if (!frame && lastSrc !== "") {
      lastSrc = ""
      let panel = document.getElementById("helpbot-panel")
      if (panel) panel.style.display = "none"
    }

  }, 800)
}

async function isTargetPortal() {
  if (typeof refreshHelpBotConfig === "function") {
    await refreshHelpBotConfig();
  }
  const currentUrl = window.location.href;
  const targetUrl = HELPBOT_CONFIG.portalUrl;
  
  if (!targetUrl) return true;
  
  try {
    const currentDomain = new URL(currentUrl).hostname;
    const targetDomain = new URL(targetUrl).hostname;
    return currentDomain === targetDomain;
  } catch(e) {
    return currentUrl.includes(targetUrl) || targetUrl.includes(currentUrl);
  }
}

async function injectHelpBot() {
  if (!(await isTargetPortal())) {
    return;
  }

  if (!createPanel()) {
    setTimeout(injectHelpBot, 1000)
    return
  }

  if (!createMainBubble() || !createMainPanel()) {
    setTimeout(injectHelpBot, 1000)
    return
  }

  installPanelScrollIsolation()

  syncMainBubbleVisibility()

  if (!injectButton()) {
    setTimeout(injectHelpBot, 1000)
    return
  }

  watchForForms()
}

injectHelpBot()
