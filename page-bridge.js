(() => {
  if (window.__helpbotToolbarBridgeInstalled) return
  window.__helpbotToolbarBridgeInstalled = true

  const normalize = value => String(value || "").toLowerCase().normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "").trim()

  document.addEventListener("helpbot:toolbar-click", event => {
    const requestId = event.detail && event.detail.requestId
    const reply = result => document.dispatchEvent(new CustomEvent("helpbot:toolbar-result", {
      detail: { requestId, ...result }
    }))
    const button = event.target && event.target.closest && event.target.closest(".dhx_toolbar_btn")
    if (!button) return reply({ success: false, error: "DHTMLX toolbar button not found" })

    const root = button.closest("[class*='dhx_toolbar_base']")
    const wanted = normalize(button.getAttribute("title") || button.textContent)
    for (const key in window) {
      try {
        const toolbar = window[key]
        if (!toolbar || typeof toolbar.forEachItem !== "function" || typeof toolbar.callEvent !== "function") continue
        const ownsRoot = toolbar.base === root || toolbar.obj === root || toolbar.cont === root ||
          !!(toolbar.base && root && root.contains(toolbar.base))
        if (!ownsRoot) continue

        let itemId = null
        toolbar.forEachItem(id => {
          if (itemId !== null) return
          const text = typeof toolbar.getItemText === "function" ? toolbar.getItemText(id) : ""
          const itemText = normalize(text)
          if (itemText === wanted || wanted.includes(itemText) || itemText.includes(wanted)) itemId = id
        })
        if (itemId === null) continue

        setTimeout(() => {
          try { toolbar.callEvent("onClick", [itemId]) }
          catch (error) { console.warn("HelpBot DHTMLX toolbar handler:", error.message) }
        }, 0)
        return reply({ success: true, toolbar: key, itemId })
      } catch (error) {}
    }
    reply({ success: false, error: "DHTMLX toolbar instance/item not found" })
  })

  document.addEventListener("helpbot:duallist-fill", event => {
    const detail = event.detail || {}
    const requestId = detail.requestId
    const reply = result => document.dispatchEvent(new CustomEvent("helpbot:duallist-result", {
      detail: { requestId, ...result }
    }))
    try {
      const isVisible = element => !!element &&
        !!(element.offsetWidth || element.offsetHeight || element.getClientRects().length)
      const left = [...document.querySelectorAll('[id="liste_all"]')].filter(isVisible).pop()
      const right = [...document.querySelectorAll('[id="listeSelectionner"], [id="liste_select"]')]
        .filter(isVisible).pop()
      try {
        console.log("[HelpBot duallist DEBUG] frame url:", location.href)
        console.log("[HelpBot duallist DEBUG] left:", left ? left.id + " opts=" + left.options.length : null)
        console.log("[HelpBot duallist DEBUG] right:", right ? right.id + " opts=" + right.options.length : null)
        console.log("[HelpBot duallist DEBUG] gauche_droite:", typeof window.gauche_droite, "valider:", typeof window.valider)
        console.log("[HelpBot duallist DEBUG] names:", JSON.stringify(detail.names))
      } catch(e) { console.warn("[HelpBot duallist DEBUG] log failed:", e) }
      if (!left || !right || typeof window.gauche_droite !== "function" || typeof window.valider !== "function") {
        return reply({ success: false, error: "Liste des destinataires active introuvable" })
      }

      const matches = (option, name) => {
        const current = normalize(option.text)
        const wanted = normalize(name)
        return current === wanted || current.includes(wanted) || wanted.includes(current)
      }
      const selectedContains = name => [...right.options].some(option => matches(option, name))
      const waitForMove = (name, timeoutMs = 2000) => {
        const started = Date.now()
        return new Promise(resolve => {
          const tick = () => {
            if (selectedContains(name)) return resolve(true)
            if (Date.now() - started >= timeoutMs) return resolve(false)
            setTimeout(tick, 100)
          }
          tick()
        })
      }
      const waitForPopulated = (timeoutMs = 12000) => {
        const started = Date.now()
        return new Promise(resolve => {
          const tick = () => {
            if (left.options.length > 0) return resolve(true)
            if (Date.now() - started >= timeoutMs) return resolve(false)
            setTimeout(tick, 200)
          }
          tick()
        })
      }
      const moved = [], missing = []
      ;(async () => {
        const populated = await waitForPopulated()
        console.log("[HelpBot duallist DEBUG] populated?", populated, "| left opts now:", left.options.length, "| sample:", [...left.options].slice(0,3).map(o=>o.text))
        if (!populated) {
          return reply({ success: false, error: "La liste des destinataires ne s'est pas remplie à temps", moved, missing, selected: [] })
        }

        for (const name of Array.isArray(detail.names) ? detail.names : []) {
          if (selectedContains(name)) { moved.push(name); console.log("[HelpBot duallist DEBUG] already in right:", name); continue }
          const option = [...left.options].find(item => matches(item, name))
          if (!option) { missing.push(name); console.log("[HelpBot duallist DEBUG] NOT FOUND in left:", name); continue }
          for (const item of left.options) item.selected = false
          option.selected = true
          left.selectedIndex = [...left.options].indexOf(option)
          window.gauche_droite()
          const movedNow = await waitForMove(name)
          console.log("[HelpBot duallist DEBUG] move '" + name + "' ->", movedNow, "| right now:", [...right.options].map(o=>o.text))
          if (movedNow) moved.push(name)
          else missing.push(name)
        }

        const selected = [...right.options].map(option => option.text.trim())
        if (missing.length) {
          return reply({ success: false, error: "Destinataires non déplacés : " + missing.join(", "), moved, missing, selected })
        }

        try {
          console.log("[HelpBot duallist DEBUG] valider source:", window.valider.toString())
        } catch(e) { console.warn("[HelpBot duallist DEBUG] valider source dump failed:", e.message) }
        try {
          const scan = (doc, label) => [...doc.querySelectorAll("input,select,textarea")]
            .filter(el => /destinataire|liste_?mail|ann_?mail/i.test((el.id || "") + (el.name || "")))
            .map(el => label + " #" + (el.id || el.name) + " type=" + el.type +
              " value=[" + String(el.value || "").slice(0, 200) + "]")
          const lines = []
          try { lines.push(...scan(parent.document, "PARENT")) } catch(e) { lines.push("PARENT unsacnable: " + e.message) }
          try { lines.push(...scan(document, "POPUP")) } catch(e) { lines.push("POPUP unsacnable: " + e.message) }
          console.log("[HelpBot duallist DEBUG] mail/destinataire fields:", JSON.stringify(lines))
        } catch(e) {}

        reply({ success: true, moved, selected, confirmed: true })

        let validerError = ""
        try {
          window.valider()
        } catch (e) { validerError = e.message }
        try {
          const el = parent.document
            .querySelector("[name='liste_destinataire'], [id='liste_destinataire']")
          console.log("[HelpBot duallist DEBUG] AFTER valider, parent liste_destinataire = [",
            el ? el.value : "(input introuvable)", "] validerError:", validerError || "none")
          console.log("[HelpBot duallist DEBUG] parent.window.liste_mailing = [",
            (() => { try { return parent.window.liste_mailing } catch(e) { return "unreadable" } })(), "]")
        } catch(e) { console.warn("[HelpBot duallist DEBUG] after-valider readback failed:", e.message) }

        try {
          let el = window.frameElement
          while (el) {
            if (typeof el.close === "function") { el.close(); break }
            else if (typeof el.hide === "function") { el.hide(); break }
            else el = el.parentElement
          }
        } catch (e) { console.warn("[HelpBot duallist] popup close failed:", e.message) }
      })()
    } catch (error) {
      reply({ success: false, error: error.message })
    }
  })
})()