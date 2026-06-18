(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.SplitCapCore = api;
  }
  if (typeof window !== "undefined") {
    window.SplitCapCore = api;
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  var TIME_LINE_RE = /(\d{1,2}:\d{2}:\d{2}[,.]\d{1,3})\s*-->\s*(\d{1,2}:\d{2}:\d{2}[,.]\d{1,3})/;

  function stripBom(text) {
    return String(text || "").replace(/^\uFEFF/, "");
  }

  function normalizeNewlines(text) {
    return stripBom(text).replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  }

  function parseSrtTimestamp(value) {
    var match = String(value || "").trim().match(/^(\d{1,2}):(\d{2}):(\d{2})[,.](\d{1,3})$/);
    if (!match) {
      throw new Error("Invalid SRT timestamp: " + value);
    }

    var msText = match[4].padEnd(3, "0").slice(0, 3);
    return (
      Number(match[1]) * 3600000 +
      Number(match[2]) * 60000 +
      Number(match[3]) * 1000 +
      Number(msText)
    );
  }

  function formatSrtTimestamp(ms) {
    var safeMs = Math.max(0, Math.round(Number(ms) || 0));
    var hours = Math.floor(safeMs / 3600000);
    safeMs %= 3600000;
    var minutes = Math.floor(safeMs / 60000);
    safeMs %= 60000;
    var seconds = Math.floor(safeMs / 1000);
    var millis = safeMs % 1000;
    return [
      String(hours).padStart(2, "0"),
      String(minutes).padStart(2, "0"),
      String(seconds).padStart(2, "0")
    ].join(":") + "," + String(millis).padStart(3, "0");
  }

  function parseFrameTimecode(value, fps) {
    var text = String(value || "").trim().replace(/;/g, ":");

    if (/^\d{1,2}:\d{2}:\d{2}[,.]\d{1,3}$/.test(text)) {
      return parseSrtTimestamp(text);
    }

    var parts = text.split(":");
    if (parts.length !== 4 && parts.length !== 3) {
      throw new Error("Invalid timecode: " + value);
    }

    var hours = Number(parts[0]);
    var minutes = Number(parts[1]);
    var seconds = Number(parts[2]);
    var frames = parts.length === 4 ? Number(parts[3]) : 0;
    if ([hours, minutes, seconds, frames].some(function (part) { return !Number.isFinite(part); })) {
      throw new Error("Invalid timecode: " + value);
    }

    return Math.round((hours * 3600 + minutes * 60 + seconds) * 1000 + frames * (1000 / fps));
  }

  function parseSrt(text) {
    var content = normalizeNewlines(text).trim();
    if (!content) {
      return [];
    }

    return content
      .split(/\n{2,}/)
      .map(function (block) {
        var lines = block.split("\n").map(function (line) { return line.trimEnd(); });
        var timeIndex = lines.findIndex(function (line) { return TIME_LINE_RE.test(line); });
        if (timeIndex === -1) {
          return null;
        }

        var match = lines[timeIndex].match(TIME_LINE_RE);
        var textLines = lines.slice(timeIndex + 1);
        var cueText = textLines.join("\n").trim();
        if (!cueText) {
          return null;
        }

        return {
          index: timeIndex > 0 && /^\d+$/.test(lines[0].trim()) ? Number(lines[0].trim()) : null,
          startMs: parseSrtTimestamp(match[1]),
          endMs: parseSrtTimestamp(match[2]),
          text: cueText
        };
      })
      .filter(Boolean);
  }

  function parseCsvRows(text) {
    var rows = [];
    var row = [];
    var field = "";
    var source = normalizeNewlines(text);
    var inQuotes = false;

    for (var i = 0; i < source.length; i += 1) {
      var char = source[i];
      var next = source[i + 1];

      if (char === "\"") {
        if (inQuotes && next === "\"") {
          field += "\"";
          i += 1;
        } else {
          inQuotes = !inQuotes;
        }
        continue;
      }

      if (char === "," && !inQuotes) {
        row.push(field);
        field = "";
        continue;
      }

      if (char === "\n" && !inQuotes) {
        row.push(field);
        rows.push(row);
        row = [];
        field = "";
        continue;
      }

      field += char;
    }

    row.push(field);
    if (row.some(function (cell) { return String(cell).trim().length > 0; })) {
      rows.push(row);
    }

    return rows;
  }

  function normalizeHeader(value) {
    return String(value || "").trim().toLowerCase().replace(/[^a-z0-9]+/g, "");
  }

  function findColumn(headers, candidates) {
    var normalized = headers.map(normalizeHeader);
    for (var i = 0; i < candidates.length; i += 1) {
      var index = normalized.indexOf(normalizeHeader(candidates[i]));
      if (index !== -1) {
        return index;
      }
    }
    return -1;
  }

  function parseCsvTranscript(text, options) {
    var fps = Number(options && options.fps) || 25;
    var rows = parseCsvRows(text);
    if (rows.length < 2) {
      throw new Error("CSV must include a header row and at least one speaker row.");
    }

    var headers = rows[0];
    var speakerCol = findColumn(headers, ["Speaker Name", "Speaker", "Name"]);
    var startCol = findColumn(headers, ["Start Time", "Start", "In"]);
    var endCol = findColumn(headers, ["End Time", "End", "Out"]);

    if (speakerCol === -1 || startCol === -1 || endCol === -1) {
      throw new Error("CSV needs Speaker Name, Start Time, and End Time columns.");
    }

    return rows.slice(1)
      .map(function (row) {
        var speaker = String(row[speakerCol] || "").trim();
        var start = String(row[startCol] || "").trim();
        var end = String(row[endCol] || "").trim();
        if (!speaker || !start || !end) {
          return null;
        }
        return {
          speaker: speaker,
          startMs: parseFrameTimecode(start, fps),
          endMs: parseFrameTimecode(end, fps)
        };
      })
      .filter(Boolean)
      .sort(function (a, b) { return a.startMs - b.startMs; });
  }

  function numberTimeToMs(value) {
    var num = Number(value);
    if (!Number.isFinite(num)) {
      return null;
    }
    return num > 100000 ? Math.round(num) : Math.round(num * 1000);
  }

  function speakerFallbackName(value, index) {
    var text = value == null ? "" : String(value).trim();
    return text || "Speaker " + (index + 1);
  }

  function parseJsonDiarization(text) {
    var data = typeof text === "string" ? JSON.parse(stripBom(text)) : text;
    if (!data || !Array.isArray(data.segments)) {
      throw new Error("JSON needs a segments array.");
    }

    var speakerMap = {};
    if (Array.isArray(data.speakers)) {
      data.speakers.forEach(function (speaker, index) {
        var id = speaker.id || speaker.speaker || speaker.uuid || speaker.name || String(index);
        speakerMap[id] = speakerFallbackName(speaker.name || speaker.label || speaker.displayName, index);
      });
    }

    var ranges = data.segments
      .map(function (segment, index) {
        var speakerKey = segment.speaker || segment.speakerId || segment.speaker_id || segment.speakerName;
        var speaker = speakerMap[speakerKey] || speakerFallbackName(segment.speakerName || segment.name || speakerKey, index);
        var start = segment.start != null ? segment.start : segment.startTime != null ? segment.startTime : segment.start_time;
        var end = segment.end != null ? segment.end : segment.endTime != null ? segment.endTime : segment.end_time;
        var duration = segment.duration != null ? segment.duration : segment.length;
        var startMs = numberTimeToMs(start);
        var endMs = end != null ? numberTimeToMs(end) : null;

        if (startMs == null || (endMs == null && duration == null)) {
          return null;
        }

        if (endMs == null) {
          endMs = startMs + numberTimeToMs(duration);
        }

        return {
          speaker: speaker,
          startMs: startMs,
          endMs: endMs
        };
      })
      .filter(Boolean)
      .sort(function (a, b) { return a.startMs - b.startMs; });

    if (!ranges.length) {
      throw new Error("JSON did not contain any usable speaker segments.");
    }

    return ranges;
  }

  function findSpeakerForTime(midMs, ranges) {
    var best = null;

    for (var i = 0; i < ranges.length; i += 1) {
      var range = ranges[i];
      if (midMs >= range.startMs && midMs <= range.endMs) {
        return {
          speaker: range.speaker,
          matched: true,
          range: range
        };
      }

      var distance = Math.min(Math.abs(midMs - range.startMs), Math.abs(midMs - range.endMs));
      if (!best || distance < best.distance) {
        best = {
          distance: distance,
          range: range
        };
      }
    }

    if (!best) {
      throw new Error("No speaker ranges available.");
    }

    return {
      speaker: best.range.speaker,
      matched: false,
      range: best.range
    };
  }

  function safeFilePart(value) {
    return String(value || "output")
      .trim()
      .replace(/\s+/g, "_")
      .replace(/[<>:"/\\|?*\x00-\x1F]/g, "")
      .replace(/^_+|_+$/g, "") || "output";
  }

  function inferPrefix(fileName) {
    return safeFilePart(String(fileName || "captions").replace(/\.[^.]+$/, ""));
  }

  function buildSrt(entries) {
    return entries.map(function (entry, index) {
      return [
        String(index + 1),
        formatSrtTimestamp(entry.startMs) + " --> " + formatSrtTimestamp(entry.endMs),
        entry.text
      ].join("\n");
    }).join("\n\n") + "\n";
  }

  function splitCaptions(args) {
    var srtText = args && args.srtText;
    var ranges = args && args.ranges;
    var prefix = safeFilePart(args && args.prefix ? args.prefix : "captions");

    if (!Array.isArray(ranges) || !ranges.length) {
      throw new Error("At least one speaker range is required.");
    }

    var entries = parseSrt(srtText);
    if (!entries.length) {
      throw new Error("No valid SRT caption blocks were found.");
    }

    var grouped = {};
    var speakerOrder = [];
    var fallbackCount = 0;

    entries.forEach(function (entry) {
      var midpoint = Math.floor((entry.startMs + entry.endMs) / 2);
      var assignment = findSpeakerForTime(midpoint, ranges);
      if (!assignment.matched) {
        fallbackCount += 1;
      }
      if (!grouped[assignment.speaker]) {
        grouped[assignment.speaker] = [];
        speakerOrder.push(assignment.speaker);
      }
      grouped[assignment.speaker].push({
        startMs: entry.startMs,
        endMs: entry.endMs,
        text: entry.text,
        fallback: !assignment.matched
      });
    });

    var outputs = speakerOrder.map(function (speaker) {
      var speakerEntries = grouped[speaker];
      return {
        speaker: speaker,
        fileName: prefix + "_" + safeFilePart(speaker) + ".srt",
        entries: speakerEntries,
        srt: buildSrt(speakerEntries)
      };
    });

    return {
      totalBlocks: entries.length,
      fallbackCount: fallbackCount,
      speakers: speakerOrder,
      outputs: outputs
    };
  }

  return {
    buildSrt: buildSrt,
    findSpeakerForTime: findSpeakerForTime,
    formatSrtTimestamp: formatSrtTimestamp,
    inferPrefix: inferPrefix,
    parseCsvRows: parseCsvRows,
    parseCsvTranscript: parseCsvTranscript,
    parseFrameTimecode: parseFrameTimecode,
    parseJsonDiarization: parseJsonDiarization,
    parseSrt: parseSrt,
    parseSrtTimestamp: parseSrtTimestamp,
    safeFilePart: safeFilePart,
    splitCaptions: splitCaptions
  };
});
