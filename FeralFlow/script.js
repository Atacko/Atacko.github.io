const API = "https://e621.net/"
const PAGE_SIZE = 40
// Always excluded, whatever the search or blacklist says
const BLOCKED = new Set([""])

class E621Feed {
  constructor() {
    this.currentPage = 1
    this.currentTags = "female"
    this.isLoading = false
    this.posts = []
    this.seenIds = new Set()
    this.observer = null

    this.currentView = "feed"
    this.isAuthenticated = false
    this.username = null
    this.apiKey = null
    this.userBlacklist = []
    this.userFavorites = new Set()
    this.generation = 0
    this.nextSlot = 0

    this.init()
  }

  // ─── Init ──────────────────────────────────────────────────────────────────

  init() {
    this.setupEventListeners()
    this.setupInfiniteScroll()
    this.checkSavedAuth()
    this.loadPosts(true)
    window.addEventListener("online", () => this.failed && this.retry())
  }

  // ─── Auth ──────────────────────────────────────────────────────────────────

  checkSavedAuth() {
    try {
      const saved = localStorage.getItem("e621_auth")
      if (!saved) return
      const { username, apiKey } = JSON.parse(saved)
      if (username && apiKey) {
        this.username = username
        this.apiKey = apiKey
        this.isAuthenticated = true
        this.loadUserBlacklist()
        this.loadUserFavorites()
        this.importBlacklist()
      }
    } catch {
      localStorage.removeItem("e621_auth")
    }
  }

  saveAuth(username, apiKey) {
    this.username = username
    this.apiKey = apiKey
    this.isAuthenticated = true
    localStorage.setItem("e621_auth", JSON.stringify({ username, apiKey }))
    this.loadUserBlacklist()
    this.loadUserFavorites()
  }

  logout() {
    this.username = null
    this.apiKey = null
    this.isAuthenticated = false
    this.userBlacklist = []
    this.userFavorites.clear()
    localStorage.removeItem("e621_auth")
    this.showFeed()
  }

  // ─── Blacklist ─────────────────────────────────────────────────────────────

  loadUserBlacklist() {
    if (!this.username) return
    try {
      const saved = localStorage.getItem(`e621_blacklist_${this.username}`)
      if (saved) {
        const data = JSON.parse(saved)
        this.userBlacklist = data.tags || []
      }
    } catch {
      this.userBlacklist = []
    }
  }

  saveUserBlacklist() {
    if (!this.username) return
    localStorage.setItem(
      `e621_blacklist_${this.username}`,
      JSON.stringify({ tags: this.userBlacklist, updated: Date.now() })
    )
  }

  updateBlacklist(text) {
    this.userBlacklist = (text || "")
      .split(/[\n\r]+/)
      .map((l) => l.trim().toLowerCase())
      .filter((l) => l && !l.startsWith("#"))
    this.saveUserBlacklist()
    const byId = new Map(this.posts.map((p) => [String(p.id), p]))
    document.querySelectorAll(".post").forEach((el) => {
      const post = byId.get(el.dataset.postId)
      if (post) el.style.display = this.isBlacklisted(post) ? "none" : ""
    })
  }

  // Each line is one rule: all plain terms match, no "-" term matches,
  // and at least one "~" term matches (same syntax as e621)
  isBlacklisted(post) {
    const tags = new Set(Object.values(post.tags).flat())
    tags.add(`rating:${post.rating}`)
    const has = (t) => tags.has(t.replace(/^rating:(.).*/, "rating:$1"))
    return this.userBlacklist.some((line) => {
      const terms = line.split(/\s+/)
      const any = terms.filter((t) => t[0] === "~")
      return (
        (!any.length || any.some((t) => has(t.slice(1)))) &&
        terms.every((t) => t[0] === "~" || (t[0] === "-" ? !has(t.slice(1)) : has(t)))
      )
    })
  }

  // First login on this device: bring over the account's blacklist
  async importBlacklist() {
    const name = this.username
    if (localStorage.getItem(`e621_blacklist_${name}`)) return
    try {
      const user = await this.api(`users/${encodeURIComponent(name)}.json`)
      if (this.username === name && typeof user.blacklisted_tags === "string") {
        this.updateBlacklist(user.blacklisted_tags)
      }
    } catch {}
  }

