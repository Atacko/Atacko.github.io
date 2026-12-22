;(() => {
  const box = document.getElementById("desktop-icons")
  if (!box) return

  const PROMPTS = [
    { url: "radio/index.html", id: "radio-choice", name: "the radio", ratio: "39:20" },
    { url: "FeralFlow/index.html", id: "feralflow-choice", name: "FeralFlow", ratio: "9:16" },
  ]

  window.RADIO_WINDOW_RATIO = [39, 20]

  window.fitWindowRatio = function (win, rw, rh) {
    const desktop = document.getElementById("desktop")
    const content = win.querySelector(".window-content")
    if (!desktop || !content) return
    const chromeW = win.offsetWidth - content.offsetWidth
    const chromeH = win.offsetHeight - content.offsetHeight
    const landscape = rw >= rh
    const boxW = Math.min(desktop.offsetWidth - chromeW - 40, landscape ? 1020 : 440)
    const boxH = Math.min(desktop.offsetHeight - chromeH - 40, landscape ? 560 : 780)
    const scale = Math.max(1, Math.min(boxW / rw, boxH / rh))
    const width = Math.round(rw * scale) + chromeW
    const height = Math.round(rh * scale) + chromeH
    win.style.minWidth = "0"
    win.style.minHeight = "0"
    win.style.width = width + "px"
    win.style.height = height + "px"
    win.style.left = Math.max(0, (desktop.offsetWidth - width) / 2) + "px"
    win.style.top = Math.max(0, (desktop.offsetHeight - height) / 2) + "px"
  }

  function openPrompt(icon, cfg) {
    if (typeof createWindow !== "function") return
    const existed = !!document.getElementById(cfg.id)
    const page = "radio-choice.html?name=" + encodeURIComponent(cfg.name) + "&url=" + encodeURIComponent(cfg.url) + "&ratio=" + cfg.ratio
    createWindow(cfg.id, icon.querySelector("p").textContent, page, icon.querySelector("img").src)
    if (existed) return

    const win = document.getElementById(cfg.id)
    const desktop = document.getElementById("desktop")
    const w = 410
    const h = 215
    win.style.minWidth = "0"
    win.style.minHeight = "0"
    win.style.width = w + "px"
    win.style.height = h + "px"
    win.style.left = Math.max(0, (desktop.offsetWidth - w) / 2) + "px"
    win.style.top = Math.max(0, (desktop.offsetHeight - h) / 2) + "px"
  }

  box.addEventListener(
    "click",
    (e) => {
      const icon = e.target.closest && e.target.closest(".desktop-icon[data-url]")
      if (!icon) return
      const cfg = PROMPTS.find((p) => p.url === icon.getAttribute("data-url"))
      if (!cfg) return
      e.stopPropagation()
      const startMenu = document.getElementById("startMenu")
      if (startMenu) startMenu.style.display = "none"
      openPrompt(icon, cfg)
    },
    true,
  )
})()