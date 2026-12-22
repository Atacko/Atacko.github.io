;(() => {
  const box = document.getElementById("desktop-icons")
  if (!box) return
  box.addEventListener(
    "click",
    (e) => {
      if (!e.target.closest("#wallpaper-switch")) return
      e.stopPropagation()
      if (typeof window.changeWallpaper === "function") window.changeWallpaper()
    },
    true,
  )
})()