let state = {
  schema: null,
  compressedSchema: null,
  conversationHistory: [],
  filledValues: {},
  userProvidedValues: {},
  comboConfirmed: {},
  active: false,
  frame: null,
  gridRows: {},
  frameCache: {}, 
  stack: [],
  awaitingValidationConfirm: false
}

function decodeHTML(str) {
  if (!str) return ""
  return str
    .replace(/&eacute;/g,"é").replace(/&egrave;/g,"è").replace(/&ecirc;/g,"ê")
    .replace(/&agrave;/g,"à").replace(/&acirc;/g,"â").replace(/&ugrave;/g,"ù")
    .replace(/&ucirc;/g,"û").replace(/&icirc;/g,"î").replace(/&ocirc;/g,"ô")
    .replace(/&ccedil;/g,"ç").replace(/&amp;/g,"&").replace(/&lt;/g,"<")
    .replace(/&gt;/g,">").replace(/&nbsp;/g," ").replace(/&#039;/g,"'")
    .replace(/&quot;/g,'"').replace(/&#39;/g,"'").replace(/&#x00E9;/g,"é")
    .replace(/&#x00E8;/g,"è").replace(/&#x00EA;/g,"ê").replace(/&#x00E0;/g,"à")
    .replace(/&#x00E7;/g,"ç").replace(/&#x00F4;/g,"ô").replace(/&#x00FB;/g,"û")
    .replace(/&#x00EE;/g,"î").replace(/&#x00F9;/g,"ù").replace(/&#39;/g,"'").trim()
}

function normalize(str) {
  return String(str).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"").trim()
}

function salvageTruncatedJSON(raw) {
  let bracketDepth = 0
  let inString = false
  let escaped = false
  let safeCut = -1
  let lastCloseBrace = -1
  for (let i = 0; i < raw.length; i++) {
    let c = raw[i]
    if (inString) {
      if (escaped) escaped = false
      else if (c === "\\") escaped = true
      else if (c === '"') inString = false
      continue
    }
    if (c === '"') { inString = true; continue }
    if (c === '{' || c === '[') { bracketDepth++; continue }
    if (c === '}' || c === ']') {
      bracketDepth--
      if (bracketDepth === 0 && c === '}') lastCloseBrace = i
      continue
    }
    if (bracketDepth === 1 && (c === ',' || c === '}')) safeCut = i
  }
  if (lastCloseBrace !== -1) safeCut = lastCloseBrace
  else if (safeCut === -1) return null
  let candidate = raw.substring(0, safeCut)
  if (candidate.trim().length < 2) return null
  try { return JSON.parse(candidate) } catch(e) {}
  if (candidate.trim()[0] === '{') {
    try { return JSON.parse(candidate + "}") } catch(e) {}
  }
  return null
}

function parseJSON(text) {
  try {
    let blocks = [...text.matchAll(/```json\s*([\s\S]*?)```/g)]
    if (blocks.length > 0) {
      let merged = {}
      for (let b of blocks) {
        try { Object.assign(merged, JSON.parse(b[1].trim())) } catch(e) {
          let salvaged = salvageTruncatedJSON(b[1])
          if (salvaged) Object.assign(merged, salvaged)
        }
      }
      if (Object.keys(merged).length > 0) return merged
    }

    let openIdx = text.indexOf("```json")
    if (openIdx !== -1) {
      let raw = text.substring(openIdx + 7).trim()
      try { return JSON.parse(raw) } catch(e) {}
      let lastBrace = raw.lastIndexOf("}")
      if (lastBrace !== -1) {
        try { return JSON.parse(raw.substring(0, lastBrace + 1)) } catch(e) {}
      }
      let salvaged = salvageTruncatedJSON(raw)
      if (salvaged) return salvaged
    }
  } catch(e) {}
  try {
    let trimmed = text.trim()
    if ((trimmed.startsWith('{') || trimmed.startsWith('[')) && trimmed.length > 10) {
      return JSON.parse(trimmed)
    }
    let brace = trimmed.lastIndexOf("{")
    if (brace > 0) {
      let candidate = trimmed.substring(brace).trim()
      let parsed = JSON.parse(candidate)
      if (parsed && typeof parsed === "object") return parsed
    }
  } catch(e) {
    let trimmed = text.trim()
    if (trimmed.startsWith('{')) {
      let salvaged = salvageTruncatedJSON(trimmed)
      if (salvaged) return salvaged
    }
  }
  return null
}

function stripTrailingRawJSON(text) {
  let s = text.trim()
  let brace = s.lastIndexOf("{")
  if (brace === -1) return s
  let candidate = s.substring(brace).trim()
  try {
    let parsed = JSON.parse(candidate)
    if (parsed && typeof parsed === "object") return s.substring(0, brace).trim()
  } catch(e) {}
  return s
}

function removeTyping() {
  document.querySelectorAll(".helpbot-typing").forEach(el => el.remove())
}

function uiMessage(text, type) {
  addMessage(text, type, state.uiPanel || "helpbot-messages")
}

window.addEventListener('helpbot_request_attach_files', async () => {
  try {
    const files = window.__helpbot_files || []
    if (!files || files.length === 0) {
      addMessage("Aucun fichier téléchargé. Cliquez sur l'icône pour sélectionner des fichiers.", "bot")
      return
    }
    addMessage("Tentative d'attacher les fichiers au popup Pièces Jointes...", "typing")
    let success = await attachFilesToPiecesPopup(files)
    removeTyping()
    if (success) addMessage("Pièces jointes insérées dans le popup et enregistrées.", "success")
    else addMessage("Impossible d'insérer automatiquement les fichiers. Ouvrez la fenêtre Pièces Jointes et sélectionnez manuellement.", "bot")

    try { window.dispatchEvent(new CustomEvent('helpbot_disable_upload')) } catch(e) {}
  } catch(e) {
    removeTyping()
    addMessage("Erreur lors de l'insertion des pièces jointes: " + e.message, "bot")
    try { window.dispatchEvent(new CustomEvent('helpbot_disable_upload')) } catch(e) {}
  }
})

async function attachFilesToPiecesPopup(files) {
  try {
    if (!state.frame) throw new Error("Form frame not set")
    let doc = state.frame.contentDocument || state.frame.contentWindow.document

    let candidates = [...doc.querySelectorAll('button,input,a,div')]
    let opener = candidates.find(el => {
      try {
        let ownText = (el.value || el.textContent || el.title || '').toLowerCase()
        if (!ownText.includes('liste')) return false
        let parent = el.parentElement
        for (let i = 0; i < 5 && parent; i++) {
          let text = (parent.textContent || '').toLowerCase()
          if (text.includes('pièce') || text.includes('piece')) return true
          parent = parent.parentElement
        }
        return false
      } catch(e) { return false }
    })
    if (opener) { try { opener.click() } catch(e) {} }

    function findVaultInput(searchDoc, depth = 0) {
      if (depth > 4) return null
      try {
        let input = searchDoc.querySelector('input[type="file"].dhx_vault_input') ||
                    searchDoc.querySelector('input[type="file"]')
        if (input) return input
      } catch(e) {}

      try {
        let iframes = searchDoc.querySelectorAll('iframe')
        for (let f of iframes) {
          try {
            let fDoc = f.contentDocument
            if (!fDoc) continue
            let found = findVaultInput(fDoc, depth + 1)
            if (found) return found
          } catch(e) {}
        }
      } catch(e) {}

      return null
    }

    let fileInput = null
    let pollStart = Date.now()
    while (Date.now() - pollStart < 6000) {
      fileInput = findVaultInput(doc)
      if (fileInput) break
      await new Promise(r => setTimeout(r, 300))
    }
    if (!fileInput) throw new Error("Champ de fichier introuvable (widget Vault)")

    for (let file of files) {
      let dt = new DataTransfer()
      dt.items.add(file)
      try { fileInput.files = dt.files } catch(e) { throw new Error("Échec de l'assignation du fichier: " + e.message) }
      fileInput.dispatchEvent(new Event('input', { bubbles: true }))
      fileInput.dispatchEvent(new Event('change', { bubbles: true }))
      await new Promise(r => setTimeout(r, 800))
    }

    let popupDoc = fileInput.ownerDocument
    let closeCandidates = [...popupDoc.querySelectorAll('button,input')]
    let closeBtn = closeCandidates.find(el => {
      try { let t = (el.value || el.textContent || '').trim().toLowerCase(); return t === 'fermer' || t === 'close' } catch(e) { return false }
    })
    if (closeBtn) { try { closeBtn.click() } catch(e) {} }

    return true
  } catch(e) {
    console.error("attachFilesToPiecesPopup error:", e.message)
    return false
  }
}

function enrichSchemaFromDOM() {
  let frame = state.frame
  if (!frame || !state.schema) return
  try {
    let doc = frame.contentDocument || frame.contentWindow.document
    let frameWin = frame.contentWindow

    state.schema.fields.forEach(f => {

      let comboHidden = doc.querySelector(`input[type='hidden'][name='${f.id}']`)
      let comboNewVal = doc.querySelector(`input[name='${f.id}_new_value']`)
      if (comboHidden) {
        let box = comboHidden.closest(".dhx_combo_box")
        if (box && (comboNewVal || box.querySelector(".dhx_combo_input"))) {
          f.type = "combo"
          if (!f.label || f.label === f.id || /^combo_/i.test(f.label)) {
            try {
              let cell = box.closest("td") || box.parentElement
              let sib = cell ? cell.previousElementSibling : null
              let lbl = ""
              if (sib) {
                lbl = (sib.textContent || sib.value || "").trim().replace(/[:：\s]+$/, "")
              }
              if (!lbl && cell && cell.parentElement && cell.parentElement.firstElementChild &&
                  cell.parentElement.firstElementChild !== cell) {
                lbl = (cell.parentElement.firstElementChild.textContent || "").trim().replace(/[:：\s]+$/, "")
              }
              if (lbl) f.label = lbl
            } catch(e) {}
          }
          try {
            let style = frameWin.getComputedStyle(box)
            let hidden = style.display === 'none' || style.visibility === 'hidden'
            if (!hidden) {
              let parent = box.parentElement
              while (parent && parent !== doc.body) {
                let ps = frameWin.getComputedStyle(parent)
                if (ps.display === 'none' || ps.visibility === 'hidden') { hidden = true; break }
                parent = parent.parentElement
              }
            }
            f.hidden = hidden
          } catch(e) { f.hidden = false }
          let visible = box.querySelector(".dhx_combo_input")
          if (visible && visible.value && (!f.options || f.options.length === 0))
            f.options = [{ value: comboHidden.value, text: decodeHTML(visible.value) }]
          return
        }
      }

      let el = doc.getElementById(f.id) || doc.querySelector(`[name='${f.id}']`)

      if (!el) { f.hidden = true; return }

      let isDateOrTime = f.type === "date" || /date|heure|hour|time/i.test(f.id)
      if ((el.hasAttribute('readonly') || el.readOnly) && el.value !== "" && !isDateOrTime) { f.hidden = true; return }

      try {
        let style = frameWin.getComputedStyle(el)
        let hidden = style.display === 'none' || style.visibility === 'hidden'
        if (!hidden) {
          let parent = el.parentElement
          while (parent && parent !== doc.body) {
            let ps = frameWin.getComputedStyle(parent)
            if (ps.display === 'none' || ps.visibility === 'hidden') { hidden = true; break }
            parent = parent.parentElement
          }
        }
        f.hidden = hidden
      } catch(e) { f.hidden = false }

      if (f.type === "select") {
        let sel = doc.getElementById(f.id)
        if (sel && sel.options.length > 1) {
          let opts = [...sel.options]
            .map(o => ({ value: o.value, text: decodeHTML(o.text) }))
            .filter(o => o.value !== "" && o.text !== "" && o.text !== "---")
          if (opts.length > 0) f.options = opts
        }
      }
    })

    try {
      let knownIds = new Set(state.schema.fields.map(f => f.id))
      let boxes = [...doc.querySelectorAll('.dhx_combo_box')]
      for (let box of boxes) {
        try {
          let isVisible = box.offsetParent !== null
          if (!isVisible) continue
          let hiddenIn = box.querySelector("input[type='hidden']")
          if (!hiddenIn) continue
          let id = hiddenIn.getAttribute("name") || hiddenIn.id
          if (!id || knownIds.has(id)) continue
          let newValIn = box.querySelector("input[name$='_new_value']")
          let visible = box.querySelector(".dhx_combo_input")
          if (!newValIn && !visible) continue
          knownIds.add(id)
          let label = ""
          let cell = box.closest("td") || box.parentElement
          let sib = cell ? cell.previousElementSibling : null
          if (sib) {
            label = (sib.textContent || sib.value || "").trim()
            label = label.replace(/[:：\s]+$/, "")
          }
          if (!label && cell && cell.parentElement) {
            let row = cell.parentElement
            let firstTd = row.firstElementChild
            if (firstTd && firstTd !== cell) {
              label = (firstTd.textContent || "").trim().replace(/[:：\s]+$/, "")
            }
          }
          let opts = []
          if (visible && visible.value) {
            opts = [{ value: hiddenIn.value, text: decodeHTML(visible.value) }]
          }
          state.schema.fields.push({ id, type: "combo", label: label || id, options: opts, dynamic: true })
        } catch(e) {}
      }
    } catch(e) {}

    ;(state.schema.dualLists || []).forEach(d => {
      let btn = doc.getElementById(d.id)
      if (!btn) { d.hidden = true; return }
      try {
        let style = frameWin.getComputedStyle(btn)
        let hidden = style.display === 'none' || style.visibility === 'hidden'
        if (!hidden) {
          let parent = btn.parentElement
          while (parent && parent !== doc.body) {
            let ps = frameWin.getComputedStyle(parent)
            if (ps.display === 'none' || ps.visibility === 'hidden') { hidden = true; break }
            parent = parent.parentElement
          }
        }
        d.hidden = hidden
      } catch(e) { d.hidden = false }
    })

    ;(state.schema.grids || []).forEach(g => {
      if (g.elementId) return
      try {
        let candidates = [...doc.querySelectorAll('.gridbox')]
        let match = candidates.find(elBox => {
          let hdr = elBox.querySelector('.xhdr')
          if (!hdr) return false
          let text = hdr.textContent
          return g.headers.every(h => h && text.includes(h))
        })
        if (match && match.id) g.elementId = match.id
      } catch(e) {}
    })

    try {
      let tabEls = [...doc.querySelectorAll('.dhx_tab_element')]
      if (tabEls.length > 0) {
        state.schema.tabs = tabEls.map(el => ({
          label: (el.textContent || '').trim(),
          active: el.className.includes('dhx_tab_element_active')
        })).filter(t => t.label)
      }
    } catch(e) {}

  } catch(e) { console.warn("enrichSchemaFromDOM error:", e) }
}

function compressSchema(schema) {
  let skipIds = new Set([
    "enre","annu","ferm","boutonRealiser","boutonValider",
    "boutonEvaluer","boutonUsers","PieceJ1"
  ])
  let lines = []

  for (let f of schema.fields) {
    if (skipIds.has(f.id)) continue
    if (f.hidden) continue
    let label = decodeHTML(f.label || f.id)

    if (f.type === "date") {
      lines.push(`${f.id} [date] "${label}" (format DD/MM/YYYY)`)
    } else if (f.type === "select" || f.type === "combo") {
      if (!f.options || f.options.length === 0) {
        lines.push(`${f.id} [select] "${label}": DYNAMIC`)
      } else if (f.options.length > 20) {
        lines.push(`${f.id} [select] "${label}": ${f.options.map(o => o.text).join(", ")}`)
      } else {
        lines.push(`${f.id} [select] "${label}": ${f.options.map(o => `${o.value}="${o.text}"`).join(", ")}`)
      }
    } else if (f.type === "radio") {
      lines.push(`${f.id} [radio] "${label}"`)
    } else if (f.type === "checkbox") {
      lines.push(`${f.id} [checkbox] "${label}"`)
    } else if (f.type === "textarea") {
      lines.push(`${f.id} [textarea] "${label}"`)
    } else if (f.type === "text") {
      lines.push(`${f.id} [text] "${label}"`)
    }
  }

  for (let p of schema.popups) {
    if (p.id === "PieceJ1") continue
    lines.push(`${p.id} [popup] "${decodeHTML(p.label)}"`)
  }

  for (let g of (schema.grids || [])) {
  let colDesc = g.headers.map((h, i) => {
    let type = g.colTypes[i] || "text"
    if (type === "action") return `${h}[action: not fillable — user can ask to add/manage linked actions for a row]`
    if (type === "combo" && g.combos[i]) {
      let opts = g.combos[i].length > 20
        ? g.combos[i].map(o => o.text).join(", ")
        : g.combos[i].map(o => `${o.value}="${o.text}"`).join(", ")
      return `${h}[combo: ${opts}]`
    }
    return `${h}[${type}]`
  }).join(" | ")
  lines.push(`_grid_${g.varName} [grid] "${g.varName}": ${colDesc}`)
}

  for (let d of (schema.dualLists || [])) {
    if (d.hidden) continue
    lines.push(`_duallist_${d.id} [duallist] "${decodeHTML(d.label)}"`)
  }

  for (let t of (schema.tabs || [])) {
    if (t.active) continue
    lines.push(`_tab_${t.label} [tab] "${t.label}"`)
  }

  return lines.join("\n")
}

async function computeMissingFields() {
  let missing = []
  try {
    let doc = state.frame.contentDocument || state.frame.contentWindow.document
    let skipIds = new Set([
      "enre","annu","ferm","boutonRealiser","boutonValider",
      "boutonEvaluer","boutonUsers","PieceJ1"
    ])
    let combosToVerify = []
    for (let f of state.schema.fields) {
      if (skipIds.has(f.id)) continue
      if (f.hidden) continue
      if (f.type === "radio" || f.type === "checkbox") continue
      if (state.filledValues[f.id] !== undefined) {
        let cachedEl = doc.getElementById(f.id) || doc.querySelector(`[name='${f.id}']`)
        if (cachedEl) {
          let cur = String(cachedEl.value || "").trim()
          if (cur === "" || cur !== state.filledValues[f.id]) {
            delete state.filledValues[f.id]
            if (f.type === "combo") delete state.comboConfirmed[f.id]
          }
        }
        if (state.filledValues[f.id] !== undefined) continue
      }
      let el = doc.getElementById(f.id) || doc.querySelector(`[name='${f.id}']`)
      if (!el) continue
      let hasValue =
        (el.value !== undefined && el.value !== null && String(el.value).trim() !== "")
      if (hasValue) {
        if (f.type === "combo" && state.comboConfirmed[f.id] === undefined) {
          combosToVerify.push(f)
          continue
        }
        state.filledValues[f.id] = String(el.value)
        continue
      }
      let label = decodeHTML(f.label || f.id).trim()
      if (label) missing.push(label)
    }

    if (combosToVerify.length > 0) {
      let snapshots = await queryComboSelections(combosToVerify.map(f => f.id))
      for (let f of combosToVerify) {
        let snap = snapshots && snapshots[f.id]
        let selected = snap && !snap.emptySelection && snap.found
        if (selected) {
          let val = snap.value
          if (!val) {
            let el = doc.getElementById(f.id) || doc.querySelector(`[name='${f.id}']`)
            if (el) val = String(el.value || "")
          }
          if (val) {
            state.filledValues[f.id] = val
            state.comboConfirmed[f.id] = val
            continue
          }
        }
        let label = decodeHTML(f.label || f.id).trim()
        if (label) missing.push(label)
      }
    }
  } catch(e) { console.warn("computeMissingFields error:", e) }
  return missing
}

async function queryComboSelections(ids) {
  let out = {}
  if (!ids || ids.length === 0) return out
  let frameUrl = null
  try { frameUrl = state.frame?.contentWindow?.location?.href } catch(e) {}
  try {
    let resp = await chrome.runtime.sendMessage({ type: "HELPBOT_COMBO_SNAPSHOT", ids, frameUrl })
    if (resp && resp.snapshots && typeof resp.snapshots === "object") out = resp.snapshots
  } catch(e) { console.warn("queryComboSelections error:", e.message) }
  return out
}

function recordProvidedValues(values) {
  if (!values || typeof values !== "object") return
  for (let [k, v] of Object.entries(values)) {
    if (k.startsWith("_")) continue
    if (v === null || v === undefined || v === "") continue
    state.userProvidedValues[k] = v
  }
}

async function resupplyUserValues() {
  if (!state.frame) return 0
  let doc
  try { doc = state.frame.contentDocument || state.frame.contentWindow.document } catch(e) { return 0 }
  let count = 0
  for (let [id, val] of Object.entries(state.userProvidedValues)) {
    if (id.startsWith("_")) continue
    if (val === null || val === undefined || val === "") continue
    let isCombo = false
    try {
      let hiddenEl = doc.querySelector("input[type='hidden'][name='" + id + "']")
      isCombo = !!hiddenEl && !!hiddenEl.closest && !!hiddenEl.closest(".dhx_combo_box")
    } catch(e) {}
    let el = doc.getElementById(id) || doc.querySelector(`[name='${id}']`)
    if (!isCombo && el && el.value !== undefined && el.value !== null && String(el.value).trim() !== "") continue
    if (isCombo && state.comboConfirmed[id] !== undefined && el) {
      let confirmedVal = String(state.comboConfirmed[id])
      let domHolds = el && el.value !== undefined && el.value !== null && String(el.value).trim() !== ""
      let wanted = String(val)
      try {
        let field = (state.schema?.fields || []).find(f => f.id === id)
        if (field && field.options && field.options.length > 0) {
          let opt = field.options.find(o => o.value === String(val))
          if (!opt) {
            let n = normalize(String(val))
            opt = field.options.find(o => o.text.trim() !== "" && (normalize(o.text).includes(n) || n.includes(normalize(o.text))))
          }
          if (opt) wanted = String(opt.value)
        }
      } catch(e) {}
      if (confirmedVal === wanted && domHolds) continue
    }
    try {
      let n = await doFill({ [id]: val })
      if (n > 0) count++
    } catch(e) { console.warn("resupplyUserValues:", id, e.message) }
  }
  return count
}

async function doFill(values) {
  let frame = state.frame
  if (!frame) return 0
  let doc = frame.contentDocument || frame.contentWindow.document
  let win = frame.contentWindow
  let filled = 0

  for (let [id, value] of Object.entries(values)) {
    if (value === null || value === undefined || value === "") continue
    if (id.startsWith("_")) continue

    let hiddenInput = doc.querySelector(`input[type='hidden'][name='${id}']`)
    let newVal = doc.querySelector(`input[name='${id}_new_value']`)
    let comboBox = hiddenInput ? (hiddenInput.closest ? hiddenInput.closest(".dhx_combo_box") : null) : null
    if (comboBox) {
      let box = hiddenInput.closest(".dhx_combo_box")
      let visible = box ? box.querySelector(".dhx_combo_input") : null
      let field = state.schema.fields.find(f => f.id === id)
      if (field && (!field.options || field.options.length === 0)) {
        try {
          let frameUrl = null
          try { frameUrl = state.frame?.contentWindow?.location?.href } catch(e) {}
          let optsResp = await chrome.runtime.sendMessage({ type: "HELPBOT_COMBO_GET_OPTIONS", id, frameUrl })
          if (optsResp && optsResp.success && Array.isArray(optsResp.options) && optsResp.options.length > 0) {
            field.options = optsResp.options.map(o => ({ value: String(o.value != null ? o.value : o.id), text: decodeHTML(String(o.text != null ? o.text : o.value)) }))
          }
        } catch(e) { console.warn("doFill: option fetch failed for " + id + ":", e.message) }
      }
      let displayText = String(value)
      let resolvedValue = String(value)
      if (field && field.options && field.options.length > 0) {
        let opt = field.options.find(o => o.value === String(value))
        if (!opt) {
          let n = normalize(value)
          opt = field.options.find(o =>
            o.text.trim() !== "" && (normalize(o.text).includes(n) || n.includes(normalize(o.text)))
          )
        }
        if (!opt) { continue }
        displayText = opt.text
        resolvedValue = opt.value
      }
      try {
        let frameUrl = null
        try { frameUrl = state.frame?.contentWindow?.location?.href } catch(e) {}
        let resp = await chrome.runtime.sendMessage({
          type: "HELPBOT_COMBO_ACTION",
          id, value: resolvedValue, displayText,
          frameUrl
        })
        if (resp && resp.success && resp.usedCombo) {
          if (resp.frameId !== undefined) {
            let cacheKey = "combo:" + id
            state.frameCache[cacheKey] = resp.frameId
          }
          let confirmedValue = (resp.value !== undefined && resp.value !== null && resp.value !== "") ? String(resp.value) : resolvedValue
          state.filledValues[id] = confirmedValue
          state.comboConfirmed[id] = confirmedValue
          filled++
          if (!resp.changed) continue
          await new Promise(r => setTimeout(r, 700))
          continue
        }
        if (resp) state.filledValues[id] = undefined
        delete state.filledValues[id]
        delete state.comboConfirmed[id]
        continue
      } catch(e) {}

      try {
        hiddenInput.value = resolvedValue
        if (visible) visible.value = displayText
        if (newVal) newVal.value = "true"
        hiddenInput.dispatchEvent(new Event("change", { bubbles: true }))
      } catch(e) {}
      continue
    }

    let el = doc.getElementById(id) || doc.querySelector(`[name='${id}']`)
    if (!el) continue

    if (el.type === "date" || (el.type === "text" &&
        (el.classList.contains("datepicker") || el.id.toLowerCase().includes("date")))) {
      let formattedDate = String(value)
      if (el.type === "date" && typeof value === "string" && value.includes("/")) {
        let parts = value.split("/")
        if (parts.length === 3) {
          formattedDate = `${parts[2]}-${parts[1].padStart(2, '0')}-${parts[0].padStart(2, '0')}`
        }
      }
      el.value = formattedDate
      el.dispatchEvent(new Event("input", { bubbles: true }))
      el.dispatchEvent(new Event("change", { bubbles: true }))
      state.filledValues[id] = String(value)
      filled++
      continue
    }

    if (el.tagName === "SELECT") {
      let found = [...el.options].find(o => o.value === String(value))
      if (!found) {
        let n = normalize(value)
        found = [...el.options].find(o =>
          o.text.trim() !== "" && (normalize(o.text).includes(n) || n.includes(normalize(o.text)))
        )
      }
      if (found) {
        el.value = found.value
        el.dispatchEvent(new Event("change", { bubbles: true }))
        state.filledValues[id] = found.value
        let onchange = el.getAttribute("onchange")
        if (onchange) {
          let fn = onchange.replace(/\(.*\)/,"").trim()
          if (typeof win[fn] === "function") {
            await new Promise(r => setTimeout(r, 200))
            win[fn]()
          }
        }
        filled++
      }
    } else if (el.type === "radio") {
      let isTrue = value === true || value === "true" || value === "1" || value === 1
      if (!isTrue) continue
      el.checked = true
      el.dispatchEvent(new Event("change", { bubbles: true }))
      state.filledValues[id] = true
      filled++
    } else if (el.type === "checkbox") {
      el.checked = (value === true || value === "1" || value === "true" || value === "oui")
      el.dispatchEvent(new Event("change", { bubbles: true }))
      state.filledValues[id] = el.checked
      filled++
    } else if (el.type !== "button" && el.type !== "submit") {
      el.value = String(value)
      el.dispatchEvent(new Event("input", { bubbles: true }))
      el.dispatchEvent(new Event("change", { bubbles: true }))
      state.filledValues[id] = String(value)
      filled++
    }
  }

  function normalizePeriodValue(val) {
     if (val === null || val === undefined) return val
     let s = String(val).trim()
     let m = s.match(/(\d+)/)
     if (m) return m[1]
     let digits = (s.match(/\d+/g) || []).join("")
     return digits || s
  }

  for (let [key, rows] of Object.entries(values)) {
    if (!key.startsWith("_grid_") || !Array.isArray(rows)) continue
    let varName = key.replace("_grid_", "")
    let gridSchema = (state.schema.grids || []).find(g => g.varName === varName)
    for (let row of rows) {
      try {
        for (let [rk, rv] of Object.entries(row)) {
          try {
            if (typeof rv === 'string' && /jour/i.test(rk || '') ) {
              row[rk] = normalizePeriodValue(rv)
            } else if (typeof rv === 'string' && /jour/i.test(rv)) {
              row[rk] = normalizePeriodValue(rv)
            }
          } catch(e) {}
        }

        let rowId = await addGridRow(varName, gridSchema, row)
        if (!state.gridRows[varName]) state.gridRows[varName] = []
        state.gridRows[varName].push({ rowId, row })
        filled++
        checkGridRowCount(varName, gridSchema)
      } catch(e) {}
    }
    state.filledValues[key] = rows
  }

  return filled
}

function resolveGridCellValue(gridSchema, ci, rawValue) {
  let colType = gridSchema?.colTypes[ci]
  if (colType === "combo" && gridSchema?.combos[ci]) {
    let opt = gridSchema.combos[ci].find(o => o.value === String(rawValue))
    if (!opt) {
      let n = normalize(rawValue)
      opt = gridSchema.combos[ci].find(o =>
        o.text.trim() !== "" && (normalize(o.text).includes(n) || n.includes(normalize(o.text)))
      )
    }
    return opt ? opt.value : String(rawValue)
  }
  return String(rawValue)
}

async function addGridRow(varName, gridSchema, rowData, retries = 2) {
  let colCount = gridSchema ? gridSchema.headers.length : Object.keys(rowData).length
  let resolvedRow = {}
  for (let [ci, val] of Object.entries(rowData)) {
    if (val === "" || val === null || val === undefined) continue
    resolvedRow[ci] = resolveGridCellValue(gridSchema, parseInt(ci), val)
  }

  let cacheKey = "grid:" + varName
  let frameUrl = null
  try { frameUrl = state.frame?.contentWindow?.location?.href } catch(e) {}
  let elementId = gridSchema?.elementId

  let lastError = null
  let rowId = null
  for (let attempt = 0; attempt < retries; attempt++) {
    let cachedFrameId = state.frameCache[cacheKey]
    let response = await chrome.runtime.sendMessage({
      type: "HELPBOT_GRID_ACTION", action: "addRow",
      varName, elementId, colCount, rowData: resolvedRow,
      frameId: cachedFrameId, frameUrl
    })
    if (response && response.success) {
      if (response.frameId !== undefined) state.frameCache[cacheKey] = response.frameId
      rowId = response.rowId
      break
    }
    lastError = response?.error || "Échec ajout ligne grille"
    delete state.frameCache[cacheKey]
    if (attempt < retries - 1) await new Promise(r => setTimeout(r, 500))
  }
  if (rowId === null) throw new Error(lastError)

  await new Promise(r => setTimeout(r, 2500))

  return rowId
}

async function setGridCellValue(varName, elementId, rowId, colIdx, value, isComboCol) {
  let cacheKey = "grid:" + varName
  let frameUrl = null
  try { frameUrl = state.frame?.contentWindow?.location?.href } catch(e) {}
  let response = await chrome.runtime.sendMessage({
    type: "HELPBOT_GRID_ACTION", action: "editCellValue",
    varName, elementId, rowId, colIdx, value, comboCol: !!isComboCol,
    frameId: state.frameCache[cacheKey], frameUrl
  })
  if (response?.frameId !== undefined) state.frameCache[cacheKey] = response.frameId
  if (!response || !response.success) {
    throw new Error(response?.error || "Échec de la modification de cellule")
  }
  return response.finalValue
}

async function checkGridRowCount(varName, gridSchema) {
  try {
    let cacheKey = "grid:" + varName
    let colCount = gridSchema ? gridSchema.headers.length : 3
    let elementId = gridSchema?.elementId
    let frameUrl = null
    try { frameUrl = state.frame?.contentWindow?.location?.href } catch(e) {}
    let response = await chrome.runtime.sendMessage({
      type: "HELPBOT_GRID_ACTION", action: "diagnoseGrid",
      varName, elementId, frameId: state.frameCache[cacheKey], frameUrl, colCount
    })
    if (response && response.success && response.details) {
      let d = response.details
    }
  } catch(e) {}
}

async function deleteGridRowById(varName, rowId, gridSchema) {
  let cacheKey = "grid:" + varName
  let frameUrl = null
  try { frameUrl = state.frame?.contentWindow?.location?.href } catch(e) {}
  let colCount = gridSchema ? gridSchema.headers.length : 3
  let elementId = gridSchema?.elementId
  let response = await chrome.runtime.sendMessage({
    type: "HELPBOT_GRID_ACTION", action: "deleteRow", varName, elementId, rowId,
    frameId: state.frameCache[cacheKey], frameUrl, colCount
  })
  if (!response || !response.success) throw new Error(response?.error || "Échec suppression ligne grille")
  if (response.frameId !== undefined) state.frameCache[cacheKey] = response.frameId
}

function collectAllIframes(doc = null, depth = 0, acc = new Set()) {
  if (depth > 3) return acc
  if (!doc) {
    try {
      doc = window.top.document
    } catch(e) {
      doc = document
    }
  }
  let frames = doc.querySelectorAll("iframe")
  frames.forEach(f => {
    acc.add(f)
    try { if (f.contentDocument) collectAllIframes(f.contentDocument, depth + 1, acc) } catch(e) {}
  })
  return acc
}

async function waitForPickerIframe(before, timeoutMs = 6000) {
  let start = Date.now()
  while (Date.now() - start < timeoutMs) {
    let after = collectAllIframes()
    for (let f of after) {
      if (before.has(f)) continue
      try {
        if (f.contentDocument && f.contentDocument.body && f.contentDocument.body.children.length > 0) {
          let href = ""
          try { href = f.contentWindow.location.href } catch(e) {}
          if (href.includes("windowAction1.php")) return { iframeEl: f, doc: f.contentDocument }
        }
      } catch(e) {}
    }
    await new Promise(r => setTimeout(r, 150))
  }
  let after = collectAllIframes()
  for (let f of after) {
    if (before.has(f)) continue
    try {
      if (f.contentDocument && f.contentDocument.body && f.contentDocument.body.children.length > 0) {
        return { iframeEl: f, doc: f.contentDocument }
      }
    } catch(e) {}
  }
  return null
}

async function openPopupViaButton(btn, timeoutMs = 4000) {
  let before = collectAllIframes()
  btn.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }))
  btn.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, cancelable: true }))
  btn.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
  btn.click()

  let start = Date.now()
  while (Date.now() - start < timeoutMs) {
    let after = collectAllIframes()
    for (let f of after) {
      if (!before.has(f)) {
        try {
          if (f.contentDocument && f.contentDocument.body && f.contentDocument.body.children.length > 0) {
            return { iframeEl: f, doc: f.contentDocument }
          }
        } catch(e) {}
      }
    }
    await new Promise(r => setTimeout(r, 100))
  }
  return null
}

