(() => {
  const iconsBox = document.getElementById("desktop-icons")
  const toggle = document.getElementById("theme-switch")
  if (!toggle || !iconsBox) return

  const themes = (window.WinThemes = window.WinThemes || {})

  const ORDER = ["95", "xp", "win7"]

  const DEFAULT_THEME = "win7"
  const NAMES = { 95: "Windows 95", xp: "Windows XP", win7: "Windows 7" }
  const label = toggle.querySelector("p")
  let current = "95"

  const IMG_BASE = new URL("assets/img/", document.baseURI).href

  const OVERRIDES = {
    "win95-start.png": "xp.png",
    "documents.png": "My_Documents.png",
    "settings.png": "Control_Panel.png",
    "help.png": "Help_and_Support.png",
    "find.png": "Search.png",
    "run.png": "Run.png",
    "shutdown.png": "Power.png",
    "computer.png": "My_Computer.png",
    "Toolbox.png": "Tweak.png",
    "recycle-bin.png": "Recycle_Bin.png",
    "joystick.png": "games.png",
    "radio95.png": "Music.png",
  }

  function xpSrc(img) {
    const attr = img.getAttribute("src")
    if (!attr) return null
    const abs = new URL(attr, document.baseURI).href
    if (!abs.startsWith(IMG_BASE)) return null
    const name = abs.slice(IMG_BASE.length)
    if (name.includes("/")) return null
    return "assets/img/xp/" + (OVERRIDES[name] || name)
  }

  function adoptThemed(img) {
    if (!img.closest(".window-button")) return
    const attr = img.getAttribute("src")
    if (!attr) return
    const abs = new URL(attr, document.baseURI).href
    const folder = IMG_BASE + "xp/"
    if (!abs.startsWith(folder)) return
    const name = abs.slice(folder.length)
    if (name.includes("/")) return
    const original = Object.keys(OVERRIDES).find((k) => OVERRIDES[k] === name) || name
    img.dataset.w95 = "assets/img/" + original
    img.onerror = () => {
      img.onerror = null
      img.src = img.dataset.w95
    }
  }

  function skin(img) {
    if (img.dataset.w95) return
    const target = xpSrc(img)
    if (!target) {
      adoptThemed(img)
      return
    }
    img.dataset.w95 = img.getAttribute("src")
    img.onerror = () => {
      img.onerror = null
      img.src = img.dataset.w95
    }
    img.src = target
  }

  function unskin(img) {
    if (!img.dataset.w95) return
    img.onerror = null
    img.src = img.dataset.w95
    delete img.dataset.w95
  }

  const observer = new MutationObserver((mutations) => {
    mutations.forEach((m) =>
      m.addedNodes.forEach((node) => {
        if (node.nodeType !== 1) return
        if (node.tagName === "IMG") skin(node)
        node.querySelectorAll && node.querySelectorAll("img").forEach(skin)
      }),
    )
  })

  const XP_NOTIFY = ["My Music", "Games"]
  const xpNotifySeen = new Set()

  function openGamesWindow() {
    const item = Array.from(document.querySelectorAll("#programs-submenu .submenu-item")).find((i) => i.textContent.trim() === "Games")
    if (item) item.click()
  }

  function openRadioWindow() {
    const radio = document.querySelector('#desktop-icons .desktop-icon[data-url="radio/index.html"]')
    if (!radio || typeof createWindow !== "function") return
    const existed = !!document.getElementById("radio-page")
    createWindow("radio-page", radio.querySelector("p").textContent, radio.getAttribute("data-url"), radio.querySelector("img").src)
    if (!existed && typeof window.fitWindowRatio === "function" && window.RADIO_WINDOW_RATIO) {
      window.fitWindowRatio(document.getElementById("radio-page"), window.RADIO_WINDOW_RATIO[0], window.RADIO_WINDOW_RATIO[1])
    }
    const menu = document.getElementById("startMenu")
    if (menu) menu.style.display = "none"
  }

  function addXpStartExtras() {
    const menu = document.getElementById("startMenu")
    const box = menu && menu.querySelector(".start-menu-items")
    if (!box) return
    const items = Array.from(box.children).filter((c) => c.classList.contains("start-menu-item"))
    if (items.length) items[items.length - 1].dataset.xpShut = "1"
    const anchor = box.querySelector(".start-menu-divider") || items[items.length - 1]
    ;[
      ["My Recent Documents", "My_Documents.png", 2, true],
      ["My Pictures", "My_Pictures.png", 3, true],
      ["My Music", "My_Music.png", 4, true],
      ["Games", "games.png", 5, true],
      ["Set Program Defaults", "Default_Programs.png", 7, false],
    ].forEach(([label, icon, order, bold]) => {
      const el = document.createElement("div")
      el.className = "start-menu-item xp-extra" + (bold ? " xp-bold" : "")
      el.style.order = order
      el.innerHTML = '<img src="assets/img/' + icon + '" alt=""><span>' + label + "</span>"
      if (XP_NOTIFY.includes(label)) {
        if (!xpNotifySeen.has(label)) el.classList.add("xp-notify")
        el.addEventListener("click", () => {
          xpNotifySeen.add(label)
          el.classList.remove("xp-notify")
          if (label === "Games") openGamesWindow()
          else openRadioWindow()
        })
      }
      box.insertBefore(el, anchor)
    })

    const left = document.createElement("div")
    left.className = "xp-left"
    document.querySelectorAll("#desktop-icons .desktop-icon[data-url]").forEach((icon) => {
      const img = icon.querySelector("img")
      const text = icon.querySelector("p")
      if (!img || !text) return
      const app = document.createElement("div")
      app.className = "xp-app"
      app.innerHTML = '<img src="' + img.getAttribute("src") + '" alt=""><span></span>'
      app.querySelector("span").textContent = text.textContent
      if (img.dataset.w95) {
        const appImg = app.querySelector("img")
        const original = new URL(img.dataset.w95, document.baseURI).href
        appImg.onerror = () => {
          appImg.onerror = null
          appImg.src = original
        }
      }
      app.addEventListener("click", () => {
        menu.style.display = "none"
        icon.click()
      })
      left.appendChild(app)
    })
    const logoff = document.createElement("div")
    logoff.className = "xp-logoff"
    logoff.innerHTML = '<img src="assets/img/xp/Logout.png" alt=""><span>Log Off</span>'
    menu.append(left, logoff)
  }

  function removeXpStartExtras() {
    const menu = document.getElementById("startMenu")
    if (!menu) return
    menu.querySelectorAll(".xp-left, .xp-logoff, .xp-extra").forEach((el) => el.remove())
    menu.querySelectorAll("[data-xp-shut]").forEach((el) => el.removeAttribute("data-xp-shut"))
  }

  themes.xp = {
    on() {
      document.body.classList.add("xp")
      document.querySelectorAll("img").forEach(skin)
      observer.observe(document.body, { childList: true, subtree: true })
      addXpStartExtras()
    },
    off() {
      document.body.classList.remove("xp")
      removeXpStartExtras()
      observer.disconnect()
      document.querySelectorAll("img").forEach(unskin)
    },
  }

  const EMBED_CSS = { xp: "assets/css/xp-embed.css", win7: "assets/css/win7-embed.css" }

  const THEMED_PAGES = /(?:^|\/)(beamng-mods|content|github|steam-accounts|games|radio-choice|asciigen|passgen|qrgen)\.html$/i

  function skinFrame(frame, key) {
    let doc
    try {
      doc = frame.contentDocument
    } catch (e) {
      return
    }
    if (!doc || !doc.documentElement || !doc.head) return
    const old = doc.getElementById("w-embed-theme")
    if (old) old.remove()
    doc.documentElement.classList.remove("theme-xp", "theme-win7")
    if (key === "95" || !EMBED_CSS[key]) return
    if (!THEMED_PAGES.test(doc.location.pathname)) return
    const link = doc.createElement("link")
    link.id = "w-embed-theme"
    link.rel = "stylesheet"
    link.href = new URL(EMBED_CSS[key], document.baseURI).href
    doc.head.appendChild(link)
    doc.documentElement.classList.add("theme-" + key)
  }

  function skinAllFrames(key) {
    document.querySelectorAll("iframe").forEach((f) => skinFrame(f, key))
  }

  document.addEventListener(
    "load",
    (e) => {
      if (e.target && e.target.tagName === "IFRAME") skinFrame(e.target, current)
    },
    true,
  )

  const available = (key) => key === "95" || !!themes[key]

  function nextOf(key) {
    let i = ORDER.indexOf(key)
    do {
      i = (i + 1) % ORDER.length
    } while (!available(ORDER[i]))
    return ORDER[i]
  }

  function goTo(key) {
    if (current !== "95" && themes[current]) themes[current].off()
    if (key !== "95" && themes[key]) themes[key].on()
    current = key
    skinAllFrames(key)
    window.WinThemes.current = key
    try {
      localStorage.setItem("w-theme", key)
    } catch (e) {}
    if (label) label.textContent = NAMES[nextOf(key)]
  }

  function restoreTheme() {
    let saved = null
    try {
      saved = localStorage.getItem("w-theme")
    } catch (e) {}
    const wanted = saved && ORDER.includes(saved) ? saved : DEFAULT_THEME
    if (wanted !== "95" && available(wanted)) goTo(wanted)
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", restoreTheme)
  else restoreTheme()

  iconsBox.addEventListener(
    "click",
    (e) => {
      if (!e.target.closest("#theme-switch")) return
      e.stopPropagation()
      const startMenu = document.getElementById("startMenu")
      if (startMenu) startMenu.style.display = "none"
      goTo(nextOf(current))
    },
    true,
  )
})()