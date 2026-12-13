(() => {
  "use strict";

  // Zone ID đã được khai báo trong HTML. Adsterra cấp URL JSAsync riêng trong Publisher Dashboard.
  // Hãy dán URL HTTPS của banner/native JSAsync vào cấu hình bên dưới; không dùng mã Popunder.
  const ZONE_ID = "6276317";
  const ADSTERA_JSASYNC_URL = ""; // Điền URL script JSAsync do Adsterra cấp.
  const slot = document.getElementById("adsterra-slot");
  const target = document.getElementById("adsterra-content");

  if (!slot || !target || slot.dataset.adsterraZone !== ZONE_ID || !ADSTERA_JSASYNC_URL.trim()) return;

  let scriptUrl;
  try { scriptUrl = new URL(ADSTERA_JSASYNC_URL); }
  catch { return; }
  if (scriptUrl.protocol !== "https:" || ADSTERA_JSASYNC_URL.includes("<")) return;

  slot.hidden = false;
  const script = document.createElement("script");
  script.async = true;
  script.src = scriptUrl.href;
  script.dataset.zoneId = ZONE_ID;
  script.referrerPolicy = "strict-origin-when-cross-origin";
  target.appendChild(script);
})();
