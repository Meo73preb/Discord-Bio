/**
 * Điều hướng thiết bị di động & Nhạc nền tùy chọn (opt-in, không chặn nội dung).
 *
 * Nguyên tắc UX:
 *   1. Không có màn hình chờ hay cổng bắt buộc trước khi xem trang.
 *   2. Nhạc nền không bao giờ tự phát; tệp MP3 chỉ tải khi người dùng chủ động bật.
 *   3. Dễ tắt bằng 1 cú bấm, tự tạm dừng khi ẩn tab hoặc rời trang.
 */
(function () {
  "use strict";

  var menuToggle = document.getElementById("menu-toggle");
  var mobileNav = document.getElementById("mobile-nav");
  var header = document.querySelector(".site-header");

  var audio = document.getElementById("ambience");
  var panel = document.getElementById("ambience-panel");
  var musicToggle = document.getElementById("ambience-toggle");
  var musicLabel = document.getElementById("ambience-label");
  var volumeWrap = document.getElementById("ambience-volume-wrap");
  var volumeInput = document.getElementById("ambience-volume");

  var MUSIC_KEY = "tra-meo:music";
  var VOLUME_KEY = "tra-meo:music-volume";
  var userWantsMusic = false;

  function store(key, value) {
    try {
      window.localStorage.setItem(key, value);
    } catch (error) {
      /* trình duyệt chặn localStorage */
    }
  }

  function recall(key) {
    try {
      return window.localStorage.getItem(key);
    } catch (error) {
      return null;
    }
  }

  // --------------------------------------------------- Menu di động (accessible)
  function setMenuOpen(open, returnFocus) {
    if (!menuToggle || !mobileNav) return;
    var isOpen = Boolean(open);
    menuToggle.setAttribute("aria-expanded", String(isOpen));
    menuToggle.setAttribute("aria-label", isOpen ? "Đóng menu điều hướng" : "Mở menu điều hướng");
    mobileNav.hidden = !isOpen;
    if (!isOpen && returnFocus) {
      menuToggle.focus();
    }
  }

  if (menuToggle && mobileNav) {
    menuToggle.addEventListener("click", function () {
      var expanded = menuToggle.getAttribute("aria-expanded") === "true";
      setMenuOpen(!expanded, false);
    });

    var navLinks = mobileNav.querySelectorAll("a");
    for (var i = 0; i < navLinks.length; i += 1) {
      navLinks[i].addEventListener("click", function () {
        setMenuOpen(false, false);
      });
    }

    document.addEventListener("keydown", function (event) {
      if (event.key === "Escape" && menuToggle.getAttribute("aria-expanded") === "true") {
        setMenuOpen(false, true);
      }
    });

    document.addEventListener("click", function (event) {
      if (menuToggle.getAttribute("aria-expanded") !== "true") return;
      if (header && header.contains(event.target)) return;
      setMenuOpen(false, false);
    });

    window.addEventListener(
      "resize",
      function () {
        if (window.innerWidth >= 940 && menuToggle.getAttribute("aria-expanded") === "true") {
          setMenuOpen(false, false);
        }
      },
      { passive: true }
    );
  }

  // --------------------------------------------------- Nhạc nền tùy chọn (opt-in)
  function safeVolume(value) {
    return Number.isFinite(value) && value >= 0 && value <= 1 ? value : 0.35;
  }

  var initialVolume = safeVolume(Number(recall(VOLUME_KEY)));
  if (audio) audio.volume = initialVolume;
  if (volumeInput) volumeInput.value = String(Math.round(initialVolume * 100));

  function paintMusicUi() {
    if (musicToggle) {
      musicToggle.setAttribute("aria-pressed", String(userWantsMusic));
      musicToggle.setAttribute(
        "aria-label",
        userWantsMusic ? "Tắt nhạc nền đang phát" : "Bật nhạc nền góc làm việc (tùy chọn)"
      );
    }
    if (musicLabel) {
      musicLabel.textContent = userWantsMusic ? "Đang phát · Tắt" : "Nhạc đêm: Tắt";
    }
    if (volumeWrap) {
      volumeWrap.hidden = !userWantsMusic;
    }
    if (panel) {
      panel.classList.toggle("is-playing", userWantsMusic);
    }
  }

  function syncFromAudio() {
    if (!audio) return;
    var playing = !audio.paused && !audio.ended;
    if (playing === userWantsMusic) return;
    userWantsMusic = playing;
    paintMusicUi();
  }

  function playMusic() {
    if (!audio) return;
    audio.preload = "auto";
    userWantsMusic = true;
    paintMusicUi();

    var attempt;
    try {
      attempt = audio.play();
    } catch (error) {
      attempt = null;
    }
    if (attempt && typeof attempt.catch === "function") {
      attempt.catch(function () {
        userWantsMusic = false;
        paintMusicUi();
      });
    }
  }

  function stopMusic() {
    if (audio) audio.pause();
    userWantsMusic = false;
    paintMusicUi();
  }

  if (musicToggle) {
    musicToggle.addEventListener("click", function () {
      if (userWantsMusic) {
        stopMusic();
        store(MUSIC_KEY, "off");
        return;
      }
      playMusic();
      store(MUSIC_KEY, "on");
    });
  }

  if (volumeInput) {
    volumeInput.addEventListener("input", function () {
      var val = Math.max(0, Math.min(1, Number(volumeInput.value) / 100));
      if (audio) audio.volume = val;
      store(VOLUME_KEY, val.toFixed(2));
    });
  }

  if (audio) {
    audio.addEventListener("play", syncFromAudio);
    audio.addEventListener("pause", syncFromAudio);
    audio.addEventListener("error", function () {
      userWantsMusic = false;
      paintMusicUi();
      if (musicToggle) {
        musicToggle.disabled = true;
        if (musicLabel) musicLabel.textContent = "Nhạc tạm vắng";
      }
    });
  }

  document.addEventListener("visibilitychange", function () {
    if (document.hidden) {
      if (audio && !audio.paused) audio.pause();
      return;
    }
    if (userWantsMusic) playMusic();
  });

  window.addEventListener("pagehide", function () {
    if (audio && !audio.paused) audio.pause();
  });

  paintMusicUi();
})();