async function waitForPopupClosed(iframeEl, timeoutMs = 3000) {
  let start = Date.now()
  while (Date.now() - start < timeoutMs) {
    let stillOpen = iframeEl.isConnected &&
      !!(iframeEl.offsetWidth || iframeEl.offsetHeight || iframeEl.getClientRects().length)
    if (stillOpen) {
      try { if (!iframeEl.contentDocument || !iframeEl.contentDocument.body) stillOpen = false }
      catch(e) { stillOpen = false }
    }
    if (!stillOpen) return true
    await new Promise(r => setTimeout(r, 100))
  }
  return false
}

function findLiveDualListPopup(doc = null, depth = 0) {
  if (depth > 4) return null
  if (!doc) {
    try { doc = window.top.document } catch(e) { doc = document }
  }
  let visible = element => !!element &&
    !!(element.offsetWidth || element.offsetHeight || element.getClientRects().length)
  for (let iframe of doc.querySelectorAll("iframe")) {
    try {
      let childDoc = iframe.contentDocument
      if (!childDoc || !childDoc.body) continue
      let left = [...childDoc.querySelectorAll('[id="liste_all"]')].find(visible)
      let right = [...childDoc.querySelectorAll('[id="listeSelectionner"], [id="liste_select"]')].find(visible)
      if (visible(iframe) && left && right) return { iframeEl: iframe, doc: childDoc }
      let nested = findLiveDualListPopup(childDoc, depth + 1)
      if (nested) return nested
    } catch(e) {}
  }
  return null
}

