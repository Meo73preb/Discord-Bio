(() => {
  "use strict";

  const menuToggle = document.getElementById("menu-toggle");
  const mobileNav = document.getElementById("mobile-nav");
  const header = document.querySelector(".site-header");
  const audio = document.getElementById("ambience");
  const musicPanel = document.getElementById("music-panel");
  const musicToggle = document.getElementById("music-toggle");
  const musicLabel = document.getElementById("music-label");
  const volumeWrap = document.getElementById("volume-wrap");
  const volumeInput = document.getElementById("music-volume");
  const VOLUME_KEY = "tra-meo:music-volume";
  let userRequestedMusic = false;

  function setMenuOpen(open, restoreFocus = false) {
    if (!menuToggle || !mobileNav) return;
    menuToggle.setAttribute("aria-expanded", String(open));
    menuToggle.setAttribute("aria-label", open ? "Đóng menu điều hướng" : "Mở menu điều hướng");
    mobileNav.hidden = !open;
    if (!open && restoreFocus) menuToggle.focus();
  }

  if (menuToggle && mobileNav) {
    menuToggle.addEventListener("click", () => {
      setMenuOpen(menuToggle.getAttribute("aria-expanded") !== "true");
    });
    mobileNav.querySelectorAll("a").forEach((link) => link.addEventListener("click", () => setMenuOpen(false)));
    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && menuToggle.getAttribute("aria-expanded") === "true") setMenuOpen(false, true);
    });
    document.addEventListener("click", (event) => {
      if (menuToggle.getAttribute("aria-expanded") === "true" && header && !header.contains(event.target)) setMenuOpen(false);
    });
    window.addEventListener("resize", () => {
      if (window.innerWidth > 760) setMenuOpen(false);
    }, { passive: true });
  }

  function safeVolume(value) {
    return Number.isFinite(value) && value >= 0 && value <= 1 ? value : 0.35;
  }
  function recallVolume() {
    try {
      const stored = localStorage.getItem(VOLUME_KEY);
      return stored === null ? 0.35 : safeVolume(Number(stored));
    } catch { return 0.35; }
  }
  function saveVolume(value) {
    try { localStorage.setItem(VOLUME_KEY, String(value)); } catch { /* Storage có thể bị chặn. */ }
  }
  const initialVolume = recallVolume();
  if (audio) audio.volume = initialVolume;
  if (volumeInput) volumeInput.value = String(Math.round(initialVolume * 100));

  function paintMusic() {
    if (musicToggle) {
      musicToggle.setAttribute("aria-pressed", String(userRequestedMusic));
      musicToggle.setAttribute("aria-label", userRequestedMusic ? "Tắt nhạc nền" : "Bật nhạc nền tùy chọn");
    }
    if (musicLabel) musicLabel.textContent = userRequestedMusic ? "Đang phát · Tắt" : "Nhạc đêm";
    if (volumeWrap) volumeWrap.hidden = !userRequestedMusic;
    if (musicPanel) musicPanel.classList.toggle("is-playing", userRequestedMusic);
  }
  function stopMusic() {
    if (audio) audio.pause();
    userRequestedMusic = false;
    paintMusic();
  }
  if (musicToggle && audio) {
    musicToggle.addEventListener("click", () => {
      if (userRequestedMusic) {
        stopMusic();
        return;
      }
      userRequestedMusic = true;
      paintMusic();
      const playback = audio.play();
      if (playback && typeof playback.catch === "function") {
        playback.catch(() => {
          userRequestedMusic = false;
          paintMusic();
          if (musicLabel) musicLabel.textContent = "Không thể phát lúc này";
        });
      }
    });
    audio.addEventListener("error", () => {
      userRequestedMusic = false;
      paintMusic();
      if (musicToggle) musicToggle.disabled = true;
      if (musicLabel) musicLabel.textContent = "Nhạc tạm vắng";
    });
    document.addEventListener("visibilitychange", () => {
      if (document.hidden && !audio.paused) audio.pause();
      else if (!document.hidden && userRequestedMusic) {
        const playback = audio.play();
        if (playback && typeof playback.catch === "function") playback.catch(() => stopMusic());
      }
    });
    window.addEventListener("pagehide", () => audio.pause(), { once: true });
  }
  if (volumeInput && audio) {
    volumeInput.addEventListener("input", () => {
      const volume = Math.max(0, Math.min(1, Number(volumeInput.value) / 100));
      audio.volume = volume;
      saveVolume(volume);
    });
  }
  paintMusic();
})();