  // ─── Favorites ─────────────────────────────────────────────────────────────

  loadUserFavorites() {
    if (!this.username) return
    try {
      const saved = localStorage.getItem(`e621_favorites_${this.username}`)
      if (saved) {
        const data = JSON.parse(saved)
        this.userFavorites = new Set(data.favorites || [])
        this.syncLikeStates()
      }
    } catch {
      this.userFavorites = new Set()
    }
  }

  saveFavorites() {
    if (!this.username) return
    localStorage.setItem(
      `e621_favorites_${this.username}`,
      JSON.stringify({ favorites: [...this.userFavorites], updated: Date.now() })
    )
  }

  syncLikeStates() {
    document.querySelectorAll('.engagement-item[data-type="like"]').forEach((btn) => {
      const postId = btn.dataset.postId
      btn.classList.toggle("liked", this.userFavorites.has(postId))
    })
  }

  async addToFavorites(postId) {
    if (!this.isAuthenticated) return false
    try {
      await this.api("favorites.json", { method: "POST", body: new URLSearchParams({ post_id: postId }) })
      return true
    } catch (err) {
      return err.status === 422 // already a favorite
    }
  }

  async removeFromFavorites(postId) {
    if (!this.isAuthenticated) return false
    try {
      await this.api(`favorites/${postId}.json`, { method: "DELETE" })
      return true
    } catch {
      return false
    }
  }

  // ─── API ───────────────────────────────────────────────────────────────────
  // Every request goes straight to e621: spaced out to respect its rate limit,
  // timed out, and retried with growing delays.

  async api(path, { params = {}, method = "GET", body, signal, auth, tries = 5 } = {}) {
    const url = API + path + "?" + new URLSearchParams({ ...params, _client: "E621Feed/3.0" })
    const creds = auth || (this.isAuthenticated ? `${this.username}:${this.apiKey}` : null)
    const headers = creds ? { Authorization: "Basic " + btoa(creds) } : {}
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

    for (let attempt = 1; ; attempt++) {
      const now = Date.now()
      const slot = Math.max(now, this.nextSlot)
      this.nextSlot = slot + 550
      await sleep(slot - now)
      signal?.throwIfAborted()

      const ctrl = new AbortController()
      const abort = () => ctrl.abort()
      signal?.addEventListener("abort", abort)
      const timer = setTimeout(abort, 15000)
      let error
      try {
        const res = await fetch(url, { method, headers, body, signal: ctrl.signal })
        if (res.ok) return res.status === 204 ? {} : await res.json()
        error = new Error(`e621 answered with error ${res.status}.`)
        error.status = res.status
        const data = await res.json().catch(() => null)
        if (data?.message) error.message = `e621: ${data.message}`
      } catch (err) {
        error = new Error("Could not reach e621. Check your connection.")
      } finally {
        clearTimeout(timer)
        signal?.removeEventListener("abort", abort)
      }

      signal?.throwIfAborted()
      if (error.status === 401 && !auth && creds) this.logout()
      const temporary = !error.status || error.status === 429 || error.status >= 500
      if (!temporary || attempt >= tries) throw error
      await sleep(500 * 2 ** attempt)
    }
  }

  // Accepts e621's current format and the older one
  normalizePosts(data) {
    const raw = Array.isArray(data) ? data : data?.posts
    if (!Array.isArray(raw)) throw new Error("e621 sent an unexpected response.")

    return raw.map((p) => {
      const f = p.files
      const url = f ? f.original?.url : p.file?.url
      const ext = (f ? f.meta?.ext : p.file?.ext) || "jpg"
      const tags = { general: [], species: [], character: [], artist: [], ...p.tags }
      const stats = p.stats || p
      const v = f?.video
      return {
        id: p.id,
        file: { url, ext },
        sample: (f ? f.sample?.webp || f.sample?.jpg : p.sample?.url) || url,
        poster: f ? f.sample?.jpg || f.preview?.jpg : p.sample?.url,
        width: f ? f.original?.width : p.file?.width,
        height: f ? f.original?.height : p.file?.height,
        videos: [...new Set([v?.samples?.["720p"]?.url, v?.variants?.mp4?.url, v?.samples?.["480p"]?.url, url].filter(Boolean))],
        tags,
        score: { up: stats.score?.up || 0, down: stats.score?.down || 0, total: stats.score?.total || 0 },
        fav_count: stats.fav_count || 0,
        favorited: stats.is_favorited,
        comment_count: stats.comment_count || 0,
        created_at: p.created_at,
        rating: p.rating || "s",
        description: p.description || "",
        uploader_name: p.uploader_name || "Anonymous",
      }
    })
  }