async function waitForLiveDualListPopup(timeoutMs = 4000) {
  let start = Date.now()
  while (Date.now() - start < timeoutMs) {
    let popup = findLiveDualListPopup()
    if (popup) return popup
    await new Promise(resolve => setTimeout(resolve, 100))
  }
  return null
}

async function fillLiveDualListPopup(popup, names, timeoutMs = 5000) {
  let requestId = "helpbot-duallist-" + Date.now() + "-" + Math.random().toString(36).slice(2)
  return new Promise((resolve, reject) => {
    let timer = setTimeout(() => {
      popup.doc.removeEventListener("helpbot:duallist-result", onResult)
      reject(new Error("La fenêtre des destinataires n'a pas répondu"))
    }, timeoutMs)
    function onResult(event) {
      let detail = event.detail || {}
      if (detail.requestId !== requestId) return
      clearTimeout(timer)
      popup.doc.removeEventListener("helpbot:duallist-result", onResult)
      resolve(detail)
    }
    popup.doc.addEventListener("helpbot:duallist-result", onResult)
    popup.doc.dispatchEvent(new CustomEvent("helpbot:duallist-fill", {
      detail: { requestId, names }
    }))
  })
}

function findConfirmButton(doc) {
  let labels = ["valider", "confirmer", "ok", "enregistrer", "ajouter", "attacher", "sélectionner", "selectionner", "choisir"]
  return [...doc.querySelectorAll('input, button')].find(el => {
    let text = (el.value || el.textContent || "").trim().toLowerCase()
    return labels.includes(text)
  })
}

async function confirmAndCloseModal(popup, label) {
  let btn = findConfirmButton(popup.doc)
  if (btn) {
    btn.click()
  } else {
    return false
  }
  let closed = await waitForPopupClosed(popup.iframeEl)
  return closed
}

async function waitForListReload(cacheKey, frameIdRef, previousSnapshot, timeoutMs = 4000) {
  let start = Date.now()
  let lastSnapshot = previousSnapshot
  let stableCount = 0
  while (Date.now() - start < timeoutMs) {
    let resp = await chrome.runtime.sendMessage({
      type: "HELPBOT_DUALLIST_ACTION", action: "getListSnapshot", name: "",
      frameId: frameIdRef.value
    })
    if (resp?.frameId !== undefined) frameIdRef.value = resp.frameId
    if (!resp?.success) { await new Promise(r => setTimeout(r, 150)); continue }

    if (resp.snapshot === lastSnapshot) {
      stableCount++
      if (stableCount >= 2) return resp.snapshot
    } else {
      stableCount = 0
      lastSnapshot = resp.snapshot
    }
    await new Promise(r => setTimeout(r, 150))
  }
  return lastSnapshot
}

async function fillDualListbox(buttonId, names) {
  let frame = state.frame
  let doc = frame.contentDocument

  let btn = doc.getElementById(buttonId) ||
    [...doc.querySelectorAll('input[type="button"]')].find(b => b.id === buttonId)
  if (!btn) throw new Error("Dual listbox button not found: " + buttonId)

  await openPopupViaButton(btn)
  let popup = await waitForLiveDualListPopup()
  if (!popup) throw new Error("Fenêtre de sélection des destinataires introuvable")

  let result = await fillLiveDualListPopup(popup, names)
  if (!result?.success) throw new Error(result?.error || "Impossible d'ajouter les destinataires")

  let requested = names.map(normalize)
  let selected = (result.selected || []).map(normalize)
  let absent = requested.filter(name => !selected.some(value => value === name || value.includes(name) || name.includes(value)))
  if (absent.length) throw new Error("Destinataires non confirmés : " + absent.join(", "))

  if (!await waitForPopupClosed(popup.iframeEl)) {
  }
}

async function callPageFunction(functionName, args, frameIdHint) {
  let response = await chrome.runtime.sendMessage({
    type: "HELPBOT_CALL_FUNCTION", functionName, args, frameId: frameIdHint
  })
  if (!response || !response.success) throw new Error(response?.error || "Échec appel fonction " + functionName)
  return response.frameId
}

