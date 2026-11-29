/**
 * Nguồn dữ liệu chuẩn cho giao diện web của Mate Cat Library & Trà Mèo.
 * Đồng bộ trực tiếp với `src/library.lua` (kiểm tra tự động bởi `scripts/check-routes.mjs`).
 */
(function () {
  "use strict";

  var PRODUCT_DATA = Object.freeze({
    libraryName: "Mate Cat Library",
    version: "1.2",
    defaultThemeRgb: "198, 242, 78",
    defaultThemeHex: "#C6F24E",
    darkSurfaceRgb: "7, 13, 9",
    panelSurfaceRgb: "11, 20, 16",
    controlSurfaceRgb: "19, 36, 23",
    windowMaxSize: "500 × 350 px",
    windowMinSize: "260 × 220 px",
    endpointUrl: "https://meo-mate.site/Library",
    previewPath: "/Library?preview=1",
    rawPath: "/Library?raw=1",
    repoUrl: "https://github.com/Meo73preb/Discord-Bio",
    githubProfileUrl: "https://github.com/Meo73preb",
    discordUrl: "https://discord.com/users/1159075341227278377",
    discordId: "1159075341227278377",
    discordHandle: "@meo_mate",
    snippets: Object.freeze({
      minimal: [
        'local Library = loadstring(game:HttpGet("https://meo-mate.site/Library"))()',
        'local window = Library:Window({ Title = "Trà Thất" })',
        'local tab = window:Tab("Trang chủ")',
        "",
        'tab:Button("Rót trà", function()',
        '    window:Notify("Đã rót", "Mời ngồi.", 3)',
        "end)"
      ].join("\n"),
      quickstart: [
        "-- 1. Nạp thư viện ở phía Client (cần Players.LocalPlayer)",
        'local Library = loadstring(game:HttpGet("https://meo-mate.site/Library"))()',
        "",
        "-- 2. Tạo cửa sổ chính (tối đa 500x350, tự co theo khung nhìn)",
        "local window = Library:Window({",
        '    Title = "Trà Thất",',
        "    Color = Color3.fromRGB(198, 242, 78), -- tùy chọn, mặc định #C6F24E",
        '    OpenButtonText = "M",                 -- nút tròn nổi ẩn/hiện nhanh',
        "})",
        "",
        "-- 3. Tạo tab và nhãn phân mục",
        'local homeTab = window:Tab("Trang chủ")',
        'homeTab:Label("Điều khiển")',
        "",
        "-- 4. Gắn các control và thông báo",
        'homeTab:Button("Rót trà", function()',
        '    window:Notify("Đã rót", "Chén trà đầu tiên đã sẵn sàng.", 3)',
        "end)",
        "",
        'local steamToggle = homeTab:Toggle("Hơi nước", true, function(state)',
        '    print("Hơi nước:", state)',
        "end)",
        "",
        'local teaDropdown = homeTab:Dropdown("Loại trà", { "Trà xanh", "Ô long", "Phổ nhĩ" }, "Trà xanh", function(selected)',
        '    print("Loại trà:", selected)',
        "end)",
        "",
        'local tempSlider = homeTab:Slider("Nhiệt độ nước", 60, 100, 78, function(value)',
        '    print("Nhiệt độ:", value)',
        "end, 1)"
      ].join("\n"),
      loadstringOnly: 'local Library = loadstring(game:HttpGet("https://meo-mate.site/Library"))()'
    })
  });

  window.MATE_CAT_DATA = PRODUCT_DATA;

  // Đồng bộ mọi phần tử gắn data-lib-* để tránh lệch số phiên bản / màu mặc định.
  var versionNodes = document.querySelectorAll("[data-lib-version]");
  for (var i = 0; i < versionNodes.length; i += 1) {
    versionNodes[i].textContent = PRODUCT_DATA.version;
  }

  var rgbNodes = document.querySelectorAll("[data-lib-theme-rgb]");
  for (var j = 0; j < rgbNodes.length; j += 1) {
    rgbNodes[j].textContent = "Color3.fromRGB(" + PRODUCT_DATA.defaultThemeRgb + ")";
  }

  var hexNodes = document.querySelectorAll("[data-lib-theme-hex]");
  for (var k = 0; k < hexNodes.length; k += 1) {
    hexNodes[k].textContent = PRODUCT_DATA.defaultThemeHex;
  }
})();
