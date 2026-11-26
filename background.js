chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {

  if (request.type === "HELPBOT_CALL_FUNCTION") {
    if (!sender.tab || !sender.tab.id) {
      sendResponse({ success: false, error: "No tab context" })
      return true
    }
    let tabId = sender.tab.id
    let responded = false
    let safeRespond = (payload) => {
      if (responded) return
      responded = true
      sendResponse(payload)
    }
 
    let timeoutId = setTimeout(() => {
      safeRespond({ success: false, error: "Timeout — appel de fonction trop long (8s)" })
    }, 8000)
 
    let func = (fnName, args) => {
      try {
        if (typeof window[fnName] !== "function") {
          return { success: false, error: fnName + " not found" }
        }
        window[fnName](...args)
        return { success: true }
      } catch (e) {
        return { success: false, error: e.message }
      }
    }
 
    let runBroadcast = () => {
      chrome.scripting.executeScript({
        target: { tabId, allFrames: true },
        world: "MAIN",
        func,
        args: [request.functionName, request.args || []]
      }).then(results => {
        clearTimeout(timeoutId)
        let hitIdx = results.findIndex(r => r.result && r.result.success)
        if (hitIdx !== -1) {
          safeRespond({ success: true, frameId: results[hitIdx].frameId })
        } else {
          let errors = results.map(r => r.result?.error).filter(Boolean)
          safeRespond({ success: false, error: errors.join(", ") || "Fonction introuvable dans aucune frame" })
        }
      }).catch(err => {
        clearTimeout(timeoutId)
        safeRespond({ success: false, error: err.message })
      })
    }
 
    if (request.frameId !== undefined && request.frameId !== null) {
      chrome.scripting.executeScript({
        target: { tabId, frameIds: [request.frameId] },
        world: "MAIN",
        func,
        args: [request.functionName, request.args || []]
      }).then(results => {
        let hit = results.find(r => r.result && r.result.success)
        if (hit) {
          clearTimeout(timeoutId)
          safeRespond({ success: true, frameId: request.frameId })
        } else {
          runBroadcast()
        }
      }).catch(() => runBroadcast())
    } else {
      runBroadcast()
    }
    return true
}

  if (request.type === "HELPBOT_CLICK_ELEMENT") {
    if (!sender.tab || !sender.tab.id) {
      sendResponse({ success: false, error: "No tab context" })
      return true
    }
    let tabId = sender.tab.id
    let responded = false
    let safeRespond = (payload) => {
      if (responded) return
      responded = true
      sendResponse(payload)
    }

    let timeoutId = setTimeout(() => {
      safeRespond({ success: false, error: "Timeout — clic trop long dans la page (8s)" })
    }, 8000)

    let clickFunc = async (elementId, selector) => {
      try {
        let el = elementId ? document.getElementById(elementId) : null
        if (!el && selector) el = document.querySelector(selector)
        if (!el) return { success: false, error: "Elément introuvable" }
        try {
          if (window.parent && window.parent !== window && typeof window.parent.dhxWins === "undefined") {
            let noop = () => {}
            window.parent.dhxWins = {
              window: () => ({ allowResize: noop, setDimension: noop, centerOnScreen: noop })
            }
          }
        } catch(e) {}
        try {
          if (window.parent && window.parent !== window && typeof window.parent.Refresh !== "function") {
            window.parent.Refresh = function() {}
          }
        } catch(e) {}
        try {
          if (typeof window.boutons_OK === "undefined") {
            window.boutons_OK = { boutons: [{ text: "OK", icone: "", largeur: "80px", fonction: "fermer_alerte" }] }
          }
        } catch(e) {}

        try {
          if (typeof window.replaceWordChars !== "function") {
            window.replaceWordChars = function(s) {
              return String(s == null ? "" : s)
                .replace(/[\u2018\u2019\u201B]/g, "'")
                .replace(/[\u201C\u201D]/g, '"')
                .replace(/[\u2013\u2014\u2015]/g, "-")
                .replace(/\u2026/g, "...")
            }
          }
        } catch(e) {}
        try {
          if (window.liste_destinataire === undefined || window.liste_destinataire === null) window.liste_destinataire = ""
          if (window.liste_mailing === undefined || window.liste_mailing === null) window.liste_mailing = ""
          if (window.liste_derogation === undefined || window.liste_derogation === null) window.liste_derogation = ""
          if (window.IdElement === undefined || window.IdElement === null) window.IdElement = ""
          if (window.idindicateur === undefined || window.idindicateur === null) window.idindicateur = ""
          if (window.liste_mailing && !window.liste_destinataire) {
            window.liste_destinataire = window.liste_mailing
          }
        } catch(e) {}

        try {
          const dumpFn = (name) => {
            let fn = window[name]
            if (typeof fn === "function") console.log("[SAVE] " + name + " source: " + fn.toString())
            else console.log("[SAVE] " + name + " not a function:", fn)
          }
          dumpFn("valider")
          dumpFn("ajax_envoi")
          console.log("[SAVE] window.liste_mailing = [", window.liste_mailing, "]")
          console.log("[SAVE] window.liste_destinataire = [", window.liste_destinataire, "]")
          console.log("[SAVE] frame location:", location.href)
          try {
            console.log("[SAVE] parent.liste_mailing = [", window.parent.liste_mailing, "]")
            console.log("[SAVE] parent.liste_destinataire = [", window.parent.liste_destinataire, "]")
          } catch(e) {}
        } catch(e) { console.log("[SAVE] diagnostic error:", e.message) }

        let savedUrl = null
        let capturedMethod = null
        let capturedBody = null
        let capturedStatus = null
        let capturedResponse = null
        let intercepted = false
        let origOpen = null
        let origSend = null
        try {
          origOpen = XMLHttpRequest.prototype.open
          origSend = XMLHttpRequest.prototype.send
          XMLHttpRequest.prototype.open = function(method, url) {
            this.__hbUrl = url
            this.__hbMethod = method
            if (savedUrl === null && typeof url === "string" && /(insert|update_cause|enregistre|update)\.php/i.test(url)) {
              savedUrl = url
              capturedMethod = method
            }
            return origOpen.apply(this, arguments)
          }
          XMLHttpRequest.prototype.send = function(body) {
            let url = this.__hbUrl || ""
            if (savedUrl !== null && url === savedUrl) {
              if (body !== undefined && body !== null) {
                let raw = String(body)
                if (this.__hbMethod === "POST" && /\/?insert\.php/i.test(url) && !/(^|&)num=/i.test(raw)) {
                  raw = raw + (raw ? "&" : "") + "num=0"
                }
                capturedBody = raw.slice(0, 4000)
                if (typeof body === "string") body = raw
              }
              try {
                this.addEventListener("load", () => {
                  if (capturedStatus === null) capturedStatus = this.status
                  if (capturedResponse === null) {
                    let t = ""
                    try { t = this.responseText || "" } catch(e) {}
                    capturedResponse = String(t).slice(0, 3000)
                  }
                })
              } catch(e) {}
            }
            return origSend.apply(this, body === undefined ? arguments : [body])
          }
          intercepted = true
        } catch(e) { intercepted = false }

        let pageError = null
        let errHandler = (ev) => {
          if (!pageError) {
            pageError = (ev && ev.message) || "erreur de validation dans la page"
            try { ev.preventDefault && ev.preventDefault() } catch(e) {}
          }
        }
        window.addEventListener("error", errHandler, true)
        let clickThrew = null
        try { el.click() } catch (e) { clickThrew = e }
        window.removeEventListener("error", errHandler, true)
        if (intercepted) {
          try { XMLHttpRequest.prototype.open = origOpen } catch(e) {}
          try { XMLHttpRequest.prototype.send = origSend } catch(e) {}
        }

        if (clickThrew) return { success: false, error: clickThrew.message || String(clickThrew), handlerError: true }
        if (pageError) return { success: false, error: pageError, handlerError: true }
        if (savedUrl) {
          let status = null, respText = null
          for (let i = 0; i < 8; i++) {
            await new Promise(r => setTimeout(r, 150))
            if (capturedStatus !== null) break
          }
          status = capturedStatus
          respText = capturedResponse
          let accepted = status === 200 || status === 0 || status === null
          if (accepted && respText && /erreur|error|échec|echec|refus|notice|warning|undefined|mysql_|fatal|stack trace|exceptio/i.test(respText) && !/aucune erreur/i.test(respText)) {
            return { success: false, savedUrl, savedFired: true, httpStatus: status, responseBody: respText, error: "insert.php a répondu avec une erreur : « " + respText.slice(0, 200) + " »", handlerError: true }
          }
          return { success: true, savedUrl, savedFired: true, httpStatus: status, requestBody: capturedBody, responseBody: respText }
        }
        let alertMsg = null
        try {
          let t = document.getElementById("tableau")
          if (t) alertMsg = (t.innerText || t.textContent || "").trim().slice(0, 200)
        } catch(e) {}
        let alertShown = false
        try {
          alertShown = !!window.dhxWinsalerte || window.aideAlerte === 1
        } catch(e) {}
        if (alertShown) {
          try { window.dhxWinsalerte && window.dhxWinsalerte.window && window.dhxWinsalerte.window("walerte").close() } catch(e) {}
          return { success: false, alertShown: true, error: (alertMsg ? "le portail affiche : « " + alertMsg + " »" : "champ(s) requis manquant(s) côté portail") }
        }
        return { success: false, uncertain: true, error: "Valider s'est exécuté sans erreur mais aucune sauvegarde (insert.php) ni avertissement n'a été vu — vérification manuelle requise" }
      } catch (e) {
        return { success: false, error: (e && e.message) || String(e), handlerError: true }
      }
    }

    let run = async () => {
      let frames
      try {
        frames = await chrome.webNavigation.getAllFrames({ tabId })
      } catch(e) {
        let results = await chrome.scripting.executeScript({
          target: { tabId, allFrames: true },
          world: "MAIN",
          func: clickFunc,
          args: [request.elementId || "", request.selector || ""]
        }).catch(err => null)
        clearTimeout(timeoutId)
        let hit = results && results.find(r => r.result && r.result.success)
        if (hit) {
          safeRespond({ success: true, frameId: hit.frameId, ...hit.result })
        } else {
          let err = results && results.find(r => r.result && r.result.error)
          safeRespond({ success: false, error: err ? err.result.error : "Élément introuvable" })
        }
        return
      }

      let ordered = []
      if (request.frameId !== undefined && request.frameId !== null) {
        let exact = frames.find(f => f.frameId === request.frameId)
        if (exact) ordered = [exact]
      }
      if (ordered.length === 0 && request.frameUrl) {
        let baseUrl = request.frameUrl.split('?')[0].split('#')[0]
        ordered = frames.filter(f => f.url && f.url.split('?')[0].split('#')[0] === baseUrl)
      }
      if (ordered.length === 0) {
        ordered = frames.filter(f => f.parentFrameId !== -1)
      }
      if (ordered.length === 0) ordered = frames

      let lastError = null
      for (let frame of ordered) {
        let results = await chrome.scripting.executeScript({
          target: { tabId, frameIds: [frame.frameId] },
          world: "MAIN",
          func: clickFunc,
          args: [request.elementId || "", request.selector || ""]
        }).catch(e => {
          lastError = e.message
          return null
        })
        if (!results) continue
        let hit = results.find(r => r.result && r.result.success)
        if (hit) {
          clearTimeout(timeoutId)
          safeRespond({ success: true, frameId: frame.frameId, ...hit.result })
          return
        }
        let err = results.find(r => r.result && r.result.error)
        if (err) lastError = err.result.error
        if (err && err.result.handlerError) {
          clearTimeout(timeoutId)
          safeRespond({ success: false, error: err.result.error, handlerError: true, frameId: frame.frameId })
          return
        }
      }
      clearTimeout(timeoutId)
      safeRespond({ success: false, error: lastError || "Élément introuvable" })
    }

    run().catch(err => {
      clearTimeout(timeoutId)
      safeRespond({ success: false, error: err.message })
    })
    return true
  }

  if (request.type === "HELPBOT_GRID_ACTION") {
    if (!sender.tab || !sender.tab.id) {
      sendResponse({ success: false, error: "No tab context" })
      return true
    }
    let tabId = sender.tab.id
    let responded = false
    let safeRespond = (payload) => {
      if (responded) return
      responded = true
      sendResponse(payload)
    }
 
    let timeoutId = setTimeout(() => {
      safeRespond({ success: false, error: "Timeout — grid operation took too long (15s)" })
    }, 15000)
 
    let addRowFunc = (varName, expectedColCount, rowData) => {
      try {
        let grid = window[varName]
        if (!grid || typeof grid.addRow !== "function") return { success: false, error: "Grid not found" }
        let cols = typeof grid.getColumnsNum === "function" ? grid.getColumnsNum() : (grid._cCount || 0)
        if (cols !== expectedColCount) return { success: false, error: "Col count mismatch: expected " + expectedColCount + ", got " + cols }
 
        let rowId = Date.now() + Math.floor(Math.random() * 1000)
        
        let actionColIdx = -1
        let actionHtml = `<a onclick="liste_action()" style="text-decoration:none">0&nbsp;&nbsp;&nbsp;&nbsp;<img src="../icone/15.png" title="Ajouter action" width="18px" height="17px" style="cursor:pointer;border:hidden"></a>`
        
        for (let i = 0; i < cols; i++) {
          let colType = typeof grid.getColType === "function" ? grid.getColType(i) : "ed"
          if (colType === "action" || (grid.hdrLabels && String(grid.hdrLabels[i]).toLowerCase().includes("action"))) {
            actionColIdx = i
          }
        }
        
        if (actionColIdx !== -1 && grid.getRowsNum() > 0) {
          try {
            let firstRowId = grid.getRowId(0)
            let html = grid.cells(firstRowId, actionColIdx).getValue()
            if (html && html.includes("<a")) {
              actionHtml = html
            }
          } catch(e) {}
        }

        let resolveComboValue = (gridObj, ci, val) => {
          if (val === null || val === undefined) return val
          let mv = String(val)
          let combo = typeof gridObj.getCombo === "function" ? gridObj.getCombo(ci) : null
          if (!combo) return val
          let opts = []
          try { opts = combo.getOption ? combo.getOption() : [] } catch(e) {}
          if (opts.length === 0 && combo.options && Array.isArray(combo.options)) opts = combo.options
          if (opts.length === 0) {
            try {
              for (let k = 0; k < (combo.getSize ? combo.getSize() : 0); k++) {
                let o = combo.getOptionByIndex ? combo.getOptionByIndex(k) : null
                if (o) opts.push(o)
              }
            } catch(e) {}
          }
          let hit = opts.find(o => String(o.value) === mv)
          if (hit) return hit.value
          hit = opts.find(o => o.text != null && String(o.text) === mv)
          if (hit) return hit.value
          let n = mv.toLowerCase()
          hit = opts.find(o => o.text && String(o.text).toLowerCase().includes(n))
          if (hit) return hit.value
          return val
        }

        let defaultValues = []
        for (let i = 0; i < cols; i++) {
          if (i === actionColIdx) {
            defaultValues.push(actionHtml)
          } else {
            let val = rowData && rowData[i] !== undefined ? rowData[i] : null
            if (val !== null && val !== undefined) {
              defaultValues.push(resolveComboValue(grid, i, val))
            } else {
              let colType = typeof grid.getColType === "function" ? grid.getColType(i) : "ed"
              defaultValues.push(colType === "ro" ? "0" : "")
            }
          }
        }
 
        grid.addRow(rowId, defaultValues, grid.getRowsNum())
 
        let dp = window.dp
        if (!dp) {
          for (let key in window) {
            try {
              if (window[key] && typeof window[key].setUpdated === "function" && typeof window[key].sendData === "function") {
                dp = window[key]
                break
              }
            } catch(e) {}
          }
        }
        if (dp) {
          dp.setUpdated(rowId, true, "inserted")
          if (typeof dp.sendData === "function") {
            dp.sendData(rowId)
          }
        }
 
        return { success: true, rowId }
      } catch (e) {
        return { success: false, error: e.message }
      }
    }
 
    let editCellValueFunc = (varName, expectedColCount, rowId, colIdx, value, comboCol) => {
      try {
        let grid = window[varName]
        if (!grid || typeof grid.cells !== "function") return { success: false, error: "Grid not found" }
        let cols = typeof grid.getColumnsNum === "function" ? grid.getColumnsNum() : (grid._cCount || 0)
        if (cols !== expectedColCount) return { success: false, error: "Col count mismatch" }
        
        let cell = grid.cells(rowId, colIdx)
        let colType = grid.getColumnType ? grid.getColumnType(colIdx) : null
        let isComboCol = comboCol === true || colType === "combo"
        let comboApplied = false

        if (isComboCol && grid.getCombo) {
          try {
            let combo = grid.getCombo(colIdx)
            let mv = String(value)
            if (combo) {
              let opts = [];
              try { opts = combo.getOption ? combo.getOption() : [] } catch(e) {}
              if (opts.length === 0) {
                try {
                  for (let i = 0; i < (combo.getSize ? combo.getSize() : 0); i++) {
                    let o = combo.getOptionByIndex ? combo.getOptionByIndex(i) : null
                    if (o) opts.push(o)
                  }
                } catch(e) {}
              }
              if (opts.length === 0 && combo.showList && combo.getOption) {
                try { combo.showList(); opts = combo.getOption() || []; combo.closeList && combo.closeList() } catch(e) {}
              }
              let idx = -1
              for (let i = 0; i < opts.length; i++) {
                let ov = String(opts[i].value != null ? opts[i].value : opts[i].text)
                let ot = String(opts[i].text != null ? opts[i].text : opts[i].value)
                if (ov === mv || ot === mv) { idx = i; break }
              }
              if (idx !== -1) {
                combo.selectOption(idx)
                comboApplied = true
              } else if (typeof combo.setComboValue === "function") {
                combo.setComboValue(mv)
                comboApplied = true
              } else if (typeof combo.setValue === "function") {
                combo.setValue(mv)
                comboApplied = true
              }
            }
          } catch(e) {}
        }

        try {
          let ci = rowId
          if (typeof grid.getRowIndex === "function") {
            let ri = grid.getRowIndex(rowId)
            if (ri !== -1) ci = ri
          }
          if (typeof grid.selectRow === "function") grid.selectRow(ci)
          let editor = typeof grid.editCell === "function" ? grid.editCell(ci, colIdx) : null
          if (editor) {
            if (typeof editor.setValue === "function" && !isComboCol) editor.setValue(value)
            if (typeof grid.editStop === "function") grid.editStop(true)
          } else if (!isComboCol) {
            cell.setValue(value)
          }
        } catch(e) {}
        
        if (!comboApplied) {
          try {
            let combo = grid.getCombo ? grid.getCombo(colIdx) : null
            if (combo && typeof combo.getDisplayValue === "function") {
              let display = combo.getDisplayValue(String(value))
              if (display && cell.setCValue) cell.setCValue(display)
            }
          } catch(e) {}
        }
        
        let dp = window.dp
        if (!dp) {
          for (let key in window) {
            try {
              if (window[key] && typeof window[key].setUpdated === "function") {
                dp = window[key]
                break
              }
            } catch(e) {}
          }
        }
        if (dp) {
          try { dp.setUpdated(rowId, true, "updated") } catch(e) {}
        }
        
        return { success: true, finalValue: value }
      } catch (e) {
        return { success: false, error: e.message }
      }
    }
 
    let deleteRowFunc = (varName, expectedColCount, rowId) => {
      try {
        let grid = window[varName]
        if (!grid || typeof grid.deleteRow !== "function") return { success: false, error: "Grid not found" }
        let cols = typeof grid.getColumnsNum === "function" ? grid.getColumnsNum() : (grid._cCount || 0)
        if (cols !== expectedColCount) return { success: false, error: "Col count mismatch" }
        if (grid.doesRowExist && !grid.doesRowExist(rowId)) return { success: false, notFound: true }
        grid.deleteRow(rowId)
        return { success: true }
      } catch (e) {
        return { success: false, error: e.message }
      }
    }
 
    let getRowCountFunc = (varName, expectedColCount) => {
      try {
        let grid = window[varName]
        if (!grid || typeof grid.getRowsNum !== "function") return { success: false, error: "Grid not found" }
        let cols = typeof grid.getColumnsNum === "function" ? grid.getColumnsNum() : (grid._cCount || 0)
        if (cols !== expectedColCount) return { success: false, error: "Col count mismatch" }
        return { success: true, count: grid.getRowsNum() }
      } catch (e) {
        return { success: false, error: e.message }
      }
    }
 
    let selectCellFunc = (varName, expectedColCount, rowId, colIdx) => {
      try {
        let grid = window[varName]
        if (!grid) return { success: false, error: "Grid not found" }
        let cols = typeof grid.getColumnsNum === "function" ? grid.getColumnsNum() : (grid._cCount || 0)
        if (cols !== expectedColCount) return { success: false, error: "Col count mismatch" }
        if (typeof grid.selectCell !== "function") return { success: false, error: "selectCell is not a function" }
        let rowIndex = typeof grid.getRowIndex === "function" ? grid.getRowIndex(rowId) : -1
        if (rowIndex === -1) {
          rowIndex = rowId
        }
        grid.selectCell(rowIndex, colIdx, false, false, true)
        return { success: true }
      } catch (e) {
        return { success: false, error: e.message }
      }
    }
 
    let selectRowAndCallFunctionFunc = (varName, expectedColCount, matchValues, functionName) => {
      try {
        let grid = window[varName]
        if (!grid) return { success: false, error: "Grid '" + varName + "' not found" }
        let cols = typeof grid.getColumnsNum === "function" ? grid.getColumnsNum() : (grid._cCount || 0)
        if (cols !== expectedColCount) return { success: false, error: "Col count mismatch" }
        
        let rowCount = grid.getRowsNum()
        let matchedRowId = null
        let matchedIdx = -1
        
        let normalizedMatches = (matchValues || []).map(v => String(v || "").trim().toLowerCase()).filter(v => v.length > 0)
        
        for (let i = 0; i < rowCount; i++) {
          let rId = grid.getRowId(i)
          let rowMatched = true
          
          for (let mVal of normalizedMatches) {
            let cellContainsValue = false
            for (let c = 0; c < cols; c++) {
              let cellVal = String(grid.cells(rId, c).getValue() || "").trim().toLowerCase()
              if (cellVal.includes(mVal)) {
                cellContainsValue = true
                break
              }
            }
            if (!cellContainsValue) {
              rowMatched = false
              break
            }
          }
          
          if (rowMatched) {
            matchedRowId = rId
            matchedIdx = i
            break
          }
        }
        
        if (matchedIdx === -1) {
          return { success: false, error: "Ligne correspondante introuvable dans la grille" }
        }
        
        grid.selectRow(matchedIdx)
        if (typeof window[functionName] !== "function") {
          return { success: false, error: functionName + " is not a function" }
        }
        window[functionName]()
        return { success: true, rowId: matchedRowId }
      } catch (e) {
        return { success: false, error: e.message }
      }
    }
 
    let diagnoseGridFunc = (varName, expectedColCount) => {
      try {
        let grid = window[varName]
        if (!grid) return { success: false, error: "Grid '" + varName + "' not found" }
        let cols = typeof grid.getColumnsNum === "function" ? grid.getColumnsNum() : (grid._cCount || 0)
        if (cols !== expectedColCount) return { success: false, error: "Col count mismatch" }
        let details = {
          cellType: grid.cellType,
          rowsNum: grid.getRowsNum(),
          colCount: cols,
          firstRowCells: []
        }
        if (grid.getRowsNum() > 0) {
          let rowId = grid.getRowId(0)
          details.firstRowId = rowId
          for (let i = 0; i < details.colCount; i++) {
            let cell = grid.cells(rowId, i)
            details.firstRowCells.push({
              index: i,
              value: cell.getValue(),
              className: cell.cell ? cell.cell.className : null,
              innerHTML: cell.cell ? cell.cell.innerHTML : null
            })
          }
        }
        return { success: true, details }
      } catch (e) {
        return { success: false, error: e.message }
      }
    }
 
    let getScriptsFunc = () => {
      try {
        let scripts = []
        document.querySelectorAll("script").forEach((s, idx) => {
          let code = s.textContent || s.innerHTML
          let src = s.getAttribute("src")
          if (code && (code.includes("mygrid") || code.includes("ajouter") || code.includes("addRow") || code.includes("update_cause"))) {
            scripts.push({ idx, src, code: code.substring(0, 3000) })
          }
        })
        return { success: true, scripts }
      } catch (e) {
        return { success: false, error: e.message }
      }
    }
 
    let func = request.action === "addRow" ? addRowFunc
             : request.action === "deleteRow" ? deleteRowFunc
             : request.action === "getRowCount" ? getRowCountFunc
             : request.action === "selectCell" ? selectCellFunc
             : request.action === "selectRowAndCallFunction" ? selectRowAndCallFunctionFunc
             : request.action === "diagnoseGrid" ? diagnoseGridFunc
             : request.action === "getScripts" ? getScriptsFunc
             : request.action === "editCellValue" ? editCellValueFunc
             : null
    if (!func) {
      clearTimeout(timeoutId)
      safeRespond({ success: false, error: "Unknown grid action" })
      return true
    }
    let args = request.action === "addRow"
      ? [request.varName, request.colCount, request.rowData]
      : request.action === "deleteRow"
      ? [request.varName, request.colCount, request.rowId]
      : request.action === "selectCell"
      ? [request.varName, request.colCount, request.rowId, request.colIdx]
      : request.action === "selectRowAndCallFunction"
      ? [request.varName, request.colCount, request.matchValues, request.functionName]
      : request.action === "editCellValue"
      ? [request.varName, request.colCount, request.rowId, request.colIdx, request.value, request.comboCol]
      : [request.varName, request.colCount]
 
    let tryFrame = (frameId) => {
      return chrome.scripting.executeScript({
        target: { tabId, frameIds: [frameId] },
        world: "MAIN",
        func, args
      }).then(results => {
        let hit = results && results.find(r => r.result && r.result.success)
        return hit ? { ...hit.result, frameId } : null
      }).catch(() => null)
    }
 
    let run = async () => {
      if (request.frameId !== undefined && request.frameId !== null) {
        let hit = await tryFrame(request.frameId)
        if (hit) {
          clearTimeout(timeoutId)
          safeRespond({ success: true, rowId: hit.rowId, count: hit.count, frameId: hit.frameId })
          return
        }
      }
 
      let frames
      try {
        frames = await chrome.webNavigation.getAllFrames({ tabId })
      } catch(e) {
        try {
          let results = await chrome.scripting.executeScript({
            target: { tabId, allFrames: true },
            world: "MAIN",
            func, args
          })
          clearTimeout(timeoutId)
          let hit = results && results.find(r => r.result && r.result.success)
          if (hit) {
            safeRespond({ success: true, rowId: hit.result.rowId, count: hit.result.count, frameId: hit.frameId })
          } else {
            safeRespond({ success: false, error: "Grid '" + request.varName + "' not found (fallback)" })
          }
        } catch(e2) {
          clearTimeout(timeoutId)
          safeRespond({ success: false, error: e2.message })
        }
        return
      }
 
      let ordered = []
      if (request.frameUrl) {
        let baseUrl = request.frameUrl.split('?')[0].split('#')[0]
        let urlMatching = frames.filter(f => f.url && f.url.split('?')[0].split('#')[0] === baseUrl)
        if (urlMatching.length > 0) {
          ordered = urlMatching
        }
      }
      if (ordered.length === 0) {
        ordered = [
          ...frames.filter(f => f.parentFrameId !== -1),
          ...frames.filter(f => f.parentFrameId === -1)
        ]
      }
      for (let frame of ordered) {
        let hit = await tryFrame(frame.frameId)
        if (hit) {
          clearTimeout(timeoutId)
          safeRespond({ success: true, rowId: hit.rowId, count: hit.count, frameId: frame.frameId })
          return
        }
      }
      clearTimeout(timeoutId)
      safeRespond({ success: false, error: "Grid '" + request.varName + "' not found in any frame" })
    }
 
run().catch(err => {
      clearTimeout(timeoutId)
      safeRespond({ success: false, error: err.message })
    })
    return true
  }

  if (request.type === "HELPBOT_COMBO_ACTION") {
    if (!sender.tab || !sender.tab.id) {
      sendResponse({ success: false, error: "No tab context" })
      return true
    }
    let tabId = sender.tab.id
    let responded = false
    let safeRespond = (payload) => {
      if (responded) return
      responded = true
      sendResponse(payload)
    }

    let timeoutId = setTimeout(() => {
      safeRespond({ success: false, error: "Timeout — opération combo trop longue (8s)" })
    }, 8000)

    let selectComboFunc = async (id, value, displayText, hiddenValue, newValIdentifier) => {
      try {
        try {
          if (window.parent && window.parent !== window && typeof window.parent.dhxWins === "undefined") {
            let noop = () => {}
            window.parent.dhxWins = {
              window: () => ({ allowResize: noop, setDimension: noop, centerOnScreen: noop })
            }
          }
        } catch(e) {}
        try {
          if (typeof window.boutons_OK === "undefined") {
            window.boutons_OK = { boutons: [{ text: "OK", icone: "", largeur: "80px", fonction: "fermer_alerte" }] }
          }
        } catch(e) {}
        try {
          if (typeof window.replaceWordChars !== "function") {
            window.replaceWordChars = function(s) {
              return String(s == null ? "" : s)
                .replace(/[\u2018\u2019\u201B]/g, "'")
                .replace(/[\u201C\u201D]/g, '"')
                .replace(/[\u2013\u2014\u2015]/g, "-")
                .replace(/\u2026/g, "...")
            }
          }
        } catch(e) {}

        let stateOf = (c) => {
          let v = "", t = ""
          try { v = String(c.getSelectedValue() == null ? "" : c.getSelectedValue()) } catch(e2) {}
          try { if (typeof c.getSelectedText === "function") t = String(c.getSelectedText() == null ? "" : c.getSelectedText()) } catch(e2) {}
          return { value: v, text: t }
        }

        let comboRefName = (o) => {
          let names = []
          try { if (o.name !== undefined) names.push(o.name) } catch(e) {}
          try { if (o._name !== undefined) names.push(o._name) } catch(e) {}
          try { if (o.id !== undefined) names.push(o.id) } catch(e) {}
          let scanEl = (el) => {
            if (!el) return
            try { if (el.name) names.push(String(el.name)) } catch(e) {}
            try { if (el.id) names.push(String(el.id)) } catch(e) {}
          }
          try { scanEl(o.input) } catch(e) {}
          try { scanEl(o._input) } catch(e) {}
          try { scanEl(o.self) } catch(e) {}
          try { scanEl(o.txt) } catch(e) {}
          try { scanEl(o.a) } catch(e) {}
          try { scanEl(o._comboBox) } catch(e) {}
          try { scanEl(o.ref) } catch(e) {}
          try {
            for (let k2 in o) {
              try {
                let v = o[k2]
                if (v && v.tagName && (v.tagName === "INPUT" || v.tagName === "SELECT")) scanEl(v)
              } catch(e) {}
            }
          } catch(e) {}
          return [...new Set(names.filter(n => typeof n === "string" && n !== ""))]
        }
        let isComboLike = (o) => {
          if (!o || typeof o !== "object") return false
          let n = ["selectOption", "getSelectedValue", "setComboValue", "setComboText", "setText"]
            .filter(m => typeof o[m] === "function").length
          return n >= 2
        }
        let comboMatches = (o, id) => {
          let names = comboRefName(o)
          let idl = String(id).toLowerCase()
          if (names.some(n => String(n).toLowerCase() === idl)) return true
          let key = idl.replace(/^combo_/, "")
          if (names.some(n => {
            let nl = String(n).toLowerCase().replace(/^combo_/, "")
            return nl && nl.includes(key)
          })) return true
          try {
            let hidden = document.querySelector("input[type='hidden'][name='" + String(id).replace(/[^a-zA-Z0-9_]/g, "") + "']")
            if (hidden) {
              let box = hidden.closest ? hidden.closest(".dhx_combo_box") : null
              if (box) {
                for (let k3 in o) {
                  try {
                    let el = o[k3]
                    if (el && el.nodeType === 1) {
                      if (el === box || (box.contains && box.contains(el)) || (el.contains && el.contains(box))) return true
                    }
                  } catch(e) {}
                }
              }
            }
          } catch(e) {}
          return false
        }
        let combo = null
        for (let k in window) {
          try {
            let o = window[k]
            if (isComboLike(o)) {
              let keyMatches = String(k).toLowerCase().includes(String(id).toLowerCase())
              if (keyMatches || comboMatches(o, id)) { combo = o; break }
            }
          } catch(e) {}
        }
        if (!combo) {
          let idParts = String(id).toLowerCase().replace(/^combo_/, "")
          for (let k in window) {
            try {
              let o = window[k]
              if (isComboLike(o)) {
                let oName = (comboRefName(o).join(" ") || String(o.name || o._name || o.id || "")).toLowerCase()
                if (oName && (oName.includes(idParts) || idParts.includes(oName.replace(/^combo_/, "")))) {
                  combo = o
                  break
                }
              }
            } catch(e) {}
          }
        }
        if (!combo) {
          let cands = []
          for (let k in window) {
            try {
              let o = window[k]
              if (isComboLike(o)) {
                let methods = ["selectOption", "getSelectedValue", "setComboValue", "setComboText", "setText"]
                  .filter(m => typeof o[m] === "function")
                cands.push(k + "([" + methods.join(",") + "])")
              }
            } catch(e) {}
          }
        }

        let resolved = {
          id,
          value: String(value == null ? "" : value),
          displayText: String(displayText == null ? (value == null ? "" : value) : displayText),
          usedCombo: false,
          changed: false
        }

        if (combo) {
          let resolveFromText = (combo, box, id, targetText) => {
            if (!targetText) return ""
            let T = String(targetText).trim().toLowerCase()
            let norm = (s) => String(s || "").replace(/\r|\n/g, " ").replace(/\s+/g, " ").trim().toLowerCase()
            let match = (txt) => { let t = norm(txt); return t !== "" && (t === T || t.includes(T) || T.includes(t)) }
            try {
              let sel = box ? box.querySelector("select") : null
              if (!sel) {
                let hidden = document.querySelector("input[type='hidden'][name='" + String(id).replace(/[^a-zA-Z0-9_]/g, "") + "']")
                if (hidden && hidden.closest) {
                  let b = hidden.closest(".dhx_combo_box")
                  if (b) sel = b.querySelector("select")
                }
              }
              if (sel) {
                for (let i = 0; i < sel.options.length; i++) {
                  let o = sel.options[i]
                  if (match(o.text)) return String(o.value)
                }
              }
            } catch(e) {}
            try {
              if (combo && typeof combo.getOptionsCount === "function" && typeof combo.getOption === "function") {
                let n = combo.getOptionsCount()
                for (let i = 0; i < n; i++) {
                  let o = combo.getOption(i) || {}
                  let t = o.text !== undefined ? o.text : o.label !== undefined ? o.label : ""
                  if (match(t)) return String(o.value !== undefined ? o.value : o.id != null ? o.id : "")
                }
              }
            } catch(e) {}
            try {
              if (combo && combo._values && combo._options && typeof combo._options === "object") {
                for (let i = 0; i < combo._values.length; i++) {
                  let v = String(combo._values[i])
                  if (match(combo._options[v])) return v
                }
              }
              if (combo && Array.isArray(combo.options)) {
                for (let o of combo.options) {
                  let ov = String(o.value != null ? o.value : o.id != null ? o.id : "")
                  let ot = o.text != null ? o.text : o.label != null ? o.label : ov
                  if (match(ot)) return ov
                }
              }
              if (combo && typeof combo.getOptionByLabel === "function") {
                let byLabel = combo.getOptionByLabel(targetText)
                if (byLabel) {
                  let ov = byLabel.id != null ? byLabel.id : byLabel.value != null ? byLabel.value : ""
                  if (ov !== "") return String(ov)
                }
              }
              if (combo && combo.optionsArr && combo.optionsArr.length) {
                for (let o of combo.optionsArr) {
                  let ov = String(o.id != null ? o.id : o.value != null ? o.value : "")
                  let ot = o.text != null ? o.text : o.label != null ? o.label : ov
                  if (match(ot)) return ov
                }
              }
            } catch(e) {}
            try {
              for (let s of document.querySelectorAll("select")) {
                if (!s.options) continue
                for (let i = 0; i < s.options.length; i++) {
                  let o = s.options[i]
                  if (match(o.text)) return String(o.value)
                }
              }
            } catch(e) {}
            return ""
          }

          let targetVal = resolved.value
          let targetText = resolved.displayText
          let opened = false
          if (targetVal !== "" && targetText !== "" && targetVal === targetText) {
            let v2 = resolveFromText(combo, null, id, targetText)
            if (v2 !== "") { targetVal = v2; resolved.value = v2 }
          }
          let wasChanged = false
          try {
            let before = stateOf(combo)
            if (before.value !== "" && (before.value === targetVal ||
                (targetText && before.value === targetText) ||
                (before.text && targetText && before.text === targetText))) {
            } else if (typeof combo.setComboValue === "function") {
              combo.setComboValue(targetVal)
              wasChanged = true
            }
          } catch(e) {}

          let a = stateOf(combo)
          let judge = (before, x) => {
            if (x.value === targetVal) return true
            if (x.value !== "" && (x.value === targetText || (targetText && (targetText.includes(x.value) || x.value.includes(targetText))))) return true
            if (x.text && targetText && x.text === targetText) return true
            if (x.value !== "" && before.value !== x.value) return true
            return false
          }
          let judged = judge(a, a)
          if (!judged) {
            let beforeFallback = a.value
            try {
              if (typeof combo.selectOption === "function" && typeof combo.getOptionsCount === "function" && typeof combo.getOption === "function") {
                let n = combo.getOptionsCount()
                for (let i = 0; i < n; i++) {
                  let opt = combo.getOption(i) || {}
                  let v = opt.value !== undefined ? String(opt.value) : String(opt.id || "")
                  let t = opt.text !== undefined ? String(opt.text) : String(opt.value || opt.id || "")
                  if (v === targetVal || (t && (t === targetText || (targetText && (t.includes(targetText) || targetText.includes(t)))))) {
                    combo.selectOption(i, false)
                    wasChanged = true
                    break
                  }
                }
              }
            } catch(e) {}
            a = stateOf(combo)
            judged = judge(a, a) || (a.value !== "" && a.value !== beforeFallback)
          }
          if (!judged) {
            let beforeFallback2 = a.value
            try {
              if (typeof combo.openSelect === "function") { combo.openSelect(); opened = true }
              else if (typeof combo.showList === "function") { combo.showList(); opened = true }
              else if (typeof combo.openList === "function") { combo.openList(""); opened = true }
              else {
                let hid = document.querySelector(`input[type='hidden'][name='${String(id).replace(/[^a-zA-Z0-9_]/g, "")}']`)
                let box = hid && hid.closest ? hid.closest(".dhx_combo_box") : null
                let arrow = box ? box.querySelector(".dhx_combo_img, .dhx_combo_select_img, .dhx_combo_img_button") : null
                if (arrow) { try { arrow.click() } catch(e2){}; opened = true }
              }
            } catch(e) {}
            let curLen = () => { try { return (combo.optionsArr && combo.optionsArr.length) || 0 } catch(e) { return 0 } }
            let prevLen = curLen()
            let waitDeadline = Date.now() + 3500
            while (Date.now() < waitDeadline) {
              let n = curLen()
              if (n === 0) { await new Promise(r => setTimeout(r, 250)); continue }
              if (n !== prevLen) { prevLen = n; await new Promise(r => setTimeout(r, 200)); continue }
              break
            }
            let opts = []
            try {
              if (combo.optionsArr && combo.optionsArr.length) {
                for (let oo of combo.optionsArr) {
                  let v = oo.id != null ? oo.id : oo.value != null ? oo.value : ""
                  let t = oo.text != null ? oo.text : oo.label != null ? oo.label : v
                  if (v !== "" || t !== "") opts.push({ value: String(v), text: String(t) })
                }
              }
            } catch(e) {}
            try {
              if (typeof combo.getOptionsCount === "function" && typeof combo.getOption === "function") {
                let n = combo.getOptionsCount()
                for (let i = 0; i < n; i++) {
                  try {
                    let oo = combo.getOption(i) || {}
                    let v = oo.id != null ? oo.id : oo.value != null ? oo.value : ""
                    let t = oo.text != null ? oo.text : oo.label != null ? oo.label : v
                    if (v !== "" || t !== "") opts.push({ value: String(v), text: String(t) })
                  } catch(e2) {}
                }
              }
            } catch(e) {}
            let resolvedTarget = targetVal
            try {
              if (typeof combo.getOptionByLabel === "function" && targetText) {
                let byLabel = combo.getOptionByLabel(targetText)
                if (byLabel) {
                  let ov = byLabel.id != null ? byLabel.id : byLabel.value != null ? byLabel.value : ""
                  if (ov !== "") resolvedTarget = String(ov)
                }
              }
            } catch(e) {}
            if (!resolvedTarget || resolvedTarget === targetText) {
              let T = String(targetText || "").trim().toLowerCase()
              let ex = opts.find(o => o.value === targetVal || o.value === targetText)
                  || opts.find(o => { let t = o.text.trim().toLowerCase(); return t !== "" && (t === T || t.includes(T) || T.includes(t)) })
              if (ex) resolvedTarget = ex.value
            }
            try {
              if (resolvedTarget && resolvedTarget !== targetText) {
                let present = false
                try {
                  if (combo.optionsArr && combo.optionsArr.length) {
                    for (let oo of combo.optionsArr) {
                      let ov = String(oo.id != null ? oo.id : oo.value != null ? oo.value : "")
                      if (ov === resolvedTarget) { present = true; break }
                    }
                  }
                } catch(e) {}
                if (!present && typeof combo.addOption === "function") {
                  combo.addOption(resolvedTarget, targetText || resolvedTarget)
                }
              }
            } catch(e) {}
            try {
              if (resolvedTarget && typeof combo.setComboValue === "function") {
                combo.setComboValue(resolvedTarget)
                wasChanged = true
              }
            } catch(e) {}
            await new Promise(r => setTimeout(r, 450))
            try { if (typeof combo.closeAll === "function") combo.closeAll() } catch(e) {}
            try { if (typeof combo.closeSelect === "function") combo.closeSelect() } catch(e) {}
            if (resolvedTarget !== targetVal) targetVal = resolvedTarget
            a = stateOf(combo)
            judged = judge(a, a) || (a.value !== "" && a.value !== beforeFallback2)
          }

          if (judged) {
            resolved.usedCombo = true
            resolved.changed = wasChanged
            if (a.value !== "") resolved.value = a.value
          } else {
            let keysDump = []
            try {
              for (let k in combo) {
                let vv = combo[k]
                if (Array.isArray(vv)) keysDump.push(k + "[](" + vv.length + ")")
                else if (vv && typeof vv === "object") { try { keysDump.push(k + "{}" + (vv.length != null ? "(" + vv.length + ")" : "")) } catch(e2) { keysDump.push(k + "{}") } }
                else if (typeof vv === "function") keysDump.push(k + "()")
                else if (k.indexOf("_") === 0) keysDump.push(k + "=" + String(vv).slice(0, 40))
              }
              keysDump.sort()
            } catch(e2) {}
            try {
              let data = combo.optionsArr && combo.optionsArr.length
                ? JSON.stringify(combo.optionsArr.slice(0, 12).map(o => ({ id: o.id, text: o.text, value: o.value })))
                : "empty"
              keysDump.push("optionsArr.data=" + String(data).slice(0, 400))
            } catch(e2) {}
            try {
              if (typeof combo.getSelectedIndex === "function") keysDump.push("selIdx=" + combo.getSelectedIndex())
            } catch(e2) {}
            resolved.usedCombo = false
            resolved.changed = false
          }
        }

        try {
          let hiddenInput = document.querySelector(`input[type='hidden'][name='${id}']`)
          if (hiddenInput) hiddenInput.value = resolved.value
          if (newValIdentifier) {
            let nv = document.querySelector(`input[name='${newValIdentifier}']`)
            if (nv) nv.value = "true"
          }
          let visibleViaId = document.getElementById(id)
          if (visibleViaId && visibleViaId.tagName === "INPUT" && visibleViaId.type !== "hidden") {
            visibleViaId.value = resolved.displayText
          }
        } catch(e) {}

        await new Promise(r => setTimeout(r, 350))

        try {
          let visibles = document.querySelectorAll(`input[name='${id}'], #${id.replace(/[^a-zA-Z0-9_-]/g, "\\$&")}`)
          visibles.forEach(v => {
            if (v.type !== "hidden") {
              v.value = resolved.displayText
              v.dispatchEvent(new Event("input", { bubbles: true }))
              v.dispatchEvent(new Event("change", { bubbles: true }))
            }
          })
        } catch(e) {}

        if (!resolved.usedCombo) {
          return { success: false, error: "La sélection du combo '" + id + "' n'a pas été prise en compte par le portail (getSelectedValue() reste vide)", ...resolved }
        }
        return { success: true, ...resolved }
      } catch (e) {
        console.warn("[HELPBOT_COMBO_ACTION] selectComboFunc threw for id=" + id + ":", e && e.message ? e.message : e)
        return { success: false, error: e && e.message ? e.message : String(e) }
      }
    }

    let newValIdentifier = request.id + "_new_value"

    let run = async () => {
      let frames
      try {
        frames = await chrome.webNavigation.getAllFrames({ tabId })
      } catch(e) {
        let results = await chrome.scripting.executeScript({
          target: { tabId, allFrames: true },
          world: "MAIN",
          func: selectComboFunc,
          args: [request.id, request.value, request.displayText, null, newValIdentifier]
        })
        clearTimeout(timeoutId)
        let hit = results && results.find(r => r.result && r.result.success && r.result.usedCombo)
        if (hit) {
          safeRespond({ success: true, usedCombo: true, value: hit.result.value, displayText: hit.result.displayText, changed: !!hit.result.changed, frameId: hit.frameId })
        } else {
          safeRespond({ success: false, usedCombo: false, error: "Combo '" + request.id + "' not found (fallback)" })
        }
        return
      }

      let ordered = []
      if (request.frameUrl) {
        let baseUrl = request.frameUrl.split('?')[0].split('#')[0]
        ordered = frames.filter(f => f.url && f.url.split('?')[0].split('#')[0] === baseUrl)
      }
      if (ordered.length === 0) {
        ordered = [
          ...frames.filter(f => f.parentFrameId !== -1),
          ...frames.filter(f => f.parentFrameId === -1)
        ]
      }

      let lastError = null
      for (let frame of ordered) {
        let results = await chrome.scripting.executeScript({
          target: { tabId, frameIds: [frame.frameId] },
          world: "MAIN",
          func: selectComboFunc,
          args: [request.id, request.value, request.displayText, null, newValIdentifier]
        }).catch(e => {
          lastError = e.message
          return null
        })
        if (!results) continue
        let hit = results.find(r => r.result && r.result.success && r.result.usedCombo)
        if (hit) {
          clearTimeout(timeoutId)
          safeRespond({ success: true, usedCombo: true, value: hit.result.value, displayText: hit.result.displayText, changed: !!hit.result.changed, frameId: frame.frameId })
          return
        }
        let err = results.find(r => r.result && r.result.error)
        if (err) lastError = err.result.error
      }
      clearTimeout(timeoutId)
      safeRespond({ success: false, usedCombo: false, error: lastError || "Combo '" + request.id + "' introuvable dans aucune frame (object never resolved)" })
    }

    run().catch(err => {
      clearTimeout(timeoutId)
      safeRespond({ success: false, error: err.message })
    })
    return true
  }

  if (request.type === "HELPBOT_COMBO_GET_OPTIONS") {
    if (!sender.tab || !sender.tab.id) {
      sendResponse({ success: false, error: "No tab context" })
      return true
    }
    let tabId = sender.tab.id
    let responded = false
    let safeRespond = (payload) => {
      if (responded) return
      responded = true
      sendResponse(payload)
    }
    let timeoutId = setTimeout(() => {
      safeRespond({ success: false, error: "Timeout — options combo introuvables (6s)" })
    }, 6000)

    let findCombo = (id) => {
      let comboRefName = (o) => {
        let names = []
        try { if (o.name !== undefined) names.push(o.name) } catch(e3) {}
        try { if (o._name !== undefined) names.push(o._name) } catch(e3) {}
        try { if (o.id !== undefined) names.push(o.id) } catch(e3) {}
        let scanEl = (el) => {
          if (!el) return
          try { if (el.name) names.push(String(el.name)) } catch(e3) {}
          try { if (el.id) names.push(String(el.id)) } catch(e3) {}
        }
        try { scanEl(o.input) } catch(e3) {}
        try { scanEl(o._input) } catch(e3) {}
        try { scanEl(o.self) } catch(e3) {}
        try { scanEl(o.txt) } catch(e3) {}
        try { scanEl(o.a) } catch(e3) {}
        try { scanEl(o._comboBox) } catch(e3) {}
        try { scanEl(o.ref) } catch(e3) {}
        try {
          for (let k2 in o) {
            try {
              let v = o[k2]
              if (v && v.tagName && (v.tagName === "INPUT" || v.tagName === "SELECT")) scanEl(v)
            } catch(e3) {}
          }
        } catch(e3) {}
        return [...new Set(names.filter(n => typeof n === "string" && n !== ""))]
      }
      let isComboLike = (o) => {
        if (!o || typeof o !== "object") return false
        let n = ["selectOption", "getSelectedValue", "setComboValue", "setComboText", "setText"]
          .filter(m => typeof o[m] === "function").length
        return n >= 2
      }
      let comboMatches = (o, id) => {
        let names = comboRefName(o)
        let idl = String(id).toLowerCase()
        if (names.some(n => String(n).toLowerCase() === idl)) return true
        let key = idl.replace(/^combo_/, "")
        if (names.some(n => {
          let nl = String(n).toLowerCase().replace(/^combo_/, "")
          return nl && nl.includes(key)
        })) return true
        try {
          let hidden = document.querySelector("input[type='hidden'][name='" + String(id).replace(/[^a-zA-Z0-9_]/g, "") + "']")
          if (hidden) {
            let box = hidden.closest ? hidden.closest(".dhx_combo_box") : null
            if (box) {
              for (let k3 in o) {
                try {
                  let el = o[k3]
                  if (el && el.nodeType === 1) {
                    if (el === box || (box.contains && box.contains(el)) || (el.contains && el.contains(box))) return true
                  }
                } catch(e3) {}
              }
            }
          }
        } catch(e3) {}
        return false
      }
      let combo = null
      for (let k in window) {
        try {
          let o = window[k]
          if (isComboLike(o)) {
            if (String(k).toLowerCase().includes(String(id).toLowerCase()) || comboMatches(o, id)) { combo = o; break }
          }
        } catch(e3) {}
      }
      if (!combo) {
        let idParts = String(id).toLowerCase().replace(/^combo_/, "")
        for (let k in window) {
          try {
            let o = window[k]
            if (isComboLike(o)) {
              let oName = (comboRefName(o).join(" ") || String(o.name || o._name || o.id || "")).toLowerCase()
              if (oName && (oName.includes(idParts) || idParts.includes(oName.replace(/^combo_/, "")))) { combo = o; break }
            }
          } catch(e3) {}
        }
      }
      return combo
    }
    let normalize = (s) => String(s || "").replace(/\r|\n|\t/g, " ").replace(/\s+/g, " ").trim().toLowerCase()
    let collectOptions = (id, combo) => {
      let opts = [], seen = {}
      let push = (value, text) => {
        if (value === undefined && text === undefined) return
        let v = String(value != null ? value : text != null ? text : "")
        let t = String(text != null ? text : value != null ? value : "")
        let k = v + "|" + t
        if (!seen[k] && (v || t)) { seen[k] = true; opts.push({ value: v, text: t }) }
      }
      try {
        if (combo && typeof combo.getOptionsCount === "function" && typeof combo.getOption === "function") {
          let n = combo.getOptionsCount()
          for (let i = 0; i < n; i++) {
            try {
              let o = combo.getOption(i) || {}
              push(o.value !== undefined ? o.value : o.id, o.text !== undefined ? o.text : o.label)
            } catch(e2) {}
          }
        }
      } catch(e2) {}
      try {
        if (combo && combo._values && combo._options && typeof combo._options === "object") {
          for (let i = 0; i < combo._values.length; i++) {
            let v = combo._values[i]
            push(v, combo._options[v != null ? v : ""])
          }
        }
        if (combo && Array.isArray(combo.options)) {
          for (let o of combo.options) {
            push(o.value !== undefined ? o.value : o.id, o.text !== undefined ? o.text : o.label)
          }
        }
        if (combo && combo.optionsArr && combo.optionsArr.length) {
          for (let oo of combo.optionsArr) {
            push(oo.id != null ? oo.id : oo.value, oo.text != null ? oo.text : oo.label)
          }
        }
      } catch(e2) {}
      if (opts.length === 0) {
        try {
          if (combo && typeof combo.openList === "function") combo.openList("")
          else if (combo && typeof combo.showList === "function") combo.showList()
        } catch(e3) {}
        try {
          if (combo && typeof combo.getOptionsCount === "function" && typeof combo.getOption === "function") {
            let n = combo.getOptionsCount()
            for (let i = 0; i < n; i++) {
              try {
                let o = combo.getOption(i) || {}
                push(o.value !== undefined ? o.value : o.id, o.text !== undefined ? o.text : o.label)
              } catch(e4) {}
            }
          }
        } catch(e4) {}
        try { if (combo && typeof combo.closeList === "function") combo.closeList() } catch(e4) {}
      }
      try {
        let candidates = []
        let hidden = document.querySelector("input[type='hidden'][name='" + String(id).replace(/[^a-zA-Z0-9_]/g, "") + "']")
        if (hidden && hidden.closest) {
          let box = hidden.closest(".dhx_combo_box")
          if (box) for (let s of box.querySelectorAll("select")) candidates.push(s)
        }
        if (candidates.length === 0) {
          let idParts = String(id).toLowerCase().replace(/^combo_/, "")
          for (let s of document.querySelectorAll("select")) {
            let nm = String(s.name || s.id || "").toLowerCase().replace(/^combo_/, "")
            if (nm && (nm === idParts || nm.includes(idParts) || idParts.includes(nm))) { candidates.push(s); break }
          }
        }
        if (candidates.length === 0) {
          let sep = /[\s_\-:]/
          let base = normalize(id.replace(/^combo_/, "").replace(/_/g, " "))
          for (let s of document.querySelectorAll("select")) {
            if (normalize(s.name || s.id || "").split(sep)[0] === base.split(sep)[0]) { candidates.push(s); break }
          }
        }
        for (let sel of candidates) {
          for (let i = 0; i < sel.options.length; i++) {
            let o = sel.options[i]
            if (o.value !== "") push(o.value, o.text)
          }
        }
      } catch(e2) {}
      return opts
    }
    let func = (id) => {
      try {
        let combo = findCombo(id)
        if (!combo) return { success: false, id, error: "Combo '" + id + "' introuvable dans cette frame" }
        return { success: true, id, options: collectOptions(id, combo) }
      } catch (e) {
        return { success: false, id, error: e.message }
      }
    }

    let run = async () => {
      let frames
      try {
        frames = await chrome.webNavigation.getAllFrames({ tabId })
      } catch (e) {
        let results = await chrome.scripting.executeScript({
          target: { tabId, allFrames: true, world: "MAIN" },
          func, args: [request.id]
        }).catch(() => null)
        clearTimeout(timeoutId)
        let hit = results && results.find(r => r.result && r.result.success && Array.isArray(r.result.options))
        if (hit) safeRespond({ success: true, options: hit.result.options, id: request.id, frameId: hit.frameId })
        else safeRespond({ success: false, options: [], id: request.id })
        return
      }
      let ordered = []
      if (request.frameUrl) {
        let baseUrl = request.frameUrl.split('?')[0].split('#')[0]
        ordered = frames.filter(f => f.url && f.url.split('?')[0].split('#')[0] === baseUrl)
      }
      if (ordered.length === 0) ordered = frames.filter(f => f.parentFrameId !== -1)
      if (ordered.length === 0) ordered = frames
      for (let frame of ordered) {
        let results = await chrome.scripting.executeScript({
          target: { tabId, frameIds: [frame.frameId], world: "MAIN" },
          func, args: [request.id]
        }).catch(() => null)
        if (!results) continue
        let hit = results.find(r => r.result && r.result.success && Array.isArray(r.result.options))
        if (hit) {
          clearTimeout(timeoutId)
          safeRespond({ success: true, options: hit.result.options, id: request.id, frameId: frame.frameId })
          return
        }
      }
      clearTimeout(timeoutId)
      safeRespond({ success: false, options: [], id: request.id, error: "Combo '" + request.id + "' introuvable dans aucune frame" })
    }

    run().catch(err => {
      clearTimeout(timeoutId)
      safeRespond({ success: false, options: [], id: request.id, error: err.message })
    })
    return true
  }

  if (request.type === "HELPBOT_COMBO_SNAPSHOT") {
    if (!sender.tab || !sender.tab.id) {
      sendResponse({ success: false, error: "No tab context" })
      return true
    }
    let tabId = sender.tab.id
    let responded = false
    let safeRespond = (payload) => {
      if (responded) return
      responded = true
      sendResponse(payload)
    }
    let timeoutId = setTimeout(() => {
      safeRespond({ success: false, snapshots: {} })
    }, 6000)

    let findCombo = (id) => {
      let comboRefName = (o) => {
        let names = []
        try { if (o.name !== undefined) names.push(o.name) } catch(e3) {}
        try { if (o._name !== undefined) names.push(o._name) } catch(e3) {}
        try { if (o.id !== undefined) names.push(o.id) } catch(e3) {}
        let scanEl = (el) => {
          if (!el) return
          try { if (el.name) names.push(String(el.name)) } catch(e3) {}
          try { if (el.id) names.push(String(el.id)) } catch(e3) {}
        }
        try { scanEl(o.input) } catch(e3) {}
        try { scanEl(o._input) } catch(e3) {}
        try { scanEl(o.self) } catch(e3) {}
        try { scanEl(o.txt) } catch(e3) {}
        try { scanEl(o.a) } catch(e3) {}
        try { scanEl(o._comboBox) } catch(e3) {}
        try { scanEl(o.ref) } catch(e3) {}
        try {
          for (let k2 in o) {
            try {
              let v = o[k2]
              if (v && v.tagName && (v.tagName === "INPUT" || v.tagName === "SELECT")) scanEl(v)
            } catch(e3) {}
          }
        } catch(e3) {}
        return [...new Set(names.filter(n => typeof n === "string" && n !== ""))]
      }
      let isComboLike = (o) => {
        if (!o || typeof o !== "object") return false
        let n = ["selectOption", "getSelectedValue", "setComboValue", "setComboText", "setText"]
          .filter(m => typeof o[m] === "function").length
        return n >= 2
      }
      let comboMatches = (o, id) => {
        let names = comboRefName(o)
        let idl = String(id).toLowerCase()
        if (names.some(n => String(n).toLowerCase() === idl)) return true
        let key = idl.replace(/^combo_/, "")
        if (names.some(n => {
          let nl = String(n).toLowerCase().replace(/^combo_/, "")
          return nl && nl.includes(key)
        })) return true
        try {
          let hidden = document.querySelector("input[type='hidden'][name='" + String(id).replace(/[^a-zA-Z0-9_]/g, "") + "']")
          if (hidden) {
            let box = hidden.closest ? hidden.closest(".dhx_combo_box") : null
            if (box) {
              for (let k3 in o) {
                try {
                  let el = o[k3]
                  if (el && el.nodeType === 1) {
                    if (el === box || (box.contains && box.contains(el)) || (el.contains && el.contains(box))) return true
                  }
                } catch(e3) {}
              }
            }
          }
        } catch(e3) {}
        return false
      }
      let combo = null
      for (let k in window) {
        try {
          let o = window[k]
          if (isComboLike(o)) {
            if (String(k).toLowerCase().includes(String(id).toLowerCase()) || comboMatches(o, id)) { combo = o; break }
          }
        } catch(e3) {}
      }
      if (!combo) {
        let idParts = String(id).toLowerCase().replace(/^combo_/, "")
        for (let k in window) {
          try {
            let o = window[k]
            if (isComboLike(o)) {
              let oName = (comboRefName(o).join(" ") || String(o.name || o._name || o.id || "")).toLowerCase()
              if (oName && (oName.includes(idParts) || idParts.includes(oName.replace(/^combo_/, "")))) { combo = o; break }
            }
          } catch(e3) {}
        }
      }
      return combo
    }
    let func = (ids) => {
      let snapshots = {}
      let stateOf = (c) => {
        let v = "", t = ""
        try { v = String(c.getSelectedValue() == null ? "" : c.getSelectedValue()) } catch(e2) {}
        try { if (typeof c.getSelectedText === "function") t = String(c.getSelectedText() == null ? "" : c.getSelectedText()) } catch(e2) {}
        return { value: v, text: t }
      }
      try {
        for (let id of (ids || [])) {
          let combo = findCombo(id)
          if (!combo) {
            snapshots[id] = { found: false, value: "", text: "", emptySelection: true }
            continue
          }
          let st = stateOf(combo)
          snapshots[id] = { found: true, value: st.value, text: st.text, emptySelection: st.value === "" && st.text === "" }
        }
        return { success: true, snapshots }
      } catch (e) {
        return { success: false, error: e.message, snapshots }
      }
    }

    let run = async () => {
      let frames
      try {
        frames = await chrome.webNavigation.getAllFrames({ tabId })
      } catch (e) {
        let results = await chrome.scripting.executeScript({
          target: { tabId, allFrames: true, world: "MAIN" },
          func, args: [request.ids || []]
        }).catch(() => null)
        clearTimeout(timeoutId)
        let hit = results && results.find(r => r.result && r.result.success)
        if (hit) safeRespond({ success: true, snapshots: hit.result.snapshots })
        else safeRespond({ success: false, snapshots: {} })
        return
      }
      let ordered = []
      if (request.frameUrl) {
        let baseUrl = request.frameUrl.split('?')[0].split('#')[0]
        ordered = frames.filter(f => f.url && f.url.split('?')[0].split('#')[0] === baseUrl)
      }
      if (ordered.length === 0) ordered = frames.filter(f => f.parentFrameId !== -1)
      if (ordered.length === 0) ordered = frames
      for (let frame of ordered) {
        let results = await chrome.scripting.executeScript({
          target: { tabId, frameIds: [frame.frameId], world: "MAIN" },
          func, args: [request.ids || []]
        }).catch(() => null)
        if (!results) continue
        let hit = results.find(r => r.result && r.result.success && r.result.snapshots)
        if (hit) {
          clearTimeout(timeoutId)
          safeRespond({ success: true, snapshots: hit.result.snapshots, frameId: frame.frameId })
          return
        }
      }
      clearTimeout(timeoutId)
      safeRespond({ success: false, snapshots: {} })
    }

    run().catch(err => {
      clearTimeout(timeoutId)
      safeRespond({ success: false, snapshots: {} })
    })
    return true
  }

  if (request.type === "HELPBOT_DUALLIST_ACTION") {
    if (!sender.tab || !sender.tab.id) {
      sendResponse({ success: false, error: "No tab context" })
      return true
    }
    let tabId = sender.tab.id
    let responded = false
    let safeRespond = (payload) => {
      if (responded) return
      responded = true
      sendResponse(payload)
    }

    let timeoutId = setTimeout(() => {
      safeRespond({ success: false, error: "Timeout — aucune réponse de la page (8s)" })
    }, 8000)

    let func = async (action, name) => {
      try {
        function normalizeText(s) {
          return String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim()
        }

        let popupContainer = document.querySelector('.dhx_window, .dhx_modal, .dhx_popup')
        if (!popupContainer || popupContainer.offsetParent === null) {
          return { success: false, error: 'Popup not visible' }
        }

        let allSelects = [...popupContainer.querySelectorAll('select')].filter(s => s.options && s.options.length > 0)
        if (allSelects.length < 2) {
          return { success: false, error: 'Expected at least 2 select lists in popup, found ' + allSelects.length }
        }

        let leftList = allSelects[0]
        let rightList = allSelects[1]

        if (action === 'addName') {
          for (let opt of leftList.options) opt.selected = false

          let n = normalizeText(name)
          let matchedOpt = null
          for (let opt of leftList.options) {
            let t = normalizeText(opt.text || opt.textContent)
            if (t && (t === n || t.includes(n) || n.includes(t))) {
              matchedOpt = opt
              break
            }
          }

          if (!matchedOpt) {
            return { success: false, error: 'Name not found: ' + name }
          }

          matchedOpt.selected = true
          leftList.dispatchEvent(new Event('change', { bubbles: true }))

          let rightArrowBtn = null
          let allButtons = [...popupContainer.querySelectorAll('button, div, a, input')]
          for (let btn of allButtons) {
            let text = (btn.textContent || btn.value || btn.title || '').trim()
            if (text === '>') {
              rightArrowBtn = btn
              break
            }
          }

          if (rightArrowBtn) {
            try {
              rightArrowBtn.click()
              await new Promise(r => setTimeout(r, 300))
              let moved = [...rightList.options].some(o => ((o.text || o.textContent || '').trim()) === ((matchedOpt.text || matchedOpt.textContent || '').trim()))
              if (moved) return { success: true }
            } catch(e) {
            }
          }

          try {
            let moved = false
            let targetText = (matchedOpt.text || matchedOpt.textContent || '').trim()
            for (let i = 0; i < leftList.options.length; i++) {
              let o = leftList.options[i]
              if (((o.text || o.textContent || '').trim()) === targetText) {
                let newOpt = new Option(o.text, o.value)
                rightList.add(newOpt)
                leftList.remove(i)
                moved = true
                break
              }
            }
            try { rightList.dispatchEvent(new Event('change', { bubbles: true })) } catch(e) {}
            try { leftList.dispatchEvent(new Event('change', { bubbles: true })) } catch(e) {}
            if (moved) return { success: true, fallback: true }
          } catch(e) {
            return { success: false, error: 'Fallback move failed: ' + e.message }
          }

          return { success: false, error: 'Could not move option' }
        }

        if (action === 'changeFilter') {
          let filterEl = allSelects[0]
          filterEl.value = name
          try { filterEl.dispatchEvent(new Event('change', { bubbles: true })) } catch(e) {}
          return { success: true }
        }

        if (action === 'confirm') {
          let confirmBtn = null
          let allButtons = [...popupContainer.querySelectorAll('button, input[type="button"]')]
          for (let btn of allButtons) {
            let text = (btn.textContent || btn.value || '').toLowerCase().trim()
            if (text.includes('valider') || text.includes('ok') || text.includes('enregistrer')) {
              confirmBtn = btn
              break
            }
          }

          if (confirmBtn) {
            try {
              confirmBtn.click()
              return { success: true }
            } catch(e) {
              return { success: false, error: 'Failed to click Valider: ' + e.message }
            }
          }

          return { success: false, error: 'Valider button not found' }
        }

        if (action === 'getListSnapshot') {
          try {
            let leftSnap = [...leftList.options].map(o => ((o.value || o.text || '').trim() + ':' + (o.text || o.textContent || '').trim())).join('|')
            let rightSnap = [...rightList.options].map(o => ((o.value || o.text || '').trim() + ':' + (o.text || o.textContent || '').trim())).join('|')
            return { success: true, snapshot: leftSnap + '||' + rightSnap }
          } catch(e) {
            return { success: false, error: e.message }
          }
        }

        return { success: false, error: 'unknown action' }
      } catch (e) {
        return { success: false, error: e.message }
      }
    }

    let runBroadcast = () => {
      chrome.scripting.executeScript({
        target: { tabId, allFrames: true },
        world: "MAIN",
        func,
        args: [request.action, request.name]
      }).then(results => {
        clearTimeout(timeoutId)
        let hitIdx = results.findIndex(r => r.result?.success !== undefined)
        if (hitIdx !== -1) {
          safeRespond({ ...results[hitIdx].result, frameId: results[hitIdx].frameId })
        } else {
          safeRespond({ success: false, error: 'No frame responded' })
        }
      }).catch(e => {
        clearTimeout(timeoutId)
        safeRespond({ success: false, error: e.message })
      })
    }

    if (request.frameId !== undefined && request.frameId !== null) {
      chrome.scripting.executeScript({
        target: { tabId, frameIds: [request.frameId] },
        world: "MAIN",
        func,
        args: [request.action, request.name]
      }).then(results => {
        let hit = results.find(r => r.result?.success !== undefined)
        if (hit && hit.result.success) {
          clearTimeout(timeoutId)
          safeRespond({ ...hit.result, frameId: request.frameId })
        } else {
          runBroadcast()
        }
      }).catch(() => runBroadcast())
    } else {
      runBroadcast()
    }
    return true
  }
 
})