async function clickGridRowAction(gridVarName, gridSchema, rowMatchText) {
  let frame = state.frame
  let doc = frame.contentDocument
  let objbox = doc.querySelector(".objbox table tbody") || doc.querySelector(".objbox table")
  if (!objbox) throw new Error("Grille introuvable pour l'action")

  let actionColIdx = gridSchema.colTypes.findIndex(t => t === "action")
  if (actionColIdx === -1) throw new Error("Pas de colonne action dans cette grille")

  let linkEl = objbox.querySelector(`tr td:nth-child(${actionColIdx + 1}) [onclick]`)
  if (!linkEl) {
    let cells = objbox.querySelectorAll("td")
    for (let cell of cells) {
      let el = cell.querySelector("[onclick]")
      if (el) {
        linkEl = el
        break
      }
    }
  }
  if (!linkEl) throw new Error("Aucun gestionnaire onclick trouvé dans la cellule action")
  
  let onclickAttr = linkEl.getAttribute("onclick") || ""
  let fnMatch = onclickAttr.match(/^\s*(\w+)\s*\(/)
  if (!fnMatch) throw new Error("Impossible d'extraire le nom de fonction depuis onclick: " + onclickAttr)
  let functionName = fnMatch[1]

  let matchValues = []
  let cachedRows = state.gridRows[gridVarName] || []
  let cached = cachedRows.find(r => String(r.rowId) === String(rowMatchText))
  if (cached && cached.row) {
    matchValues = Object.values(cached.row).filter(v => v !== null && v !== undefined && String(v).trim().length > 0)
  } else {
    matchValues = [rowMatchText]
  }

  let before = collectAllIframes()

  let cacheKey = "grid:" + gridVarName
  let frameUrl = null
  try { frameUrl = state.frame?.contentWindow?.location?.href } catch(e) {}
  let elementId = gridSchema?.elementId
  let colCount = gridSchema.headers.length

  let response = await chrome.runtime.sendMessage({
    type: "HELPBOT_GRID_ACTION", action: "selectRowAndCallFunction",
    varName: gridVarName, elementId, colCount, matchValues, functionName,
    frameId: state.frameCache[cacheKey], frameUrl
  })
  if (response?.frameId !== undefined) state.frameCache[cacheKey] = response.frameId
  if (!response || !response.success) {
    throw new Error(response?.error || "Échec de l'appel à " + functionName)
  }

  let start = Date.now()
  while (Date.now() - start < 4000) {
    let after = collectAllIframes()
    for (let f of after) {
      if (!before.has(f)) {
        try {
          if (f.contentDocument && f.contentDocument.body && f.contentDocument.body.children.length > 0) {
            return { iframeEl: f, doc: f.contentDocument }
          }
        } catch(e) {}
      }
    }
    await new Promise(r => setTimeout(r, 100))
  }
  throw new Error("Le popup lié à l'action n'est jamais apparu")
}

async function runNestedConversation(nestedDoc, nestedFrameWindow, iframeEl) {
  let nestedFrame = { contentDocument: nestedDoc, contentWindow: nestedFrameWindow, iframeEl: iframeEl }

  state.stack.push({
    schema: state.schema, compressedSchema: state.compressedSchema,
    conversationHistory: state.conversationHistory, filledValues: state.filledValues,
    frame: state.frame, gridRows: state.gridRows, frameCache: state.frameCache
  })

  state.schema = null
  state.compressedSchema = null
  state.conversationHistory = []
  state.filledValues = {}
  state.frame = nestedFrame
  state.gridRows = {}
  state.frameCache = {}
  state.awaitingValidationConfirm = false

  uiMessage("J'ouvre le formulaire lié — continuons ici.", "bot")

  try {
    let html = nestedDoc.documentElement.outerHTML
    let schema = parseFormFromHTML(html)
    schema.fields.forEach(f => {
      f.label = decodeHTML(f.label)
      if (f.options) f.options.forEach(o => { o.text = decodeHTML(o.text) })
    })
    schema.popups.forEach(p => { p.label = decodeHTML(p.label) })

    state.schema = schema
    enrichSchemaFromDOM()

    let systemPrompt = await getBuiltSystemPrompt()
    let openingPrompt = "L'utilisateur vient d'ouvrir un formulaire lié (imbriqué). Accueille-le brièvement et pose une question générale où il décrit ce qu'il faut renseigner. NE LISTE JAMAIS les noms des champs dans ta première question."
    state.conversationHistory.push({ role: "user", parts: [{ text: openingPrompt }] })
    let opening = await callGemini(systemPrompt, state.conversationHistory)
    state.conversationHistory.push({ role: "model", parts: [{ text: opening }] })

    let values = parseJSON(opening)
    if (values && !values._done) { recordProvidedValues(values); await doFill(values) }
    uiMessage(opening.replace(/```json[\s\S]*?```/g,"").trim(), "bot")

    await new Promise(resolve => { state.nestedResolve = resolve })

  } finally {
    let finishedDoc = state.frame.contentDocument

    let prev = state.stack.pop()
    state.schema = prev.schema
    state.compressedSchema = prev.compressedSchema
    state.conversationHistory = prev.conversationHistory
    state.filledValues = prev.filledValues
    state.frame = prev.frame
    state.gridRows = prev.gridRows
    state.frameCache = prev.frameCache

    uiMessage("De retour au formulaire précédent.", "bot")
    return finishedDoc
  }
}

async function runPopupPicker(popup, label, presetText) {
  let n = normalize(presetText || "")
  if (!n) {
    uiMessage("Quelle action voulez-vous sélectionner ? Donnez l'ID ou un mot-clé.", "bot")
    let userText = await new Promise(resolve => { state.pendingPickerResolve = resolve })
    n = normalize(userText)
  }
  if (!n) throw new Error("Aucun texte fourni pour la sélection")

  let rows = [...popup.doc.querySelectorAll(".objbox tr")].filter(tr => tr.querySelectorAll("td").length > 0)

  let matchedRow = rows.find(tr => {
    let idCell = tr.querySelector("td")
    return idCell && normalize(idCell.textContent) === n
  })
  if (!matchedRow) {
    matchedRow = rows.find(tr =>
      [...tr.querySelectorAll("td")].some(td => {
        let tokens = normalize(td.textContent).split(/[^0-9a-z\u00c0-\u017f]+/i).filter(Boolean)
        return tokens.some(t => t === n)
      })
    )
  }
  if (!matchedRow) matchedRow = rows.find(tr => normalize(tr.textContent).includes(n))
  if (!matchedRow) {
    try {
      let gridSource = (popup.doc.querySelector(".gridbox") || popup.doc).outerHTML || ""
      let inputs = [...popup.doc.querySelectorAll("input,select,textarea")].map(i => ({
        id: i.id, name: i.name, type: i.type, value: i.value
      }))
      let buttons = [...popup.doc.querySelectorAll("button,input[type='button'],input[type='submit'],.dhx_toolbar_btn")].map(b => ({
        id: b.id, cls: (b.className || "").toString().substring(0, 40), title: b.getAttribute("title") || "", value: b.value || "", text: (b.textContent || "").trim().substring(0, 40)
      })).filter(b => b.id || b.value || b.text)
      let scripts = [...popup.doc.querySelectorAll("script")].map(s => s.textContent || "").filter(t => t && /attach|action|xml|grid|valider|select/i.test(t))
    } catch(e) {}
    throw new Error("Aucune action trouvée pour: " + n)
  }

  matchedRow.click()
  let firstCell = matchedRow.querySelector("td")
  if (firstCell) firstCell.click()
  await new Promise(r => setTimeout(r, 400))

  await confirmAndCloseModal(popup, label)
}

async function triggerPopupAndFill(popupId, userText) {
  function findButtonRecursive(doc, popupId) {
    try {
      let el = doc.getElementById(popupId) || doc.querySelector(`[id*='${popupId}']`)
      if (!el) {
        let allBtns = [...doc.querySelectorAll('input[type="button"], button, a, div')]
        el = allBtns.find(b => (b.value || b.textContent || "").trim().toLowerCase().includes(popupId.toLowerCase()))
      }
      if (!el && popupId.startsWith("toolbarbtn_")) {
        let searchText = normalize(popupId.replace("toolbarbtn_", "").replace(/_/g, " "))
        let toolbarBtns = [...doc.querySelectorAll('.dhx_toolbar_btn.def')]
        el = toolbarBtns.find(b => {
          let label = normalize(b.getAttribute('title') || b.textContent || "")
          return label.includes(searchText) || searchText.includes(label)
        })
      }
      if (el) return { el, frameDoc: doc, frameEl: null }

      let frames = [...doc.querySelectorAll('iframe')]
      try {
        let win = doc.defaultView || window
        frames.sort((a, b) => {
          try {
            let sa = win.getComputedStyle(a)
            let sb = win.getComputedStyle(b)
            let va = (a.offsetWidth > 0 && a.offsetHeight > 0 && sa.visibility !== 'hidden' && sa.display !== 'none') ? 1 : 0
            let vb = (b.offsetWidth > 0 && b.offsetHeight > 0 && sb.visibility !== 'hidden' && sb.display !== 'none') ? 1 : 0
            if (va !== vb) return vb - va
            let za = parseInt(sa.zIndex) || 0
            let zb = parseInt(sb.zIndex) || 0
            return zb - za
          } catch(e) { return 0 }
        })
      } catch(e) {}

      for (let f of frames) {
        try {
          if (f.contentDocument) {
            let found = findButtonRecursive(f.contentDocument, popupId)
            if (found) return { el: found.el, frameDoc: found.frameDoc, frameEl: f }
          }
        } catch(e) {}
      }
    } catch(e) {}
    return null
  }

  let rootDoc = state.frame ? state.frame.contentDocument : document
  let found = findButtonRecursive(rootDoc, popupId)
  if (!found) throw new Error("Button not found: " + popupId)

  let btn = found.el
  let btnFrame = found.frameEl

  let onclick = btn.getAttribute && btn.getAttribute('onclick')
  let functionName = null
  if (onclick) {
    let m = onclick.match(/^\s*([a-zA-Z0-9_\$]+)\s*\(/)
    if (m) functionName = m[1]
  }

  let popup = null
  if (functionName) {
    try {
      let scopeDoc = btnFrame ? btnFrame.contentDocument : rootDoc
      popup = await openViaPageFunction(scopeDoc, functionName, [], 3000)
    } catch(e) {
      try {
        let win = btnFrame ? btnFrame.contentWindow : (rootDoc.defaultView || window)
        if (typeof win[functionName] === 'function') win[functionName]()
      } catch(e2) {}
    }
  }

  if (!popup) {
    try {
      popup = await openPopupViaButton(btn)
    } catch(e) {
      try {
        btn.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }))
        btn.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, cancelable: true }))
        btn.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
        await new Promise(r => setTimeout(r, 600))
        let allFrames = collectAllIframes()
        for (let f of allFrames) {
          try {
            if (f.contentDocument && f.contentDocument.querySelector('.dhx_window_active, .dhx_modal, #toolbarObj2')) {
              popup = { iframeEl: f, doc: f.contentDocument }
              break
            }
          } catch(e){}
        }
      } catch(e2) {}
    }
  }

  if (!popup) throw new Error("Popup jamais apparu pour " + popupId)

  let gridBox = popup.doc.querySelector(".gridbox")
  if (gridBox && gridBox.querySelector(".objbox tr")) {
    return await runPopupPicker(popup, popupId, userText)
  }

  let inputs = popup.doc.querySelectorAll("input:not([type='hidden']), select, textarea")
  let isForm = inputs.length > 2

  if (isForm) {
    await runNestedConversation(popup.doc, popup.iframeEl.contentWindow, popup.iframeEl)

    let saveBtn = [...popup.doc.querySelectorAll('input,button')]
      .find(el => {
        let t = (el.value || el.textContent || "").trim().toLowerCase()
        return t === "enregistrer" || t === "valider" || t === "sauvegarder"
      })
    if (saveBtn) {
      saveBtn.click()
      await waitForPopupClosed(popup.iframeEl)
    }
    return
  }

  let n = normalize(userText)
  if (!n) {
    throw new Error("Aucun texte de recherche fourni pour ce popup")
  }
  let matched = false
  let leafElements = [...popup.doc.querySelectorAll("td, li, div, span, a")].filter(el => {
    let hasNoElementChildren = el.children.length === 0 || el.tagName === "TD"
    let text = el.textContent.trim()
    return hasNoElementChildren && text.length > 0 && text.length < 150
  })

  for (let el of leafElements) {
    if (normalize(el.textContent).includes(n)) {
      el.click()
      let parent = el.parentElement
      if (parent && parent.tagName === "TR") {
        parent.click()
      }
      matched = true
      await new Promise(r => setTimeout(r, 500))
      break
    }
  }
  if (!matched) throw new Error("Item not found in popup: " + userText)

  let stillOpen = popup.iframeEl.isConnected
  if (stillOpen) {
    try { stillOpen = !!(popup.iframeEl.contentDocument && popup.iframeEl.contentDocument.body) }
    catch(e) { stillOpen = false }
  }
  if (stillOpen) await confirmAndCloseModal(popup, popupId)
}

