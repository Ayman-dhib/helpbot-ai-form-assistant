function getFormFrame() {
  let frames = document.querySelectorAll("iframe")
  for (let frame of frames) {
    try {
      let src = frame.src
      if (!src || src === "javascript:false;" || src === "") continue
      let doc = frame.contentDocument || frame.contentWindow.document
      if (!doc) continue
      let inputs = doc.querySelectorAll("input:not([type='hidden']), select, textarea")
      if (inputs.length > 3) return frame
    } catch(e) { continue }
  }
  return null
}

async function fetchFormSource(url) {
  return new Promise((resolve, reject) => {
    fetch(url, { credentials: "include", headers: { "Accept": "text/html" } })
    .then(r => r.text()).then(html => resolve(html)).catch(err => reject(err.message))
  })
}

function cleanLabel(str) {
  return str
    .replace(/&eacute;/g,"é").replace(/&egrave;/g,"è").replace(/&ecirc;/g,"ê")
    .replace(/&agrave;/g,"à").replace(/&acirc;/g,"â").replace(/&ugrave;/g,"ù")
    .replace(/&ucirc;/g,"û").replace(/&icirc;/g,"î").replace(/&ocirc;/g,"ô")
    .replace(/&ccedil;/g,"ç").replace(/&amp;/g,"&").replace(/&lt;/g,"<")
    .replace(/&gt;/g,">").replace(/&nbsp;/g," ").replace(/&#039;/g,"'")
    .replace(/&quot;/g,'"').replace(/&#39;/g,"'").replace(/&#x00E9;/g,"é")
    .replace(/&#x00E8;/g,"è").replace(/&#x00EA;/g,"ê").replace(/&#x00E0;/g,"à")
    .replace(/&#x00E7;/g,"ç").replace(/&#x00F4;/g,"ô").replace(/&#x00FB;/g,"û")
    .replace(/&#x00EE;/g,"î").replace(/&#x00F9;/g,"ù").replace(/&deg;/g,"°")
    .replace(/\s*:\s*$/,"").replace(/\s*\(\*\)\s*$/,"").replace(/\s+/g," ").trim()
}

function findLabelForId(html, id) {
  let labelForRegex = new RegExp(`<label[^>]*\\sfor=["']${id}["'][^>]*>([^<]+)<\\/label>`,"i")
  let m = html.match(labelForRegex)
  if (m) return cleanLabel(m[1])

  let idPos = html.indexOf(`id="${id}"`)
  if (idPos === -1) idPos = html.indexOf(`id='${id}'`)
  if (idPos === -1) return null

  let tagStart = html.lastIndexOf("<", idPos)
  if (tagStart === -1) return null
  let before = html.substring(Math.max(0, tagStart - 150), tagStart)

  let spanMatches = [...before.matchAll(/<span[^>]*>([^<]{1,80})<\/span>[^<]*$/g)]
  if (spanMatches.length > 0) {
    let text = cleanLabel(spanMatches[spanMatches.length - 1][1])
    if (text.length > 1 && text.length < 80) return text
  }

  let tdMatches = [...before.matchAll(/<td[^>]*>([^<]{2,80})<\/td>[^<]*$/g)]
  if (tdMatches.length > 0) {
    let text = cleanLabel(tdMatches[tdMatches.length - 1][1])
    if (text.length > 1 && text.length < 80) return text
  }

  return null
}

function parseGridsFromHTML(html) {
  let grids = []
  let gridVarRegex = /(?:var\s+)?(\w+)\s*=\s*(?:new\s+dhtmlXGridObject\([^)]*\)|[\w.()["'\s]+\.attachGrid\(\))/g
  let match

  while ((match = gridVarRegex.exec(html)) !== null) {
    let varName = match[1]
    let headerRegex = new RegExp(`${varName}\\.setHeader\\(["']([^"']+)["']\\)`)
    let headerMatch = html.match(headerRegex)
    if (!headerMatch) continue
    let headers = headerMatch[1].split(",").map(h => cleanLabel(h.trim()))

    let colTypesRegex = new RegExp(`${varName}\\.setColTypes\\(["']([^"']+)["']\\)`)
    let colTypesMatch = html.match(colTypesRegex)
    let colTypes = colTypesMatch
      ? colTypesMatch[1].split(",").map(t => {
          t = t.trim().toLowerCase()
          if (t.startsWith("cor")) return "combo"
          if (t === "acheck") return "checkbox"
          if (t === "ed") return "date"
          if (t === "ro") return "action"
          return "text"
        })
      : headers.map(() => "text")

    let combos = {}
    let getComboRegex = new RegExp(`(\\w+)\\s*=\\s*${varName}\\.getCombo\\((\\d+)\\)`, "g")
    let gcMatch
    while ((gcMatch = getComboRegex.exec(html)) !== null) {
      let comboVar = gcMatch[1]
      let colIdx = parseInt(gcMatch[2])
      let opts = []
      let putRegex = new RegExp(`${comboVar}\\.put\\(["']([^"']+)["']\\s*,\\s*["']([^"']+)["']\\)`, "g")
      let putMatch
      while ((putMatch = putRegex.exec(html)) !== null) {
        opts.push({ value: putMatch[1], text: cleanLabel(putMatch[2]) })
      }
      if (opts.length > 0) combos[colIdx] = opts
    }

    grids.push({ varName, headers, colTypes, combos })
  }

  return grids
}

function parseDualListboxesFromHTML(html) {
  let dualLists = []

  let btnRegex = /<input([^>]*type=["']button["'][^>]*)>/gi
  let match
  while ((match = btnRegex.exec(html)) !== null) {
    let attrs = match[1]
    let idMatch = attrs.match(/\sid=["']([^"']+)["']/i)
    let onclickMatch = attrs.match(/\sonclick=["']([^"']+)["']/i)
    let valueMatch = attrs.match(/\svalue=["']([^"']*)["']/i)
    if (!idMatch || !onclickMatch) continue

    let id = idMatch[1]
    let onclick = onclickMatch[1]
    let label = valueMatch ? cleanLabel(valueMatch[1]) : id

    let dualListKeywords = ["destinataire","liste_utilisateur","listeutil","utilisateurs","liste_emp","charger_groupe","gauche_droite"]
    let isDualList = dualListKeywords.some(k => onclick.toLowerCase().includes(k))

    if (!isDualList) {
      let labelKeywords = ["destinataire","destinataires","utilisateurs"]
      isDualList = labelKeywords.some(k => label.toLowerCase().includes(k))
    }

    if (isDualList) {
      dualLists.push({ id, label, onclick })
    }
  }

  let divBtnRegex = /<(?:a|div|span)[^>]*onclick=["']([^"']+)["'][^>]*>([^<]{1,50})<\/(?:a|div|span)>/gi
  while ((match = divBtnRegex.exec(html)) !== null) {
    let onclick = match[1]
    let label = cleanLabel(match[2])
    let dualListKeywords = ["destinataire","liste_utilisateur","charger_groupe","gauche_droite"]
    if (dualListKeywords.some(k => onclick.toLowerCase().includes(k))) {
      let idMatch = match[0].match(/\sid=["']([^"']+)["']/i)
      let id = idMatch ? idMatch[1] : "duallist_" + dualLists.length
      dualLists.push({ id, label, onclick })
    }
  }

  return dualLists
}

function parseToolbarButtonsFromHTML(html) {
  let buttons = []
  let btnRegex = /<div\s+class=["']dhx_toolbar_btn\s+def["']\s+title=["']([^"']+)["']\s*>/gi
  let match
  let keywords = ["ajouter","attacher","détacher","modifier","supprimer","choisir","sélectionner","liste","créer"]

  while ((match = btnRegex.exec(html)) !== null) {
    let title = cleanLabel(match[1])
    if (!keywords.some(k => title.toLowerCase().includes(k))) continue

    let slug = "toolbarbtn_" + title.toLowerCase()
      .normalize("NFD").replace(/[\u0300-\u036f]/g,"")
      .replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "")

    if (!buttons.find(b => b.id === slug)) {
      buttons.push({ id: slug, label: title })
    }
  }
  return buttons
}

function parseFormFromHTML(html) {
  let schema = { fields: [], popups: [], grids: [], dualLists: [] }
  let seenIds = new Set()

  let selectRegex = /<select[^>]*\sid=["']([^"']+)["'][^>]*>([\s\S]*?)<\/select>/gi
  let match
  while ((match = selectRegex.exec(html)) !== null) {
    let id = match[1]
    if (seenIds.has(id)) continue
    seenIds.add(id)
    let inner = match[2]
    let options = []
    let optRegex = /<option[^>]*value=["']([^"']*)["'][^>]*>([^<]*)<\/option>/gi
    let optMatch
    while ((optMatch = optRegex.exec(inner)) !== null) {
      let value = optMatch[1].trim()
      let text = cleanLabel(optMatch[2].trim())
      if (value && text && text !== "---") options.push({ value, text })
    }
    let label = findLabelForId(html, id)
    schema.fields.push({ id, type: "select", label: label || id, options })
  }

  let inputRegex = /<input([^>]*)>/gi
  while ((match = inputRegex.exec(html)) !== null) {
    let attrs = match[1]
    let idMatch = attrs.match(/\sid=["']([^"']+)["']/i)
    if (!idMatch) continue
    let id = idMatch[1]
    if (seenIds.has(id)) continue
    let typeMatch = attrs.match(/\stype=["']([^"']+)["']/i)
    let type = typeMatch ? typeMatch[1].toLowerCase() : "text"
    if (["hidden","submit","reset"].includes(type)) continue
    let label = findLabelForId(html, id)

    if (type === "button") {
      let valueMatch = attrs.match(/\svalue=["']([^"']*)["']/i)
      let onclickMatch = attrs.match(/\sonclick=["']([^"']+)["']/i)
      let btnLabel = valueMatch ? valueMatch[1] : id
      let onclick = onclickMatch ? onclickMatch[1] : null
      let skipIds = ["enre","annu","ferm","boutonRealiser","boutonValider","boutonEvaluer"]
      let popupIds = ["actionP","PieceJ1","indicateur","boutonUsers"]

      if (popupIds.includes(id)) {
        schema.popups.push({ id, label: cleanLabel(btnLabel), onclick })
      } else if (!skipIds.includes(id)) {
        let dualListKeywords = ["destinataire","destinataires","liste_utilisateur","charger_groupe"]
        let isDualList = onclick && dualListKeywords.some(k => onclick.toLowerCase().includes(k))
        if (!isDualList) {
          let labelKeywords = ["destinataire","destinataires","utilisateurs"]
          isDualList = labelKeywords.some(k => cleanLabel(btnLabel).toLowerCase().includes(k))
        }

        if (isDualList) {
          schema.dualLists.push({ id, label: cleanLabel(btnLabel), onclick })
        } else {
          let keywords = ["client","utilisateur","sélectionner","choisir","liste","indicateur","users","modifier","ajouter"]
          if (keywords.some(k => btnLabel.toLowerCase().includes(k)))
            schema.popups.push({ id, label: cleanLabel(btnLabel), onclick })
        }
      }
      seenIds.add(id)
      continue
    }

    seenIds.add(id)
    schema.fields.push({ id, type, label: label || id })
  }

  let textareaRegex = /<textarea([^>]*)>/gi
  while ((match = textareaRegex.exec(html)) !== null) {
    let attrs = match[1]
    let idMatch = attrs.match(/\sid=["']([^"']+)["']/i)
    if (!idMatch) continue
    let id = idMatch[1]
    if (seenIds.has(id)) continue
    seenIds.add(id)
    let label = findLabelForId(html, id)
    schema.fields.push({ id, type: "textarea", label: label || id })
  }

  let calendarRegex = /calendar\.attachTo\(['"]([^'"]+)['"]\)/gi
  while ((match = calendarRegex.exec(html)) !== null) {
    let id = match[1]
    if (!seenIds.has(id)) {
      seenIds.add(id)
      let label = findLabelForId(html, id)
      if (!label) {
        let textBefore = html.substring(Math.max(0, match.index - 200), match.index)
        let labelMatch = textBefore.match(/(?:<td[^>]*>|<span[^>]*>|<label[^>]*>)\s*([^<]{2,50})\s*<\/?(?:td|span|label)/i)
        if (labelMatch) label = cleanLabel(labelMatch[1])
      }
      schema.fields.push({ 
        id, 
        type: "date", 
        label: label || id,
        format: "dd/mm/yyyy" 
      })
    }
  }

  let dateInputRegex = /<input[^>]*\s(?:id|name)=["']([^"']*(?:date|Date|DATE)[^"']*)["'][^>]*>/gi
  while ((match = dateInputRegex.exec(html)) !== null) {
    let id = match[1]
    if (seenIds.has(id)) continue
    
    let attrs = match[0]
    let typeMatch = attrs.match(/\stype=["']([^"']+)["']/i)
    let type = typeMatch ? typeMatch[1].toLowerCase() : "text"
    
    let isDateField = type === "date" || 
                      attrs.includes('datepicker') || 
                      attrs.includes('calendar') ||
                      attrs.includes('class="date') ||
                      attrs.includes('date-picker')
    
    let label = findLabelForId(html, id)
    let labelContainsDate = label && /date|détection|traitement|échéance|deadline/i.test(label)
    
    if (isDateField || labelContainsDate) {
      seenIds.add(id)
      if (!label) {
        let textBefore = html.substring(Math.max(0, match.index - 150), match.index)
        let labelMatch = textBefore.match(/(?:<td[^>]*>|<span[^>]*>|<label[^>]*>)\s*([^<]{2,50})\s*<\/?(?:td|span|label)/i)
        if (labelMatch) label = cleanLabel(labelMatch[1])
      }
      schema.fields.push({ 
        id, 
        type: "date", 
        label: label || id,
        format: "dd/mm/yyyy"
      })
    }
  }

  let comboRegex = /<input[^>]*\sname=["']([^"'_][^"']*)["'][^>]*type=["']hidden["'][^>]*>/gi
  let seenCombos = new Set()
  while ((match = comboRegex.exec(html)) !== null) {
    let name = match[1]
    if (seenCombos.has(name)) continue
    if (html.includes(`name="${name}_new_value"`) || html.includes(`name='${name}_new_value'`)) {
      seenCombos.add(name)
      if (!seenIds.has(name)) {
        seenIds.add(name)
        let label = findLabelForId(html, name)
        schema.fields.push({ id: name, type: "combo", label: label || name, options: [] })
      }
    }
  }

  schema.grids = parseGridsFromHTML(html)

  let extraDualLists = parseDualListboxesFromHTML(html)
  extraDualLists.forEach(d => {
    if (!schema.dualLists.find(e => e.id === d.id)) {
      schema.dualLists.push(d)
    }
  })

  let toolbarButtons = parseToolbarButtonsFromHTML(html)
  toolbarButtons.forEach(b => {
    if (!schema.popups.find(p => p.id === b.id)) {
      schema.popups.push(b)
    }
  })

  return schema
}

window.getFormFrame = getFormFrame
window.fetchFormSource = fetchFormSource
window.parseFormFromHTML = parseFormFromHTML