  // ─── Loading / Rendering ───────────────────────────────────────────────────

  async loadPosts(reset = false) {
    if (reset) {
      this.searchCtrl?.abort()
      this.searchCtrl = new AbortController()
      this.generation++
      this.isLoading = false
      this.failed = false
      this.cursor = 1
      this.posts = []
      this.seenIds.clear()
      this.recycler?.disconnect()
      this.shown = 0
      document.getElementById("feed").innerHTML =
        '<div class="loading-indicator" id="loadingIndicator"><div class="spinner"></div><p>Loading posts…</p></div>'
      window.scrollTo(0, 0)
    }
    if (!reset && (this.isLoading || this.failed || this.done)) return
    this.isLoading = true
    this.done = false
    if (!reset) this.showLoadingMore()

    const generation = this.generation
    const tags = this.currentTags
    const signal = this.searchCtrl.signal
    let more = false

    try {
      const data = await this.api("posts.json", {
        params: { tags: `${tags} -young`, limit: PAGE_SIZE, page: this.cursor, mode: "extended" },
        signal,
      })
      if (generation !== this.generation) return
      const batch = this.normalizePosts(data)

      // Id cursors never skip or repeat; sorted searches need page numbers
      const sorted = /(^|\s)order:/i.test(tags)
      if (batch.length) this.cursor = sorted ? (Number(this.cursor) || 1) + 1 : `b${Math.min(...batch.map((p) => p.id))}`

      const fresh = batch.filter((p) => {
        if (this.seenIds.has(p.id) || !p.file.url) return false
        if (Object.values(p.tags).flat().some((t) => BLOCKED.has(t))) return false
        this.seenIds.add(p.id)
        return true
      })
      if (this.isAuthenticated) {
        fresh.forEach((p) => {
          if (p.favorited === true) this.userFavorites.add(String(p.id))
          if (p.favorited === false) this.userFavorites.delete(String(p.id))
        })
      }
      const visible = fresh.filter((p) => !this.isBlacklisted(p))
      this.posts.push(...fresh)
      this.shown += visible.length
      this.appendPosts(visible, reset)
      more = batch.length > 0

      // End of results: start over, as before. Stop if nothing was ever visible.
      if (!batch.length) {
        if (this.shown) {
          this.cursor = 1
          this.seenIds.clear()
          more = true
        } else {
          this.done = true
          this.showStatus("No posts found.")
        }
      }
    } catch (err) {
      if (generation !== this.generation) return
      if (err.status === 401) return this.loadPosts(true)
      this.failed = true
      this.showError(err.message)
    }

    this.isLoading = false
    this.hideLoadingMore()
    // Keep filling if the bottom is still close (short or fully filtered page)
    const trigger = document.getElementById("loadMoreTrigger")
    if (more && this.currentView === "feed" && trigger?.getBoundingClientRect().top < innerHeight + 1500) {
      this.loadPosts(false)
    }
  }

  retry() {
    this.failed = false
    document.querySelector(".error-message")?.remove()
    this.loadPosts(!this.posts.length)
  }

  appendPosts(posts, isReset) {
    const feed = document.getElementById("feed")
    if (isReset) feed.innerHTML = ""

    const frag = document.createDocumentFragment()
    posts.forEach((post, i) => {
      const el = this.createPostElement(post)
      el.style.animationDelay = `${Math.min(i * 0.04, 0.3)}s`
      el.classList.add("post-enter")
      el.addEventListener("animationend", () => el.classList.remove("post-enter"), { once: true })
      el.post = post
      this.recycler.observe(el)
      frag.appendChild(el)
    })
    feed.appendChild(frag)

    let trigger = document.getElementById("loadMoreTrigger")
    if (!trigger) {
      trigger = document.createElement("div")
      trigger.id = "loadMoreTrigger"
      trigger.className = "load-more-trigger"
    }
    feed.appendChild(trigger)
    this.observer?.observe(trigger)

    if (this.isAuthenticated) this.syncLikeStates()
  }