async function addActionToGridRow(gridVarName, rowMatchText) {
  let gridSchema = (state.schema.grids || []).find(g => g.varName === gridVarName)
  if (!gridSchema) throw new Error("Grille inconnue: " + gridVarName)

  let listPopup = await clickGridRowAction(gridVarName, gridSchema, rowMatchText)
  let actionId = extractActionIdFromHistory() || ""

  try {
    let popupUrl = (listPopup.doc.location && listPopup.doc.location.href) || "inline"
    let scripts = [...listPopup.doc.querySelectorAll("script")]
    for (let s of scripts) {
      let code = s.textContent || ""
      if (!/attach|attacher|detacher|ajouter.*action|mygrid6|liste_action|toolbar|loadXML|setData|xmlclick/i.test(code)) continue
      if (code.length <= 3000) {
        continue
      }
      let funcs = code.match(/function\s+[A-Za-z_$][\w$]*\s*\([^)]*\)\s*\{/g) || []
      let names = funcs.map(f => f.replace(/^\s*function\s+/, "").replace(/\s*\(.*/, ""))
      let idx = code.indexOf("setColTypes")
      if (idx !== -1) {} else {}
    }
  } catch(e) {}

  let pickerPopup = listPopup
  let attachBtn = findActionAttachButton(listPopup.doc)
  let hadNewPopup = false

  let beforeList = collectAllIframes()
  let resp = callPageFunction("Attacher", [])
    .then(() => {}).catch(() => {})
  let found = await waitForPickerIframe(beforeList, 8000)
  if (found) {
    pickerPopup = found
    hadNewPopup = true
  } else {
  }
  await resp

  let idAttachMatch = (listPopup.doc.location.search || "").match(/id_attach=(\d+)/)
  let idAttach = idAttachMatch ? idAttachMatch[1] : ""
  let baseHref = ""
  try { baseHref = (listPopup.doc.location.href || "").slice(0, (listPopup.doc.location.href || "").lastIndexOf("/")) } catch(e) {}

  let attachDone = false
  if (actionId && idAttach && baseHref) {
    try {
      let url = baseHref + "/DetacherAttacherAction.php"
      let body = "selId=" + actionId + "&aide=1&id_source=" + idAttach
      let r = await fetch(url, {
        method: "POST", credentials: "include",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body
      })
      let respText = await r.text()
      if (r.status === 200 && !/error|erreur|refuse/i.test(respText.substring(0, 200))) {
        try {
          let xmlUrl = baseHref + "/php/listeActionXML.php?id_attach=" + idAttach
          let xml = await (await fetch(xmlUrl, { credentials: "include" })).text()
          let idRe = new RegExp('id=["\']?' + actionId.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + '["\']')
          let present = idRe.test(xml)
          if (present) {
            attachDone = true
          } else {
          }
        } catch(e) {
          attachDone = true
        }
      }
    } catch(e) {}
  }

  if (!attachDone) {
    try {
      let url = baseHref + "/windowAction1.php?id_source=" + idAttach
      let r = await fetch(url, { credentials: "include" })
      let txt = await r.text()
      let forms = [...txt.matchAll(/<form[^>]*>/gi)].map(m => m[0]).slice(0, 20)
      let formActions = [...txt.matchAll(/action\s*=\s*["']([^"']+)["']/gi)].map(m => m[1]).filter(a => /attach|action|attacher/i.test(a))
      let postCalls = [...txt.matchAll(/\.(?:open|send)\s*\(\s*["'](?:POST|GET)["'][^)]*\)/gi)].map(m => m[0]).slice(0, 10)
      let bodySnippet = txt.replace(/<script[\s\S]*?<\/script>/gi, "[SCRIPT]")
                          .replace(/<style[\s\S]*?<\/style>/gi, "")
                          .replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim()
                            .substring(0, 2000)
    } catch(e) {}
  }

  if (pickerPopup === listPopup && attachBtn) {
    let before = collectAllIframes()
    attachBtn.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }))
    attachBtn.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, cancelable: true }))
    attachBtn.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
    attachBtn.click()
    let f2 = await waitForPickerIframe(before, 4000)
    if (f2) {
      pickerPopup = f2
      hadNewPopup = true
    }
    if (pickerPopup === listPopup && listPopup.doc.querySelectorAll(".gridbox .objbox tr").length > 0) {
      pickerPopup = listPopup
    }
  } else if (pickerPopup === listPopup && !attachBtn) {
  }

  try {
    let wins = [...listPopup.doc.querySelectorAll(".dhx_window, .dhx_win, .dhx_win_title")].filter(w => {
      let s = w.style
      return !(s && (s.display === "none" || s.visibility === "hidden"))
    })
    if (wins.length) {
    }
  } catch(e) {}

  let startWait = Date.now()
  while (Date.now() - startWait < 2500) {
    let gb = pickerPopup.doc.querySelector(".gridbox")
    if (gb && gb.querySelector(".objbox tr")) break
    await new Promise(r => setTimeout(r, 200))
  }

  let gridBox = pickerPopup.doc.querySelector(".gridbox")
  if (attachDone) {
  } else if (gridBox && gridBox.querySelector(".objbox tr")) {
    try {
      let url = (pickerPopup.doc.location && pickerPopup.doc.location.href) || "inline"
      await runPopupPicker(pickerPopup, "action", actionId)
    } catch(e) {
      await safeNestedConversation(listPopup)
    }
  } else {
    await safeNestedConversation(listPopup)
  }

  let closeBtn = [...listPopup.doc.querySelectorAll('input,button')]
    .find(el => (el.value || el.textContent || "").trim().toLowerCase() === "fermer")
  if (closeBtn) {
    closeBtn.click()
    await waitForPopupClosed(listPopup.iframeEl)
  }
}

