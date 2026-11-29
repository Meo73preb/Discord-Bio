/**
 * /Library — Trang HTML mô phỏng giao diện Mate Cat Library v1.2.
 *
 * Tất cả tương tác đều cục bộ: tab (chuột + bàn phím), công tắc, danh sách chọn,
 * thanh trượt, thông báo, sao chép lệnh loadstring, ẩn/hiện bằng nút nổi M và kéo cửa sổ.
 */
(function () {
  "use strict";

  var meta = window.MATE_CAT_DATA || {
    version: "1.2",
    defaultThemeRgb: "198, 242, 78"
  };

  var toastStack = document.getElementById("mock-toasts");
  var consoleEl = document.getElementById("mock-console");
  var win = document.getElementById("lib-window");
  var handle = document.getElementById("lib-handle");
  var closeBtn = document.getElementById("lib-close");
  var reopen = document.getElementById("mock-reopen");
  var reopenBtn = document.getElementById("mock-reopen-btn");
  var floatBtn = document.getElementById("mock-float-btn");
  var floatText = document.getElementById("mock-float-text");
  var copyBtn = document.getElementById("copy-loadstring");
  var copyLabel = document.getElementById("copy-loadstring-label");
  var loadstringEl = document.getElementById("loadstring-text");

  if (!win || !consoleEl) return;

  function esc(value) {
    return String(value).replace(/[&<>"']/g, function (ch) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch];
    });
  }

  var logRows = ["[boot] /Library · đang đọc thông số thư viện…"];
  function renderLog() {
    consoleEl.innerHTML = logRows.join("\n");
    consoleEl.scrollTop = consoleEl.scrollHeight;
  }

  function pushLog(line) {
    var stamp = new Date().toLocaleTimeString("vi-VN", { hour12: false });
    logRows.push("[" + stamp + "] " + line);
    if (logRows.length > 15) logRows.shift();
    renderLog();
  }

  function notify(title, description) {
    if (!toastStack) return;
    var card = document.createElement("div");
    card.className = "mock-toast";
    var head = document.createElement("strong");
    head.textContent = title;
    var body = document.createElement("span");
    body.textContent = description;
    card.appendChild(head);
    card.appendChild(body);
    toastStack.appendChild(card);

    while (toastStack.children.length > 4) {
      toastStack.removeChild(toastStack.firstElementChild);
    }

    window.setTimeout(function () {
      if (card.parentNode) card.parentNode.removeChild(card);
    }, 2800);
  }

  // --------------------------------------------------- Sao chép lệnh loadstring
  function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text);
    }
    return new Promise(function (resolve, reject) {
      var helper = document.createElement("textarea");
      helper.value = text;
      helper.setAttribute("readonly", "");
      helper.className = "clipboard-helper";
      document.body.appendChild(helper);
      helper.select();
      var ok = false;
      try {
        ok = document.execCommand("copy");
      } catch (error) {
        ok = false;
      }
      helper.remove();
      if (ok) resolve();
      else reject(new Error("Clipboard unavailable"));
    });
  }

  if (copyBtn && loadstringEl) {
    var copyTimer = null;
    copyBtn.addEventListener("click", function () {
      copyText(loadstringEl.textContent || "")
        .then(function () {
          if (copyLabel) copyLabel.textContent = "Đã chép ✓";
          notify("Đã sao chép", "Lệnh loadstring đã được lưu vào clipboard.");
          pushLog('<span class="key">copy</span> Đã sao chép lệnh nạp /Library');
        })
        .catch(function () {
          notify("Không thể tự chép", "Hãy bôi đen dòng lệnh để sao chép thủ công.");
        })
        .finally(function () {
          if (copyTimer) window.clearTimeout(copyTimer);
          copyTimer = window.setTimeout(function () {
            if (copyLabel) copyLabel.textContent = "Sao chép";
          }, 1800);
        });
    });
  }

  // ------------------------------------------------------------------ Tablist
  var tabs = Array.prototype.slice.call(document.querySelectorAll(".lib-tab"));
  var pages = Array.prototype.slice.call(document.querySelectorAll(".lib-page"));

  function activateTab(tab, moveFocus) {
    var id = tab.dataset.page;
    tabs.forEach(function (other) {
      var active = other === tab;
      other.classList.toggle("is-active", active);
      other.setAttribute("aria-selected", String(active));
      other.setAttribute("tabindex", active ? "0" : "-1");
    });
    pages.forEach(function (page) {
      var match = page.dataset.page === id;
      page.classList.toggle("is-active", match);
      page.hidden = !match;
    });
    if (moveFocus) tab.focus();
    pushLog('<span class="lua">window:Tab</span>("' + esc(tab.textContent.trim()) + '") · đã chuyển tab');
  }

  tabs.forEach(function (tab, index) {
    tab.addEventListener("click", function () {
      activateTab(tab, false);
    });
    tab.addEventListener("keydown", function (event) {
      var next = -1;
      if (event.key === "ArrowRight" || event.key === "ArrowDown") {
        next = (index + 1) % tabs.length;
      } else if (event.key === "ArrowLeft" || event.key === "ArrowUp") {
        next = (index - 1 + tabs.length) % tabs.length;
      } else if (event.key === "Home") {
        next = 0;
      } else if (event.key === "End") {
        next = tabs.length - 1;
      }
      if (next !== -1) {
        event.preventDefault();
        activateTab(tabs[next], true);
      }
    });
  });

  // ------------------------------------------------------------------ Nút bấm
  Array.prototype.forEach.call(document.querySelectorAll(".lib-control"), function (button) {
    button.addEventListener("click", function () {
      var parts = (button.dataset.notify || "Đã chạy|Callback đã được gọi.").split("|");
      var labelSpan = button.querySelector("span");
      var btnName = (labelSpan ? labelSpan.textContent : button.textContent).trim();
      button.classList.add("is-flash");
      window.setTimeout(function () {
        button.classList.remove("is-flash");
      }, 150);
      notify(parts[0], parts[1]);
      pushLog('<span class="lua">tab:Button</span>("' + esc(btnName) + '") · callback OK');
    });
  });

  // ----------------------------------------------------------------- Công tắc
  Array.prototype.forEach.call(document.querySelectorAll(".lib-toggle"), function (toggle) {
    toggle.addEventListener("click", function () {
      var on = !toggle.classList.contains("is-on");
      toggle.classList.toggle("is-on", on);
      toggle.setAttribute("aria-pressed", String(on));
      var stateLabel = toggle.querySelector("[data-state-label]");
      if (stateLabel) stateLabel.textContent = on ? "BẬT" : "TẮT";

      var raw = on ? toggle.dataset.notify : toggle.dataset.notifyOff || toggle.dataset.notify;
      var parts = (raw || "Công tắc|Đã đổi trạng thái.").split("|");
      notify(parts[0], parts[1]);
      var titleSpan = toggle.querySelector("span");
      pushLog('<span class="lua">tab:Toggle</span>("' + esc((titleSpan ? titleSpan.textContent : "Toggle").trim()) + '", ' + on + ")");
    });
  });

  // ------------------------------------------------------------ Danh sách chọn
  var dropdowns = Array.prototype.slice.call(document.querySelectorAll("[data-dropdown]"));

  function closeDrop(root) {
    root.classList.remove("is-open");
    var head = root.querySelector(".lib-drop-head");
    var list = root.querySelector(".lib-options");
    if (head) head.setAttribute("aria-expanded", "false");
    if (list) list.hidden = true;
  }

  dropdowns.forEach(function (root) {
    var head = root.querySelector(".lib-drop-head");
    var valueEl = root.querySelector("[data-drop-value]");
    var list = root.querySelector(".lib-options");
    var options = Array.prototype.slice.call(root.querySelectorAll(".lib-option"));
    if (!head || !list) return;

    head.addEventListener("click", function () {
      var open = !root.classList.contains("is-open");
      dropdowns.forEach(function (other) {
        if (other !== root) closeDrop(other);
      });
      root.classList.toggle("is-open", open);
      head.setAttribute("aria-expanded", String(open));
      list.hidden = !open;
    });

    head.addEventListener("keydown", function (event) {
      if (event.key === "Escape" && root.classList.contains("is-open")) {
        closeDrop(root);
        head.focus();
      }
    });

    options.forEach(function (option) {
      option.addEventListener("click", function () {
        options.forEach(function (other) {
          var active = other === option;
          other.classList.toggle("is-selected", active);
          other.setAttribute("aria-selected", String(active));
        });
        var chosen = option.textContent.trim();
        if (valueEl) valueEl.textContent = chosen;
        closeDrop(root);

        var themePreset = option.getAttribute("data-window-theme");
        if (themePreset) {
          win.classList.remove("theme-amber", "theme-sage");
          if (themePreset === "amber") win.classList.add("theme-amber");
          if (themePreset === "sage") win.classList.add("theme-sage");
        }

        var dropLabel = head.querySelector("span");
        notify(dropLabel ? dropLabel.textContent.trim() : "Dropdown", "Đã chọn " + chosen + ".");
        pushLog('<span class="lua">tab:Dropdown</span> → "' + esc(chosen) + '"');
      });
    });
  });

  document.addEventListener("click", function (event) {
    dropdowns.forEach(function (root) {
      if (root.classList.contains("is-open") && !root.contains(event.target)) {
        closeDrop(root);
      }
    });
  });

  // --------------------------------------------------------------- Thanh trượt
  function bindRange(id, outId, suffix) {
    var input = document.getElementById(id);
    var out = document.getElementById(outId);
    if (!input || !out) return;
    input.addEventListener("input", function () {
      out.textContent = input.value + (suffix || "");
    });
    input.addEventListener("change", function () {
      pushLog('<span class="lua">tab:Slider</span>(' + esc(input.value) + ") · giá trị mới đã ghi");
    });
  }
  bindRange("temp-range", "temp-out", "°C");
  bindRange("energy-range", "energy-out", "");

  // ------------------------------------------------ Kéo cửa sổ trên màn hình rộng
  var drag = { active: false, moved: false, startX: 0, startY: 0, left: 0, top: 0, pointer: null };
  if (handle) {
    handle.addEventListener("pointerdown", function (event) {
      if (window.innerWidth < 768) return;
      if (event.target && event.target.closest("button")) return;
      if (event.pointerType === "mouse" && event.button !== 0) return;

      var rect = win.getBoundingClientRect();
      drag.active = true;
      drag.moved = false;
      drag.pointer = event.pointerId;
      drag.startX = event.clientX;
      drag.startY = event.clientY;
      drag.left = rect.left;
      drag.top = rect.top;

      win.style.position = "fixed";
      win.style.width = rect.width + "px";
      win.style.margin = "0";
      win.style.left = rect.left + "px";
      win.style.top = rect.top + "px";
      handle.setPointerCapture(event.pointerId);
      event.preventDefault();
    });

    handle.addEventListener("pointermove", function (event) {
      if (!drag.active || event.pointerId !== drag.pointer) return;
      var dx = event.clientX - drag.startX;
      var dy = event.clientY - drag.startY;
      if (Math.hypot(dx, dy) > 5) drag.moved = true;
      var width = win.offsetWidth;
      var height = win.offsetHeight;
      var x = Math.max(8, Math.min(window.innerWidth - width - 8, drag.left + dx));
      var y = Math.max(8, Math.min(window.innerHeight - height - 8, drag.top + dy));
      win.style.left = x + "px";
      win.style.top = y + "px";
    });

    function endDrag(event) {
      if (!drag.active || event.pointerId !== drag.pointer) return;
      drag.active = false;
      drag.pointer = null;
      if (drag.moved) pushLog('<span class="key">drag</span> cửa sổ mô phỏng đã đổi vị trí');
    }

    handle.addEventListener("pointerup", endDrag);
    handle.addEventListener("pointercancel", endDrag);
  }

  window.addEventListener(
    "resize",
    function () {
      if (win.style.position !== "fixed") return;
      if (window.innerWidth < 768) {
        win.style.position = "";
        win.style.width = "";
        win.style.left = "";
        win.style.top = "";
        win.style.margin = "";
        return;
      }
      var rect = win.getBoundingClientRect();
      var maxWidth = window.innerWidth - 16;
      var width = Math.min(rect.width, maxWidth);
      win.style.width = width + "px";
      win.style.left = Math.max(8, Math.min(window.innerWidth - width - 8, rect.left)) + "px";
      win.style.top = Math.max(8, Math.min(window.innerHeight - rect.height - 8, rect.top)) + "px";
    },
    { passive: true }
  );

  // ---------------------------------------------------------- Ẩn / mở lại cửa sổ
  function setWindowVisible(visible) {
    win.classList.toggle("is-dim", !visible);
    if (reopen) reopen.hidden = visible;
    if (floatBtn) floatBtn.setAttribute("aria-pressed", String(visible));
    if (floatText) floatText.textContent = visible ? "Nút nổi: Đang mở" : "Nút nổi: Đang ẩn";
    if (!visible && win.style.position === "fixed") {
      win.style.position = "";
      win.style.width = "";
      win.style.left = "";
      win.style.top = "";
      win.style.margin = "";
    }
  }

  if (closeBtn) {
    closeBtn.addEventListener("click", function () {
      setWindowVisible(false);
      notify("Đã thu nhỏ", "Bấm nút nổi M hoặc nút mở lại để hiển thị cửa sổ.");
      pushLog('<span class="warn">window:Hide</span>() · cửa sổ mô phỏng đã ẩn');
    });
  }

  if (reopenBtn) {
    reopenBtn.addEventListener("click", function () {
      setWindowVisible(true);
      notify("Đã mở lại", "Giao diện mô phỏng sẵn sàng.");
      pushLog('<span class="lua">window:Show</span>() · cửa sổ đã hiện lại');
    });
  }

  if (floatBtn) {
    floatBtn.addEventListener("click", function () {
      var currentlyVisible = !win.classList.contains("is-dim");
      setWindowVisible(!currentlyVisible);
      pushLog('<span class="lua">window:Toggle</span>() → Visible = ' + !currentlyVisible);
    });
  }

  // ---------------------------------------------------------------- Khởi động
  renderLog();
  pushLog('<span class="key">GET</span> /Library · phản hồi mô phỏng đã sẵn sàng');
  pushLog("Mate Cat Library " + esc(meta.version) + " · Color3.fromRGB(" + esc(meta.defaultThemeRgb) + ")");
})();
