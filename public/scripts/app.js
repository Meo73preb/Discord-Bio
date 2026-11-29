/**
 * Trà Mèo — Đồng hồ, Discord Presence qua Lanyard (REST + WebSocket) & Spotify.
 * Không dùng framework, không build step, an toàn với CSP chặt (không inline style).
 */
(function () {
  "use strict";

  var DISCORD_ID = "1159075341227278377";
  var LANYARD_URL = "https://api.lanyard.rest/v1/users/" + DISCORD_ID;
  var LANYARD_SOCKET_URL = "wss://api.lanyard.rest/socket";
  var CACHE_KEY = "tra-meo:lanyard-v2";
  var LEGACY_CACHE_KEY = "fog-discord:last-good-lanyard";
  var CACHE_MAX_AGE_MS = 15 * 60 * 1000;
  var REQUEST_TIMEOUT_MS = 8000;
  var REST_POLL_MS = 5 * 60 * 1000;

  try {
    localStorage.removeItem(LEGACY_CACHE_KEY);
  } catch (error) {
    /* storage bị chặn */
  }

  var FALLBACK_AVATAR = "/assets/tea-mark.svg";
  var statusNames = {
    online: "Đang trực tuyến",
    idle: "Đang chờ",
    dnd: "Không làm phiền",
    offline: "Ngoại tuyến"
  };

  var $ = function (id) {
    return document.getElementById(id);
  };

  function setText(id, value) {
    var el = $(id);
    if (el) el.textContent = value;
    return el;
  }

  var root = document.documentElement;
  var avatar = $("avatar");
  var spotifyArt = $("spotify-art");

  // ---------------------------------------------------------------- helpers
  function isShortString(value, max) {
    return typeof value === "string" && value.length > 0 && value.length <= max;
  }

  function formatDuration(ms) {
    var seconds = Math.max(0, Math.floor(ms / 1000));
    return Math.floor(seconds / 60) + ":" + String(seconds % 60).padStart(2, "0");
  }

  var timeFormatter = new Intl.DateTimeFormat("vi-VN", { hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

  // ------------------------------------------------------------ clock (nhẹ)
  function paintClock() {
    setText("local-time", timeFormatter.format(new Date()));
  }

  var uiTimer = null;
  function startUiTimer() {
    if (uiTimer) return;
    paintClock();
    refreshSpotifyProgress();
    uiTimer = setInterval(function () {
      if (document.hidden) return;
      paintClock();
      refreshSpotifyProgress();
    }, 15000);
  }

  function stopUiTimer() {
    if (!uiTimer) return;
    clearInterval(uiTimer);
    uiTimer = null;
  }

  // ------------------------------------------------------------ spotify UI
  var spotifyTiming = null;

  function isValidSpotify(spotify) {
    if (spotify == null) return true;
    if (typeof spotify !== "object" || Array.isArray(spotify)) return false;
    for (var i = 0; i < 3; i += 1) {
      var field = ["song", "artist", "album"][i];
      if (spotify[field] != null && !isShortString(spotify[field], 256)) return false;
    }
    if (spotify.album_art_url != null) {
      if (typeof spotify.album_art_url !== "string" || spotify.album_art_url.length > 512) return false;
      try {
        var artUrl = new URL(spotify.album_art_url);
        if (artUrl.protocol !== "https:" || artUrl.hostname !== "i.scdn.co") return false;
      } catch (error) {
        return false;
      }
    }
    if (spotify.timestamps != null) {
      var times = spotify.timestamps;
      if (typeof times !== "object" || Array.isArray(times)) return false;
      if (times.start != null && !Number.isFinite(times.start)) return false;
      if (times.end != null && !Number.isFinite(times.end)) return false;
    }
    return true;
  }

  function refreshSpotifyProgress() {
    var progress = $("spotify-progress");
    var fill = $("spotify-progress-fill");
    if (!progress || !fill || !spotifyTiming) return;
    var total = spotifyTiming.end - spotifyTiming.start;
    if (!(total > 0)) {
      setText("spotify-elapsed", "0:00");
      setText("spotify-duration", "—:—");
      progress.setAttribute("aria-valuenow", "0");
      fill.style.width = "0%";
      return;
    }
    var elapsed = Math.max(0, Math.min(total, Date.now() - spotifyTiming.start));
    var percent = Math.round((elapsed / total) * 1000) / 10;
    setText("spotify-elapsed", formatDuration(elapsed));
    setText("spotify-duration", formatDuration(total));
    fill.style.width = percent + "%";
    progress.setAttribute("aria-valuenow", String(Math.round(percent)));
  }

  function setSpotifyArt(src) {
    if (!spotifyArt) return;
    spotifyArt.onerror = null;
    spotifyArt.onload = null;
    if (src) {
      spotifyArt.onerror = function () {
        spotifyArt.onerror = null;
        spotifyArt.src = FALLBACK_AVATAR;
      };
    }
    if (spotifyArt.getAttribute("src") !== src) spotifyArt.src = src || FALLBACK_AVATAR;
  }

  function renderSpotify(spotify) {
    var widget = $("spotify-widget");
    if (!widget) return;
    if (!spotify || !spotify.song || !spotify.artist || !isValidSpotify(spotify)) {
      spotifyTiming = null;
      widget.hidden = true;
      return;
    }
    widget.hidden = false;
    setText("spotify-title", spotify.song);
    setText("spotify-artist", spotify.artist);
    setSpotifyArt(spotify.album_art_url);

    var ts = spotify.timestamps;
    spotifyTiming =
      ts && Number.isFinite(ts.start) && Number.isFinite(ts.end) ? { start: ts.start, end: ts.end } : null;
    refreshSpotifyProgress();
  }

  // ---------------------------------------------------- presence validation
  var validStatuses = Object.keys(statusNames);

  function isValidPresenceData(data) {
    if (!data || typeof data !== "object") return false;
    var user = data.discord_user;
    if (!user || typeof user !== "object" || user.id !== DISCORD_ID) return false;
    if (validStatuses.indexOf(data.discord_status) === -1) return false;
    if (data.active_on_discord_mobile != null && typeof data.active_on_discord_mobile !== "boolean") return false;
    var textFields = ["username", "display_name", "global_name"];
    for (var i = 0; i < textFields.length; i += 1) {
      if (user[textFields[i]] != null && !isShortString(user[textFields[i]], 80)) return false;
    }
    if (user.avatar != null) {
      if (typeof user.avatar !== "string" || user.avatar.length > 128) return false;
      if (!/^(?:a_)?[A-Za-z0-9_]+$/.test(user.avatar)) return false;
    }
    if (data.spotify != null && !isValidSpotify(data.spotify)) return false;
    if (data.activities != null) {
      if (!Array.isArray(data.activities) || data.activities.length > 100) return false;
      var ok = data.activities.every(function (item) {
        return (
          item &&
          typeof item === "object" &&
          !Array.isArray(item) &&
          (item.type == null || typeof item.type === "number") &&
          (item.name == null || isShortString(item.name, 128)) &&
          (item.state == null || isShortString(item.state, 256))
        );
      });
      if (!ok) return false;
    }
    return true;
  }

  function avatarUrl(user) {
    if (!user || !user.avatar || !/^(?:a_)?[A-Za-z0-9_]{1,128}$/.test(user.avatar)) return FALLBACK_AVATAR;
    var format = user.avatar.indexOf("a_") === 0 ? "gif" : "png";
    return "https://cdn.discordapp.com/avatars/" + DISCORD_ID + "/" + user.avatar + "." + format + "?size=128";
  }

  function customStatus(data) {
    var activities = Array.isArray(data && data.activities) ? data.activities : [];
    for (var i = 0; i < activities.length; i += 1) {
      var item = activities[i];
      if (item && (item.type === 4 || item.name === "Custom Status")) return item.state || null;
    }
    return null;
  }

  // ------------------------------------------------------------ presence UI
  function paintPresence(data, isFallback) {
    var user = (data && data.discord_user) || {};
    var status = (data && data.discord_status) || "offline";
    var stateKey = isFallback ? "offline" : status;
    var mobile = !isFallback && Boolean(data.active_on_discord_mobile);
    var name = user.display_name || user.global_name || user.username || "Trà Mèo";
    var custom = customStatus(data);

    if (root.dataset.discordState !== stateKey) root.dataset.discordState = stateKey;
    renderSpotify(isFallback ? null : data && data.spotify);

    setText("display-name", name);
    setText("handle", "@" + (user.username || "meo_mate"));

    var nextAvatar = avatarUrl(user);
    if (avatar) {
      if (avatar.getAttribute("src") !== nextAvatar) avatar.src = nextAvatar;
      avatar.alt = "Ảnh đại diện của " + name;
    }

    var dot = $("presence-dot");
    var dotClass = "presence-dot " + stateKey;
    if (dot && dot.className !== dotClass) dot.className = dotClass;

    var headerDot = $("header-presence-dot");
    var headerDotClass = "status-dot " + stateKey;
    if (headerDot && headerDot.className !== headerDotClass) headerDot.className = headerDotClass;

    var visibleStatus = isFallback ? "Ngoại tuyến tạm thời" : statusNames[status] || status;
    if (dot) dot.setAttribute("aria-label", visibleStatus);
    setText("status-label", visibleStatus + (mobile ? " · di động" : ""));
    setText("hero-status", visibleStatus);

    setText(
      "custom-status",
      isFallback
        ? "“Nước sôi rồi nguội. Trà thì vẫn ấm.”"
        : custom
          ? "“" + custom + "”"
          : "Chưa để lại dòng trạng thái riêng."
    );

    var activities = Array.isArray(data && data.activities) ? data.activities : [];
    var nonCustom = activities.find(function (item) {
      return item && item.type !== 4 && item.name;
    });
    setText(
      "activity-value",
      isFallback
        ? "Chờ đồng bộ Lanyard"
        : nonCustom
          ? nonCustom.name
          : custom
            ? "Trạng thái tùy chỉnh"
            : "Đang nghỉ ngơi"
    );

    setText("connect-status", visibleStatus);

    var now = timeFormatter.format(new Date());
    setText("sync-value", isFallback ? "Dữ liệu mặc định" : "Cập nhật " + now);
    var syncEl = $("sync-value");
    if (syncEl) syncEl.classList.toggle("error-text", isFallback);

    setText("last-sync", isFallback ? "Chờ kết nối" : "Lúc " + now);
    setText(
      "footer-state",
      isFallback ? "Discord qua Lanyard · ngoại tuyến tạm thời" : "Discord qua Lanyard · " + visibleStatus.toLowerCase()
    );
  }

  var fallbackData = {
    discord_user: { id: DISCORD_ID, display_name: "Trà Mèo", username: "meo_mate", avatar: null },
    discord_status: "offline",
    active_on_discord_mobile: false,
    activities: []
  };

  // -------------------------------------------------------------- REST + WSS
  var lastGoodPayload = null;
  var lastGoodSavedAt = 0;
  var syncInFlight = false;

  function readCachedPresence() {
    try {
      var cached = JSON.parse(localStorage.getItem(CACHE_KEY) || "null");
      if (!cached || !Number.isFinite(cached.savedAt)) return null;
      var age = Date.now() - cached.savedAt;
      if (age >= 0 && age <= CACHE_MAX_AGE_MS && isValidPresenceData(cached.payload && cached.payload.data)) {
        return cached.payload;
      }
      localStorage.removeItem(CACHE_KEY);
      return null;
    } catch (error) {
      return null;
    }
  }

  function savePresence(data) {
    if (!isValidPresenceData(data)) return;
    var payload = { data: data };
    lastGoodPayload = payload;
    lastGoodSavedAt = Date.now();
    try {
      localStorage.setItem(CACHE_KEY, JSON.stringify({ savedAt: lastGoodSavedAt, payload: payload }));
    } catch (error) {
      /* storage bị chặn */
    }
  }

  function fetchPresence() {
    var controller = typeof AbortController === "function" ? new AbortController() : null;
    var timeoutId = setTimeout(function () {
      if (controller) controller.abort();
    }, REQUEST_TIMEOUT_MS);

    return fetch(LANYARD_URL, {
      method: "GET",
      mode: "cors",
      cache: "no-store",
      headers: { Accept: "application/json" },
      signal: controller ? controller.signal : undefined
    })
      .then(function (response) {
        if (response.status === 429) {
          var wait = (Number(response.headers.get("Retry-After")) || 1) * 1000;
          var error = new Error("Lanyard rate limited");
          error.retryAfter = Math.min(wait, 8000);
          throw error;
        }
        if (!response.ok) throw new Error("Lanyard HTTP " + response.status);
        return response.json();
      })
      .then(function (payload) {
        if (!payload || payload.success !== true) throw new Error("Lanyard payload không hợp lệ");
        if (!isValidPresenceData(payload.data)) throw new Error("Lanyard payload không hợp lệ");
        return payload.data;
      })
      .finally(function () {
        clearTimeout(timeoutId);
      });
  }

  function syncPresence(attempt) {
    if (syncInFlight) return;
    syncInFlight = true;
    var tries = attempt == null ? 0 : attempt;

    fetchPresence()
      .then(function (data) {
        savePresence(data);
        paintPresence(data, false);
        if (websocketLive) setText("sync-value", "Realtime · " + timeFormatter.format(new Date()));
      })
      .catch(function () {
        if (tries < 2) {
          syncInFlight = false;
          setTimeout(function () {
            syncPresence(tries + 1);
          }, 650 * Math.pow(2, tries));
          return;
        }
        var freshness = lastGoodPayload ? Date.now() - lastGoodSavedAt : Infinity;
        var cached = freshness <= CACHE_MAX_AGE_MS ? lastGoodPayload : readCachedPresence();
        if (cached) {
          lastGoodPayload = cached;
          paintPresence(cached.data, false);
          setText("sync-value", "Bộ nhớ đệm · " + timeFormatter.format(new Date()));
          var oldSync = $("sync-value");
          if (oldSync) oldSync.classList.add("error-text");
          setText("footer-state", "Discord qua Lanyard · dữ liệu gần nhất");
        } else {
          paintPresence(fallbackData, true);
          setText("sync-value", "Chưa thể kết nối");
          var failSync = $("sync-value");
          if (failSync) failSync.classList.add("error-text");
          setText("footer-state", "Discord qua Lanyard · ngoại tuyến tạm thời");
        }
      })
      .finally(function () {
        syncInFlight = false;
      });
  }

  var socket = null;
  var heartbeatTimer = null;
  var heartbeatMs = 0;
  var reconnectTimer = null;
  var reconnectAttempt = 0;
  var closing = false;
  var websocketLive = false;

  function clearHeartbeat() {
    if (heartbeatTimer) clearInterval(heartbeatTimer);
    heartbeatTimer = null;
    heartbeatMs = 0;
  }

  function startHeartbeat() {
    clearHeartbeat();
    if (!socket || socket.readyState !== WebSocket.OPEN || !heartbeatMs) return;
    heartbeatTimer = setInterval(function () {
      if (socket && socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify({ op: 3, d: null }));
    }, heartbeatMs);
  }

  function scheduleReconnect() {
    if (closing || document.hidden || reconnectTimer) return;
    var wait = Math.min(30000, 1000 * Math.pow(2, Math.min(reconnectAttempt, 5)));
    reconnectAttempt += 1;
    reconnectTimer = setTimeout(function () {
      reconnectTimer = null;
      connectSocket();
    }, wait);
  }

  function connectSocket() {
    if (closing || !("WebSocket" in window)) return;
    if (socket && socket.readyState !== WebSocket.CLOSED) return;
    try {
      socket = new WebSocket(LANYARD_SOCKET_URL);
    } catch (error) {
      scheduleReconnect();
      return;
    }

    socket.addEventListener("open", function () {
      websocketLive = true;
    });

    socket.addEventListener("message", function (event) {
      var message;
      try {
        message = JSON.parse(event.data);
      } catch (error) {
        return;
      }

      if (message.op === 1) {
        heartbeatMs = Math.max(5000, Number(message.d && message.d.heartbeat_interval) || 30000);
        startHeartbeat();
        if (socket.readyState === WebSocket.OPEN) {
          socket.send(JSON.stringify({ op: 2, d: { subscribe_to_id: DISCORD_ID } }));
        }
        return;
      }

      if (message.op === 0 && (message.t === "INIT_STATE" || message.t === "PRESENCE_UPDATE")) {
        var payload = message.d || {};
        var data = payload.discord_user ? payload : payload[DISCORD_ID];
        if (data && data.discord_user) {
          reconnectAttempt = 0;
          if (isValidPresenceData(data)) {
            savePresence(data);
            paintPresence(data, false);
            setText("sync-value", "Realtime · " + timeFormatter.format(new Date()));
            var liveSync = $("sync-value");
            if (liveSync) liveSync.classList.remove("error-text");
            setText(
              "footer-state",
              "Discord qua Lanyard · realtime (" + (statusNames[data.discord_status] || data.discord_status).toLowerCase() + ")"
            );
          }
        }
        return;
      }

      if (message.op === 9) {
        websocketLive = false;
        try {
          socket.close();
        } catch (error) {
          /* đã đóng */
        }
      }
    });

    socket.addEventListener("close", function () {
      websocketLive = false;
      clearHeartbeat();
      if (closing || document.hidden) return;
      syncPresence();
      scheduleReconnect();
    });

    socket.addEventListener("error", function () {
      websocketLive = false;
      try {
        socket.close();
      } catch (error) {
        /* đã đóng */
      }
    });
  }

  function disconnectSocket() {
    closing = true;
    clearHeartbeat();
    if (reconnectTimer) clearTimeout(reconnectTimer);
    reconnectTimer = null;
    try {
      if (socket) socket.close(1000, "page hidden");
    } catch (error) {
      /* đã đóng */
    }
    socket = null;
  }

  if (avatar) {
    avatar.addEventListener("error", function () {
      if (avatar.dataset.fallback === "true") return;
      avatar.dataset.fallback = "true";
      avatar.src = FALLBACK_AVATAR;
      avatar.alt = "Ảnh đại diện mặc định của Trà Mèo";
    });
  }

  // ------------------------------------------------------------- copy Discord ID
  function copyTextSafe(value) {
    if (typeof window.mateCatCopy === "function") return window.mateCatCopy(value);
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(value);
    }
    return new Promise(function (resolve, reject) {
      var helper = document.createElement("textarea");
      helper.value = value;
      helper.setAttribute("readonly", "");
      helper.className = "clipboard-helper";
      document.body.appendChild(helper);
      helper.select();
      var copied = false;
      try {
        copied = document.execCommand("copy");
      } catch (error) {
        copied = false;
      }
      helper.remove();
      if (copied) resolve();
      else reject(new Error("Clipboard unavailable"));
    });
  }

  function notifyToast(message, isError) {
    if (typeof window.mateCatToast === "function") {
      window.mateCatToast(message, isError);
    }
  }

  var copyButton = $("copy-id");
  var resetCopyTimer = null;
  if (copyButton) {
    copyButton.addEventListener("click", function () {
      var label = copyButton.querySelector("span") || copyButton;
      copyTextSafe(DISCORD_ID)
        .then(function () {
          label.textContent = "Đã sao chép ✓";
          copyButton.setAttribute("aria-label", "Đã sao chép Discord ID");
          setText("copy-feedback", "Đã sao chép Discord ID");
          notifyToast("Copied to clipboard · Discord ID " + DISCORD_ID, false);
        })
        .catch(function () {
          label.textContent = "ID: " + DISCORD_ID;
          setText("copy-feedback", "Không thể tự động sao chép. Discord ID là " + DISCORD_ID + ".");
          notifyToast("Không thể tự sao chép · ID = " + DISCORD_ID, true);
        })
        .finally(function () {
          if (resetCopyTimer) clearTimeout(resetCopyTimer);
          resetCopyTimer = setTimeout(function () {
            label.textContent = "Sao chép ID";
            copyButton.setAttribute("aria-label", "Sao chép Discord ID");
          }, 1800);
        });
    });
  }

  // ------------------------------------------------------------- bootstrap
  startUiTimer();

  var cached = readCachedPresence();
  paintPresence(cached ? cached.data : fallbackData, !cached);
  if (cached) {
    setText("sync-value", "Bộ nhớ đệm · " + timeFormatter.format(new Date()));
    setText("footer-state", "Discord qua Lanyard · dữ liệu gần nhất");
  } else {
    setText("sync-value", "Đang kết nối");
    setText("footer-state", "Discord qua Lanyard · đang kết nối");
  }

  syncPresence(0);
  connectSocket();

  var pollTimer = setInterval(function () {
    if (!document.hidden && !websocketLive) syncPresence(0);
  }, REST_POLL_MS);

  document.addEventListener("visibilitychange", function () {
    if (document.hidden) {
      stopUiTimer();
      disconnectSocket();
      websocketLive = false;
    } else {
      closing = false;
      reconnectAttempt = 0;
      startUiTimer();
      paintClock();
      refreshSpotifyProgress();
      syncPresence(0);
      connectSocket();
    }
  });

  window.addEventListener("pagehide", function () {
    stopUiTimer();
    clearInterval(pollTimer);
    disconnectSocket();
  });
})();