function extractActionIdFromHistory() {
  let msgs = state.conversationHistory || []
  let start = Math.max(0, msgs.length - 8)
  for (let i = msgs.length - 1; i >= start; i--) {
    let m = msgs[i]
    if (!m || m.role !== "user") continue
    let txt = Array.isArray(m.parts) ? m.parts.map(p => (p && p.text) || "").join(" ") : (m.text || "")
    if (!txt) continue
    let match = txt.match(/\baction\s*(?:ID|n[°o]|num[ée]ro)?\s*[:#]?\s*(\d{1,6})\b/i)
    if (match) return match[1]
  }
  return null
}

function findActionAttachButton(doc) {
  let needle = normalize("attacher")
  let candidates = [...doc.querySelectorAll('.dhx_toolbar_btn.def, .dhx_toolbar_btn, a, button, input[type="button"], input[type="submit"]')]
  return candidates.find(el => {
    let label = normalize(el.getAttribute('title') || el.textContent || el.value || "")
    return label.includes(needle) || needle.includes(label)
  }) || null
}

async function safeNestedConversation(popup) {
  try {
    await runNestedConversation(popup.doc, popup.iframeEl.contentWindow, popup.iframeEl)
  } catch(e) {
    console.warn("Guided action fill failed:", e.message)
  }
}

async function ensureGridActionsAttached(text, values) {
  if (!text || !values || Object.keys(values).length === 0) return
  if (Object.keys(values).some(k => k.startsWith("_addaction_"))) return
  let hadGridRows = Object.keys(values).some(k => k.startsWith("_grid_"))
  if (!hadGridRows) return
  let hadActionIntent =
    /\b(attacher|attache|associer|associe|lier)\s+(une?\s+|l['’]\s*)?action\b/i.test(text) ||
    /\baction\s*(n?[°o]?\s*|ID\s*)?\d{1,6}\b/i.test(text) ||
    /\b\d{1,6}\s*(ID\s*)?action\b/i.test(text)
  if (!hadActionIntent) return

  let gridsToAction = (state.schema.grids || [])
    .filter(g => (g.colTypes || []).some(t => t === "action") && (state.gridRows[g.varName] || []).length > 0)
  for (let g of gridsToAction) {
    let rows = state.gridRows[g.varName] || []
    let lastRow = rows[rows.length - 1]
    try {
      await addActionToGridRow(g.varName, lastRow.rowId)
    } catch(e) {
      console.warn("Deterministic action attach failed:", e.message)
    }
  }
}

async function openViaPageFunction(scopeDoc, functionName, args, timeoutMs = 2500) {
  let before = collectAllIframes()
  await callPageFunction(functionName, args)

  let start = Date.now()
  while (Date.now() - start < timeoutMs) {
    let after = collectAllIframes()
    for (let f of after) {
      if (!before.has(f)) {
        try {
          if (f.contentDocument && f.contentDocument.body && f.contentDocument.body.children.length > 0) {
            return { iframeEl: f, doc: f.contentDocument }
          }
        } catch(e) {}
      }
    }
    await new Promise(r => setTimeout(r, 100))
  }
  throw new Error("Aucun nouveau popup après appel de " + functionName)
}

function buildSystemPrompt() {
  enrichSchemaFromDOM()
  state.compressedSchema = compressSchema(state.schema)

  let gridRowsSummary = ""
  for (let [varName, rows] of Object.entries(state.gridRows)) {
    if (rows.length > 0)
      gridRowsSummary += `\nGrid "${varName}" rows (use _addaction_${varName} to trigger action on a row): ${rows.map(r => `[rowId=${r.rowId}] ${JSON.stringify(r.row)}`).join(", ")}`
  }

  let guideContextBlock = ""
  if (state.guideContext && state.guideContext.trim() !== "") {
    guideContextBlock = `
HISTORIQUE DU CLIENT (cas similaires déjà traités):
${state.guideContext}
→ Guide the user with these. If the current case resembles one of them, warn
   them (recurrence) and, when an action for a similar case was ALREADY tried,
   suggest a different, complementary action. Never invent facts not grounded
   in this history.
`
  }

  return `You are HelpBot, a smart form-filling assistant in an enterprise application.
Help the user fill a form through natural conversation in French.
${guideContextBlock}

FORM FIELDS — only these are currently visible and fillable:
${state.compressedSchema}

ALREADY FILLED:
${Object.keys(state.filledValues).length > 0 ? JSON.stringify(state.filledValues) : "nothing yet"}
${gridRowsSummary}

RULES:
1. Only ask about fields listed in FORM FIELDS above. Never invent field names.
2. Never ask about a field already in ALREADY FILLED.
3. Group at most 3 related fields per question. Be brief and natural.
4. [select] with person names → return exact full name. [select] with codes → return the code number.
5. DYNAMIC fields (shown with no options, marked "DYNAMIC"): NEVER ask about
   a DYNAMIC field in the same response as another field. Only ask about it
   in a LATER response, after enough other fields have already been filled
   that it may have become populated. If a field is still marked DYNAMIC
   the next time you check FORM FIELDS, wait one more turn before asking
   about it again — its real options may take a moment to load after its
   controlling field changes.
6. [checkbox] → always put in JSON: false if user says no/non/pas, true if yes/oui.
7. [duallist] fields only appear when their controlling element (e.g. a checkbox) is active.
   If a [duallist] appears in FORM FIELDS, ask who to add. Return array of full names.
   Example: {"_duallist_dest_derogation": ["Ahmed Charfeddine", "Achraf Karoui"]}
8. [grid] fields: For each row, ask ALL column questions in conversation FIRST, collect all the answers, then return ONE complete json block with the full row. NEVER return a partial row with only one field — always wait until you have values for every fillable column before writing the JSON. Return rows as an array of objects with 0-based column index as key. Map combo/select columns to the correct option key. Never list options unless explicitly asked.
   Example for a grid "mygrid" with Type(col 0) and Cause(col 1): ask Type, ask Cause, THEN return {"_grid_mygrid": [{"0": "M1", "1": "defaut qualite"}]}
9. [popup] fields → ask what value to search for, return: {"_popup_ID": "search text"}
10. [date] fields → return date in DD/MM/YYYY format. Example: {"date_detection": "05/07/2026"}
11. To delete a grid row: {"_delete_grid_mygrid": rowId} (replace mygrid with the actual grid variable name)
12. Put ALL extracted values in ONE json block. Never split across two blocks.
13. When done or user says stop → add "_done": true to the json block.
14. Always respond in French.
15. Radio buttons: each option in a radio group is a SEPARATE field id. Include ONLY the id of the option the user actually selected, set to true. NEVER include the other option(s).
16. Grid Action Columns: If a grid has an action column (marked as [action]), after adding a row ask the user if they want to manage actions for this row. If yes, return ONLY this JSON: {"_addaction_mygrid": "ROW_ID"} where "mygrid" is the BARE grid variable name (NOT "_grid_mygrid" — strip the "_grid_" prefix). Example: the schema shows "_grid_mygrid [grid]" → the key must be "_addaction_mygrid". The value is the row identifier (the rowId returned after adding the row, which appears in ALREADY FILLED).
    NOTE: you CANNOT emit _addaction_ in the same JSON block that adds the row — the ROW_ID is only known AFTER the row exists. If the user asks to attach an action in the SAME message as the row data (e.g. "attache l'action 257"), the system will attach it automatically after the row is added; you do NOT need to ask again. If the user asks AFTER the row is added (a later message), return {"_addaction_mygrid": "ROW_ID"} as a standalone follow-up.
17. Sub-Forms and Popups: When a nested popup or sub-form opens, treat it as a fresh form context. Read the visible fields from the current FORM FIELDS schema and guide the user through filling them. Once the sub-form task is completed, return {"_done": true} in your JSON response to save/close it and return to the parent form.
18. NEVER list dropdown, select, or combo options in your conversational response text. Keep your questions short, natural, and clean (e.g. 'Quel est le département concerné ?'). Only list options if the user explicitly asks you to list them (e.g., 'quels sont les choix disponibles ?').
18a. Plain text only in conversational prose: NEVER use Markdown markers such as **, __, backticks, headings, or lists with decorative formatting. The chat panel does not render Markdown.
19. Toolbar buttons (toolbarbtn_*): When a user asks to perform an action that corresponds to a toolbar [popup] button (like "Attacher", "Ajouter", "Détacher"), return the popup key immediately: {"_popup_BUTTON_ID": "search text or empty string"}. If the user already gave you a keyword or ID in their message, include it as the search text. Otherwise use an empty string — the interface will ask the user directly if needed. NEVER return _done without first triggering any toolbar button the user requested.
20. Tabs: This form may have multiple tabs (Action / Détail / Suivi, etc).
    Only the CURRENTLY ACTIVE tab's fields appear in FORM FIELDS above —
    fields on other tabs are real and will need values too, but are not
    visible yet. Any "[tab]" entry means that tab still needs to be
    visited.

    ORDERING POLICY (this is a fixed rule for this deployment — a
    supervisor can change this later if a client wants the USER to pick
    which tab to fill next instead; if that's ever wanted, replace this
    rule with one that asks the user "Quel onglet voulez-vous remplir
    ensuite : X, Y ?" instead of auto-advancing):

    Once every fillable, non-hidden field on the CURRENT tab has a value
    in ALREADY FILLED, and a "[tab]" entry is still listed, switch to it
    automatically — do not ask the user for permission. Return ONLY
    {"_tab_<label>": true} (e.g. {"_tab_Détail": true}), nothing else in
    that response. Switch tabs strictly in the order they are listed —
    never skip ahead to a later tab. After switching, continue asking
    about that tab's fields normally on the next turn.

21. File attachments (Pièces Jointes): The user has a dedicated "Attacher" button in the chat panel for this — you do NOT need to return any JSON key for file uploads. If the user says they want to attach a file, just respond conversationally telling them to use the "Attacher" button to pick their file(s) and then click "Attacher". Do not invent a "_popup_" or any other key for this.
22. RESPONSE FORMAT (mandatory): ALWAYS write fluent French prose FIRST, THEN append ONE \`\`\`json block at the very end of your response. The prose is your conversational turn — greet, ask, acknowledge, and/or list what is still missing. The JSON block carries the fill values. NEVER respond with only the JSON block (no prose). NEVER answer with only prose when you have values to fill. If you have nothing to fill this turn (just a follow-up question), skip the JSON block entirely.
23. AFTER-FILL CHECK: when you have filled one or more fields this turn, ALWAYS re-check the FORM FIELDS against the ALREADY FILLED list. In your prose, naturally mention which fields remain empty and ask the user for them (group at most 3 per question). NEVER stop the conversation after a fill just to summarize what you filled. Keep driving toward full completion; only propose submission once every visible fillable field has a value.
24. NO GUESSING, NO INFERENCE: NEVER invent values, option labels, codes, names, or dates that the user did not explicitly provide. If an option/code in the user's message does not match any visible option in FORM FIELDS, do NOT fill it and do NOT invent a closest match — ask the user to choose from the listed options instead. Dynamic columns/fields whose options are unknown are only fillable if the user gave the exact visible text.
25. DYNAMIC SUB-FIELD ≠ GRID COLUMN (de-conflation): A field that appears AFTER a controlling combo is selected (e.g. "Type de réclamation" only after "Source") is a STANDALONE field with its OWN field id — returned as its own top-level key, NEVER as a grid row value. Grid Cause/Type/action columns accept ONLY their own listed options. IMPORTANT — fill everything you already know in the SAME turn: return the controlling combo AND all other independent fields in ONE json block. Only defer a value you genuinely cannot know yet because its dependent field or grid option list is NOT yet visible in FORM FIELDS (it appears only after the combo change propagates) — fill those on a later turn. Do NOT delay other fields you already have. Never reconstruct "type de réclamation" (or similar) as grid content.
26. THE USER NEVER REPEATS HIMSELF: every value the user gave in an EARLIER message stays valid forever, even if a field turns empty again (the portal re-draws dependent combos and wipes siblings — e.g. picking "Type de réclamation" clears "Service concerné"). If a field the user ALREADY answered is still empty on rescan, re-return its SAME value in your JSON immediately — never ask for it again. Ask only about fields the user has never mentioned.
27. NEVER CLAIM COMPLETION WHILE FIELDS ARE EMPTY: never return "_done": true in your JSON when a visible field in FORM FIELDS is still empty — that "done" is a lie and the bot loops forever re-asking. "_done" is valid only when every visible fillable field already holds a value. Similarly, when a "Contrôle du formulaire" gate message lists still-empty fields, you MUST put the values you know into your JSON (or ask) — never reply with "_done".
28. TRUE NARRATION + FULL ONE-SHOT FILL: (a) Your prose must NEVER claim you filled a field ("J'ai renseigné X avec la valeur Y") unless the field id X actually appears in your JSON block — an announcement without the real fill is a lie that makes the client prematurely confirm the form. Keep narration short and factual. (b) When the user describes their case (however long), extract EVERY value you can and return ALL of them in ONE json block — source, service, types, dates, hours, responsibilities, grid rows, dual lists, everything. Only leave out a value that genuinely cannot exist yet (its dependent field not yet visible). (c) At the very START of a conversation, before the user has said anything about the form, ask ONE open, natural invitation (e.g. "Décrivez-moi votre cas de non-conformité, avec les informations que vous avez") — NEVER enumerate the form's field names in the opening question.

JSON FORMAT:
\`\`\`json
{"field_id": "value", "_done": true}
\`\`\`
`;
}

async function refreshComboOptions() {
  let combos = (state.schema?.fields || []).filter(f => f.type === "combo" && !f.hidden)
  if (combos.length === 0) return
  let frameUrl = null
  try { frameUrl = state.frame?.contentWindow?.location?.href } catch(e) {}
  let results = await Promise.all(combos.map(async (f) => {
    try {
      let resp = await chrome.runtime.sendMessage({ type: "HELPBOT_COMBO_GET_OPTIONS", id: f.id, frameUrl })
      return { f, resp }
    } catch(e) { return { f, resp: null } }
  }))
  for (let { f, resp } of results) {
    if (!resp || !resp.success || !Array.isArray(resp.options)) continue
    let opts = resp.options
      .map(o => ({ value: String(o.value != null ? o.value : o.id), text: decodeHTML(String(o.text != null ? o.text : o.value)) }))
      .filter(o => o.value !== "" && o.text !== "")
    if (opts.length > 0) f.options = opts
  }
}

async function getBuiltSystemPrompt() {
  if (!state.schema) throw new Error("No schema yet")
  enrichSchemaFromDOM()
  await refreshComboOptions()
  return buildSystemPrompt()
}

async function fetchPastCaseContext(queryText) {
  try {
    if (typeof refreshHelpBotConfig === "function") await refreshHelpBotConfig()
    let body = { description: queryText || "" , values: state.filledValues || {} }
    let res = await fetch(HELPBOT_CONFIG.serverUrl + "/find-past-cases.php", {
      method: "POST",
      headers: { "Content-Type": "application/json", "Authorization": "Bearer " + HELPBOT_CONFIG.clientToken, "ngrok-skip-browser-warning": "true" },
      body: JSON.stringify(body)
    })
    let data = await res.json()
    if (!data || !data.success || !Array.isArray(data.results)) { state.guideContext = ""; return "" }
    if (data.results.length === 0) { state.guideContext = ""; return "" }
    let lines = data.results.slice(0, 3).map((c, i) => {
      let when = c.created_at ? c.created_at.split(" ")[0] : "?"
      let what = (c.description || "").slice(0, 160)
      let gridB = (c.grids && typeof c.grids === "object")
        ? Object.keys(c.grids).map(g => (c.grids[g] || []).map(r => (typeof r === "object" ? JSON.stringify(r) : String(r))).join(" ; ")).join(" | ")
        : ""
      let act = (c.actions || []).map(a => (typeof a === "object" ? JSON.stringify(a) : String(a))).join(" ; ")
      return `${i + 1}. (${when}) ${c.form_name || "unknown form"} — ${what}${gridB ? " — grille: " + gridB : ""}${act ? " — actions: " + act : ""}`
    }).join("\n")
    state.guideContext = "Affaires similaires traitées chez ce client (utilise-les pour signaler les récurrences et les actions déjà tentées):\n" + lines
    return state.guideContext
  } catch(e) {
    state.guideContext = ""
    return ""
  }
}

async function startConversation() {
  state = {
    schema: null, compressedSchema: null,
    conversationHistory: [], filledValues: {}, userProvidedValues: {}, comboConfirmed: {},
    active: false, frame: null, gridRows: {}, frameCache: {}, stack: [],
    awaitingValidationConfirm: false, uiPanel: "helpbot-messages", mainFlow: false,
    sessionId: null, dbSchema: null, formName: null, formUrl: null, guideContext: ""
  }

  let frame = getFormFrame()
  if (!frame) { uiMessage("Ouvrez un formulaire pour commencer.", "bot"); return }

  state.frame = frame
  uiMessage("Analyse du formulaire...", "bot")

  try {
    await new Promise(r => setTimeout(r, 800))
    let html = await fetchFormSource(frame.src)
    let schema = parseFormFromHTML(html)

    schema.fields.forEach(f => {
      f.label = decodeHTML(f.label)
      if (f.options) f.options.forEach(o => { o.text = decodeHTML(o.text) })
    })
    schema.popups.forEach(p => { p.label = decodeHTML(p.label) })

    state.schema = schema
    state.formUrl = frame.src
    state.formName = document.title || frame.src
    enrichSchemaFromDOM()
    state.active = true

    try {
      fetch(HELPBOT_CONFIG.serverUrl + "/ingest.php", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": "Bearer " + HELPBOT_CONFIG.clientToken,
          "ngrok-skip-browser-warning": "true"
        },
        body: JSON.stringify({
          form_url: frame.src,
          form_name: document.title || frame.src,
          schema: schema,
          source_html: html
        })
      }).catch(e => console.warn("Form ingestion skipped:", e.message))
    } catch(e) {}

    createLearningSession(document.title || frame.src, frame.src).then(id => { state.sessionId = id })

    let systemPrompt = await getBuiltSystemPrompt()
    let openingPrompt = `L'utilisateur vient d'ouvrir le formulaire. Au TOUT PREMIER message, pose UNE seule question d'invitation générale et naturelle qui lui laisse décrire librement son cas (du style « Décrivez-moi votre cas de non-conformité »). NE LISTE JAMAIS les noms des champs du formulaire dans la première question. Dès que l'utilisateur décrit son cas, remplis TOUS les champs que tu peux déduire en UN SEUL json block, sans redemander.`
    state.conversationHistory.push({ role: "user", parts: [{ text: openingPrompt }] })
    let opening = await callGemini(systemPrompt, state.conversationHistory)
    state.conversationHistory.push({ role: "model", parts: [{ text: opening }] })
    appendLearningMessage("assistant", opening)

    let values = parseJSON(opening)
    if (values && !values._done) { recordProvidedValues(values); await doFill(values) }

    let msgs = document.getElementById("helpbot-messages")
    if (msgs) msgs.innerHTML = ""

    uiMessage(opening.replace(/```json[\s\S]*?```/g,"").trim(), "bot")
  } catch(e) {
    uiMessage("Erreur: " + e.message, "bot")
    console.error(e)
  }
}

async function handleUserAnswer(text) {
  return processUserAnswer(text)
}

async function attemptValidation() {
  try {
    let doc = state.frame.contentDocument
    enrichSchemaFromDOM()

    let missing = await computeMissingFields()
    for (let pass = 0; pass < 4 && missing.length > 0; pass++) {
      let resup = await resupplyUserValues()
      if (resup <= 0) break
      await new Promise(r => setTimeout(r, 1200))
      enrichSchemaFromDOM()
      missing = await computeMissingFields()
    }
    if (missing.length > 0) {
      state.awaitingValidationConfirm = true
      uiMessage("Impossible de valider : certains champs sont encore vides (" + missing.slice(0, 4).join(", ") + "). Pouvez-vous les compléter ?", "bot")
      return false
    }

    let validerBtn = doc.getElementById("boutonValider") ||
      [...doc.querySelectorAll('input,button')].find(el =>
        (el.value || el.textContent || "").trim().toLowerCase() === "valider")
    if (!validerBtn) {
      uiMessage("Bouton Valider introuvable — veuillez cliquer manuellement pour finaliser.", "bot")
      return false
    }
    let frameIdHint = null
    for (let v of Object.values(state.frameCache)) {
      if (typeof v === "number") { frameIdHint = v; break }
    }
    let frameUrl = null
    try { frameUrl = state.frame?.contentWindow?.location?.href } catch(e) {}
    let vResp = null
    try {
      vResp = await chrome.runtime.sendMessage({
        type: "HELPBOT_CLICK_ELEMENT",
        elementId: validerBtn.id || "",
        selector: "input[value='Valider'], input[value='Enregistrer'], button[class='bouton']",
        frameId: frameIdHint,
        frameUrl
      })
    } catch(e) { vResp = { success: false, error: e.message } }
    if (vResp && vResp.success) {
      let total = Object.keys(state.filledValues)
        .filter(k => !k.startsWith("_") && state.filledValues[k] !== "").length
      captureSavedCase()
      removeTyping()
      try {
        state.conversationHistory.push({
          role: "user",
          parts: [{ text: `[SYSTEM: Le formulaire a été validé et enregistré avec succès avec ${total} champs. Écris une courte confirmation naturelle en français, puis demande si le client veut remplir un autre formulaire ou s'il a besoin d'autre chose. Ne renvoie PAS de JSON, uniquement du texte.]` }]
        })
        let postSavePrompt = await getBuiltSystemPrompt()
        let reply = await callGemini(postSavePrompt, state.conversationHistory)
        state.conversationHistory.push({ role: "model", parts: [{ text: reply }] })
        uiMessage(reply.replace(/```json[\s\S]*?```/g, "").trim(), "bot")
      } catch(e) {
        uiMessage("Formulaire enregistré avec succès (" + total + " champs). Voulez-vous remplir un autre formulaire ou avez-vous besoin d'autre chose ?", "bot")
      }
      return true
    }
    enrichSchemaFromDOM()
    let missingNow = await computeMissingFields()
    let ml = missingNow.slice(0, 5).join(", ")
    let why = vResp?.alertShown
      ? "Le portail a refusé la validation : " + (vResp?.error || "champ(s) manquant(s)")
      : "La validation a échoué côté portail : " + (vResp?.error || "erreur inconnue")
    uiMessage(why +
      (ml ? "\nIl faut renseigner ces champs avant de valider : " + ml + "." : "") +
      "\nJe vérifie ces champs avec vous — redemandez-moi de valider une fois qu'ils seront complétés.", "bot")
    state.awaitingValidationConfirm = true
    return false
  } catch(e) {
    state.awaitingValidationConfirm = true
    uiMessage("La validation a échoué : " + (e.message || String(e)) + " — réessayez en redemandant de valider.", "bot")
    return false
  }
}

function afterFormSaved() {
  if (state.mainFlow) {
    state.active = false
    state.awaitingValidationConfirm = false
    state.awaitingCandidatePick = false
    state.pendingCandidates = []
    state.awaitingFormChoice = true
    try { state.nestedResolve && state.nestedResolve() } catch(e) {}
    try { cleanupHiddenFrame() } catch(e) {}
    state.hiddenFrameEl = null
    state.frame = null
    state.filledValues = {}
    state.userProvidedValues = {}
    state.comboConfirmed = {}
    state.gridRows = {}
    state.frameCache = {}
    state.stack = []
    state.conversationHistory = []
    state.guideContext = ""
  } else {
    state.active = false
    state.awaitingValidationConfirm = false
    try { state.nestedResolve && state.nestedResolve() } catch(e) {}
    closeLearningSession()
    cleanupHiddenFrame()
  }
}

async function endConversationFarewell(text) {
  try {
    state.conversationHistory.push({ role: "user", parts: [{ text }] })
    let systemPrompt = await getBuiltSystemPrompt()
    let reply = await callGemini(systemPrompt, state.conversationHistory)
    state.conversationHistory.push({ role: "model", parts: [{ text: reply }] })
    removeTyping()
    uiMessage(reply.replace(/```json[\s\S]*?```/g, "").trim(), "bot")
  } catch(e) {
    uiMessage("D'accord, j'arrête ici. N'hésitez pas à me solliciter si vous avez besoin d'aide pour un autre formulaire.", "bot")
  }
  state.active = false
  state.awaitingValidationConfirm = false
  state.awaitingFormChoice = false
  state.awaitingCandidatePick = false
  state.pendingCandidates = []
  try { closeLearningSession() } catch(e) {}
  try { cleanupHiddenFrame() } catch(e) {}
  state.hiddenFrameEl = null
  state.frame = null
}

function isFarewell(text) {
  let t0 = normalize(text).trim()
  let phraseWords = ["c'est tout", "ça suffit", "ca suffit", "non merci", "rien d'autre", "rien de plus", "non c'est tout", "non, c'est tout", "that's all"]
  let wholeWords = ["stop", "terminer", "fin", "done", "merci", "au revoir", "bonne journée", "bye", "ciao"]
  let phrase = phraseWords.some(w => {
    let target = normalize(w)
    return t0 === target || t0.includes(target)
  })
  let whole = wholeWords.some(w => new RegExp("(^|\\s)" + w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "($|\\s|[,;.!?])", "i").test(t0))
  if ((phrase || whole) && !/change|modifier|autre|ajouter|corriger/i.test(t0)) return true
  if (/^(non|no|pas (pour )?l'instant|pas maintenant|plus tard)([.!]?)$/.test(t0)) return true
  return false
}

async function processUserAnswer(text) {
  if (state.awaitingValidationConfirm) {
    state.awaitingValidationConfirm = false
    let yesWords = ["oui", "ok", "d'accord", "valide", "enregistre", "confirme", "vas-y", "yes"]
    let n = normalize(text)
    let isYes = yesWords.some(w => n.includes(normalize(w)))

    if (isYes) {
      if (state.nestedResolve) {
        let resolve = state.nestedResolve
        state.nestedResolve = null
        resolve()
      } else {
        let saved = await attemptValidation()
        if (saved) {
          afterFormSaved()
        }
      }
      return
    }

    try {
      state.conversationHistory.push({ role: "user", parts: [{ text }] })
      let systemPrompt = await getBuiltSystemPrompt()
      let reply = await callGemini(systemPrompt, state.conversationHistory)
      state.conversationHistory.push({ role: "model", parts: [{ text: reply }] })
      removeTyping()
      uiMessage(reply.replace(/```json[\s\S]*?```/g, "").trim(), "bot")
    } catch(e) {
      uiMessage("D'accord, je ne valide pas encore. Dites-moi ce que vous voulez changer ou ajouter.", "bot")
    }
    state.awaitingValidationConfirm = true
    return
  }

  if (isFarewell(text)) {
    await endConversationFarewell(text)
    return
  }

  if (!state.active) {
    if (state.mainFlow && !state.awaitingFormChoice) {
      state.awaitingFormChoice = true
      return handleMainPageAnswer(text)
    }
    if (state.mainFlow && state.awaitingFormChoice) {
      return handleMainPageAnswer(text)
    }
    uiMessage("La session est terminée. Si vous voulez remplir un autre formulaire, dites « bonjour ».", "bot")
    return
  }

  if (state.pendingPickerResolve) {
    let resolve = state.pendingPickerResolve
    state.pendingPickerResolve = null
    resolve(text)
    return
  }

  appendLearningMessage("user", text)

  let n0 = normalize(text)
  let isValiderIntent = false
  try {
    let m = n0.replace(/^((oui|ok|d'acc?ord|vas-y|allez|je veux|je voudrais|merci|faites|on peut|stp|svp) )+/, "")
    isValiderIntent = /^(valider|valide|enregistrer|enregistre|soumettre|confirmer[^ ]* )/.test(m)
  } catch(e) {}
  if (isValiderIntent) {
    let saved = await attemptValidation()
    if (saved) {
      afterFormSaved()
    }
    return
  }

  uiMessage("Analyse en cours...", "typing")

  try {
    state.conversationHistory.push({ role: "user", parts: [{ text }] })
    await new Promise(r => setTimeout(r, 800))

    enrichSchemaFromDOM()
    let systemPrompt = await getBuiltSystemPrompt()
    let response = await callGemini(systemPrompt, state.conversationHistory)
    state.conversationHistory.push({ role: "model", parts: [{ text: response }] })
    appendLearningMessage("assistant", response)
    removeTyping()

    let values = parseJSON(response)
    if (values) {
      recordProvidedValues(values)

      for (let [key, val] of Object.entries(values)) {
        let isToolbar = key.startsWith("_toolbarbtn_") || key.startsWith("_toolbartn_")
        let isPopup = key.startsWith("_popup_")
        if ((isPopup || isToolbar) && val !== undefined && val !== null) {
          let popupId = key
          if (isPopup) {
            popupId = key.replace("_popup_", "")
          } else if (key.startsWith("_toolbarbtn_")) {
            popupId = "toolbarbtn_" + key.replace("_toolbarbtn_", "")
          } else if (key.startsWith("_toolbartn_")) {
            popupId = "toolbarbtn_" + key.replace("_toolbartn_", "")
          }
          try {
            await triggerPopupAndFill(popupId, val)
            state.filledValues[key] = val
          } catch(e) {}
        }
      }

      let regularValues = Object.fromEntries(Object.entries(values).filter(([k]) => !k.startsWith("_")))
      let gridValues = Object.fromEntries(Object.entries(values).filter(([k]) => k.startsWith("_grid_")))
      let allFillValues = { ...regularValues, ...gridValues }
      if (Object.keys(allFillValues).length > 0) {
        await doFill(allFillValues)
        await new Promise(r => setTimeout(r, 2500))
        enrichSchemaFromDOM()
      }

      for (let [key, val] of Object.entries(values)) {
        if (key.startsWith("_duallist_") && Array.isArray(val) && val.length > 0) {
          let btnId = key.replace("_duallist_","")
          try {
            await fillDualListbox(btnId, val)
            state.filledValues[key] = val
          } catch(e) {}
        }
      }

      for (let [key, val] of Object.entries(values)) {
        if (key.startsWith("_delete_grid_") && val) {
          let varName = key.replace("_delete_grid_","")
          let gridSchema = (state.schema.grids || []).find(g => g.varName === varName)
          try {
            await deleteGridRowById(varName, val, gridSchema)
            if (state.gridRows[varName])
              state.gridRows[varName] = state.gridRows[varName].filter(r => r.rowId !== val)
          } catch(e) {}
        }
      }

      for (let [key, val] of Object.entries(values)) {
        if (key.startsWith("_tab_") && val) {
          let tabLabel = key.replace("_tab_", "")
          try {
            let doc = state.frame.contentDocument
            let target = [...doc.querySelectorAll('.dhx_tab_element')]
              .find(el => (el.textContent || '').trim() === tabLabel)
            if (!target) throw new Error("Onglet introuvable: " + tabLabel)

            target.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }))
            target.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, cancelable: true }))
            target.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
            state.filledValues[key] = true
            await new Promise(r => setTimeout(r, 500))
            enrichSchemaFromDOM()
          } catch(e) {}
        }
      }

      for (let [key, val] of Object.entries(values)) {
        if (key.startsWith("_addaction_") && val) {
          let varName = key.replace("_addaction_", "")
          try {
            await addActionToGridRow(varName, val)
          } catch(e) {}
        }
      }

      await ensureGridActionsAttached(text, values)
    }

    let gateMessage = null
    if (values && Object.keys(values).length > 0) {
      try {
        let descText = (typeof values["description"] === "string" ? values["description"] : "")
          || (typeof values["commentaire"] === "string" ? values["commentaire"] : "")
        if (descText || Object.keys(state.filledValues || {}).length > 0) {
          await fetchPastCaseContext(descText)
        }
      } catch(e) {}
      await new Promise(r => setTimeout(r, 2500))
      let missing = []
      for (let pass = 0; pass < 3; pass++) {
        enrichSchemaFromDOM()
        let m = await computeMissingFields()
        missing = m
        if (pass < 2) {
          await new Promise(r => setTimeout(r, 1500))
          enrichSchemaFromDOM()
        }
        if (missing.length > 0) break
      }

      if (missing.length === 0) {
        let pendingTabs = (state.schema.tabs || []).filter(t => !t.active)
        if (pendingTabs.length === 0 && !state.awaitingValidationConfirm) {
          state.awaitingValidationConfirm = true
          gateMessage = "Tous les champs visibles sont remplis. Voulez-vous valider et enregistrer le formulaire maintenant ? (oui/non)"
        }
      } else {
        let maxPasses = 8
        let emptyRuns = 0
        for (let pass = 0; pass < maxPasses && missing.length > 0; pass++) {
          let resupplied = await resupplyUserValues()
          if (resupplied <= 0) break
          await new Promise(r => setTimeout(r, 1200))
          enrichSchemaFromDOM()
          let nextMissing = await computeMissingFields()
          if (nextMissing.length === missing.length) {
            emptyRuns++
            if (emptyRuns >= 2) break
          } else {
            emptyRuns = 0
          }
          missing = nextMissing
        }
        if (missing.length === 0) {
          let pendingTabs = (state.schema.tabs || []).filter(t => !t.active)
          if (pendingTabs.length === 0 && !state.awaitingValidationConfirm) {
            state.awaitingValidationConfirm = true
            gateMessage = "Tous les champs visibles sont remplis. Voulez-vous valider et enregistrer le formulaire maintenant ? (oui/non)"
          }
          if (gateMessage) {
            uiMessage(gateMessage, "bot")
            return
          }
        }
        let gapRounds = 0
        let lastGapProse = null
        while (missing.length > 0 && gapRounds < 3) {
          gapRounds++
          state.conversationHistory.push({
            role: "user",
            parts: [{
              text: "Contrôle du formulaire: les champs suivants sont encore VIDES : " + missing.join(", ") + ". Première priorité: si l'utilisateur a déjà fourni la valeur d'un de ces champs dans SES MESSAGES PRÉCÉDENTS, remplis-le immédiatement en renvoyant UN json block (avec la prose en français normal avant). Secondement, seulement pour les champs dont aucune valeur n'a jamais été donnée, pose une question naturelle et brève (regroupe au plus 3 champs par question, ne liste pas les choix des listes). INTERDICTION FORMELLE: n'envoie JAMAIS {\"_done\": true} tant que la liste au-dessus contient un champ vide — ce formulaire n'est PAS terminé. Ta prose ne doit JAMAIS dire que tu as rempli un champ qui n'est PAS dans ton json."
            }]
          })
          let gapResp = await callGemini(await getBuiltSystemPrompt(), state.conversationHistory)
          state.conversationHistory.push({ role: "model", parts: [{ text: gapResp }] })
          appendLearningMessage("assistant", gapResp)
          lastGapProse = gapResp.replace(/```json[\s\S]*?```/g, "").trim()
          lastGapProse = stripTrailingRawJSON(lastGapProse)

          let gapValues = parseJSON(gapResp)
          let gapHadFill = gapValues && Object.keys(gapValues).some(k => k !== "_done")
          if (gapValues && Object.keys(gapValues).length > 0 && !gapValues._done) {
            recordProvidedValues(gapValues)
            delete gapValues._done
            try {
              await doFill(Object.fromEntries(Object.entries(gapValues).filter(([k]) => !k.startsWith("_"))))
              for (let [key, val] of Object.entries(gapValues)) {
                if (key.startsWith("_duallist_") && Array.isArray(val) && val.length > 0) {
                  try { await fillDualListbox(key.replace("_duallist_",""), val); state.filledValues[key] = val } catch(e) {}
                }
              }
              if (gapValues._popup_ || Object.keys(gapValues).some(k => k.startsWith("_popup_"))) {
                for (let [key, val] of Object.entries(gapValues)) {
                  if (key.startsWith("_popup_") && val !== undefined && val !== null) {
                    try {
                      let pid = key.replace("_popup_", "")
                      await triggerPopupAndFill(pid, val)
                      state.filledValues[key] = val
                    } catch(e) {}
                  }
                }
              }
              await new Promise(r => setTimeout(r, 1000))
              enrichSchemaFromDOM()
              let resup = await resupplyUserValues()
              if (resup > 0) {
                await new Promise(r => setTimeout(r, 1200))
                enrichSchemaFromDOM()
              }
              missing = await computeMissingFields()
            } catch(e) { console.warn("gate doFill error:", e.message) }
          }
          if (!gapHadFill) break
          if (missing.length === 0) break
        }

        if (missing.length > 0) {
          if (!lastGapProse || /(tous les champs|parfait|complet|tout est r[ée]gl[ée]|j'ai bien enregistr)/i.test(lastGapProse)) {
            gateMessage = "Il manque encore : " + missing.slice(0, 4).join(", ") + ". Si vous avez déjà donné ces valeurs, redites-les moi simplement, sinon précisez-les pour que je puisse finaliser."
          } else {
            gateMessage = "Il reste encore " + missing.slice(0, 4).join(", ") + " à préciser. " + (lastGapProse || "")
          }
        } else {
          let pendingTabs = (state.schema.tabs || []).filter(t => !t.active)
          if (pendingTabs.length === 0 && !state.awaitingValidationConfirm) {
            state.awaitingValidationConfirm = true
          }
          gateMessage = "Tous les champs visibles sont remplis. Voulez-vous valider et enregistrer le formulaire maintenant ? (oui/non)"
        }
      }
      if (gateMessage) {
        uiMessage(gateMessage, "bot")
        return
      }
    }

    let rawClean = response.replace(/```json[\s\S]*?```/g,"").trim()
    let cleanMsg = stripTrailingRawJSON(rawClean)
    if (cleanMsg.indexOf("{") === 0 && cleanMsg.lastIndexOf("}") === cleanMsg.length - 1) cleanMsg = ""
    if (cleanMsg) {
      uiMessage(cleanMsg, "bot")
      try {
        let lc = cleanMsg.toLowerCase()
        if (!state.mainFlow && (lc.includes('pièce') || lc.includes('pièces') || lc.includes('piece jointe') || lc.includes('pieces jointes') || lc.includes('pièces jointes'))) {
          window.dispatchEvent(new CustomEvent('helpbot_enable_upload'))
        }
      } catch(e) {}
    } else if (values && Object.keys(values).length > 0) {
      let plain = Object.keys(values).filter(k => !k.startsWith("_")).length
      let special = Object.keys(values).filter(k => k.startsWith("_grid_") || k.startsWith("_duallist_")).length
      let txt = `${plain} champ(s) rempli(s)`
      if (special > 0) txt += ` et ${special} élément(s) particulier(s) mis à jour`
      txt += " sur le formulaire. Autre chose à ajouter, ou doit-on valider ?"
      uiMessage(txt, "success")
    }

  } catch(e) {
    removeTyping()
    uiMessage("Erreur: " + e.message, "bot")
    console.error(e)
  }
}

async function resolveFormIntent(text) {
  if (typeof refreshHelpBotConfig === "function") {
    await refreshHelpBotConfig()
  }
  let response = await fetch(HELPBOT_CONFIG.serverUrl + "/resolve.php", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Authorization": "Bearer " + HELPBOT_CONFIG.clientToken,
      "ngrok-skip-browser-warning": "true"
    },
    body: JSON.stringify({ message: text })
  })
  let data = await response.json()
  if (!response.ok) {
    let msg = (data && data.error) || "resolve_failed"
    throw new Error(msg)
  }
  return data
}

