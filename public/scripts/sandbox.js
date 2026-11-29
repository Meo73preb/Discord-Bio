/**
 * Tương tác cho:
 *   1. Cửa sổ xem nhanh ở Hero
 *   2. Sandbox đầy đủ của Mate Cat Library (#library-demo)
 *   3. Các nút sao chép mã nguồn / Discord ID có thông báo xác nhận
 *
 * Bám sát bề mặt API thực của `src/library.lua` v1.2.
 */
(function () {
  "use strict";

  var meta = window.MATE_CAT_DATA || {
    version: "1.2",
    defaultThemeRgb: "198, 242, 78",
    defaultThemeHex: "#C6F24E"
  };

  // --------------------------------------------------- Global Toast & Clipboard
  var globalToastEl = null;
  var globalToastTimer = null;

  function showGlobalToast(message, isError) {
    if (!document.body) return;
    if (!globalToastEl) {
      globalToastEl = document.createElement("div");
      globalToastEl.className = "term-toast";
      globalToastEl.setAttribute("role", "status");
      globalToastEl.setAttribute("aria-live", "polite");
      document.body.appendChild(globalToastEl);
    }
    globalToastEl.textContent = message;
    globalToastEl.hidden = false;
    globalToastEl.classList.toggle("is-error", Boolean(isError));
    if (globalToastTimer) window.clearTimeout(globalToastTimer);
    globalToastTimer = window.setTimeout(function () {
      if (globalToastEl) globalToastEl.hidden = true;
    }, 2200);
  }

  function copyToClipboard(text) {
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

  // Xuất helper dùng chung cho `app.js`
  window.mateCatToast = showGlobalToast;
  window.mateCatCopy = copyToClipboard;

  // ------------------------------------------------ Helper: Tablist accessible
  function bindTablist(tabs, panels, tabAttr, panelAttr, onSelect) {
    if (!tabs.length) return null;

    function activate(targetTab, moveFocus) {
      var key = targetTab.getAttribute(tabAttr);
      for (var i = 0; i < tabs.length; i += 1) {
        var isCurrent = tabs[i] === targetTab;
        tabs[i].classList.toggle("is-active", isCurrent);
        tabs[i].setAttribute("aria-selected", String(isCurrent));
        tabs[i].setAttribute("tabindex", isCurrent ? "0" : "-1");
      }
      for (var j = 0; j < panels.length; j += 1) {
        var match = panels[j].getAttribute(panelAttr) === key;
        panels[j].classList.toggle("is-active", match);
        panels[j].hidden = !match;
      }
      if (moveFocus) targetTab.focus();
      if (typeof onSelect === "function") onSelect(targetTab, key);
    }

    for (var idx = 0; idx < tabs.length; idx += 1) {
      (function (tab, index) {
        tab.addEventListener("click", function () {
          activate(tab, false);
        });
        tab.addEventListener("keydown", function (event) {
          var nextIndex = -1;
          if (event.key === "ArrowRight" || event.key === "ArrowDown") {
            nextIndex = (index + 1) % tabs.length;
          } else if (event.key === "ArrowLeft" || event.key === "ArrowUp") {
            nextIndex = (index - 1 + tabs.length) % tabs.length;
          } else if (event.key === "Home") {
            nextIndex = 0;
          } else if (event.key === "End") {
            nextIndex = tabs.length - 1;
          }
          if (nextIndex !== -1) {
            event.preventDefault();
            activate(tabs[nextIndex], true);
          }
        });
      })(tabs[idx], idx);
    }

    return activate;
  }

  function setToggleVisual(button, isOn) {
    button.classList.toggle("is-on", isOn);
    button.setAttribute("aria-pressed", String(isOn));
    var stateText = button.querySelector("[data-toggle-state]");
    if (stateText) stateText.textContent = isOn ? "BẬT" : "TẮT";
  }

  function flashButton(button) {
    button.classList.add("is-flash");
    window.setTimeout(function () {
      button.classList.remove("is-flash");
    }, 150);
  }

  // ============================================ 1. HERO QUICK PREVIEW WINDOW
  var heroCallEl = document.getElementById("hero-inline-call");
  function setHeroCall(codeLine) {
    if (heroCallEl) heroCallEl.textContent = codeLine;
  }

  var heroTabs = Array.prototype.slice.call(document.querySelectorAll("[data-hero-tab]"));
  var heroPanels = Array.prototype.slice.call(document.querySelectorAll("[data-hero-panel]"));
  bindTablist(heroTabs, heroPanels, "data-hero-tab", "data-hero-panel", function (tab) {
    setHeroCall('window:Tab("' + tab.textContent.trim() + '")');
  });

  var heroBtn = document.getElementById("hero-demo-btn");
  if (heroBtn) {
    heroBtn.addEventListener("click", function () {
      flashButton(heroBtn);
      setHeroCall('window:Notify("Đã rót", "Mời ngồi.", 3)');
    });
  }

  var heroPing = document.getElementById("hero-demo-ping");
  if (heroPing) {
    heroPing.addEventListener("click", function () {
      flashButton(heroPing);
      setHeroCall("safeCallback(window, callback) -- pcall OK");
    });
  }

  function bindHeroToggle(id, labelName) {
    var el = document.getElementById(id);
    if (!el) return;
    el.addEventListener("click", function () {
      var next = !el.classList.contains("is-on");
      setToggleVisual(el, next);
      setHeroCall('tab:Toggle("' + labelName + '", ' + next + ")");
    });
  }
  bindHeroToggle("hero-demo-toggle", "Hơi nước ấm trà");
  bindHeroToggle("hero-demo-fit", "Tự co theo Viewport");

  var heroSlider = document.getElementById("hero-demo-slider");
  var heroSliderOut = document.getElementById("hero-demo-slider-out");
  if (heroSlider && heroSliderOut) {
    heroSlider.addEventListener("input", function () {
      heroSliderOut.textContent = heroSlider.value + "°C";
      setHeroCall('tab:Slider("Nhiệt độ nước", ' + heroSlider.value + ")");
    });
  }

  // ============================================ 2. FULL SANDBOX (#library-demo)
  var logEl = document.getElementById("sandbox-log");
  var statusEl = document.getElementById("sandbox-status");
  var sbWindow = document.getElementById("sb-window");
  var sbClosedState = document.getElementById("sb-closed-state");
  var sbFloatToggle = document.getElementById("sb-float-toggle");
  var sbFloatLabel = document.getElementById("sb-float-label");
  var sbCloseBtn = document.getElementById("sb-close-btn");
  var sbReopenBtn = document.getElementById("sb-reopen-btn");
  var sbResetBtn = document.getElementById("sb-reset");
  var sbToastStack = document.getElementById("sb-toast-stack");

  var startedAt = Date.now();
  var logLines = [];

  function esc(value) {
    return String(value).replace(/[&<>"]/g, function (ch) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[ch];
    });
  }

  function stamp() {
    var sec = (Date.now() - startedAt) / 1000;
    return "+" + sec.toFixed(2) + "s";
  }

  function pushLog(html) {
    if (!logEl) return;
    logLines.push('<span class="log-time">[' + stamp() + "]</span> " + html);
    if (logLines.length > 16) logLines.shift();
    logEl.innerHTML = logLines.join("\n");
    logEl.scrollTop = logEl.scrollHeight;
  }

  function pulseStatus(label) {
    if (!statusEl) return;
    statusEl.textContent = label || "callback · OK";
    window.setTimeout(function () {
      if (statusEl) statusEl.textContent = "200 OK · sẵn sàng";
    }, 900);
  }

  function pushSandboxToast(title, desc) {
    if (!sbToastStack) return;
    var card = document.createElement("div");
    card.className = "sb-toast";
    var strong = document.createElement("strong");
    strong.textContent = title;
    var span = document.createElement("span");
    span.textContent = desc;
    card.appendChild(strong);
    card.appendChild(span);
    sbToastStack.appendChild(card);

    while (sbToastStack.children.length > 2) {
      sbToastStack.removeChild(sbToastStack.firstElementChild);
    }

    window.setTimeout(function () {
      if (card.parentNode) card.parentNode.removeChild(card);
    }, 2800);
  }

  function bootLog() {
    logLines = [];
    pushLog('<span class="log-dim">-- Khởi tạo mô phỏng Mate Cat Library v' + esc(meta.version) + "</span>");
    pushLog(
      '<span class="log-ok">ok</span> Library.Version = <span class="log-num">"' +
        esc(meta.version) +
        '"</span> · DEFAULT_THEME = <span class="log-num">Color3.fromRGB(' +
        esc(meta.defaultThemeRgb) +
        ")</span>"
    );
    pushLog(
      '<span class="log-key">local</span> win = Library:<span class="log-key">Window</span>({ Title = <span class="log-str">"Mate Cat Library"</span> })'
    );
  }

  if (logEl && sbWindow) {
    bootLog();

    // 2a. Tabs
    var sbTabs = Array.prototype.slice.call(sbWindow.querySelectorAll("[data-sb-tab]"));
    var sbPanels = Array.prototype.slice.call(sbWindow.querySelectorAll("[data-sb-panel]"));
    var activateSbTab = bindTablist(sbTabs, sbPanels, "data-sb-tab", "data-sb-panel", function (tab) {
      pushLog('<span class="log-key">win:Tab</span>(<span class="log-str">"' + esc(tab.textContent.trim()) + '"</span>)');
      pulseStatus("chuyển tab");
    });

    // 2b. Buttons
    var sbButtons = Array.prototype.slice.call(sbWindow.querySelectorAll("[data-sb-button]"));
    sbButtons.forEach(function (btn) {
      btn.addEventListener("click", function () {
        var name = btn.getAttribute("data-sb-button") || "Button";
        var nTitle = btn.getAttribute("data-notify-title") || "Thông báo";
        var nDesc = btn.getAttribute("data-notify-desc") || "Callback đã chạy thành công.";
        flashButton(btn);
        pushSandboxToast(nTitle, nDesc);
        pushLog('<span class="log-key">tab:Button</span>(<span class="log-str">"' + esc(name) + '"</span>) → callback');
        pushLog(
          '&nbsp;&nbsp;↳ <span class="log-key">win:Notify</span>(<span class="log-str">"' +
            esc(nTitle) +
            '"</span>, <span class="log-str">"' +
            esc(nDesc) +
            '"</span>, <span class="log-num">3</span>)'
        );
        pulseStatus("tab:Button");
      });
    });

    // 2c. Toggles
    var sbToggles = Array.prototype.slice.call(sbWindow.querySelectorAll("[data-sb-toggle]"));
    sbToggles.forEach(function (toggle) {
      toggle.addEventListener("click", function () {
        var name = toggle.getAttribute("data-sb-toggle") || "Toggle";
        var next = !toggle.classList.contains("is-on");
        setToggleVisual(toggle, next);
        pushLog(
          '<span class="log-key">tab:Toggle</span>(<span class="log-str">"' +
            esc(name) +
            '"</span>, <span class="log-num">' +
            next +
            "</span>) · win:Toggle state"
        );
        pulseStatus("tab:Toggle");
      });
    });

    // 2d. Dropdowns (kèm đổi theme thật cho config.Color)
    var sbDropdowns = Array.prototype.slice.call(sbWindow.querySelectorAll("[data-sb-dropdown]"));

    function closeDropdown(drop) {
      drop.classList.remove("is-open");
      var trig = drop.querySelector(".mc-drop-trigger");
      var list = drop.querySelector(".mc-drop-list");
      if (trig) trig.setAttribute("aria-expanded", "false");
      if (list) list.hidden = true;
    }

    sbDropdowns.forEach(function (drop) {
      var name = drop.getAttribute("data-sb-dropdown") || "Dropdown";
      var trigger = drop.querySelector(".mc-drop-trigger");
      var currentEl = drop.querySelector("[data-drop-current]");
      var list = drop.querySelector(".mc-drop-list");
      var options = Array.prototype.slice.call(drop.querySelectorAll(".mc-drop-opt"));
      if (!trigger || !list) return;

      trigger.addEventListener("click", function () {
        var willOpen = !drop.classList.contains("is-open");
        sbDropdowns.forEach(function (other) {
          if (other !== drop) closeDropdown(other);
        });
        drop.classList.toggle("is-open", willOpen);
        trigger.setAttribute("aria-expanded", String(willOpen));
        list.hidden = !willOpen;
      });

      trigger.addEventListener("keydown", function (event) {
        if (event.key === "Escape" && drop.classList.contains("is-open")) {
          closeDropdown(drop);
          trigger.focus();
        }
      });

      options.forEach(function (opt) {
        opt.addEventListener("click", function () {
          options.forEach(function (item) {
            var selected = item === opt;
            item.classList.toggle("is-selected", selected);
            item.setAttribute("aria-selected", String(selected));
          });
          var text = opt.textContent.trim();
          if (currentEl) currentEl.textContent = text;
          closeDropdown(drop);

          var preset = opt.getAttribute("data-theme-preset");
          if (preset) {
            sbWindow.classList.remove("theme-amber", "theme-sage");
            if (preset === "amber") sbWindow.classList.add("theme-amber");
            if (preset === "sage") sbWindow.classList.add("theme-sage");
            var rgbMap = {
              lime: "198, 242, 78",
              amber: "229, 163, 75",
              sage: "143, 179, 153"
            };
            pushLog(
              '<span class="log-key">Library:Window</span>({ Color = <span class="log-num">Color3.fromRGB(' +
                (rgbMap[preset] || meta.defaultThemeRgb) +
                ")</span> })"
            );
          } else {
            pushLog(
              '<span class="log-key">tab:Dropdown</span>(<span class="log-str">"' +
                esc(name) +
                '"</span>) → <span class="log-str">"' +
                esc(text) +
                '"</span>'
            );
          }
          pulseStatus("tab:Dropdown");
        });
      });
    });

    document.addEventListener("click", function (event) {
      sbDropdowns.forEach(function (drop) {
        if (drop.classList.contains("is-open") && !drop.contains(event.target)) {
          closeDropdown(drop);
        }
      });
    });

    // 2e. Sliders + ô nhập số đồng bộ (khớp valueBox trong src/library.lua)
    function bindSandboxSlider(rangeId, numId, labelName) {
      var range = document.getElementById(rangeId);
      var num = document.getElementById(numId);
      if (!range || !num) return null;

      var min = Number(range.min) || 0;
      var max = Number(range.max) || 100;

      function clampVal(raw) {
        var parsed = Math.round(Number(raw));
        if (!Number.isFinite(parsed)) return Number(range.value);
        return Math.max(min, Math.min(max, parsed));
      }

      range.addEventListener("input", function () {
        num.value = range.value;
      });

      range.addEventListener("change", function () {
        num.value = range.value;
        pushLog(
          '<span class="log-key">tab:Slider</span>(<span class="log-str">"' +
            esc(labelName) +
            '"</span>, <span class="log-num">' +
            esc(range.value) +
            "</span>)"
        );
        pulseStatus("tab:Slider");
      });

      num.addEventListener("change", function () {
        var clean = clampVal(num.value);
        num.value = String(clean);
        range.value = String(clean);
        pushLog(
          '<span class="log-key">slider:Set</span>(<span class="log-num">' +
            clean +
            '</span>) <span class="log-dim">-- từ ô nhập số</span>'
        );
        pulseStatus("slider:Set");
      });

      return function resetValue(val) {
        range.value = String(val);
        num.value = String(val);
      };
    }

    var resetEnergy = bindSandboxSlider("sb-energy", "sb-energy-num", "Mức năng lượng");
    var resetFov = bindSandboxSlider("sb-fov", "sb-fov-num", "Góc nhìn (FOV)");

    // 2f. Ẩn / Hiện cửa sổ (nút nổi "M" & nút đóng ×)
    function setWindowVisible(visible, sourceCall) {
      sbWindow.hidden = !visible;
      if (sbClosedState) sbClosedState.hidden = visible;
      if (sbFloatToggle) sbFloatToggle.setAttribute("aria-pressed", String(visible));
      if (sbFloatLabel) sbFloatLabel.textContent = visible ? "Ẩn cửa sổ" : "Hiện cửa sổ";
      if (sourceCall) {
        pushLog('<span class="log-key">' + sourceCall + "</span>() → Visible = <span class=\"log-num\">" + visible + "</span>");
        pulseStatus(visible ? "window:Show" : "window:Hide");
      }
    }

    if (sbCloseBtn) {
      sbCloseBtn.addEventListener("click", function () {
        setWindowVisible(false, "window:Hide");
      });
    }

    if (sbReopenBtn) {
      sbReopenBtn.addEventListener("click", function () {
        setWindowVisible(true, "window:Show");
      });
    }

    if (sbFloatToggle) {
      sbFloatToggle.addEventListener("click", function () {
        var isVisible = !sbWindow.hidden;
        setWindowVisible(!isVisible, "window:Toggle");
      });
    }

    // 2g. Đặt lại mặc định
    if (sbResetBtn) {
      sbResetBtn.addEventListener("click", function () {
        setWindowVisible(true, null);
        sbWindow.classList.remove("theme-amber", "theme-sage");
        if (activateSbTab && sbTabs[0]) activateSbTab(sbTabs[0], false);

        if (sbToggles[0]) setToggleVisual(sbToggles[0], true);
        if (sbToggles[1]) setToggleVisual(sbToggles[1], false);

        sbDropdowns.forEach(function (drop) {
          closeDropdown(drop);
          var opts = drop.querySelectorAll(".mc-drop-opt");
          var cur = drop.querySelector("[data-drop-current]");
          if (opts.length) {
            for (var k = 0; k < opts.length; k += 1) {
              opts[k].classList.toggle("is-selected", k === 0);
              opts[k].setAttribute("aria-selected", String(k === 0));
            }
            if (cur) cur.textContent = opts[0].textContent.trim();
          }
        });

        if (resetEnergy) resetEnergy(68);
        if (resetFov) resetFov(75);
        if (sbToastStack) sbToastStack.innerHTML = "";

        bootLog();
        pushLog('<span class="log-ok">reset</span> Đã đưa toàn bộ control về trạng thái mặc định.');
        pulseStatus("đã đặt lại");
      });
    }
  }

  // ============================================ 3. NÚT SAO CHÉP MÃ / TEXT
  function bindCopyButtons() {
    var codeBtns = document.querySelectorAll(".copy-code-btn");
    for (var i = 0; i < codeBtns.length; i += 1) {
      (function (btn) {
        var resetTimer = null;
        var labelEl = btn.querySelector("[data-copy-label]") || btn;
        var defaultText = labelEl.textContent;

        btn.addEventListener("click", function () {
          var targetId = btn.getAttribute("data-copy-target");
          var codeNode = targetId ? document.getElementById(targetId) : null;
          if (!codeNode) return;

          copyToClipboard(codeNode.textContent || "")
            .then(function () {
              labelEl.textContent = "Đã sao chép ✓";
              btn.classList.add("is-copied");
              showGlobalToast("Đã sao chép đoạn mã Luau vào clipboard");
            })
            .catch(function () {
              labelEl.textContent = "Không thể chép tự động";
              showGlobalToast("Trình duyệt chặn clipboard — hãy bôi đen mã để sao chép.", true);
            })
            .finally(function () {
              if (resetTimer) window.clearTimeout(resetTimer);
              resetTimer = window.setTimeout(function () {
                labelEl.textContent = defaultText;
                btn.classList.remove("is-copied");
              }, 1800);
            });
        });
      })(codeBtns[i]);
    }

    var textBtns = document.querySelectorAll(".copy-text-btn");
    for (var j = 0; j < textBtns.length; j += 1) {
      (function (btn) {
        var resetTimer = null;
        var labelEl = btn.querySelector("[data-copy-label]") || btn;
        var defaultText = labelEl.textContent;

        btn.addEventListener("click", function () {
          var value = btn.getAttribute("data-copy-value") || "";
          if (!value) return;

          copyToClipboard(value)
            .then(function () {
              labelEl.textContent = "Đã sao chép ID ✓";
              btn.classList.add("is-copied");
              showGlobalToast("Copied to clipboard · Discord ID " + value);
            })
            .catch(function () {
              showGlobalToast("Không thể chép tự động · ID: " + value, true);
            })
            .finally(function () {
              if (resetTimer) window.clearTimeout(resetTimer);
              resetTimer = window.setTimeout(function () {
                labelEl.textContent = defaultText;
                btn.classList.remove("is-copied");
              }, 1800);
            });
        });
      })(textBtns[j]);
    }
  }

  bindCopyButtons();
})();
