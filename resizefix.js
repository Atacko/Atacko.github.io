;(() => {
  const style = document.createElement("style")
  style.textContent = "body.w-dragging iframe { pointer-events: none !important; } .window-statusbar { display: none !important; }"
  document.head.appendChild(style)

  const body = document.body
  const stop = () => body.classList.remove("w-dragging")

  document.addEventListener(
    "mousedown",
    (e) => {
      if (e.button === 0 && e.target.closest && e.target.closest(".window-resize, .window-titlebar")) body.classList.add("w-dragging")
    },
    true,
  )
  document.addEventListener(
    "touchstart",
    (e) => {
      if (e.target.closest && e.target.closest(".window-resize, .window-titlebar")) body.classList.add("w-dragging")
    },
    { capture: true, passive: true },
  )

  window.addEventListener("mouseup", stop, true)
  window.addEventListener("touchend", stop, true)
  window.addEventListener("touchcancel", stop, true)
  window.addEventListener("blur", stop)
  document.addEventListener("mousemove", (e) => {
    if (e.buttons === 0) stop()
  }, true)
})()