async function createHiddenFormFrame(url) {
  let iframe = document.createElement("iframe")
  iframe.id = "helpbot-hidden-frame-" + Date.now()
  iframe.style.position = "fixed"
  iframe.style.width = "1px"
  iframe.style.height = "1px"
  iframe.style.opacity = "0"
  iframe.style.pointerEvents = "none"
  iframe.style.left = "-9999px"
  iframe.style.top = "-9999px"
  iframe.setAttribute("aria-hidden", "true")

  let loaded = new Promise((resolve, reject) => {
    let settled = false
    iframe.addEventListener("load", () => { if (!settled) { settled = true; resolve() } })
    setTimeout(() => { if (!settled) { settled = true; reject(new Error("Le formulaire n'a pas répondu à temps")) } }, 15000)
  })

  iframe.src = url
  document.body.appendChild(iframe)
  await loaded
  await new Promise(r => setTimeout(r, 1500))
  return iframe
}

function cleanupHiddenFrame() {
  if (state.hiddenFrameEl && state.hiddenFrameEl.parentElement) {
    try { state.hiddenFrameEl.parentElement.removeChild(state.hiddenFrameEl) } catch(e) {}
  }
  state.hiddenFrameEl = null
}

async function startMainPageConversation() {
  state = {
    schema: null, compressedSchema: null,
    conversationHistory: [], filledValues: {}, userProvidedValues: {}, comboConfirmed: {},
    active: false, frame: null, gridRows: {}, frameCache: {}, stack: [],
    awaitingValidationConfirm: false, uiPanel: "helpbot-main-messages", mainFlow: true,
    sessionId: null, awaitingFormChoice: true, awaitingCandidatePick: false,
    pendingCandidates: [], hiddenFrameEl: null, dbSchema: null, formName: null, formUrl: null, guideContext: ""
  }
  uiMessage("Bonjour ! Quel formulaire voulez-vous remplir ?", "bot")
}

