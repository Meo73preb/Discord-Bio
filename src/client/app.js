(() => {
  "use strict";

  const DISCORD_ID = "1159075341227278377";
  const ENDPOINT = `https://api.lanyard.rest/v1/users/${DISCORD_ID}`;
  const $ = (id) => document.getElementById(id);
  const statusNames = { online: "Đang trực tuyến", idle: "Đang chờ", dnd: "Không làm phiền", offline: "Ngoại tuyến" };
  const fallbackAvatar = "/assets/tea-mark.svg";
  let song = null;
  let requestRunning = false;

  function setText(id, value) {
    const element = $(id);
    if (element) element.textContent = value;
  }
  function localTime() {
    try {
      return new Intl.DateTimeFormat("vi-VN", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: "Asia/Ho_Chi_Minh" }).format(new Date());
    } catch {
      return "UTC+7";
    }
  }
  function formatTime(milliseconds) {
    const seconds = Math.max(0, Math.floor(milliseconds / 1000));
    return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
  }
  function setSync(value, isError = false) {
    const element = $("sync-status");
    if (!element) return;
    element.textContent = value;
    element.classList.toggle("is-error", isError);
  }
  function fallback() {
    const dot = $("presence-dot");
    if (dot) {
      dot.className = "presence-dot offline";
      dot.setAttribute("aria-label", "Ngoại tuyến");
    }
    setText("status-label", "Chưa thể đồng bộ");
    setText("activity-value", "Chưa có dữ liệu mới");
    setText("custom-status", "“Nước sôi rồi nguội. Trà thì vẫn ấm.”");
    const widget = $("spotify-widget");
    if (widget) widget.hidden = true;
  }
  function setAvatar(url, alt) {
    const image = $("avatar");
    if (!image) return;
    image.onerror = () => {
      image.onerror = null;
      image.src = fallbackAvatar;
      image.alt = "Ảnh đại diện mặc định của Trà Mèo";
    };
    image.src = url || fallbackAvatar;
    image.alt = alt;
  }
  function safeSpotifyArt(value) {
    try {
      const url = new URL(value);
      return url.protocol === "https:" && url.hostname === "i.scdn.co" ? url.href : "";
    } catch {
      return "";
    }
  }
  function renderSpotify(data) {
    const widget = $("spotify-widget");
    if (!widget) return;
    if (!data || typeof data.song !== "string" || typeof data.artist !== "string") {
      song = null;
      widget.hidden = true;
      return;
    }
    widget.hidden = false;
    setText("spotify-title", data.song.slice(0, 256));
    setText("spotify-artist", data.artist.slice(0, 256));
    const art = $("spotify-art");
    const cover = safeSpotifyArt(data.album_art_url || "");
    if (art) {
      art.onerror = () => { art.onerror = null; art.src = fallbackAvatar; };
      art.src = cover || fallbackAvatar;
    }
    const timestamps = data.timestamps;
    song = timestamps && Number.isFinite(timestamps.start) && Number.isFinite(timestamps.end) && timestamps.end > timestamps.start
      ? { start: timestamps.start, end: timestamps.end }
      : null;
    updateSongProgress();
  }
  function updateSongProgress() {
    if (!song) return;
    const total = song.end - song.start;
    const elapsed = Math.max(0, Math.min(total, Date.now() - song.start));
    const progress = $("spotify-progress");
    if (progress) progress.value = Math.round((elapsed / total) * 100);
    setText("spotify-elapsed", formatTime(elapsed));
    setText("spotify-duration", formatTime(total));
  }
  function paintPresence(data) {
    const user = data.discord_user || {};
    const status = statusNames[data.discord_status] ? data.discord_status : "offline";
    const name = user.display_name || user.global_name || user.username || "Trà Mèo";
    setText("display-name", name.slice(0, 80));
    setText("handle", `@${String(user.username || "meo_mate").slice(0, 80)}`);
    const avatarUrl = user.avatar && /^[A-Za-z0-9_]+$/.test(user.avatar)
      ? `https://cdn.discordapp.com/avatars/${DISCORD_ID}/${user.avatar}.${user.avatar.startsWith("a_") ? "gif" : "png"}?size=128`
      : fallbackAvatar;
    setAvatar(avatarUrl, `Ảnh đại diện của ${name}`);
    const dot = $("presence-dot");
    if (dot) {
      dot.className = `presence-dot ${status}`;
      dot.setAttribute("aria-label", statusNames[status]);
    }
    setText("status-label", statusNames[status] + (data.active_on_discord_mobile ? " · di động" : ""));
    const activities = Array.isArray(data.activities) ? data.activities : [];
    const custom = activities.find((item) => item && (item.type === 4 || item.name === "Custom Status"));
    setText("custom-status", custom && custom.state ? `“${String(custom.state).slice(0, 180)}”` : "“Nước sôi rồi nguội. Trà thì vẫn ấm.”");
    const activity = activities.find((item) => item && item.name && item.type !== 4);
    setText("activity-value", activity ? String(activity.name).slice(0, 100) : "Đang nghỉ ngơi");
    renderSpotify(data.spotify);
    setSync(`Đồng bộ lúc ${localTime()}`);
  }
  async function refreshPresence() {
    if (requestRunning || document.hidden) return;
    requestRunning = true;
    setSync("Đang kết nối");
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 8000);
    try {
      const response = await fetch(ENDPOINT, { headers: { Accept: "application/json" }, cache: "no-store", signal: controller.signal });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const payload = await response.json();
      if (!payload || payload.success !== true || !payload.data || !payload.data.discord_user || payload.data.discord_user.id !== DISCORD_ID) {
        throw new Error("Dữ liệu trạng thái không hợp lệ");
      }
      paintPresence(payload.data);
    } catch {
      fallback();
      setSync("Chưa thể kết nối", true);
    } finally {
      window.clearTimeout(timeout);
      requestRunning = false;
    }
  }
  async function copyDiscordId() {
    const feedback = $("copy-feedback");
    const label = $("copy-id")?.querySelector("span");
    try {
      if (navigator.clipboard && window.isSecureContext) await navigator.clipboard.writeText(DISCORD_ID);
      else {
        const field = document.createElement("textarea");
        field.value = DISCORD_ID;
        field.setAttribute("readonly", "");
        field.setAttribute("aria-hidden", "true");
        field.className = "clipboard-helper";
        document.body.appendChild(field);
        field.select();
        const success = document.execCommand("copy");
        field.remove();
        if (!success) throw new Error("Clipboard unavailable");
      }
      if (feedback) feedback.textContent = "Đã sao chép Discord ID";
      if (label) label.textContent = "Đã sao chép ✓";
    } catch {
      if (feedback) feedback.textContent = `Không thể tự sao chép. Discord ID: ${DISCORD_ID}`;
      if (label) label.textContent = "Thử lại";
    }
    window.setTimeout(() => { if (label) label.textContent = "Sao chép ID"; }, 1800);
  }

  const clock = $("local-time");
  function updateClock() { if (clock) clock.textContent = localTime(); updateSongProgress(); }
  updateClock();
  window.setInterval(updateClock, 15000);
  refreshPresence();
  window.setInterval(refreshPresence, 5 * 60 * 1000);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) refreshPresence(); });
  const copyButton = $("copy-id");
  if (copyButton) copyButton.addEventListener("click", copyDiscordId);
})();
