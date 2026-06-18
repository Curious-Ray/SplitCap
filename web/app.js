(function () {
  "use strict";

  var Core = window.SplitCapCore;
  var outputs = [];

  var form = document.getElementById("splitForm");
  var sourceType = document.getElementById("sourceType");
  var sourceFile = document.getElementById("sourceFile");
  var srtFiles = document.getElementById("srtFiles");
  var outputPrefix = document.getElementById("outputPrefix");
  var csvFps = document.getElementById("csvFps");
  var statusText = document.getElementById("statusText");
  var summaryTitle = document.getElementById("summaryTitle");
  var statsGrid = document.getElementById("statsGrid");
  var outputList = document.getElementById("outputList");
  var downloadZipButton = document.getElementById("downloadZipButton");
  var resetButton = document.getElementById("resetButton");

  function setStatus(message, isWarning) {
    statusText.textContent = message;
    statusText.classList.toggle("warning", Boolean(isWarning));
  }

  function readFile(file) {
    return file.text();
  }

  function detectSourceType(file, requestedType) {
    if (requestedType !== "auto") {
      return requestedType;
    }

    var name = file.name.toLowerCase();
    if (name.endsWith(".json")) {
      return "json";
    }
    if (name.endsWith(".csv")) {
      return "csv";
    }
    return "json";
  }

  function parseSource(text, file, requestedType) {
    var type = detectSourceType(file, requestedType);

    if (requestedType === "auto" && type === "json") {
      try {
        return Core.parseJsonDiarization(text);
      } catch (jsonError) {
        return Core.parseCsvTranscript(text, { fps: Number(csvFps.value) || 25 });
      }
    }

    if (type === "csv") {
      return Core.parseCsvTranscript(text, { fps: Number(csvFps.value) || 25 });
    }

    return Core.parseJsonDiarization(text);
  }

  function baseName(fileName) {
    return Core.inferPrefix(fileName || "captions");
  }

  function outputPrefixForFile(file, multiple) {
    var typed = outputPrefix.value.trim();
    if (!typed) {
      return baseName(file.name);
    }
    return multiple ? Core.safeFilePart(typed + "_" + baseName(file.name)) : Core.safeFilePart(typed);
  }

  function renderStats(stats) {
    var values = [
      stats.speakers,
      stats.blocks,
      stats.files,
      stats.fallbacks
    ];

    Array.from(statsGrid.querySelectorAll("strong")).forEach(function (node, index) {
      node.textContent = String(values[index]);
    });
  }

  function createDownloadUrl(text) {
    return URL.createObjectURL(new Blob([text], { type: "text/plain;charset=utf-8" }));
  }

  function renderOutputs(results, stats) {
    outputs.forEach(function (item) {
      if (item.url) {
        URL.revokeObjectURL(item.url);
      }
    });

    outputs = results.map(function (item) {
      return Object.assign({}, item, { url: createDownloadUrl(item.srt) });
    });

    summaryTitle.textContent = outputs.length ? outputs.length + " output files" : "No files yet";
    downloadZipButton.disabled = outputs.length === 0;
    renderStats(stats);

    if (!outputs.length) {
      outputList.innerHTML = '<div class="empty-state">Select files and split captions.</div>';
      return;
    }

    outputList.innerHTML = "";
    outputs.forEach(function (item) {
      var row = document.createElement("article");
      row.className = "output-item";

      var copy = document.createElement("div");
      var title = document.createElement("h3");
      title.textContent = item.fileName;
      var detail = document.createElement("p");
      detail.textContent = item.speaker + " - " + item.entries.length + " blocks";
      copy.append(title, detail);

      var link = document.createElement("a");
      link.className = "download-link";
      link.href = item.url;
      link.download = item.fileName;
      link.textContent = "Download";

      row.append(copy, link);
      outputList.append(row);
    });
  }

  function crc32(bytes) {
    var table = crc32.table || (crc32.table = makeCrcTable());
    var crc = -1;
    for (var i = 0; i < bytes.length; i += 1) {
      crc = (crc >>> 8) ^ table[(crc ^ bytes[i]) & 0xff];
    }
    return (crc ^ -1) >>> 0;
  }

  function makeCrcTable() {
    var table = new Uint32Array(256);
    for (var i = 0; i < 256; i += 1) {
      var c = i;
      for (var j = 0; j < 8; j += 1) {
        c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      }
      table[i] = c >>> 0;
    }
    return table;
  }

  function dosDateTime(date) {
    var time = (date.getHours() << 11) | (date.getMinutes() << 5) | Math.floor(date.getSeconds() / 2);
    var day = ((date.getFullYear() - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate();
    return { time: time, date: day };
  }

  function writeUint16(view, offset, value) {
    view.setUint16(offset, value, true);
  }

  function writeUint32(view, offset, value) {
    view.setUint32(offset, value >>> 0, true);
  }

  function concatParts(parts, totalLength) {
    var output = new Uint8Array(totalLength);
    var offset = 0;
    parts.forEach(function (part) {
      output.set(part, offset);
      offset += part.length;
    });
    return output;
  }

  function createZip(files) {
    var encoder = new TextEncoder();
    var now = dosDateTime(new Date());
    var parts = [];
    var centralParts = [];
    var offset = 0;

    files.forEach(function (file) {
      var nameBytes = encoder.encode(file.name);
      var dataBytes = encoder.encode(file.content);
      var crc = crc32(dataBytes);

      var local = new Uint8Array(30 + nameBytes.length);
      var localView = new DataView(local.buffer);
      writeUint32(localView, 0, 0x04034b50);
      writeUint16(localView, 4, 20);
      writeUint16(localView, 6, 0x0800);
      writeUint16(localView, 8, 0);
      writeUint16(localView, 10, now.time);
      writeUint16(localView, 12, now.date);
      writeUint32(localView, 14, crc);
      writeUint32(localView, 18, dataBytes.length);
      writeUint32(localView, 22, dataBytes.length);
      writeUint16(localView, 26, nameBytes.length);
      writeUint16(localView, 28, 0);
      local.set(nameBytes, 30);

      var central = new Uint8Array(46 + nameBytes.length);
      var centralView = new DataView(central.buffer);
      writeUint32(centralView, 0, 0x02014b50);
      writeUint16(centralView, 4, 20);
      writeUint16(centralView, 6, 20);
      writeUint16(centralView, 8, 0x0800);
      writeUint16(centralView, 10, 0);
      writeUint16(centralView, 12, now.time);
      writeUint16(centralView, 14, now.date);
      writeUint32(centralView, 16, crc);
      writeUint32(centralView, 20, dataBytes.length);
      writeUint32(centralView, 24, dataBytes.length);
      writeUint16(centralView, 28, nameBytes.length);
      writeUint16(centralView, 30, 0);
      writeUint16(centralView, 32, 0);
      writeUint16(centralView, 34, 0);
      writeUint16(centralView, 36, 0);
      writeUint32(centralView, 38, 0);
      writeUint32(centralView, 42, offset);
      central.set(nameBytes, 46);

      parts.push(local, dataBytes);
      centralParts.push(central);
      offset += local.length + dataBytes.length;
    });

    var centralLength = centralParts.reduce(function (sum, part) { return sum + part.length; }, 0);
    var end = new Uint8Array(22);
    var endView = new DataView(end.buffer);
    writeUint32(endView, 0, 0x06054b50);
    writeUint16(endView, 8, files.length);
    writeUint16(endView, 10, files.length);
    writeUint32(endView, 12, centralLength);
    writeUint32(endView, 16, offset);
    writeUint16(endView, 20, 0);

    return concatParts(parts.concat(centralParts, end), offset + centralLength + end.length);
  }

  if (!Core || !Core.splitCaptions) {
    renderOutputs([], { speakers: 0, blocks: 0, files: 0, fallbacks: 0 });
    setStatus("SplitCap core failed to load.", true);
    return;
  }

  document.documentElement.dataset.splitcapCore = "ready";

  form.addEventListener("submit", async function (event) {
    event.preventDefault();

    try {
      if (!sourceFile.files.length) {
        throw new Error("Choose a speaker map file.");
      }
      if (!srtFiles.files.length) {
        throw new Error("Choose at least one SRT file.");
      }

      setStatus("Reading files...");
      var sourceText = await readFile(sourceFile.files[0]);
      var ranges = parseSource(sourceText, sourceFile.files[0], sourceType.value);
      var files = Array.from(srtFiles.files);
      var allOutputs = [];
      var stats = { speakers: new Set(), blocks: 0, files: 0, fallbacks: 0 };

      for (var i = 0; i < files.length; i += 1) {
        var srtText = await readFile(files[i]);
        var result = Core.splitCaptions({
          srtText: srtText,
          ranges: ranges,
          prefix: outputPrefixForFile(files[i], files.length > 1)
        });

        result.speakers.forEach(function (speaker) { stats.speakers.add(speaker); });
        stats.blocks += result.totalBlocks;
        stats.fallbacks += result.fallbackCount;
        allOutputs = allOutputs.concat(result.outputs);
      }

      stats.files = allOutputs.length;
      stats.speakers = stats.speakers.size;
      renderOutputs(allOutputs, stats);
      setStatus(stats.files + " files ready" + (stats.fallbacks ? " with " + stats.fallbacks + " fallback matches" : "."));
    } catch (error) {
      renderOutputs([], { speakers: 0, blocks: 0, files: 0, fallbacks: 0 });
      setStatus(error.message, true);
    }
  });

  downloadZipButton.addEventListener("click", function () {
    if (!outputs.length) {
      return;
    }

    var zip = createZip(outputs.map(function (item) {
      return { name: item.fileName, content: item.srt };
    }));
    var url = URL.createObjectURL(new Blob([zip], { type: "application/zip" }));
    var link = document.createElement("a");
    link.href = url;
    link.download = Core.safeFilePart(outputPrefix.value || "splitcap_outputs") + ".zip";
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  });

  resetButton.addEventListener("click", function () {
    form.reset();
    sourceType.value = "auto";
    csvFps.value = "25";
    renderOutputs([], { speakers: 0, blocks: 0, files: 0, fallbacks: 0 });
    setStatus("Ready");
  });

  renderOutputs([], { speakers: 0, blocks: 0, files: 0, fallbacks: 0 });
})();