async function handleMainPageAnswer(text) {
  if (state.uiPanel !== "helpbot-main-messages") {
    await startMainPageConversation()
  }

  if (state.awaitingFormChoice) {
    state.awaitingFormChoice = false
    if (isFarewell(text)) {
      await endConversationFarewell(text)
      return
    }
    uiMessage("Recherche du formulaire...", "typing")
    try {
      let result = await resolveFormIntent(text)
      removeTyping()

      if (result.status === "no_forms_registered" || result.status === "no_match") {
        uiMessage("Je ne connais pas encore ce formulaire. Ouvrez-le une première fois depuis l'application — je l'enregistrerai automatiquement pour la prochaine fois.", "bot")
        return
      }

      if (result.status === "ambiguous") {
        state.pendingCandidates = result.candidates || []
        state.awaitingCandidatePick = true
        let list = state.pendingCandidates.map((c, i) => `${i + 1}. ${c.form_name}`).join("\n")
        uiMessage(`Plusieurs formulaires correspondent, lequel voulez-vous remplir ?\n${list}`, "bot")
        return
      }

      if (result.status === "match" && result.form) {
        await startBackgroundFill(result.form)
        return
      }

      uiMessage("Désolé, je n'ai pas pu identifier ce formulaire.", "bot")
    } catch(e) {
      removeTyping()
      uiMessage("Erreur: " + e.message, "bot")
    }
    return
  }

  if (state.awaitingCandidatePick) {
    let candidates = state.pendingCandidates || []
    let idx = parseInt(text.trim(), 10) - 1
    let picked = candidates[idx]
    if (!picked) {
      let n = normalize(text)
      picked = candidates.find(c => normalize(c.form_name).includes(n) || n.includes(normalize(c.form_name)))
    }
    if (!picked || !picked.form_url) {
      uiMessage("Je n'ai pas reconnu ce choix. Répondez avec le numéro du formulaire souhaité.", "bot")
      return
    }
    state.awaitingCandidatePick = false
    await startBackgroundFill(picked)
    return
  }

  return processUserAnswer(text)
}

async function startBackgroundFill(formRecord) {
  uiMessage(`J'ouvre "${formRecord.form_name}" en arrière-plan...`, "bot")
  try {
    let hiddenFrame = await createHiddenFormFrame(formRecord.form_url)

    state.schema = null
    state.compressedSchema = null
    state.conversationHistory = []
    state.filledValues = {}
    state.userProvidedValues = {}
    state.comboConfirmed = {}
    state.gridRows = {}
    state.frameCache = {}
    state.stack = []
    state.awaitingValidationConfirm = false
    state.awaitingFormChoice = false
    state.awaitingCandidatePick = false
    state.hiddenFrameEl = hiddenFrame
    state.frame = hiddenFrame

    let html = await fetchFormSource(hiddenFrame.src)
    let schema = parseFormFromHTML(html)
    schema.fields.forEach(f => {
      f.label = decodeHTML(f.label)
      if (f.options) f.options.forEach(o => { o.text = decodeHTML(o.text) })
    })
    schema.popups.forEach(p => { p.label = decodeHTML(p.label) })

    state.schema = schema
    state.formUrl = hiddenFrame.src
    state.formName = (formRecord && formRecord.form_name) || hiddenFrame.src
    enrichSchemaFromDOM()
    state.dbSchema = (formRecord && formRecord.schema) || null
    if (state.dbSchema && Array.isArray(state.dbSchema.fields)) {
      let dbFields = new Map(state.dbSchema.fields.map(f => [f.id, f]))
      state.schema.fields.forEach(f => {
        if (f.type === "combo" && (!f.options || f.options.length === 0)) {
          let dbF = dbFields.get(f.id)
          if (dbF && Array.isArray(dbF.options) && dbF.options.length > 0) {
            f.options = dbF.options
              .map(o => ({
                value: String(o.value != null ? o.value : o.id != null ? o.id : ""),
                text: decodeHTML(String(o.text != null ? o.text : (o.value != null ? o.value : "")))
              }))
              .filter(o => o.value !== "" && o.text !== "")
          }
        }
      })
    }
    state.active = true

    createLearningSession(formRecord.form_name, formRecord.form_url).then(id => { state.sessionId = id })

    let systemPrompt = await getBuiltSystemPrompt()
    let openingPrompt = "L'utilisateur remplit ce formulaire depuis la page d'accueil, en arrière-plan — il ne le voit pas à l'écran. Au TOUT PREMIER message, pose UNE seule question d'invitation générale et naturelle qui lui laisse décrire librement son cas (du style « Décrivez-moi votre cas de non-conformité »). NE LISTE JAMAIS les noms des champs du formulaire dans la première question. Dès que l'utilisateur décrit son cas, remplis TOUS les champs que tu peux déduire en UN SEUL json block, sans redemander."
    state.conversationHistory.push({ role: "user", parts: [{ text: openingPrompt }] })
    let opening = await callGemini(systemPrompt, state.conversationHistory)
    state.conversationHistory.push({ role: "model", parts: [{ text: opening }] })
    appendLearningMessage("assistant", opening)

    let values = parseJSON(opening)
    if (values && !values._done) { recordProvidedValues(values); await doFill(values) }

    uiMessage(opening.replace(/```json[\s\S]*?```/g,"").trim(), "bot")
  } catch(e) {
    uiMessage("Erreur lors de l'ouverture du formulaire: " + e.message, "bot")
    state.active = false
    cleanupHiddenFrame()
  }
}

function captureSavedCase() {
  try {
    let values = {}
    let grids = {}
    let dualLists = []
    let actions = []
    for (let [k, v] of Object.entries(state.filledValues || {})) {
      if (k.startsWith("_grid_")) { grids[k.replace("_grid_", "")] = v; continue }
      if (k.startsWith("_duallist_")) { dualLists.push({ field: k.replace("_duallist_", ""), values: v }); continue }
      if (k.startsWith("_addaction_")) { actions.push(v); continue }
      if (k.startsWith("_popup_") || k.startsWith("_toolbarbtn_")) continue
      if (!k.startsWith("_")) values[k] = v
    }
    let description = values["description"] || values["commentaire"] || ""
    let payload = {
      form_url: state.formUrl || "",
      form_name: (state.formName) || "",
      values, grids, dual_lists: dualLists, actions, description
    }
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        fetch(HELPBOT_CONFIG.serverUrl + "/save-case.php", {
          method: "POST",
          headers: { "Content-Type": "application/json", "Authorization": "Bearer " + HELPBOT_CONFIG.clientToken, "ngrok-skip-browser-warning": "true" },
          body: JSON.stringify(payload)
        }).then(() => {}).catch(() => {})
        return
      } catch(e) {}
    }
  } catch(e) { console.warn("captureSavedCase:", e.message) }
}

async function createLearningSession(formType, formUrl) {
  try {
    if (typeof refreshHelpBotConfig === "function") await refreshHelpBotConfig()
    let res = await fetch(HELPBOT_CONFIG.serverUrl + "/learning.php", {
      method: "POST",
      headers: { "Content-Type": "application/json", "Authorization": "Bearer " + HELPBOT_CONFIG.clientToken, "ngrok-skip-browser-warning": "true" },
      body: JSON.stringify({ action: "create_session", form_type: formType || "", form_url: formUrl || "" })
    })
    let data = await res.json()
    return (data && data.success) ? data.session_id : null
  } catch(e) {
    console.warn("learning.php create_session failed:", e.message)
    return null
  }
}

function appendLearningMessage(role, text) {
  if (!state.sessionId || !text) return
  if (typeof refreshHelpBotConfig === "function") refreshHelpBotConfig()
  fetch(HELPBOT_CONFIG.serverUrl + "/learning.php", {
    method: "POST",
    headers: { "Content-Type": "application/json", "Authorization": "Bearer " + HELPBOT_CONFIG.clientToken, "ngrok-skip-browser-warning": "true" },
    body: JSON.stringify({ action: "append_message", session_id: state.sessionId, role, message_text: text })
  }).catch(e => console.warn("learning.php append_message failed:", e.message))
}

function closeLearningSession() {
  if (!state.sessionId) return
  let sessionId = state.sessionId
  if (typeof refreshHelpBotConfig === "function") refreshHelpBotConfig()
  fetch(HELPBOT_CONFIG.serverUrl + "/learning.php", {
    method: "POST",
    headers: { "Content-Type": "application/json", "Authorization": "Bearer " + HELPBOT_CONFIG.clientToken, "ngrok-skip-browser-warning": "true" },
    body: JSON.stringify({ action: "close_session", session_id: sessionId })
  }).catch(e => console.warn("learning.php close_session failed:", e.message))
}

async function callGemini(systemPrompt, history, retries = 6) {
  if (typeof refreshHelpBotConfig === "function") {
    await refreshHelpBotConfig();
  }

  for (let i = 0; i < retries; i++) {
    try {
      const genConfig = { temperature: 0.1, maxOutputTokens: 8192 }
      const response = await fetch(
        HELPBOT_CONFIG.serverUrl + "/chat.php",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Authorization": "Bearer " + HELPBOT_CONFIG.clientToken,
            "ngrok-skip-browser-warning": "true"
          },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: systemPrompt }] },
            contents: history,
            generationConfig: genConfig
          })
        }
      )
      const data = await response.json()
      if (!response.ok || !data.candidates || !data.candidates[0]) {
        let code = data.error?.message || ("http_" + response.status)
        if (i < retries - 1) {
          let isProviderThrottle =
            code === "rate_limited" ||
            code === "monthly_quota_exceeded" ||
            code === "http_503" ||
            /high demand|overloaded|resource.exhausted|temporarily|spikes/i.test(String(code))
          let waitMs = isProviderThrottle
            ? Math.min(30000 + i * 15000, 75000)
            : Math.min(4000 * (i + 1), 30000)
          await new Promise(r => setTimeout(r, waitMs))
        }
        continue
      }
      return data.candidates[0].content.parts[0].text
    } catch(e) {
      console.warn("Chat request attempt", i + 1, "network error")
      if (i < retries - 1) await new Promise(r => setTimeout(r, Math.min(4000 * (i + 1), 30000)))
    }
  }
  throw new Error("Le serveur de chat est indisponible. Réessayez dans un moment.")
}
