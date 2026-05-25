(function () {
  var flags = [
    { bit: 0x1, label: "read paired", zh: "template 有多段 / paired read" },
    { bit: 0x2, label: "read mapped in proper pair", zh: "按 aligner 标准正确成对比对" },
    { bit: 0x4, label: "read unmapped", zh: "当前 segment 未比对" },
    { bit: 0x8, label: "mate unmapped", zh: "mate/next segment 未比对" },
    { bit: 0x10, label: "read reverse strand", zh: "当前 segment 位于反向链" },
    { bit: 0x20, label: "mate reverse strand", zh: "mate/next segment 位于反向链" },
    { bit: 0x40, label: "first in pair", zh: "template 中第一个 segment" },
    { bit: 0x80, label: "second in pair", zh: "template 中最后一个 segment" },
    { bit: 0x100, label: "not primary alignment", zh: "secondary alignment / 非 primary 比对" },
    { bit: 0x200, label: "read fails platform/vendor quality checks", zh: "未通过平台或供应商质量控制" },
    { bit: 0x400, label: "read is PCR or optical duplicate", zh: "PCR 或 optical duplicate" },
    { bit: 0x800, label: "supplementary alignment", zh: "supplementary alignment" }
  ];

  var isSyncing = false;

  function parseFlag(value) {
    var text = value.trim();
    if (!text) return null;
    if (/^0x[0-9a-f]+$/i.test(text)) return parseInt(text, 16);
    if (/^\d+$/.test(text)) return parseInt(text, 10);
    return NaN;
  }

  function has(flag, bit) {
    return (flag & bit) !== 0;
  }

  function formatHex(flag) {
    return "0x" + flag.toString(16).toUpperCase();
  }

  function escapeHtml(value) {
    return String(value).replace(/[&<>"']/g, function (char) {
      return {
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;"
      }[char];
    });
  }

  function buildWarnings(flag) {
    var warnings = [];
    if (has(flag, 0x2) && !has(flag, 0x1)) {
      warnings.push("设置了 properly paired，但没有 paired bit；这通常是不一致的组合。");
    }
    if ((has(flag, 0x8) || has(flag, 0x20) || has(flag, 0x40) || has(flag, 0x80)) && !has(flag, 0x1)) {
      warnings.push("出现 mate/first/second 相关 bit，但没有 paired bit；解释前应检查数据来源。");
    }
    if (has(flag, 0x40) && has(flag, 0x80)) {
      warnings.push("同时设置 first 和 second。多段 template 可能合法，但普通 paired-end 中通常需要额外确认。");
    }
    if (has(flag, 0x4) && has(flag, 0x2)) {
      warnings.push("当前 read 未比对但又标记为 properly paired；很多流程会认为这不合理。");
    }
    if (has(flag, 0x4) && has(flag, 0x10)) {
      warnings.push("当前 read unmapped 时，reverse strand bit 不应被当作常规比对方向解释。");
    }
    if (has(flag, 0x8) && has(flag, 0x20)) {
      warnings.push("mate unmapped 时，mate reverse strand bit 可能只是占位或工具约定。");
    }
    if (has(flag, 0x100) && has(flag, 0x800)) {
      warnings.push("同时设置 secondary 和 supplementary；多数分析流程会把两者作为不同类别处理。");
    }
    return warnings;
  }

  function metric(label, value) {
    return '<div class="flag-tool__metric"><span>' + escapeHtml(label) + "</span><strong>" + escapeHtml(value) + "</strong></div>";
  }

  function renderChecks(flag) {
    var checks = document.getElementById("flag-checks");
    if (!checks) return;

    if (!checks.children.length) {
      checks.innerHTML = flags.map(function (item) {
        var id = "flag-bit-" + item.bit;
        return [
          '<label class="flag-check" for="' + id + '">',
          '<input id="' + id + '" type="checkbox" value="' + item.bit + '">',
          '<span><strong>' + escapeHtml(item.label) + '</strong>',
          '<small><code>' + formatHex(item.bit) + "</code> / " + item.bit + " - " + escapeHtml(item.zh) + "</small></span>",
          "</label>"
        ].join("");
      }).join("");

      Array.prototype.forEach.call(checks.querySelectorAll("input"), function (checkbox) {
        checkbox.addEventListener("change", updateFromChecks);
      });
    }

    Array.prototype.forEach.call(checks.querySelectorAll("input"), function (checkbox) {
      checkbox.checked = has(flag, Number(checkbox.value));
    });
  }

  function renderFlag(flag) {
    var summary = document.getElementById("flag-summary");
    var bits = document.getElementById("flag-bits");
    var warnings = document.getElementById("flag-warnings");
    var explanation = document.getElementById("flag-explanation");
    if (!summary || !bits || !warnings || !explanation) return;

    var active = flags.filter(function (item) { return has(flag, item.bit); });
    summary.innerHTML = [
      metric("十进制", String(flag)),
      metric("十六进制", formatHex(flag)),
      metric("已设置 bit 数", String(active.length))
    ].join("");

    explanation.innerHTML = active.length
      ? '<ul>' + active.map(function (item) {
        return "<li><strong>" + escapeHtml(item.label) + "</strong> - " + escapeHtml(item.zh) + "</li>";
      }).join("") + "</ul>"
      : '<p class="flag-tool__empty">未设置任何 bit。FLAG 0 通常表示单端、primary、mapped、forward、非 duplicate、通过 QC 的记录，但仍需结合其它 SAM 字段解释。</p>';

    bits.innerHTML = flags.map(function (item) {
      var on = has(flag, item.bit);
      return [
        '<div class="flag-bit ' + (on ? "flag-bit--on" : "") + '">',
        '<div class="flag-bit__top"><span>' + escapeHtml(item.label) + '</span><span>' + (on ? "ON" : "OFF") + '</span></div>',
        '<div class="flag-bit__desc"><code>' + formatHex(item.bit) + '</code> / ' + item.bit + " - " + escapeHtml(item.zh) + "</div>",
        "</div>"
      ].join("");
    }).join("");

    var warningItems = buildWarnings(flag);
    warnings.innerHTML = warningItems.length
      ? warningItems.map(function (text) { return '<div class="flag-warning">' + escapeHtml(text) + "</div>"; }).join("")
      : "";
  }

  function updateFromInput() {
    if (isSyncing) return;
    var input = document.getElementById("flag-input");
    var error = document.getElementById("flag-error");
    if (!input || !error) return;

    var parsed = parseFlag(input.value);
    error.textContent = "";

    if (parsed === null) {
      renderFlag(0);
      renderChecks(0);
      return;
    }
    if (!Number.isFinite(parsed) || parsed < 0 || parsed > 4095) {
      error.textContent = "请输入 0 到 4095 之间的整数，支持 0x 前缀十六进制。";
      return;
    }

    renderFlag(parsed);
    renderChecks(parsed);
  }

  function updateFromChecks() {
    var input = document.getElementById("flag-input");
    var error = document.getElementById("flag-error");
    var checks = document.getElementById("flag-checks");
    if (!input || !checks) return;

    var value = 0;
    Array.prototype.forEach.call(checks.querySelectorAll("input:checked"), function (checkbox) {
      value += Number(checkbox.value);
    });

    isSyncing = true;
    input.value = String(value);
    if (error) error.textContent = "";
    isSyncing = false;

    renderFlag(value);
    renderChecks(value);
  }

  function initFlagTool() {
    var input = document.getElementById("flag-input");
    var clear = document.getElementById("flag-clear");
    if (!input) return;

    renderChecks(parseFlag(input.value) || 0);
    input.addEventListener("input", updateFromInput);
    if (clear) {
      clear.addEventListener("click", function () {
        input.value = "";
        input.focus();
        updateFromInput();
      });
    }
    updateFromInput();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initFlagTool);
  } else {
    initFlagTool();
  }
})();
