(() => {
  "use strict";

  const CONFIG = Object.freeze({
    discordId: "1159075341227278377",
    defaultName: "Trà Mèo",
    defaultHandle: "meo_mate",
    defaultQuote: "Nước sôi rồi nguội. Trà thì vẫn ấm.",
    siteUrl: "https://meo-mate.site/",
    fallbackAvatar: "/assets/tea-mark.svg",
    timezone: "Asia/Ho_Chi_Minh",
    lanyardRest: "https://api.lanyard.rest/v1/users/1159075341227278377",
    lanyardWs: "wss://api.lanyard.rest/socket",
    fxStorageKey: "trameo:fx",
    volStorageKey: "trameo:vol",
    defaultVolume: 0.5,
  });

  const STATUS_LABELS = {
    online: "Đang trực tuyến",
    idle: "Đang chờ",
    dnd: "Không làm phiền",
    offline: "Ngoại tuyến",
  };

  const ACTIVITY_VERBS = {
    0: "ĐANG CHƠI",
    1: "ĐANG PHÁT TRỰC TIẾP",
    2: "ĐANG NGHE",
    3: "ĐANG XEM",
    5: "ĐANG THI ĐẤU",
  };

  const DISCORD_BADGES = [
    { bit: 1 << 0, label: "Discord Staff", color: "#808cff", path: "M12 2.5 4 6v5.2c0 4.9 3.4 9.5 8 10.6 4.6-1.1 8-5.7 8-10.6V6l-8-3.5Zm0 4.1 1.6 3.2 3.5.5-2.5 2.5.6 3.5L12 14.6l-3.2 1.7.6-3.5-2.5-2.5 3.5-.5L12 6.6Z" },
    { bit: 1 << 1, label: "Partnered Server Owner", color: "#5665f2", path: "M7 7h10v2H7V7Zm0 4h10v2H7v-2Zm0 4h6v2H7v-2Z" },
    { bit: 1 << 3, label: "Bug Hunter", color: "#43c46b", path: "M12 5a4 4 0 0 1 4 4v5a4 4 0 1 1-8 0V9a4 4 0 0 1 4-4Zm-7 5h3m8 0h3M5 14h3m8 0h3" },
    { bit: 1 << 6, label: "HypeSquad Bravery", color: "#9c84ef", path: "M12 2.6 4.2 6.2v4.9c0 4.7 3.3 9 7.8 10.3 4.5-1.3 7.8-5.6 7.8-10.3V6.2L12 2.6Zm0 4.1 3.7 7.8h-2.1l-.7-1.7h-1.8l-.7 1.7H8.3L12 6.7Zm0 2.7-.5 1.7h1l-.5-1.7Z" },
    { bit: 1 << 7, label: "HypeSquad Brilliance", color: "#f47b67", path: "M12 2.6 4.2 6.2v4.9c0 4.7 3.3 9 7.8 10.3 4.5-1.3 7.8-5.6 7.8-10.3V6.2L12 2.6Zm0 3.5 1.4 3.6 3.6 1.4-3.6 1.4L12 16.1l-1.4-3.6L7 11.1l3.6-1.4L12 6.1Z" },
    { bit: 1 << 8, label: "HypeSquad Balance", color: "#45ddc0", path: "M12 2.6 4.2 6.2v4.9c0 4.7 3.3 9 7.8 10.3 4.5-1.3 7.8-5.6 7.8-10.3V6.2L12 2.6Zm-4 8.2h8v1.8H8v-1.8Zm2-3.2h4v1.8h-4V7.6Zm-1 6.4h6v1.8H9V14Z" },
    { bit: 1 << 9, label: "Early Supporter", color: "#f0b232", path: "M12 3 4 12l8 9 8-9-8-9Zm0 3.7L16.7 12 12 17.3 7.3 12 12 6.7Z" },
    { bit: 1 << 17, label: "Early Verified Bot Developer", color: "#808cff", path: "m8.5 7.5-4 4.5 4 4.5 1.5-1.3L7.2 12 10 8.8 8.5 7.5Zm7 0L14 8.8 16.8 12 14 15.2l1.5 1.3 4-4.5-4-4.5Z" },
    { bit: 1 << 22, label: "Active Developer", color: "#43c46b", path: "M12 3.2 4.6 7.5v9L12 20.8l7.4-4.3v-9L12 3.2Zm0 4.2 4 2.3v4.6L12 16.6l-4-2.3V9.7l4-2.3Z" },
  ];

  const $ = (id) => document.getElementById(id);
  const SVG_NS = "http://www.w3.org/2000/svg";
  const reducedMotionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
  const finePointerQuery = window.matchMedia("(hover: hover) and (pointer: fine)");

  let currentHandle = CONFIG.defaultHandle;
  let currentName = CONFIG.defaultName;
  let currentAvatarUrl = CONFIG.fallbackAvatar;
  let spotifyState = null;
  let activityStartMs = null;
  let restInFlight = false;
  let toastTimer = null;
  let lastFocusedEl = null;
  let hasEntered = false;
  let enteredAt = 0;

  /* ========================================================================
     Phát hiện cấu hình máy & trạng thái hiệu ứng
     ======================================================================== */

  function detectInitialTier() {
    const cores = navigator.hardwareConcurrency || 4;
    const mem = navigator.deviceMemory || 4;
    const saveData = Boolean(navigator.connection && navigator.connection.saveData);
    const isSmall = window.innerWidth <= 768 || !finePointerQuery.matches;

    if (saveData || mem <= 2 || (cores <= 2 && isSmall)) return "low";
    if (isSmall || mem <= 4) return "medium";
    return "high";
  }

  let perfTier = detectInitialTier();
  let fxEnabled = !reducedMotionQuery.matches;
  try {
    const savedFx = window.localStorage.getItem(CONFIG.fxStorageKey);
    if (savedFx === "off") fxEnabled = false;
    if (savedFx === "on" && !reducedMotionQuery.matches) fxEnabled = true;
  } catch {
    // Bỏ qua nếu localStorage bị chặn
  }

  function applyPerfTier(nextTier) {
    perfTier = nextTier;
    document.body.classList.toggle("perf-low", perfTier === "low");
    if (perfTier === "low") tiltController.reset(true);
  }

  /* ========================================================================
     Helpers
     ======================================================================== */

  function safeUrl(raw, allowedHosts) {
    if (typeof raw !== "string" || !raw) return "";
    try {
      const parsed = new URL(raw);
      if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return "";
      if (allowedHosts && !allowedHosts.includes(parsed.hostname)) return "";
      return parsed.href;
    } catch {
      return "";
    }
  }

  function formatClock(date = new Date()) {
    try {
      return new Intl.DateTimeFormat("vi-VN", {
        hour: "2-digit",
        minute: "2-digit",
        hourCycle: "h23",
        timeZone: CONFIG.timezone,
      }).format(date);
    } catch {
      return "UTC+7";
    }
  }

  function formatDuration(ms) {
    const total = Math.max(0, Math.floor(ms / 1000));
    const hrs = Math.floor(total / 3600);
    const mins = Math.floor((total % 3600) / 60);
    const secs = total % 60;
    if (hrs > 0) return `${hrs}:${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
    return `${mins}:${String(secs).padStart(2, "0")}`;
  }

  function renderMemberSince() {
    const el = $("member-since");
    if (!el) return;
    try {
      const timestamp = Number((BigInt(CONFIG.discordId) >> 22n) + 1420070400000n);
      const parts = new Intl.DateTimeFormat("vi-VN", {
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
        timeZone: CONFIG.timezone,
      }).formatToParts(new Date(timestamp));
      const day = parts.find((p) => p.type === "day")?.value || "04";
      const month = parts.find((p) => p.type === "month")?.value || "10";
      const year = parts.find((p) => p.type === "year")?.value || "2023";
      el.textContent = `${day} Th${month}, ${year}`;
      el.dateTime = `${year}-${month}-${day}`;
    } catch {
      // Giữ nguyên giá trị mặc định trong HTML
    }
  }

  function setImageWithFallback(img, src, fallback, alt) {
    if (!img) return;
    img.onerror = () => {
      img.onerror = null;
      if (fallback) img.src = fallback;
      else img.hidden = true;
    };
    if (src) {
      img.src = src;
      img.hidden = false;
    } else if (fallback) {
      img.src = fallback;
    } else {
      img.hidden = true;
    }
    if (typeof alt === "string") img.alt = alt;
  }

  function showToast(message) {
    const el = $("toast");
    if (!el) return;
    window.clearTimeout(toastTimer);
    el.textContent = message;
    el.hidden = false;
    void el.offsetWidth;
    el.classList.add("is-visible");
    toastTimer = window.setTimeout(() => {
      el.classList.remove("is-visible");
      toastTimer = window.setTimeout(() => {
        el.hidden = true;
      }, 240);
    }, 2200);
  }

  async function copyText(text, successMsg, sourceEl) {
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
      } else {
        const area = document.createElement("textarea");
        area.value = text;
        area.setAttribute("readonly", "");
        area.style.position = "fixed";
        area.style.opacity = "0";
        document.body.appendChild(area);
        area.select();
        const ok = document.execCommand("copy");
        area.remove();
        if (!ok) throw new Error("Copy failed");
      }
      showToast(successMsg);
      if (sourceEl) atmosphere.burstAtElement(sourceEl, 14);
      return true;
    } catch {
      showToast(`Không thể tự sao chép: ${text}`);
      return false;
    }
  }

  /* ========================================================================
     Badges & Discord Presence (Lanyard REST + WebSocket)
     ======================================================================== */

  function renderBadges(flags) {
    const wrap = $("badges");
    if (!wrap) return;
    wrap.textContent = "";
    const num = Number(flags) || 0;
    let count = 0;

    for (const badge of DISCORD_BADGES) {
      if ((num & badge.bit) === 0) continue;
      const item = document.createElement("span");
      item.className = "badge-item";
      item.dataset.tooltip = badge.label;
      item.setAttribute("role", "img");
      item.setAttribute("aria-label", badge.label);

      const svg = document.createElementNS(SVG_NS, "svg");
      svg.setAttribute("viewBox", "0 0 24 24");
      svg.setAttribute("width", "15");
      svg.setAttribute("height", "15");
      svg.setAttribute("fill", badge.color);
      svg.setAttribute("aria-hidden", "true");

      const path = document.createElementNS(SVG_NS, "path");
      path.setAttribute("d", badge.path);
      svg.appendChild(path);
      item.appendChild(svg);
      wrap.appendChild(item);
      count += 1;
    }

    wrap.hidden = count === 0;
  }

  function resolveActivityAsset(asset, appId) {
    if (typeof asset !== "string" || !asset) return "";
    if (asset.startsWith("mp:external/")) {
      return safeUrl(`https://media.discordapp.net/external/${asset.slice("mp:external/".length)}`, [
        "media.discordapp.net",
      ]);
    }
    if (asset.startsWith("mp:")) {
      return safeUrl(`https://media.discordapp.net/${asset.slice(3)}`, ["media.discordapp.net"]);
    }
    if (appId && /^[0-9]+$/.test(String(appId)) && /^[A-Za-z0-9_-]+$/.test(asset)) {
      return `https://cdn.discordapp.com/app-assets/${appId}/${asset}.png?size=160`;
    }
    return "";
  }

  function setLiveTag(label, isError = false) {
    const tag = $("live-tag");
    if (!tag) return;
    tag.textContent = label;
    tag.classList.toggle("is-error", isError);
  }

  function paintSpotify(data) {
    const card = $("spotify-card");
    if (!card) return false;
    if (!data || typeof data.song !== "string" || typeof data.artist !== "string") {
      spotifyState = null;
      card.hidden = true;
      return false;
    }

    card.hidden = false;
    const titleEl = $("spotify-title");
    if (titleEl) {
      titleEl.textContent = data.song.slice(0, 180);
      const trackId = typeof data.track_id === "string" && /^[A-Za-z0-9]+$/.test(data.track_id) ? data.track_id : "";
      titleEl.href = trackId ? `https://open.spotify.com/track/${trackId}` : "https://open.spotify.com/";
    }
    const artistEl = $("spotify-artist");
    if (artistEl) artistEl.textContent = data.artist.slice(0, 180);

    setImageWithFallback(
      $("spotify-art"),
      safeUrl(data.album_art_url || "", ["i.scdn.co"]),
      CONFIG.fallbackAvatar,
      `Ảnh bìa ${data.song}`
    );

    const ts = data.timestamps;
    spotifyState =
      ts && Number.isFinite(ts.start) && Number.isFinite(ts.end) && ts.end > ts.start
        ? { start: ts.start, end: ts.end }
        : null;
    tickTimers();
    return true;
  }

  function paintActivity(activities) {
    const card = $("activity-card");
    if (!card) return false;
    const list = Array.isArray(activities) ? activities : [];
    const activity = list.find((item) => item && item.name && item.type !== 4 && item.type !== 2);

    if (!activity) {
      activityStartMs = null;
      card.hidden = true;
      return false;
    }

    card.hidden = false;
    const verbEl = $("activity-verb");
    if (verbEl) verbEl.textContent = ACTIVITY_VERBS[activity.type] || "ĐANG HOẠT ĐỘNG";

    const nameEl = $("activity-name");
    if (nameEl) nameEl.textContent = String(activity.name).slice(0, 120);

    const detailsEl = $("activity-details");
    if (detailsEl) {
      const text = activity.details ? String(activity.details).slice(0, 160) : "";
      detailsEl.textContent = text;
      detailsEl.hidden = !text;
    }

    const stateEl = $("activity-state");
    if (stateEl) {
      const text = activity.state ? String(activity.state).slice(0, 160) : "";
      stateEl.textContent = text;
      stateEl.hidden = !text;
    }

    const assets = activity.assets || {};
    const largeUrl = resolveActivityAsset(assets.large_image, activity.application_id);
    const smallUrl = resolveActivityAsset(assets.small_image, activity.application_id);
    const artWrap = $("activity-art-wrap");
    if (largeUrl) {
      if (artWrap) artWrap.hidden = false;
      setImageWithFallback($("activity-large-img"), largeUrl, "", assets.large_text || activity.name);
      setImageWithFallback($("activity-small-img"), smallUrl, "", assets.small_text || "");
    } else if (artWrap) {
      artWrap.hidden = true;
    }

    activityStartMs =
      activity.timestamps && Number.isFinite(activity.timestamps.start) ? activity.timestamps.start : null;
    tickTimers();
    return true;
  }

  function paintCustomStatus(activities) {
    const textEl = $("custom-status");
    const emojiEl = $("thought-emoji");
    const customEmojiEl = $("thought-custom-emoji");
    if (!textEl) return;

    const list = Array.isArray(activities) ? activities : [];
    const custom = list.find((item) => item && (item.type === 4 || item.name === "Custom Status"));

    if (emojiEl) {
      emojiEl.textContent = "";
      emojiEl.hidden = true;
    }
    if (customEmojiEl) customEmojiEl.hidden = true;

    if (custom && (custom.state || custom.emoji)) {
      if (custom.emoji) {
        if (custom.emoji.id && /^[0-9]+$/.test(String(custom.emoji.id)) && customEmojiEl) {
          const ext = custom.emoji.animated ? "gif" : "webp";
          setImageWithFallback(
            customEmojiEl,
            `https://cdn.discordapp.com/emojis/${custom.emoji.id}.${ext}?size=48`,
            "",
            custom.emoji.name || ""
          );
        } else if (custom.emoji.name && emojiEl) {
          emojiEl.textContent = String(custom.emoji.name).slice(0, 8);
          emojiEl.hidden = false;
        }
      }
      textEl.textContent = custom.state ? String(custom.state).slice(0, 140) : "";
      textEl.classList.add("is-plain");
    } else {
      textEl.textContent = CONFIG.defaultQuote;
      textEl.classList.remove("is-plain");
    }
  }

  function paintPresence(data) {
    if (!data || !data.discord_user || data.discord_user.id !== CONFIG.discordId) return;

    const user = data.discord_user;
    const status = STATUS_LABELS[data.discord_status] ? data.discord_status : "offline";
    currentName = String(user.display_name || user.global_name || user.username || CONFIG.defaultName).slice(0, 64);
    currentHandle = String(user.username || CONFIG.defaultHandle).slice(0, 64);

    const card = $("profile-card");
    if (card) card.dataset.status = status;

    const statusBadge = $("status-badge");
    if (statusBadge) {
      statusBadge.dataset.status = status;
      statusBadge.setAttribute("aria-label", STATUS_LABELS[status]);
      statusBadge.title = STATUS_LABELS[status];
    }

    const statusText = $("status-text");
    if (statusText) statusText.textContent = STATUS_LABELS[status];

    const nameEl = $("display-name");
    if (nameEl) nameEl.textContent = currentName;

    const handleEl = $("handle");
    if (handleEl) handleEl.textContent = `@${currentHandle}`;

    const avatarHash = user.avatar && /^[A-Za-z0-9_]+$/.test(user.avatar) ? user.avatar : "";
    currentAvatarUrl = avatarHash
      ? `https://cdn.discordapp.com/avatars/${CONFIG.discordId}/${avatarHash}.${avatarHash.startsWith("a_") ? "gif" : "png"}?size=256`
      : CONFIG.fallbackAvatar;
    setImageWithFallback($("avatar"), currentAvatarUrl, CONFIG.fallbackAvatar, `Ảnh đại diện của ${currentName}`);

    const deco = user.avatar_decoration_data;
    const decoEl = $("avatar-decoration");
    if (decoEl) {
      if (deco && typeof deco.asset === "string" && /^[A-Za-z0-9_]+$/.test(deco.asset)) {
        const passthrough = perfTier === "low" ? "false" : "true";
        setImageWithFallback(
          decoEl,
          `https://cdn.discordapp.com/avatar-decoration-presets/${deco.asset}.png?size=240&passthrough=${passthrough}`,
          "",
          ""
        );
      } else {
        decoEl.hidden = true;
      }
    }

    const guild = user.primary_guild;
    const guildTag = $("guild-tag");
    const guildBadge = $("guild-badge");
    const guildTagText = $("guild-tag-text");
    if (guildTag && guildTagText) {
      if (guild && guild.identity_enabled && guild.tag) {
        const cleanTag = String(guild.tag).slice(0, 10);
        guildTagText.textContent = cleanTag;
        guildTag.title = `Thẻ máy chủ ${cleanTag}`;
        if (
          guildBadge &&
          guild.identity_guild_id &&
          /^[0-9]+$/.test(String(guild.identity_guild_id)) &&
          guild.badge &&
          /^[A-Za-z0-9_]+$/.test(String(guild.badge))
        ) {
          setImageWithFallback(
            guildBadge,
            `https://cdn.discordapp.com/clan-badges/${guild.identity_guild_id}/${guild.badge}.png?size=32`,
            "",
            ""
          );
        } else if (guildBadge) {
          guildBadge.hidden = true;
        }
        guildTag.hidden = false;
      } else {
        guildTag.hidden = true;
      }
    }

    renderBadges(user.public_flags);

    const hasDesktop = Boolean(data.active_on_discord_desktop);
    const hasWeb = Boolean(data.active_on_discord_web);
    const hasMobile = Boolean(data.active_on_discord_mobile);
    const platWrap = $("platforms");
    const platDesktop = $("plat-desktop");
    const platWeb = $("plat-web");
    const platMobile = $("plat-mobile");
    if (platDesktop) platDesktop.hidden = !hasDesktop;
    if (platWeb) platWeb.hidden = !hasWeb;
    if (platMobile) platMobile.hidden = !hasMobile;
    if (platWrap) platWrap.hidden = !(hasDesktop || hasWeb || hasMobile);

    paintCustomStatus(data.activities);
    const hasSpotify = paintSpotify(data.listening_to_spotify ? data.spotify : null);
    const hasActivity = paintActivity(data.activities);

    const idleStrip = $("idle-strip");
    const idleText = $("idle-text");
    if (idleStrip) idleStrip.hidden = hasSpotify || hasActivity;
    if (idleText) {
      idleText.textContent =
        status === "offline"
          ? "Hiện đang ngoại tuyến · chưa có hoạt động"
          : "Đang nghỉ ngơi bên ấm trà · chưa có hoạt động";
    }
    tiltController.invalidate();
  }

  function tickTimers() {
    const now = Date.now();
    if (spotifyState) {
      const duration = spotifyState.end - spotifyState.start;
      const elapsed = Math.max(0, Math.min(duration, now - spotifyState.start));
      const ratio = duration > 0 ? elapsed / duration : 0;
      const fill = $("spotify-fill");
      if (fill) fill.style.transform = `scaleX(${ratio.toFixed(4)})`;
      const elEl = $("spotify-elapsed");
      const duEl = $("spotify-duration");
      if (elEl) elEl.textContent = formatDuration(elapsed);
      if (duEl) duEl.textContent = formatDuration(duration);
    }

    const actElapsed = $("activity-elapsed");
    if (actElapsed) {
      if (activityStartMs && now >= activityStartMs) {
        actElapsed.textContent = formatDuration(now - activityStartMs);
        actElapsed.hidden = false;
      } else {
        actElapsed.hidden = true;
      }
    }
  }

  async function fetchPresence(showFeedback = false) {
    if (restInFlight) return false;
    restInFlight = true;
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 8000);
    try {
      const res = await fetch(CONFIG.lanyardRest, {
        headers: { Accept: "application/json" },
        cache: "no-store",
        signal: controller.signal,
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = await res.json();
      if (!json || json.success !== true || !json.data) throw new Error("Invalid payload");
      paintPresence(json.data);
      if (!wsClient.connected) setLiveTag(`SYNC ${formatClock()}`);
      if (showFeedback) showToast("Đã làm mới trạng thái Discord");
      return true;
    } catch {
      const statusText = $("status-text");
      if (statusText && statusText.textContent === "Đang kết nối...") {
        statusText.textContent = "Chưa thể đồng bộ";
      }
      setLiveTag("OFFLINE", true);
      if (showFeedback) showToast("Chưa thể kết nối tới Lanyard");
      return false;
    } finally {
      window.clearTimeout(timeout);
      restInFlight = false;
    }
  }

  const wsClient = (() => {
    let socket = null;
    let heartbeat = null;
    let reconnectTimer = null;
    let backoff = 3000;
    let connected = false;

    function clearTimers() {
      window.clearInterval(heartbeat);
      window.clearTimeout(reconnectTimer);
      heartbeat = null;
      reconnectTimer = null;
    }

    function connect() {
      if (document.hidden || typeof WebSocket === "undefined") return;
      if (socket && (socket.readyState === WebSocket.OPEN || socket.readyState === WebSocket.CONNECTING)) return;

      try {
        socket = new WebSocket(CONFIG.lanyardWs);
      } catch {
        return;
      }

      socket.addEventListener("message", (event) => {
        let msg;
        try {
          msg = JSON.parse(event.data);
        } catch {
          return;
        }
        if (msg.op === 1 && msg.d && Number.isFinite(msg.d.heartbeat_interval)) {
          connected = true;
          backoff = 3000;
          setLiveTag("LIVE");
          socket.send(JSON.stringify({ op: 2, d: { subscribe_to_id: CONFIG.discordId } }));
          window.clearInterval(heartbeat);
          heartbeat = window.setInterval(() => {
            if (socket && socket.readyState === WebSocket.OPEN) {
              socket.send(JSON.stringify({ op: 3 }));
            }
          }, msg.d.heartbeat_interval);
        } else if (msg.op === 0 && (msg.t === "INIT_STATE" || msg.t === "PRESENCE_UPDATE")) {
          paintPresence(msg.d);
          setLiveTag("LIVE");
        }
      });

      socket.addEventListener("close", () => {
        connected = false;
        clearTimers();
        if (!document.hidden) {
          reconnectTimer = window.setTimeout(connect, backoff);
          backoff = Math.min(backoff * 1.8, 60000);
        }
      });

      socket.addEventListener("error", () => {
        connected = false;
      });
    }

    return {
      connect,
      get connected() {
        return connected;
      },
    };
  })();

  /* ========================================================================
     Trình phát nhạc nền (/assets/bau-troi-moi.mp3)
     ======================================================================== */

  const musicPlayer = (() => {
    const audio = $("bgm");
    const bar = $("music-bar");
    const toggleBtn = $("music-toggle");
    const muteBtn = $("music-mute");
    const volSlider = $("music-vol");
    const fillEl = $("music-fill");
    const seekEl = $("music-seek");
    const timeEl = $("music-time");

    let targetVolume = CONFIG.defaultVolume;
    let fadeTimer = null;
    let lastTimeText = "";

    try {
      const saved = parseFloat(window.localStorage.getItem(CONFIG.volStorageKey));
      if (Number.isFinite(saved) && saved >= 0 && saved <= 1) targetVolume = saved;
    } catch {
      // Bỏ qua
    }

    function saveVolume(val) {
      try {
        window.localStorage.setItem(CONFIG.volStorageKey, val.toFixed(2));
      } catch {
        // Bỏ qua
      }
    }

    function stopFade() {
      if (fadeTimer !== null) {
        window.clearInterval(fadeTimer);
        fadeTimer = null;
      }
    }

    function syncUi() {
      if (!audio) return;
      const playing = !audio.paused && !audio.ended;
      if (bar) bar.dataset.playing = String(playing);
      if (toggleBtn) toggleBtn.setAttribute("aria-label", playing ? "Tạm dừng nhạc" : "Phát nhạc");
      const muted = audio.muted || audio.volume === 0;
      if (muteBtn) {
        muteBtn.setAttribute("aria-pressed", String(muted));
        muteBtn.setAttribute("aria-label", muted ? "Bật tiếng" : "Tắt tiếng");
      }
      if (volSlider && document.activeElement !== volSlider) {
        volSlider.value = String(Math.round((audio.muted ? 0 : targetVolume) * 100));
      }
    }

    function syncProgress() {
      if (!audio) return;
      const cur = Number.isFinite(audio.currentTime) ? audio.currentTime : 0;
      const dur = Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : 0;
      const ratio = dur > 0 ? Math.max(0, Math.min(1, cur / dur)) : 0;
      if (fillEl) fillEl.style.transform = `scaleX(${ratio.toFixed(4)})`;
      if (seekEl) seekEl.setAttribute("aria-valuenow", String(Math.round(ratio * 100)));
      const text = formatDuration(cur * 1000);
      if (timeEl && text !== lastTimeText) {
        lastTimeText = text;
        timeEl.textContent = text;
      }
    }

    function startWithFade() {
      if (!audio) return;
      stopFade();
      audio.muted = false;
      const goal = targetVolume > 0.02 ? targetVolume : CONFIG.defaultVolume;
      targetVolume = goal;
      audio.volume = 0;

      const playPromise = audio.play();
      if (playPromise && typeof playPromise.then === "function") {
        playPromise
          .then(() => {
            const started = performance.now();
            const duration = 1200;
            fadeTimer = window.setInterval(() => {
              const t = Math.min(1, (performance.now() - started) / duration);
              const eased = 1 - Math.pow(1 - t, 3);
              audio.volume = Math.min(1, goal * eased);
              if (t >= 1) {
                stopFade();
                syncUi();
              }
            }, 35);
            syncUi();
          })
          .catch(() => {
            audio.volume = goal;
            syncUi();
            showToast("Nhấn nút phát để bật Bầu Trời Mới ♪");
          });
      } else {
        audio.volume = goal;
        syncUi();
      }
    }

    function toggle() {
      if (!audio) return;
      stopFade();
      if (audio.paused || audio.ended) {
        audio.muted = false;
        audio.volume = targetVolume > 0.02 ? targetVolume : CONFIG.defaultVolume;
        const p = audio.play();
        if (p && typeof p.catch === "function") {
          p.catch(() => showToast("Không thể phát tệp nhạc nền"));
        }
      } else {
        audio.pause();
      }
    }

    function init() {
      if (!audio) return;
      audio.volume = targetVolume;
      if (volSlider) volSlider.value = String(Math.round(targetVolume * 100));
      syncUi();

      audio.addEventListener("play", syncUi);
      audio.addEventListener("pause", syncUi);
      audio.addEventListener("timeupdate", syncProgress);
      audio.addEventListener("loadedmetadata", syncProgress);
      audio.addEventListener("error", () => {
        showToast("Không tải được nhạc nền");
        syncUi();
      });

      toggleBtn?.addEventListener("click", (e) => {
        toggle();
        atmosphere.burstAtElement(e.currentTarget, 10);
      });

      muteBtn?.addEventListener("click", () => {
        stopFade();
        audio.muted = !audio.muted;
        if (!audio.muted && targetVolume <= 0.01) {
          targetVolume = CONFIG.defaultVolume;
          audio.volume = targetVolume;
        }
        syncUi();
      });

      volSlider?.addEventListener("input", () => {
        stopFade();
        const v = Math.max(0, Math.min(1, Number(volSlider.value) / 100));
        targetVolume = v;
        audio.muted = v === 0;
        audio.volume = v;
        saveVolume(v);
        syncUi();
      });

      seekEl?.addEventListener("click", (e) => {
        if (!Number.isFinite(audio.duration) || audio.duration <= 0) return;
        const rect = seekEl.getBoundingClientRect();
        const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
        audio.currentTime = ratio * audio.duration;
        syncProgress();
      });

      seekEl?.addEventListener("keydown", (e) => {
        if (!Number.isFinite(audio.duration) || audio.duration <= 0) return;
        if (e.key === "ArrowRight") {
          audio.currentTime = Math.min(audio.duration, audio.currentTime + 5);
          syncProgress();
        } else if (e.key === "ArrowLeft") {
          audio.currentTime = Math.max(0, audio.currentTime - 5);
          syncProgress();
        }
      });
    }

    return { init, startWithFade, toggle };
  })();

  /* ========================================================================
     Canvas 2D Sprite Engine — Hiệu ứng rơi mượt 60–120fps
     ======================================================================== */

  const atmosphere = (() => {
    const canvas = $("atmosphere");
    const ctx = canvas ? canvas.getContext("2d", { alpha: true }) : null;
    if (!canvas || !ctx) {
      return {
        rebuild() {},
        tick() {},
        burstAt() {},
        burstAtElement() {},
        enterFlurry() {},
        clear() {},
        active: false,
      };
    }

    // Tạo sẵn các sprite offscreen 1 lần duy nhất (không vẽ path/gradient mỗi frame)
    function makeCanvas(size) {
      const c = document.createElement("canvas");
      c.width = size;
      c.height = size;
      return c;
    }

    function bakeLeafSprite(bodyColor, veinColor, shape = "leaf") {
      const size = 32;
      const c = makeCanvas(size);
      const g = c.getContext("2d");
      g.translate(16, 16);

      g.fillStyle = bodyColor;
      g.beginPath();
      if (shape === "petal") {
        g.moveTo(0, -11);
        g.bezierCurveTo(9, -6, 9, 6, 0, 11);
        g.bezierCurveTo(-9, 6, -9, -6, 0, -11);
      } else {
        g.moveTo(0, -13);
        g.quadraticCurveTo(9.5, -2, 0, 13);
        g.quadraticCurveTo(-9.5, -2, 0, -13);
      }
      g.fill();

      g.strokeStyle = veinColor;
      g.lineWidth = 1.1;
      g.lineCap = "round";
      g.beginPath();
      g.moveTo(0, -8);
      g.lineTo(0, 9);
      g.stroke();
      return c;
    }

    function bakeGlowSprite(rgb) {
      const size = 20;
      const c = makeCanvas(size);
      const g = c.getContext("2d");
      const grad = g.createRadialGradient(10, 10, 0.5, 10, 10, 9.5);
      grad.addColorStop(0, `rgba(${rgb}, 1)`);
      grad.addColorStop(0.32, `rgba(${rgb}, 0.52)`);
      grad.addColorStop(0.68, `rgba(${rgb}, 0.12)`);
      grad.addColorStop(1, `rgba(${rgb}, 0)`);
      g.fillStyle = grad;
      g.fillRect(0, 0, size, size);
      return c;
    }

    function bakeFlakeSprite() {
      const size = 16;
      const c = makeCanvas(size);
      const g = c.getContext("2d");
      const grad = g.createRadialGradient(8, 8, 0.5, 8, 8, 7.5);
      grad.addColorStop(0, "rgba(232, 244, 255, 0.92)");
      grad.addColorStop(0.5, "rgba(202, 226, 248, 0.3)");
      grad.addColorStop(1, "rgba(202, 226, 248, 0)");
      g.fillStyle = grad;
      g.fillRect(0, 0, size, size);
      return c;
    }

    function bakeStarSprite(color) {
      const size = 20;
      const c = makeCanvas(size);
      const g = c.getContext("2d");
      g.translate(10, 10);
      g.fillStyle = color;
      g.beginPath();
      for (let i = 0; i < 4; i += 1) {
        const a = (i * Math.PI) / 2;
        g.lineTo(Math.cos(a) * 8.5, Math.sin(a) * 8.5);
        g.lineTo(Math.cos(a + Math.PI / 4) * 2, Math.sin(a + Math.PI / 4) * 2);
      }
      g.closePath();
      g.fill();
      return c;
    }

    const leafSprites = [
      bakeLeafSprite("rgba(126, 196, 146, 0.95)", "rgba(218, 247, 226, 0.65)", "leaf"),
      bakeLeafSprite("rgba(78, 152, 102, 0.92)", "rgba(176, 226, 191, 0.55)", "leaf"),
      bakeLeafSprite("rgba(198, 234, 210, 0.88)", "rgba(255, 255, 255, 0.55)", "petal"),
      bakeLeafSprite("rgba(142, 154, 255, 0.88)", "rgba(220, 225, 255, 0.55)", "petal"),
      bakeLeafSprite("rgba(227, 177, 128, 0.9)", "rgba(255, 232, 206, 0.55)", "leaf"),
    ];

    const moteSprites = [
      bakeGlowSprite("142, 154, 255"),
      bakeGlowSprite("132, 206, 154"),
      bakeGlowSprite("230, 176, 128"),
    ];

    const flakeSprite = bakeFlakeSprite();
    const starSprites = [
      bakeStarSprite("rgba(156, 168, 255, 0.95)"),
      bakeStarSprite("rgba(144, 216, 166, 0.95)"),
      bakeStarSprite("rgba(244, 198, 154, 0.95)"),
    ];

    const TIER_COUNTS = {
      high: { leaves: 34, motes: 44, flakes: 22 },
      medium: { leaves: 22, motes: 28, flakes: 14 },
      low: { leaves: 14, motes: 16, flakes: 8 },
    };

    const MAX_SPARKS = 80;
    const pointer = { x: -9999, y: -9999, active: false };

    let width = 0;
    let height = 0;
    let dpr = 1;
    let elapsed = 0;
    let leaves = [];
    let motes = [];
    let flakes = [];
    const sparks = [];

    function spawnLeaf(randomY) {
      const depth = 0.55 + Math.random() * 0.72; // xa -> gần
      const size = (11 + Math.random() * 11) * depth;
      return {
        x: Math.random() * (width + 60) - 30,
        y: randomY ? Math.random() * height : -size - Math.random() * 40,
        vx: (8 + Math.random() * 18) * depth * (Math.random() < 0.78 ? 1 : -0.45),
        vy: (24 + Math.random() * 38) * depth,
        ix: 0,
        iy: 0,
        size,
        depth,
        angle: Math.random() * Math.PI * 2,
        spin: (Math.random() - 0.5) * 1.5,
        flutter: Math.random() * Math.PI * 2,
        flutterSpeed: 1.6 + Math.random() * 2.2,
        sway: Math.random() * Math.PI * 2,
        swayAmp: (14 + Math.random() * 26) * depth,
        alpha: (0.28 + Math.random() * 0.34) * Math.min(1, depth + 0.12),
        sprite: leafSprites[Math.floor(Math.random() * leafSprites.length)],
      };
    }

    function spawnMote(randomY, idx) {
      const size = 6 + Math.random() * 10;
      return {
        x: Math.random() * width,
        y: randomY ? Math.random() * height : -size - Math.random() * 20,
        vx: (Math.random() - 0.4) * 14,
        vy: 14 + Math.random() * 26,
        size,
        phase: Math.random() * Math.PI * 2,
        speed: 1.2 + Math.random() * 1.9,
        baseAlpha: 0.34 + Math.random() * 0.42,
        sprite: idx % 7 === 0 ? starSprites[idx % starSprites.length] : moteSprites[idx % moteSprites.length],
      };
    }

    function spawnFlake(randomY) {
      const size = 4 + Math.random() * 7;
      return {
        x: Math.random() * width,
        y: randomY ? Math.random() * height : -size - Math.random() * 24,
        vx: (Math.random() - 0.32) * 12,
        vy: 28 + Math.random() * 42,
        size,
        alpha: 0.2 + Math.random() * 0.28,
      };
    }

    function rebuild() {
      // Giữ DPR canvas = 1 cho các hạt rơi mềm để giảm 2.25x–9x băng thông GPU trên màn Retina/điện thoại
      dpr = 1;
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.max(1, width);
      canvas.height = Math.max(1, height);

      const target = TIER_COUNTS[perfTier] || TIER_COUNTS.medium;

      while (leaves.length < target.leaves) leaves.push(spawnLeaf(true));
      if (leaves.length > target.leaves) leaves.length = target.leaves;

      while (motes.length < target.motes) motes.push(spawnMote(true, motes.length));
      if (motes.length > target.motes) motes.length = target.motes;

      while (flakes.length < target.flakes) flakes.push(spawnFlake(true));
      if (flakes.length > target.flakes) flakes.length = target.flakes;
    }

    function addSpark(x, y, vx, vy, size, decay, sprite) {
      if (sparks.length >= MAX_SPARKS) return;
      sparks.push({ x, y, vx, vy, size, life: 1, decay, sprite });
    }

    function burstAt(x, y, count = 14) {
      if (!fxEnabled || reducedMotionQuery.matches) return;
      const n = perfTier === "low" ? Math.ceil(count * 0.55) : count;
      for (let i = 0; i < n; i += 1) {
        const angle = (Math.PI * 2 * i) / n + (Math.random() - 0.5) * 0.45;
        const speed = 55 + Math.random() * 145;
        const useStar = i % 3 === 0;
        addSpark(
          x,
          y,
          Math.cos(angle) * speed,
          Math.sin(angle) * speed,
          useStar ? 8 + Math.random() * 6 : 6 + Math.random() * 6,
          1.3 + Math.random() * 0.9,
          useStar ? starSprites[i % starSprites.length] : moteSprites[i % moteSprites.length]
        );
      }
      kickLoop();
    }

    function burstAtElement(el, count = 14) {
      if (!el) return;
      const r = el.getBoundingClientRect();
      burstAt(r.left + r.width * 0.5, r.top + r.height * 0.5, count);
    }

    function enterFlurry(x, y) {
      if (!fxEnabled || reducedMotionQuery.matches) return;
      burstAt(x, y, 22);
      // Thổi nhẹ làn gió tản ra từ điểm nhấn vào trang
      for (let i = 0; i < leaves.length; i += 1) {
        const l = leaves[i];
        const dx = l.x - x;
        const dy = l.y - y;
        const dSq = dx * dx + dy * dy;
        if (dSq > 1 && dSq < 180000) {
          const dist = Math.sqrt(dSq);
          const push = (1 - dist / 424) * 140 * l.depth;
          l.ix += (dx / dist) * push;
          l.iy += (dy / dist) * push;
        }
      }
    }

    function clear() {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      sparks.length = 0;
    }

    function tick(dt) {
      elapsed += dt;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);

      const gust = Math.sin(elapsed * 0.42) * 16 + Math.sin(elapsed * 1.07) * 6;
      const usePointer = pointer.active && perfTier !== "low";
      const px = pointer.x;
      const py = pointer.y;
      const drag = Math.exp(-3.4 * dt);

      // 1. Lớp không xoay: hạt tuyết sương mờ + đom đóm lấp lánh
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      for (let i = 0; i < flakes.length; i += 1) {
        const f = flakes[i];
        f.x += (f.vx + gust * 0.35) * dt;
        f.y += f.vy * dt;
        if (f.y > height + 14) {
          f.y = -12;
          f.x = Math.random() * width;
        } else if (f.x > width + 14) {
          f.x = -12;
        } else if (f.x < -14) {
          f.x = width + 12;
        }
        const half = f.size * 0.5;
        ctx.globalAlpha = f.alpha;
        ctx.drawImage(flakeSprite, f.x - half, f.y - half, f.size, f.size);
      }

      for (let i = 0; i < motes.length; i += 1) {
        const m = motes[i];
        m.phase += m.speed * dt;
        m.x += (m.vx + Math.sin(m.phase) * 8 + gust * 0.2) * dt;
        m.y += m.vy * dt;

        if (m.y > height + 14) {
          m.y = -12;
          m.x = Math.random() * width;
        } else if (m.x > width + 14) {
          m.x = -12;
        } else if (m.x < -14) {
          m.x = width + 12;
        }

        const half = m.size * 0.5;
        ctx.globalAlpha = m.baseAlpha * (0.48 + 0.52 * Math.sin(m.phase * 1.5));
        ctx.drawImage(m.sprite, m.x - half, m.y - half, m.size, m.size);
      }

      // 2. Lớp tia sáng khi nhấn / sao chép (swap-and-pop, không splice)
      let sIdx = sparks.length - 1;
      while (sIdx >= 0) {
        const s = sparks[sIdx];
        s.life -= s.decay * dt;
        if (s.life <= 0) {
          sparks[sIdx] = sparks[sparks.length - 1];
          sparks.pop();
          sIdx -= 1;
          continue;
        }
        s.x += s.vx * dt;
        s.y += s.vy * dt;
        s.vx *= drag;
        s.vy = s.vy * drag + 18 * dt;
        const sz = s.size * (0.45 + 0.55 * s.life);
        const half = sz * 0.5;
        ctx.globalAlpha = s.life;
        ctx.drawImage(s.sprite, s.x - half, s.y - half, sz, sz);
        sIdx -= 1;
      }

      // 3. Lớp lá trà & cánh hoa rơi lật 3D (setTransform trực tiếp, không save/restore)
      for (let i = 0; i < leaves.length; i += 1) {
        const l = leaves[i];
        l.sway += 1.05 * dt;
        l.flutter += l.flutterSpeed * dt;
        l.angle += l.spin * dt;

        if (usePointer && l.depth > 0.62) {
          const dx = l.x - px;
          const dy = l.y - py;
          const dSq = dx * dx + dy * dy;
          if (dSq < 11500 && dSq > 4) {
            const dist = Math.sqrt(dSq);
            const force = (1 - dist / 107) * 280 * dt;
            l.ix += (dx / dist) * force;
            l.iy += (dy / dist) * force;
          }
        }

        l.ix *= drag;
        l.iy *= drag;
        l.x += (l.vx + gust * l.depth + Math.sin(l.sway) * l.swayAmp + l.ix) * dt;
        l.y += (l.vy + l.iy) * dt;

        if (l.y > height + l.size + 16) {
          leaves[i] = spawnLeaf(false);
          continue;
        }
        if (l.x > width + l.size + 28) l.x = -l.size - 14;
        else if (l.x < -l.size - 28) l.x = width + l.size + 14;

        const cosA = Math.cos(l.angle);
        const sinA = Math.sin(l.angle);
        const sx = 0.28 + 0.72 * Math.abs(Math.cos(l.flutter));
        const sy = 0.78 + 0.22 * Math.sin(l.flutter * 0.7);
        const half = l.size * 0.5;

        ctx.setTransform(
          cosA * sx * dpr,
          sinA * sx * dpr,
          -sinA * sy * dpr,
          cosA * sy * dpr,
          l.x * dpr,
          l.y * dpr
        );
        ctx.globalAlpha = l.alpha * (0.72 + 0.28 * sx);
        ctx.drawImage(l.sprite, -half, -half, l.size, l.size);
      }

      ctx.globalAlpha = 1;
    }

    let resizeTimer = null;
    window.addEventListener(
      "resize",
      () => {
        window.clearTimeout(resizeTimer);
        resizeTimer = window.setTimeout(() => {
          applyPerfTier(perfTier === "low" ? "low" : detectInitialTier());
          rebuild();
        }, 140);
      },
      { passive: true }
    );

    if (finePointerQuery.matches) {
      window.addEventListener(
        "pointermove",
        (e) => {
          pointer.x = e.clientX;
          pointer.y = e.clientY;
          pointer.active = true;
        },
        { passive: true }
      );
      window.addEventListener("pointerleave", () => {
        pointer.active = false;
      });
    }

    return {
      rebuild,
      tick,
      burstAt,
      burstAtElement,
      enterFlurry,
      clear,
      get active() {
        return fxEnabled && !reducedMotionQuery.matches;
      },
    };
  })();

  /* ========================================================================
     3D Card Tilt & Glare (cache rect, chỉ ghi translate3d/rotate, 0 layout)
     ======================================================================== */

  const tiltController = (() => {
    const card = $("profile-card");
    const glare = $("card-glare");
    const bannerImg = document.querySelector(".banner-img");
    if (!card) return { tick() {}, reset() {}, invalidate() {}, active: false };

    let rect = null;
    let targetRx = 0;
    let targetRy = 0;
    let curRx = 0;
    let curRy = 0;
    let glareX = 220;
    let glareY = 160;
    let targetGlareX = 220;
    let targetGlareY = 160;
    let animating = false;

    function canTilt() {
      return (
        hasEntered &&
        fxEnabled &&
        perfTier !== "low" &&
        !reducedMotionQuery.matches &&
        finePointerQuery.matches &&
        !document.body.classList.contains("modal-open")
      );
    }

    function invalidate() {
      rect = null;
    }

    function reset(immediate = false) {
      targetRx = 0;
      targetRy = 0;
      if (glare) glare.style.opacity = "0";
      if (immediate) {
        curRx = 0;
        curRy = 0;
        animating = false;
        card.style.transform = "";
        if (bannerImg) bannerImg.style.transform = "scale(1.02)";
      } else if (Math.abs(curRx) > 0.01 || Math.abs(curRy) > 0.01) {
        animating = true;
        kickLoop();
      }
    }

    function tick(dt) {
      if (!animating) return;
      const k = 1 - Math.exp(-10.5 * dt);
      curRx += (targetRx - curRx) * k;
      curRy += (targetRy - curRy) * k;
      glareX += (targetGlareX - glareX) * k;
      glareY += (targetGlareY - glareY) * k;

      card.style.transform = `rotateX(${curRx.toFixed(3)}deg) rotateY(${curRy.toFixed(3)}deg)`;
      if (bannerImg) {
        bannerImg.style.transform = `translate3d(${(-curRy * 1.1).toFixed(2)}px, ${(curRx * 1.0).toFixed(2)}px, 0) scale(1.03)`;
      }
      if (glare) {
        glare.style.transform = `translate3d(${glareX.toFixed(1)}px, ${glareY.toFixed(1)}px, 0)`;
      }

      if (
        Math.abs(targetRx - curRx) < 0.015 &&
        Math.abs(targetRy - curRy) < 0.015 &&
        Math.abs(targetGlareX - glareX) < 0.4 &&
        Math.abs(targetGlareY - glareY) < 0.4
      ) {
        animating = false;
        if (targetRx === 0 && targetRy === 0) {
          card.style.transform = "";
          if (bannerImg) bannerImg.style.transform = "scale(1.02)";
        }
      }
    }

    card.addEventListener("pointerenter", () => {
      if (!canTilt()) return;
      rect = card.getBoundingClientRect();
      if (glare) glare.style.opacity = "1";
    });

    card.addEventListener(
      "pointermove",
      (e) => {
        if (!canTilt()) return;
        if (!rect) rect = card.getBoundingClientRect();
        const lx = e.clientX - rect.left;
        const ly = e.clientY - rect.top;
        const px = lx / rect.width;
        const py = ly / rect.height;
        targetRy = (px - 0.5) * 9.5;
        targetRx = (0.5 - py) * 8.5;
        targetGlareX = lx;
        targetGlareY = ly;
        if (!animating) {
          animating = true;
          kickLoop();
        }
      },
      { passive: true }
    );

    card.addEventListener("pointerleave", () => {
      rect = null;
      reset(false);
    });

    window.addEventListener("resize", invalidate, { passive: true });
    window.addEventListener("scroll", invalidate, { passive: true });

    return {
      tick,
      reset,
      invalidate,
      get active() {
        return animating;
      },
    };
  })();

  /* ========================================================================
     Màn hình chờ tải & nhấn để vào (Enter Gate)
     ======================================================================== */

  const enterGate = (() => {
    const gate = $("enter-gate");
    const ringFill = $("gate-ring-fill");
    const barFill = $("loader-fill");
    const pctEl = $("loader-pct");
    const labelEl = $("loader-label");
    const promptEl = $("gate-prompt");
    const enterBtn = $("gate-enter-btn");
    const silentBtn = $("gate-silent-btn");
    const rippleEl = $("gate-ripple");

    const RING_CIRC = 220;
    let progress = 0;
    let target = 0.14;
    let state = "loading"; // loading | ready | entering | done
    let startedAt = 0;
    let lastPctText = "";

    function bumpTarget(value, label) {
      if (state !== "loading") return;
      if (value > target) target = Math.min(1, value);
      if (label && labelEl && target < 0.99) labelEl.textContent = label;
    }

    function renderProgress(val) {
      const clamped = Math.max(0, Math.min(1, val));
      if (ringFill) ringFill.style.strokeDashoffset = (RING_CIRC * (1 - clamped)).toFixed(2);
      if (barFill) barFill.style.transform = `scaleX(${clamped.toFixed(4)})`;
      const pctStr = `${Math.round(clamped * 100)}%`;
      if (pctEl && pctStr !== lastPctText) {
        lastPctText = pctStr;
        pctEl.textContent = pctStr;
      }
      if (labelEl) {
        if (clamped >= 0.98) labelEl.textContent = "Hoàn tất";
        else if (clamped >= 0.52) labelEl.textContent = "Đang tải hồ sơ...";
      }
    }

    function markReady() {
      if (state !== "loading" || !gate) return;
      state = "ready";
      renderProgress(1);
      gate.dataset.state = "ready";
      if (promptEl) promptEl.setAttribute("aria-hidden", "false");
      if (enterBtn) enterBtn.tabIndex = 0;
      if (silentBtn) silentBtn.tabIndex = 0;
    }

    function tick(dt) {
      if (state !== "loading") return;
      const elapsed = performance.now() - startedAt;
      // Giữ nhịp mượt tối thiểu ~680ms để thanh tải không bị chớp giật
      const timeCap = Math.min(1, elapsed / 680);
      const effectiveTarget = target >= 1 ? timeCap : Math.min(target, timeCap + 0.12);
      const k = 1 - Math.exp(-8.5 * dt);
      progress += (effectiveTarget - progress) * k;
      if (effectiveTarget >= 0.999 && progress > 0.988) {
        markReady();
      } else {
        renderProgress(progress);
      }
    }

    function enter(withMusic, clientX, clientY) {
      if (state !== "ready" || !gate) return;
      state = "entering";
      hasEntered = true;
      enteredAt = performance.now();

      const rx = Number.isFinite(clientX) ? clientX : window.innerWidth * 0.5;
      const ry = Number.isFinite(clientY) ? clientY : window.innerHeight * 0.5;

      if (rippleEl && fxEnabled && !reducedMotionQuery.matches) {
        rippleEl.style.left = `${rx}px`;
        rippleEl.style.top = `${ry}px`;
        rippleEl.classList.add("is-active");
      }

      if (withMusic) {
        musicPlayer.startWithFade();
      }

      atmosphere.enterFlurry(rx, ry);
      gate.dataset.state = "entering";
      document.body.classList.remove("gate-active");
      document.body.classList.add("is-entered");
      tiltController.invalidate();

      // Kết nối WebSocket ngay sau khi vào (giảm tải trong lúc đang tải splash)
      wsClient.connect();

      const hideDelay = reducedMotionQuery.matches ? 40 : 560;
      window.setTimeout(() => {
        state = "done";
        gate.hidden = true;
        if (rippleEl) rippleEl.classList.remove("is-active");
        kickLoop();
      }, hideDelay);
    }

    function init(presencePromise) {
      if (!gate) {
        state = "done";
        hasEntered = true;
        document.body.classList.remove("gate-active");
        document.body.classList.add("is-entered");
        wsClient.connect();
        return;
      }

      startedAt = performance.now();
      renderProgress(0.06);

      if (reducedMotionQuery.matches) {
        target = 1;
        progress = 1;
        markReady();
      } else {
        let fontsDone = false;
        let imgDone = false;
        let dataDone = false;

        const recompute = () => {
          const score = 0.16 + (fontsDone ? 0.28 : 0) + (imgDone ? 0.3 : 0) + (dataDone ? 0.26 : 0);
          bumpTarget(score);
        };

        if (document.fonts && document.fonts.ready) {
          document.fonts.ready.then(() => {
            fontsDone = true;
            recompute();
          });
        } else {
          fontsDone = true;
        }

        const banner = document.querySelector(".banner-img");
        if (banner && !banner.complete) {
          const finishImg = () => {
            imgDone = true;
            recompute();
          };
          banner.addEventListener("load", finishImg, { once: true });
          banner.addEventListener("error", finishImg, { once: true });
        } else {
          imgDone = true;
        }

        Promise.race([
          presencePromise,
          new Promise((resolve) => window.setTimeout(resolve, 900)),
        ]).finally(() => {
          dataDone = true;
          recompute();
        });

        // Chốt an toàn tuyệt đối để không bao giờ bị kẹt màn hình chờ
        window.setTimeout(() => {
          fontsDone = true;
          imgDone = true;
          dataDone = true;
          recompute();
        }, 2100);

        recompute();
        kickLoop();
      }

      silentBtn?.addEventListener("click", (e) => {
        e.stopPropagation();
        enter(false, e.clientX || window.innerWidth * 0.5, e.clientY || window.innerHeight * 0.5);
      });

      enterBtn?.addEventListener("click", (e) => {
        e.stopPropagation();
        enter(true, e.clientX || window.innerWidth * 0.5, e.clientY || window.innerHeight * 0.5);
      });

      gate.addEventListener("click", (e) => {
        if (state !== "ready") return;
        enter(true, e.clientX, e.clientY);
      });

      document.addEventListener("keydown", (e) => {
        if (state !== "ready") return;
        if (e.target === silentBtn) return;
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          enter(true, window.innerWidth * 0.5, window.innerHeight * 0.5);
        }
      });
    }

    return {
      init,
      tick,
      get animating() {
        return state === "loading";
      },
    };
  })();

  /* ========================================================================
     Vòng lặp requestAnimationFrame hợp nhất + bộ giám sát FPS tự giảm tải
     ======================================================================== */

  let loopRaf = 0;
  let lastFrameMs = 0;
  let fpsSampleCount = 0;
  let fpsSampleSum = 0;
  let lowFpsStrikes = 0;

  function resetWatchdog() {
    fpsSampleCount = 0;
    fpsSampleSum = 0;
    lowFpsStrikes = 0;
  }

  function needsLoop() {
    return !document.hidden && (atmosphere.active || tiltController.active || enterGate.animating);
  }

  function mainLoop(now) {
    if (!needsLoop()) {
      loopRaf = 0;
      lastFrameMs = 0;
      return;
    }

    const rawDt = lastFrameMs ? (now - lastFrameMs) / 1000 : 1 / 60;
    lastFrameMs = now;
    const dt = rawDt > 0.05 ? 0.05 : rawDt < 0.001 ? 1 / 60 : rawDt;

    if (enterGate.animating) enterGate.tick(dt);
    if (atmosphere.active) atmosphere.tick(dt);
    if (tiltController.active) tiltController.tick(dt);

    // Giám sát FPS nhẹ sau khi vào trang 1.8s (bỏ qua khung chuyển tab rawDt > 0.12s)
    if (hasEntered && atmosphere.active && perfTier !== "low" && now - enteredAt > 1800 && rawDt < 0.12) {
      fpsSampleSum += rawDt;
      fpsSampleCount += 1;
      if (fpsSampleCount >= 32) {
        const avg = fpsSampleSum / fpsSampleCount;
        fpsSampleSum = 0;
        fpsSampleCount = 0;
        if (avg > 0.026) {
          lowFpsStrikes += 1;
          if (lowFpsStrikes >= 2) {
            lowFpsStrikes = 0;
            const next = perfTier === "high" ? "medium" : "low";
            applyPerfTier(next);
            atmosphere.rebuild();
          }
        } else {
          lowFpsStrikes = 0;
        }
      }
    }

    loopRaf = window.requestAnimationFrame(mainLoop);
  }

  function kickLoop() {
    if (!loopRaf && needsLoop()) {
      lastFrameMs = 0;
      loopRaf = window.requestAnimationFrame(mainLoop);
    }
  }

  function stopLoop() {
    if (loopRaf) {
      window.cancelAnimationFrame(loopRaf);
      loopRaf = 0;
    }
    lastFrameMs = 0;
    resetWatchdog();
  }

  /* ========================================================================
     Discord Component Embed Live Preview (đọc trực tiếp từ <head>)
     ======================================================================== */

  const ALLOWED_TYPES = new Set([1, 2, 9, 10, 11, 12, 14, 17]);
  const ALLOWED_BUTTON_KEYS = new Set(["id", "type", "url", "style", "label", "emoji", "disabled"]);

  function validateEmbedPayload(rawText) {
    const bytes = new TextEncoder().encode(rawText).length;
    if (bytes > 3000) return { ok: false, bytes, count: 0, error: `Vượt quá giới hạn 3.000 bytes (${bytes} bytes).` };

    let parsed;
    try {
      parsed = JSON.parse(rawText);
    } catch (err) {
      return { ok: false, bytes, count: 0, error: `JSON không hợp lệ: ${err.message}` };
    }

    const keys = parsed && typeof parsed === "object" ? Object.keys(parsed) : [];
    if (keys.length !== 1 || keys[0] !== "component" || !parsed.component || parsed.component.type !== 17) {
      return { ok: false, bytes, count: 0, error: 'Root phải chỉ chứa duy nhất key "component" với type: 17 (Container).' };
    }

    let count = 0;
    function walk(node, isRoot = false) {
      if (!node || typeof node !== "object" || !ALLOWED_TYPES.has(node.type)) {
        throw new Error(`Loại component không được hỗ trợ: ${node?.type}`);
      }
      if (!isRoot && node.type === 17) throw new Error("Không được lồng Container (type 17) bên trong Container.");
      count += 1;
      if (count > 40) throw new Error("Vượt quá giới hạn 40 components.");

      if (node.type === 2) {
        if (node.style !== 5) throw new Error("Button trong link preview bắt buộc style: 5 (link).");
        for (const k of Object.keys(node)) {
          if (!ALLOWED_BUTTON_KEYS.has(k)) throw new Error(`Button chứa khóa không hợp lệ: "${k}".`);
        }
        if (!safeUrl(node.url)) throw new Error("Button thiếu URL http(s) hợp lệ.");
      }
      if (node.type === 11 && !safeUrl(node.media?.url)) throw new Error("Thumbnail thiếu media.url http(s) hợp lệ.");
      if (Array.isArray(node.components)) node.components.forEach((child) => walk(child, false));
      if (node.accessory) walk(node.accessory, false);
    }

    try {
      walk(parsed.component, true);
    } catch (err) {
      return { ok: false, bytes, count, error: err.message };
    }

    return { ok: true, bytes, count, data: parsed.component };
  }

  function appendDiscordInline(parent, text) {
    const tokenRe = /\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)|\*\*([^*]+)\*\*|\*([^*]+)\*/g;
    let lastIndex = 0;
    let match;
    while ((match = tokenRe.exec(text)) !== null) {
      if (match.index > lastIndex) parent.appendChild(document.createTextNode(text.slice(lastIndex, match.index)));
      if (match[1] && match[2]) {
        const href = safeUrl(match[2]);
        if (href) {
          const a = document.createElement("a");
          a.className = "dc-inline-link";
          a.href = href;
          a.target = "_blank";
          a.rel = "noopener noreferrer";
          a.textContent = match[1];
          parent.appendChild(a);
        } else {
          parent.appendChild(document.createTextNode(match[1]));
        }
      } else if (match[3]) {
        const strong = document.createElement("strong");
        strong.textContent = match[3];
        parent.appendChild(strong);
      } else if (match[4]) {
        const em = document.createElement("em");
        em.textContent = match[4];
        parent.appendChild(em);
      }
      lastIndex = tokenRe.lastIndex;
    }
    if (lastIndex < text.length) parent.appendChild(document.createTextNode(text.slice(lastIndex)));
  }

  function renderTextDisplay(content) {
    const frag = document.createDocumentFragment();
    const lines = String(content || "").split("\n");
    for (const line of lines) {
      let el;
      let body = line;
      if (line.startsWith("### ")) { el = document.createElement("h5"); el.className = "dc-h3"; body = line.slice(4); }
      else if (line.startsWith("## ")) { el = document.createElement("h4"); el.className = "dc-h2"; body = line.slice(3); }
      else if (line.startsWith("# ")) { el = document.createElement("h3"); el.className = "dc-h1"; body = line.slice(2); }
      else if (line.startsWith("-# ")) { el = document.createElement("p"); el.className = "dc-subtext"; body = line.slice(3); }
      else { el = document.createElement("p"); el.className = "dc-p"; }
      appendDiscordInline(el, body);
      frag.appendChild(el);
    }
    return frag;
  }

  function renderEmbedComponent(node) {
    if (node.type === 10) return renderTextDisplay(node.content);
    if (node.type === 14) {
      const hr = document.createElement("div");
      hr.className = "dc-sep";
      return hr;
    }
    if (node.type === 9) {
      const sec = document.createElement("div");
      sec.className = "dc-section";
      const body = document.createElement("div");
      body.className = "dc-section-body";
      (node.components || []).forEach((child) => body.appendChild(renderEmbedComponent(child)));
      sec.appendChild(body);
      if (node.accessory && node.accessory.type === 11) {
        const img = document.createElement("img");
        img.className = "dc-thumb";
        img.width = 68;
        img.height = 68;
        img.alt = node.accessory.description || "Thumbnail";
        const remote = safeUrl(node.accessory.media?.url || "");
        const localFallback = remote.endsWith("/assets/tea-cat.webp") ? "/assets/tea-cat.webp" : CONFIG.fallbackAvatar;
        const previewSrc =
          remote.endsWith("/assets/tea-cat.webp") && window.location.hostname !== "meo-mate.site"
            ? "/assets/tea-cat.webp"
            : remote;
        setImageWithFallback(img, previewSrc, localFallback, img.alt);
        sec.appendChild(img);
      } else if (node.accessory && node.accessory.type === 2) {
        sec.appendChild(renderEmbedComponent(node.accessory));
      }
      return sec;
    }
    if (node.type === 1) {
      const row = document.createElement("div");
      row.className = "dc-row";
      (node.components || []).forEach((child) => row.appendChild(renderEmbedComponent(child)));
      return row;
    }
    if (node.type === 2) {
      const a = document.createElement("a");
      a.className = "dc-link-btn";
      a.href = safeUrl(node.url) || "#";
      a.target = "_blank";
      a.rel = "noopener noreferrer";
      a.textContent = `${node.label || "Mở liên kết"} ↗`;
      return a;
    }
    return document.createDocumentFragment();
  }

  function renderEmbedPreview() {
    const scriptEl = document.getElementById("discord:component-embed");
    const mount = $("dc-embed-mount");
    const status = $("embed-status");
    const msgAvatar = $("dc-msg-avatar");
    const msgAuthor = $("dc-msg-author");
    const msgTime = $("dc-msg-time");
    if (!mount || !status) return;

    if (msgAvatar) setImageWithFallback(msgAvatar, currentAvatarUrl, CONFIG.fallbackAvatar, "");
    if (msgAuthor) msgAuthor.textContent = currentName;
    if (msgTime) msgTime.textContent = `Hôm nay lúc ${formatClock()}`;

    mount.textContent = "";
    if (!scriptEl) {
      status.textContent = "Thiếu thẻ script";
      status.classList.add("is-invalid");
      const err = document.createElement("div");
      err.className = "dc-error";
      err.textContent = 'Không tìm thấy <script id="discord:component-embed"> trong <head>.';
      mount.appendChild(err);
      return;
    }

    const result = validateEmbedPayload(scriptEl.textContent.trim());
    if (!result.ok) {
      status.textContent = `Lỗi · ${result.bytes} bytes`;
      status.classList.add("is-invalid");
      const err = document.createElement("div");
      err.className = "dc-error";
      err.textContent = result.error;
      mount.appendChild(err);
      return;
    }

    status.textContent = `Hợp lệ · ${result.bytes}/3000B · ${result.count}/40`;
    status.classList.remove("is-invalid");

    const container = document.createElement("div");
    container.className = "dc-container";
    if (Number.isInteger(result.data.accent_color)) {
      const hex = `#${result.data.accent_color.toString(16).padStart(6, "0")}`;
      container.style.setProperty("--dc-accent", hex);
    }
    (result.data.components || []).forEach((child) => container.appendChild(renderEmbedComponent(child)));
    mount.appendChild(container);
  }

  function openEmbedModal() {
    const modal = $("embed-modal");
    if (!modal) return;
    lastFocusedEl = document.activeElement;
    renderEmbedPreview();
    modal.hidden = false;
    document.body.classList.add("modal-open");
    tiltController.reset(false);
    $("close-embed")?.focus();
  }

  function closeEmbedModal() {
    const modal = $("embed-modal");
    if (!modal || modal.hidden) return;
    modal.hidden = true;
    document.body.classList.remove("modal-open");
    if (lastFocusedEl && typeof lastFocusedEl.focus === "function") lastFocusedEl.focus();
  }

  /* ========================================================================
     Khởi tạo & sự kiện
     ======================================================================== */

  function applyFxState() {
    document.body.classList.toggle("fx-off", !fxEnabled);
    const btn = $("toggle-fx");
    if (btn) {
      btn.textContent = fxEnabled ? "Hiệu ứng: Bật" : "Hiệu ứng: Tắt";
      btn.setAttribute("aria-pressed", String(fxEnabled));
    }
    if (!fxEnabled) {
      tiltController.reset(true);
      atmosphere.clear();
    } else {
      atmosphere.rebuild();
    }
    kickLoop();
  }

  function updateClock() {
    const el = $("local-time");
    if (el) el.textContent = formatClock();
  }

  function init() {
    applyPerfTier(perfTier);
    renderMemberSince();
    updateClock();
    musicPlayer.init();
    atmosphere.rebuild();
    applyFxState();

    const initialPresence = fetchPresence(false);
    enterGate.init(initialPresence);

    window.setInterval(updateClock, 15000);
    window.setInterval(tickTimers, 1000);
    window.setInterval(() => {
      if (!document.hidden && !wsClient.connected) fetchPresence(false);
    }, 90000);

    document.addEventListener("visibilitychange", () => {
      if (document.hidden) {
        stopLoop();
      } else {
        updateClock();
        kickLoop();
        if (hasEntered && !wsClient.connected) {
          fetchPresence(false);
          wsClient.connect();
        }
      }
    });

    reducedMotionQuery.addEventListener("change", () => {
      if (reducedMotionQuery.matches) fxEnabled = false;
      applyFxState();
    });

    const handleCopyId = async (e) => {
      const ok = await copyText(CONFIG.discordId, `Đã sao chép Discord ID · ${CONFIG.discordId}`, e.currentTarget);
      const label = $("copy-id-label");
      if (ok && label) {
        label.textContent = "Đã sao chép ✓";
        window.setTimeout(() => { label.textContent = "Sao chép ID"; }, 1800);
      }
    };
    $("copy-id")?.addEventListener("click", handleCopyId);
    $("copy-id-chip")?.addEventListener("click", handleCopyId);

    $("copy-handle")?.addEventListener("click", (e) => {
      copyText(currentHandle, `Đã sao chép @${currentHandle}`, e.currentTarget);
    });

    $("copy-link")?.addEventListener("click", (e) => {
      copyText(CONFIG.siteUrl, `Đã sao chép ${CONFIG.siteUrl}`, e.currentTarget);
    });

    $("sync-btn")?.addEventListener("click", () => fetchPresence(true));

    $("toggle-fx")?.addEventListener("click", () => {
      fxEnabled = !fxEnabled;
      try {
        window.localStorage.setItem(CONFIG.fxStorageKey, fxEnabled ? "on" : "off");
      } catch {
        // Bỏ qua
      }
      applyFxState();
      showToast(fxEnabled ? "Đã bật hiệu ứng rơi" : "Đã tắt hiệu ứng rơi");
    });

    $("open-embed")?.addEventListener("click", openEmbedModal);
    $("close-embed")?.addEventListener("click", closeEmbedModal);
    $("embed-modal")?.addEventListener("click", (e) => {
      if (e.target === e.currentTarget) closeEmbedModal();
    });
    $("copy-embed-tag")?.addEventListener("click", (e) => {
      const el = document.getElementById("discord:component-embed");
      if (!el) return;
      copyText(el.outerHTML, "Đã sao chép thẻ discord:component-embed", e.currentTarget);
    });

    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") closeEmbedModal();
    });

    document.addEventListener("pointerdown", (e) => {
      if (!hasEntered) return;
      if (e.target === document.body || e.target.id === "stage") {
        atmosphere.burstAt(e.clientX, e.clientY, 12);
      }
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init, { once: true });
  } else {
    init();
  }
})();
