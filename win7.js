;(() => {
  const themes = (window.WinThemes = window.WinThemes || {})
  const IMG_BASE = new URL("assets/img/", document.baseURI).href

  const OVERRIDES = {
    "recycle-bin.png": "bin.png",
    "Toolbox.png": "tools.png",
    "computer.png": "mypc.png",
    "radio95.png": "player.png",
    "joystick.png": "games.png",
  }

  function win7Src(img) {
    const attr = img.getAttribute("src")
    if (!attr) return null
    const abs = new URL(attr, document.baseURI).href
    if (!abs.startsWith(IMG_BASE)) return null
    const name = abs.slice(IMG_BASE.length)
    if (name.includes("/")) return null
    return "assets/img/win7/" + (OVERRIDES[name] || name)
  }

  function adoptThemed(img) {
    if (!img.closest(".window-button")) return
    const attr = img.getAttribute("src")
    if (!attr) return
    const abs = new URL(attr, document.baseURI).href
    const folder = IMG_BASE + "win7/"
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
    const target = win7Src(img)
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

  const imgObserver = new MutationObserver((mutations) => {
    mutations.forEach((m) =>
      m.addedNodes.forEach((node) => {
        if (node.nodeType !== 1) return
        if (node.tagName === "IMG") skin(node)
        node.querySelectorAll && node.querySelectorAll("img").forEach(skin)
        addTitleIcons(node)
      }),
    )
  })

  function addTitleIcons(root) {
    const wins = root.matches && root.matches(".window") ? [root] : Array.from(root.querySelectorAll(".window"))
    wins.forEach((win) => {
      const bar = win.querySelector(".window-titlebar")
      if (!bar || bar.querySelector(".w7-icon")) return
      const src = document.querySelector('.window-button[data-id="' + win.id + '"] img')
      if (!src) return
      const icon = document.createElement("img")
      icon.className = "w7-icon"
      icon.alt = ""
      const original = src.dataset.w95 ? new URL(src.dataset.w95, document.baseURI).href : src.src
      icon.onerror = () => {
        icon.onerror = null
        icon.src = original
      }
      icon.src = src.src
      bar.insertBefore(icon, bar.firstChild)
    })
  }

  const LOGO_PATH = "assets/img/win7logo.png"
  let logoToken = 0
  function findLogo() {
    const token = ++logoToken
    const url = new URL(LOGO_PATH, document.baseURI).href
    const probe = new Image()
    probe.onload = () => {
      if (token !== logoToken) return
      document.body.style.setProperty("--w7-logo", 'url("' + url + '")')
      if (startButton) startButton.classList.add("w7-orb-img")
    }
    probe.src = url
  }

  const notifySeen = new Set()
  let startExtras = []
  function addStartExtras() {
    if (!startMenu) return
    const links = ["Atacko", "Documents", "Pictures", "Music", "Games", "Computer", "Control Panel", "Devices and Printers", "Default Programs", "Help and Support"]
    const right = document.createElement("div")
    right.className = "w7-start-right"
    right.innerHTML =
      '<img class="w7-user-pic" src="assets/img/pfp.jpg" alt="">' +
      links.map((t, i) => '<div class="w7-link' + (i === 0 ? " w7-user" : "") + ((t === "Music" || t === "Games") && !notifySeen.has(t) ? " w7-notify" : "") + '"' + (t === "Games" ? ' data-w7="games"' : t === "Music" ? ' data-w7="music"' : "") + ">" + t + "</div>").join("")
    const search = document.createElement("div")
    search.className = "w7-search"
    search.innerHTML = '<input type="text" placeholder="Search programs and files" spellcheck="false"><span class="w7-mag"></span>'
    right.addEventListener("click", (e) => {
      const notified = e.target.closest(".w7-notify")
      if (notified) {
        notifySeen.add(notified.textContent.trim())
        notified.classList.remove("w7-notify")
      }
      if (e.target.closest('[data-w7="games"]')) {
        const item = Array.from(document.querySelectorAll("#programs-submenu .submenu-item")).find((i) => i.textContent.trim() === "Games")
        if (item) item.click()
      } else if (e.target.closest('[data-w7="music"]')) {
        const radio = document.querySelector('#desktop-icons .desktop-icon[data-url="radio/index.html"]')
        if (!radio || typeof createWindow !== "function") return
        const existed = !!document.getElementById("radio-page")
        createWindow("radio-page", radio.querySelector("p").textContent, radio.getAttribute("data-url"), radio.querySelector("img").src)
        if (!existed && typeof window.fitWindowRatio === "function" && window.RADIO_WINDOW_RATIO) {
          window.fitWindowRatio(document.getElementById("radio-page"), window.RADIO_WINDOW_RATIO[0], window.RADIO_WINDOW_RATIO[1])
        }
        startMenu.style.display = "none"
      }
    })
    startMenu.append(right, search)
    startExtras = [right, search]

    const box = startMenu.querySelector(".start-menu-items")
    if (box) {
      const anchor = box.querySelector(".start-menu-divider") || box.lastElementChild
      ;[
        ["Getting Started", "gettingstarted.png", true],
        ["Windows Media Center", "windowsmediacenter.png"],
        ["Calculator", "calc.png"],
        ["Sticky Notes", "stickynotes.png"],
        ["Snipping Tool", "snipping.png"],
        ["Paint", "paint.png"],
        ["Remote Desktop Connection", "rdp.png"],
        ["Magnifier", "magnifier.png"],
        ["Solitaire", "solitaire.png"],
      ].forEach(([name, file, arrow]) => {
        const el = document.createElement("div")
        el.className = "start-menu-item w7-prog"
        el.innerHTML = '<img src="assets/img/win7/' + file + '" alt=""><span>' + name + "</span>" + (arrow ? '<span class="arrow">\u25BA</span>' : "")
        box.insertBefore(el, anchor)
        startExtras.push(el)
      })
    }
  }

  const desktopIcons = document.getElementById("desktop-icons")
  function fitIcon(icon) {
    const p = icon.querySelector("p")
    if (!p) return
    const h = p.getBoundingClientRect().bottom - icon.getBoundingClientRect().top + 4
    icon.style.setProperty("--w7-h", Math.round(h) + "px")
  }
  function fitAllIcons() {
    document.querySelectorAll("#desktop-icons .desktop-icon").forEach(fitIcon)
  }
  function onIconPointer(e) {
    const icon = e.target.closest && e.target.closest(".desktop-icon")
    if (icon) fitIcon(icon)
  }

  function onMouseMove(e) {
    const btn = e.target.closest && e.target.closest(".window-button")
    if (!btn) return
    btn.style.setProperty("--mx", e.clientX - btn.getBoundingClientRect().left + "px")
  }

  const startMenu = document.getElementById("startMenu")
  const startButton = document.getElementById("startButton")
  const menuObserver = new MutationObserver(() => {
    startButton.classList.toggle("w7-open", startMenu.style.display === "block")
  })

  let dateEl = null
  let dateTimer = null
  function updateDate() {
    const d = new Date()
    dateEl.textContent = `${d.getMonth() + 1}/${d.getDate()}/${d.getFullYear()}`
  }

  const openWindows = document.querySelector(".open-windows")

  const desk = document.getElementById("desktop")
  function syncWall() {
    if (desk) document.body.style.setProperty("--w7-wall", getComputedStyle(desk).backgroundImage)
  }
  const wallObserver = new MutationObserver(syncWall)

  themes.win7 = {
    on() {
      document.body.classList.add("win7")
      syncWall()
      if (desk) wallObserver.observe(desk, { attributes: true, attributeFilter: ["style"] })
      document.querySelectorAll("img").forEach(skin)
      imgObserver.observe(document.body, { childList: true, subtree: true })
      addTitleIcons(document.body)
      addStartExtras()
      fitAllIcons()
      if (document.fonts) document.fonts.ready.then(() => document.body.classList.contains("win7") && fitAllIcons())
      window.addEventListener("resize", fitAllIcons)
      if (desktopIcons) {
        desktopIcons.addEventListener("mouseover", onIconPointer)
        desktopIcons.addEventListener("mousedown", onIconPointer)
      }
      findLogo()
      if (openWindows) openWindows.addEventListener("mousemove", onMouseMove)
      if (startMenu && startButton) menuObserver.observe(startMenu, { attributes: true, attributeFilter: ["style"] })
      const clock = document.getElementById("clock")
      if (clock) {
        dateEl = document.createElement("span")
        dateEl.id = "win7-date"
        clock.appendChild(dateEl)
        updateDate()
        dateTimer = setInterval(updateDate, 30000)
      }
    },
    off() {
      document.body.classList.remove("win7")
      wallObserver.disconnect()
      document.body.style.removeProperty("--w7-wall")
      logoToken++
      document.body.style.removeProperty("--w7-logo")
      imgObserver.disconnect()
      menuObserver.disconnect()
      if (openWindows) openWindows.removeEventListener("mousemove", onMouseMove)
      if (startButton) startButton.classList.remove("w7-open", "w7-orb-img")
      clearInterval(dateTimer)
      if (dateEl) dateEl.remove()
      dateEl = null
      document.querySelectorAll(".w7-icon").forEach((i) => i.remove())
      window.removeEventListener("resize", fitAllIcons)
      if (desktopIcons) {
        desktopIcons.removeEventListener("mouseover", onIconPointer)
        desktopIcons.removeEventListener("mousedown", onIconPointer)
      }
      document.querySelectorAll("#desktop-icons .desktop-icon").forEach((i) => i.style.removeProperty("--w7-h"))
      startExtras.forEach((el) => el.remove())
      startExtras = []
      document.querySelectorAll("img").forEach(unskin)
    },
  }
})()