  createPostElement(post) {
    const el = document.createElement("div")
    el.className = "post"
    el.dataset.postId = post.id

    const tags = [
      ...post.tags.general.slice(0, 4),
      ...post.tags.species.slice(0, 2),
      ...post.tags.character.slice(0, 2),
    ].slice(0, 8)

    const artistName = post.tags.artist[0]?.replace(/_/g, " ") || `Artist_${post.id}`
    const timeAgo = this.getTimeAgo(post.created_at)
    const rating = { s: "Safe", q: "Questionable", e: "Explicit" }[post.rating] || "Safe"
    const isVideo = post.file.ext === "webm" || post.file.ext === "mp4"

    const size = post.width ? `width="${post.width}" height="${post.height}"` : ""
    const media = isVideo
      ? `<video class="post-image" ${size} controls loop muted preload="${post.poster ? "none" : "metadata"}" poster="${post.poster || ""}" playsinline>${post.videos.map((u) => `<source src="${u}">`).join("")}</video>`
      : `<img src="${post.sample}" data-full="${post.file.url}" alt="Post #${post.id}" class="post-image" ${size} loading="lazy" decoding="async">`

    const postText = post.description?.trim() || `Post #${post.id}`
    const tagLinks = tags
      .map(
        (t) =>
          `<a href="#" class="tag" data-tag="${this.esc(t)}">#${this.esc(t.replace(/_/g, " "))}</a>`
      )
      .join("")

    el.innerHTML = `
      <div class="post-header">
        <div class="profile-pic">
          <svg viewBox="0 0 24 24" fill="currentColor">
            <path d="M12 12c2.21 0 4-1.79 4-4s-1.79-4-4-4-4 1.79-4 4 1.79 4 4 4zm0 2c-2.67 0-8 1.34-8 4v2h16v-2c0-2.66-5.33-4-8-4z"/>
          </svg>
        </div>
        <div class="post-info">
          <div class="user-info">
            <span class="username">${this.esc(artistName)}</span>
            <span class="user-handle">@${this.esc(artistName.toLowerCase().replace(/\s+/g, ""))}</span>
            <span class="post-time">${timeAgo}</span>
          </div>
        </div>
      </div>

      <div class="post-content">
        <div class="post-text">${this.esc(postText.slice(0, 280))}</div>
        <div class="post-tags">${tagLinks}</div>
        <div class="post-media">
          ${media}
          <div class="image-overlay"><span class="rating-badge">${rating}</span></div>
        </div>
      </div>

      <div class="engagement-bar">
        <div class="engagement-item" data-type="reply">
          <svg class="engagement-icon" viewBox="0 0 24 24"><path d="M1.751 10c0-4.42 3.584-8 8.005-8h4.366c4.49 0 8.129 3.64 8.129 8.13 0 2.96-1.607 5.68-4.196 7.11l-8.054 4.46v-3.69h-.067c-4.49.1-8.183-3.51-8.183-8.01zm8.005-6c-3.317 0-6.005 2.69-6.005 6 0 3.37 2.77 6.08 6.138 6.01l.351-.01h1.761v2.3l5.087-2.81c1.951-1.08 3.163-3.13 3.163-5.36 0-3.39-2.744-6.13-6.129-6.13H9.756z"/></svg>
          <span>${post.comment_count}</span>
        </div>
        <div class="engagement-item" data-type="retweet">
          <svg class="engagement-icon" viewBox="0 0 24 24"><path d="M4.5 3.88l4.432 4.14-1.364 1.46L5.5 7.55V16c0 1.1.896 2 2 2H13v2H7.5c-2.209 0-4-1.79-4-4V7.55L1.432 9.48.068 8.02 4.5 3.88zM16.5 6H11V4h5.5c2.209 0 4 1.79 4 4v8.45l2.068-1.93 1.364 1.46-4.432 4.14-4.432-4.14 1.364-1.46L18.5 16.45V8c0-1.1-.896-2-2-2z"/></svg>
          <span>${Math.max(0, Math.floor(post.score.total * 0.1))}</span>
        </div>
        <div class="engagement-item" data-type="like" data-post-id="${post.id}">
          <svg class="engagement-icon" viewBox="0 0 24 24"><path d="M12 21.638h-.014C9.403 21.59 1.95 14.856 1.95 8.478c0-3.064 2.525-5.754 5.403-5.754 2.29 0 3.83 1.58 4.646 2.73.814-1.148 2.354-2.73 4.645-2.73 2.88 0 5.404 2.69 5.404 5.755 0 6.376-7.454 13.11-10.037 13.157H12zM7.354 4.225c-2.08 0-3.903 1.988-3.903 4.255 0 5.74 7.034 11.596 8.55 11.658 1.518-.062 8.55-5.917 8.55-11.658 0-2.267-1.823-4.255-3.903-4.255-2.528 0-3.94 2.936-3.952 2.965-.23.562-1.156.562-1.387 0-.014-.03-1.425-2.965-3.955-2.965z"/></svg>
          <span data-count="${post.fav_count}">${post.fav_count}</span>
        </div>
        <div class="engagement-item" data-type="views">
          <svg class="engagement-icon" viewBox="0 0 24 24"><path d="M8.75 21V3h2v18h-2zM18 21V8.5h2V21h-2zM4 21l.004-10H6v10H4zm9.248 0v-7h2v7h-2z"/></svg>
          <span>${this.fmt((post.score.up || 0) * 10)}</span>
        </div>
        <div class="engagement-item" data-type="share" data-post-id="${post.id}">
          <svg class="engagement-icon" viewBox="0 0 24 24"><path d="M17.53 7.47l-5-5c-.293-.293-.768-.293-1.06 0l-5 5c-.294.293-.294.768 0 1.06s.767.294 1.06 0L11 5.06V15c0 .553.447 1 1 1s1-.447 1-1V5.06l3.47 3.47c.293.293.767.293 1.06 0s.293-.767 0-1.06zM19.708 21.944H4.292C3.028 21.944 2 20.916 2 19.652V14c0-.553.447-1 1-1s1 .447 1 1v5.652c0 .437.377.792.708.792h15.584c.331 0 .708-.355.708-.792V14c0-.553.447-1 1-1s1 .447 1 1v5.652c0 1.264-1.028 2.292-2.292 2.292z"/></svg>
        </div>
      </div>
    `

    return el
  }

