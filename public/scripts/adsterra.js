(() => {
  "use strict";

  const ZONE_ID = "6276317";
  const UNIT_ID = "32834000"; // NativeBanner_1 trong ảnh dashboard.
  const SCRIPT_URL = "https://bauval.org/21/ca79c77af781d831b7b04d451fe6fe73";
  const CONTAINER_ID = "container-ca79c77af781d831b7b04d451fe6fe73";

  const slot = document.getElementById("adsterra-slot");
  const target = document.getElementById("adsterra-content");
  if (!slot || !target || slot.dataset.adsterraZone !== ZONE_ID || slot.dataset.adsterraUnit !== UNIT_ID) return;
  if (document.getElementById(CONTAINER_ID)) return;

  const script = document.createElement("script");
  script.async = true;
  script.fetchPriority = "high";
  script.setAttribute("data-cfasync", "false");
  script.src = SCRIPT_URL;

  const container = document.createElement("div");
  container.id = CONTAINER_ID;
  container.className = "adsterra-native-container";

  // Giữ đúng thứ tự snippet publisher cung cấp: script trước, container sau.
  target.append(script, container);
})();