  unloadPost(el) {
    const height = el.getBoundingClientRect().height
    if (!height || !el.firstElementChild) return
    el.style.height = `${height}px`
    el.querySelectorAll("video").forEach((v) => {
      v.pause()
      v.replaceChildren()
      v.removeAttribute("poster")
      v.load()
    })
    el.querySelectorAll("img").forEach((img) => img.removeAttribute("src"))
    el.replaceChildren()
  }

  restorePost(el) {
    if (el.firstElementChild) return
    el.innerHTML = this.createPostElement(el.post).innerHTML
    el.style.height = ""
    el.querySelector('[data-type="like"]').classList.toggle("liked", this.userFavorites.has(String(el.post.id)))
    if (el.post.retweeted) {
      const rt = el.querySelector('[data-type="retweet"]')
      rt.classList.add("retweeted")
      const span = rt.querySelector("span")
      span.textContent = this.fmt(Number(span.textContent) + 1)
    }
  }

  // ─── Infinite Scroll ───────────────────────────────────────────────────────

  setupInfiniteScroll() {
    this.recycler = new IntersectionObserver(
      (entries) => entries.forEach((e) => (e.isIntersecting ? this.restorePost(e.target) : this.unloadPost(e.target))),
      { rootMargin: "3000px 0px" }
    )
    this.observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting) && !this.isLoading) {
          this.loadPosts(false)
        }
      },
      { rootMargin: "1500px" }
    )
  }

  // ─── Event Listeners ───────────────────────────────────────────────────────

  setupEventListeners() {
    const input = document.getElementById("searchInput")
    const btn = document.getElementById("searchBtn")

    const doSearch = () => {
      const tags = input.value.trim()
      if (tags === this.currentTags && this.currentView === "feed") return
      this.currentTags = tags || "female"
      this.showFeed()
      this.loadPosts(true)
    }

    btn.addEventListener("click", doSearch)
    input.addEventListener("keydown", (e) => e.key === "Enter" && doSearch())

    document.querySelectorAll(".nav-btn").forEach((b) =>
      b.addEventListener("click", (e) => this.handleNavigation(e))
    )

    // A failed image falls back to the original file, then retries once
    document.getElementById("feed").addEventListener("error", (e) => {
      const img = e.target
      if (img.tagName !== "IMG" || img.dataset.retried) return
      if (img.src !== img.dataset.full) img.src = img.dataset.full
      else {
        img.dataset.retried = "1"
        setTimeout(() => (img.src = img.dataset.full), 2000)
      }
    }, true)

    // Single delegated listener for the whole feed
    document.getElementById("feed").addEventListener("click", (e) => {
      const tag = e.target.closest(".tag")
      if (tag) {
        e.preventDefault()
        const t = tag.dataset.tag
        document.getElementById("searchInput").value = t
        this.currentTags = t
        this.loadPosts(true)
        return
      }

      const engagement = e.target.closest(".engagement-item")
      if (engagement) { this.handleEngagement(engagement); return }

      const img = e.target.closest(".post-image")
      if (img && img.tagName === "IMG") { this.openFullscreen(img); return }
    })
  }

  // ─── Engagement ───────────────────────────────────────────────────────────

  async handleEngagement(item) {
    const type = item.dataset.type
    const span = item.querySelector("span")
    const count = parseInt(span?.textContent?.replace(/[KM]/, "") || "0") || 0

    switch (type) {
      case "like":
        await this.toggleLike(item, span, count)
        break
      case "retweet":
        item.classList.toggle("retweeted")
        item.closest(".post").post.retweeted = item.classList.contains("retweeted")
        if (span) span.textContent = this.fmt(item.classList.contains("retweeted") ? count + 1 : count - 1)
        break
      case "share":
        this.handleShare(item)
        break
    }
  }

  async toggleLike(item, span, count) {
    if (!this.isAuthenticated) {
      this.showLogin()
      return
    }

    if (item.dataset.busy) return
    item.dataset.busy = "1"
    const postId = item.dataset.postId
    const isLiked = item.classList.contains("liked")
    const before = Number(span.dataset.count)
    const show = (liked, n) => {
      item.classList.toggle("liked", liked)
      span.dataset.count = n
      span.textContent = this.fmt(n)
      const post = item.closest(".post")?.post
      if (post) post.fav_count = n
    }

    show(!isLiked, before + (isLiked ? -1 : 1))
    const ok = isLiked ? await this.removeFromFavorites(postId) : await this.addToFavorites(postId)
    delete item.dataset.busy
    if (!ok) return show(isLiked, before)

    if (isLiked) this.userFavorites.delete(postId)
    else {
      this.userFavorites.add(postId)
      this.heartBurst(item)
    }
    this.saveFavorites()
  }

  handleShare(item) {
    const postId = item.dataset.postId
    const url = `https://e621.net/posts/${postId}`
    if (navigator.share) {
      navigator.share({ title: "e621 Post", url }).catch(() => {})
    } else {
      navigator.clipboard?.writeText(url).then(() => {
        item.style.color = "var(--accent-green)"
        setTimeout(() => (item.style.color = ""), 1200)
      })
    }
  }

  heartBurst(element) {
    const rect = element.getBoundingClientRect()
    const cx = rect.left + rect.width / 2
    const cy = rect.top + rect.height / 2
    for (let i = 0; i < 6; i++) {
      const h = document.createElement("div")
      h.textContent = "♥"
      h.style.cssText = `position:fixed;left:${cx}px;top:${cy}px;color:#f91880;font-size:12px;pointer-events:none;z-index:9999;transition:all .6s ease-out;`
      document.body.appendChild(h)
      requestAnimationFrame(() => {
        const angle = (i * 60 * Math.PI) / 180
        const d = 30 + Math.random() * 20
        h.style.transform = `translate(${Math.cos(angle) * d}px,${Math.sin(angle) * d}px)`
        h.style.opacity = "0"
      })
      setTimeout(() => h.remove(), 650)
    }
  }

  // ─── Fullscreen ────────────────────────────────────────────────────────────

  openFullscreen(img) {
    const modal = document.createElement("div")
    modal.className = "fullscreen-modal"

    const full = document.createElement("img")
    full.className = "fullscreen-image"
    full.src = img.dataset.full || img.src
    full.alt = img.alt

    const closeBtn = document.createElement("button")
    closeBtn.className = "fullscreen-close"
    closeBtn.textContent = "×"

    modal.append(full, closeBtn)
    document.body.appendChild(modal)

    const close = () => modal.remove()
    closeBtn.addEventListener("click", (e) => { e.stopPropagation(); close() })
    modal.addEventListener("click", (e) => { if (e.target === modal) close() })

    const onKey = (e) => { if (e.key === "Escape") { close(); document.removeEventListener("keydown", onKey) } }
    document.addEventListener("keydown", onKey)
    modal.addEventListener("remove", () => document.removeEventListener("keydown", onKey))
  }

  // ─── Navigation ────────────────────────────────────────────────────────────

  handleNavigation(e) {
    document.querySelectorAll(".nav-btn").forEach((b) => b.classList.remove("active"))
    e.currentTarget.classList.add("active")
    const nav = e.currentTarget.dataset.nav
    if (nav === "profile") {
      this.isAuthenticated ? this.showProfile() : this.showLogin()
    } else {
      this.currentTags = "female"
      document.getElementById("searchInput").value = ""
      this.showFeed()
      this.loadPosts(true)
    }
  }

  showFeed() {
    this.currentView = "feed"
    document.querySelector(".app-container")
      .querySelectorAll(".login-form, .profile-section")
      .forEach((el) => el.remove())
    document.getElementById("feed").style.display = ""
    document.querySelector('.nav-btn[data-nav="home"]').classList.add("active")
    document.querySelector('.nav-btn[data-nav="profile"]').classList.remove("active")
  }

  showLogin() {
    this.currentView = "login"
    document.getElementById("feed").style.display = "none"
    document.querySelector(".app-container")
      .querySelectorAll(".login-form, .profile-section")
      .forEach((el) => el.remove())

    const div = document.createElement("div")
    div.className = "login-form"
    div.innerHTML = `
      <div class="login-container">
        <h2>Login to e621</h2>
        <p>Enter your username and API key to enable favorites and blacklist syncing.</p>
        <div class="form-group">
          <label>Username</label>
          <input type="text" id="loginUser" autocomplete="username">
        </div>
        <div class="form-group">
          <label>API Key</label>
          <input type="password" id="loginKey" autocomplete="current-password">
          <small>Find your API key in <a href="https://e621.net/users/settings" target="_blank">Account Settings</a></small>
        </div>
        <div id="loginError" style="color:var(--accent-red);font-size:13px;margin-bottom:12px;display:none;"></div>
        <button id="loginSubmit" class="profile-btn">Login</button>
        <button id="loginCancel" class="profile-btn secondary" style="margin-top:8px">Cancel</button>
      </div>
    `
    document.querySelector(".app-container").appendChild(div)

    document.getElementById("loginSubmit").addEventListener("click", async () => {
      const username = document.getElementById("loginUser").value.trim()
      const apiKey = document.getElementById("loginKey").value.trim()
      const errEl = document.getElementById("loginError")
      const btn = document.getElementById("loginSubmit")

      if (!username || !apiKey) { errEl.textContent = "Both fields are required."; errEl.style.display = ""; return }

      btn.textContent = "Logging in…"
      btn.disabled = true
      errEl.style.display = "none"

      const ok = await this.authenticateUser(username, apiKey)
      if (ok) {
        this.showProfile()
      } else {
        errEl.textContent = "Login failed — check your username and API key."
        errEl.style.display = ""
        btn.textContent = "Login"
        btn.disabled = false
      }
    })

    document.getElementById("loginCancel").addEventListener("click", () => this.showFeed())
  }

  async authenticateUser(username, apiKey) {
    try {
      await this.api(`users/${encodeURIComponent(username)}.json`, { auth: `${username}:${apiKey}`, tries: 3 })
    } catch {
      return false
    }
    this.saveAuth(username, apiKey)
    this.importBlacklist()
    this.loadPosts(true)
    return true
  }

  showProfile() {
    this.currentView = "profile"
    document.getElementById("feed").style.display = "none"
    document.querySelector(".app-container")
      .querySelectorAll(".login-form, .profile-section")
      .forEach((el) => el.remove())

    const div = document.createElement("div")
    div.className = "profile-section"
    div.innerHTML = `
      <div class="profile-container">
        <h2>Profile</h2>
        <div class="profile-info">
          <p><strong>Username:</strong> ${this.esc(this.username)}</p>
          <p><strong>Status:</strong> Logged in</p>
          <p><strong>Blacklist:</strong> <span id="blCount">${this.userBlacklist.length}</span> tags</p>
        </div>

        <div class="blacklist-section">
          <h3>Manage Blacklist</h3>
          <p>One tag per line — these posts will be hidden from your feed.</p>
          <textarea id="blacklistInput" rows="8">${this.esc(this.userBlacklist.join("\n"))}</textarea>
          <div class="blacklist-actions">
            <button id="saveBlacklist" class="profile-btn">Save</button>
            <button id="clearBlacklist" class="profile-btn secondary">Clear All</button>
          </div>
        </div>

        <div class="profile-actions">
          <button id="viewE621Profile" class="profile-btn">View e621 Profile</button>
          <button id="logoutBtn" class="profile-btn" style="background:var(--accent-red)">Logout</button>
          <button id="backToFeed" class="profile-btn secondary">Back to Feed</button>
        </div>
      </div>
    `
    document.querySelector(".app-container").appendChild(div)

    document.getElementById("saveBlacklist").addEventListener("click", () => {
      this.updateBlacklist(document.getElementById("blacklistInput").value)
      document.getElementById("blCount").textContent = this.userBlacklist.length
    })
    document.getElementById("clearBlacklist").addEventListener("click", () => {
      document.getElementById("blacklistInput").value = ""
      this.updateBlacklist("")
      document.getElementById("blCount").textContent = 0
    })
    document.getElementById("viewE621Profile").addEventListener("click", () =>
      window.open(`https://e621.net/users/${this.username}`, "_blank")
    )
    document.getElementById("logoutBtn").addEventListener("click", () => this.logout())
    document.getElementById("backToFeed").addEventListener("click", () => this.showFeed())
  }

  // ─── Loading indicators ────────────────────────────────────────────────────

  showLoadingMore() {
    if (document.getElementById("loadingMore")) return
    const el = document.createElement("div")
    el.id = "loadingMore"
    el.className = "loading-indicator"
    el.innerHTML = '<div class="spinner"></div><p>Loading more…</p>'
    document.getElementById("feed").appendChild(el)
  }

  hideLoadingMore() {
    document.getElementById("loadingMore")?.remove()
  }

  showStatus(message) {
    document.getElementById("feed").innerHTML = `<div class="loading-indicator"><p>${this.esc(message)}</p></div>`
  }

  // Added below the posts already on screen, so nothing is lost
  showError(message) {
    const feed = document.getElementById("feed")
    document.getElementById("loadingIndicator")?.remove()
    const box = document.createElement("div")
    box.className = "error-message"
    box.innerHTML = `<p>⚠️ ${this.esc(message)}</p><button class="retry-btn">Retry</button>`
    box.querySelector("button").addEventListener("click", () => this.retry())
    feed.appendChild(box)
  }

  // ─── Helpers ───────────────────────────────────────────────────────────────

  esc(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
  }

  fmt(n) {
    n = Number(n) || 0
    if (n >= 1e6) return (n / 1e6).toFixed(1) + "M"
    if (n >= 1e3) return (n / 1e3).toFixed(1) + "K"
    return String(n)
  }

  getTimeAgo(dateStr) {
    const s = Math.floor((Date.now() - new Date(dateStr)) / 1000)
    if (s < 60) return `${s}s`
    if (s < 3600) return `${Math.floor(s / 60)}m`
    if (s < 86400) return `${Math.floor(s / 3600)}h`
    return `${Math.floor(s / 86400)}d`
  }
}

document.addEventListener("DOMContentLoaded", () => new E621Feed())