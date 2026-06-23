declare const module: { exports: SplitCapCoreApi } | undefined;

interface SplitCapGlobal {
  SplitCapCore?: SplitCapCoreApi;
}

type CsvRow = string[];

interface CsvParseOptions {
  fps?: number;
}

interface SpeakerRange {
  speaker: string;
  startMs: number;
  endMs: number;
}

interface ParsedSrtEntry {
  index: number | null;
  startMs: number;
  endMs: number;
  text: string;
}

interface OutputEntry {
  startMs: number;
  endMs: number;
  text: string;
  fallback?: boolean;
}

interface SpeakerAssignment {
  speaker: string;
  matched: boolean;
  range: SpeakerRange;
}

interface SplitOutput {
  speaker: string;
  fileName: string;
  entries: OutputEntry[];
  srt: string;
}

interface SplitResult {
  totalBlocks: number;
  fallbackCount: number;
  speakers: string[];
  outputs: SplitOutput[];
}

interface SplitCaptionsArgs {
  srtText: string;
  ranges: SpeakerRange[];
  prefix?: string;
}

interface JsonSpeaker {
  id?: string;
  speaker?: string;
  uuid?: string;
  name?: string;
  label?: string;
  displayName?: string;
}

interface JsonSegment {
  speaker?: string;
  speakerId?: string;
  speaker_id?: string;
  speakerName?: string;
  name?: string;
  start?: number;
  startTime?: number;
  start_time?: number;
  end?: number;
  endTime?: number;
  end_time?: number;
  duration?: number;
  length?: number;
}

interface JsonDiarization {
  speakers?: JsonSpeaker[];
  segments?: JsonSegment[];
}

interface SplitCapCoreApi {
  buildSrt(entries: OutputEntry[]): string;
  findSpeakerForTime(midMs: number, ranges: SpeakerRange[]): SpeakerAssignment;
  formatSrtTimestamp(ms: number): string;
  inferPrefix(fileName: string): string;
  parseCsvRows(text: string): CsvRow[];
  parseCsvTranscript(text: string, options?: CsvParseOptions): SpeakerRange[];
  parseFrameTimecode(value: string, fps: number): number;
  parseJsonDiarization(text: string | JsonDiarization): SpeakerRange[];
  parseSrt(text: string): ParsedSrtEntry[];
  parseSrtTimestamp(value: string): number;
  safeFilePart(value: string): string;
  splitCaptions(args: SplitCaptionsArgs): SplitResult;
}

function createSplitCapCore(): SplitCapCoreApi {
  const timeLineRe = /(\d{1,2}:\d{2}:\d{2}[,.]\d{1,3})\s*-->\s*(\d{1,2}:\d{2}:\d{2}[,.]\d{1,3})/;

  function stripBom(text: string): string {
    return String(text || "").replace(/^\uFEFF/, "");
  }

  function normalizeNewlines(text: string): string {
    return stripBom(text).replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  }

  function parseSrtTimestamp(value: string): number {
    const match = String(value || "").trim().match(/^(\d{1,2}):(\d{2}):(\d{2})[,.](\d{1,3})$/);
    if (!match) {
      throw new Error("Invalid SRT timestamp: " + value);
    }

    const msText = match[4].padEnd(3, "0").slice(0, 3);
    return (
      Number(match[1]) * 3600000 +
      Number(match[2]) * 60000 +
      Number(match[3]) * 1000 +
      Number(msText)
    );
  }

  function formatSrtTimestamp(ms: number): string {
    let safeMs = Math.max(0, Math.round(Number(ms) || 0));
    const hours = Math.floor(safeMs / 3600000);
    safeMs %= 3600000;
    const minutes = Math.floor(safeMs / 60000);
    safeMs %= 60000;
    const seconds = Math.floor(safeMs / 1000);
    const millis = safeMs % 1000;
    return [
      String(hours).padStart(2, "0"),
      String(minutes).padStart(2, "0"),
      String(seconds).padStart(2, "0")
    ].join(":") + "," + String(millis).padStart(3, "0");
  }

  function parseFrameTimecode(value: string, fps: number): number {
    const text = String(value || "").trim().replace(/;/g, ":");

    if (/^\d{1,2}:\d{2}:\d{2}[,.]\d{1,3}$/.test(text)) {
      return parseSrtTimestamp(text);
    }

    const parts = text.split(":");
    if (parts.length !== 4 && parts.length !== 3) {
      throw new Error("Invalid timecode: " + value);
    }

    const hours = Number(parts[0]);
    const minutes = Number(parts[1]);
    const seconds = Number(parts[2]);
    const frames = parts.length === 4 ? Number(parts[3]) : 0;
    if ([hours, minutes, seconds, frames].some((part) => !Number.isFinite(part))) {
      throw new Error("Invalid timecode: " + value);
    }

    return Math.round((hours * 3600 + minutes * 60 + seconds) * 1000 + frames * (1000 / fps));
  }

  function parseSrt(text: string): ParsedSrtEntry[] {
    const content = normalizeNewlines(text).trim();
    if (!content) {
      return [];
    }

    return content
      .split(/\n{2,}/)
      .map((block): ParsedSrtEntry | null => {
        const lines = block.split("\n").map((line) => line.trimEnd());
        const timeIndex = lines.findIndex((line) => timeLineRe.test(line));
        if (timeIndex === -1) {
          return null;
        }

        const match = lines[timeIndex].match(timeLineRe);
        if (!match) {
          return null;
        }

        const textLines = lines.slice(timeIndex + 1);
        const cueText = textLines.join("\n").trim();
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
      .filter((entry): entry is ParsedSrtEntry => Boolean(entry));
  }

  function parseCsvRows(text: string): CsvRow[] {
    const rows: CsvRow[] = [];
    let row: CsvRow = [];
    let field = "";
    const source = normalizeNewlines(text);
    let inQuotes = false;

    for (let i = 0; i < source.length; i += 1) {
      const char = source[i];
      const next = source[i + 1];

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
    if (row.some((cell) => String(cell).trim().length > 0)) {
      rows.push(row);
    }

    return rows;
  }

  function normalizeHeader(value: string): string {
    return String(value || "").trim().toLowerCase().replace(/[^a-z0-9]+/g, "");
  }

  function findColumn(headers: string[], candidates: string[]): number {
    const normalized = headers.map(normalizeHeader);
    for (const candidate of candidates) {
      const index = normalized.indexOf(normalizeHeader(candidate));
      if (index !== -1) {
        return index;
      }
    }
    return -1;
  }

  function parseCsvTranscript(text: string, options?: CsvParseOptions): SpeakerRange[] {
    const fps = Number(options && options.fps) || 25;
    const rows = parseCsvRows(text);
    if (rows.length < 2) {
      throw new Error("CSV must include a header row and at least one speaker row.");
    }

    const headers = rows[0];
    const speakerCol = findColumn(headers, ["Speaker Name", "Speaker", "Name"]);
    const startCol = findColumn(headers, ["Start Time", "Start", "In"]);
    const endCol = findColumn(headers, ["End Time", "End", "Out"]);

    if (speakerCol === -1 || startCol === -1 || endCol === -1) {
      throw new Error("CSV needs Speaker Name, Start Time, and End Time columns.");
    }

    return rows.slice(1)
      .map((row): SpeakerRange | null => {
        const speaker = String(row[speakerCol] || "").trim();
        const start = String(row[startCol] || "").trim();
        const end = String(row[endCol] || "").trim();
        if (!speaker || !start || !end) {
          return null;
        }
        return {
          speaker,
          startMs: parseFrameTimecode(start, fps),
          endMs: parseFrameTimecode(end, fps)
        };
      })
      .filter((range): range is SpeakerRange => Boolean(range))
      .sort((a, b) => a.startMs - b.startMs);
  }

  function numberTimeToMs(value: number | undefined): number | null {
    const num = Number(value);
    if (!Number.isFinite(num)) {
      return null;
    }
    return num > 100000 ? Math.round(num) : Math.round(num * 1000);
  }

  function speakerFallbackName(value: string | undefined, index: number): string {
    const text = value == null ? "" : String(value).trim();
    return text || "Speaker " + String(index + 1);
  }

  function parseJsonDiarization(text: string | JsonDiarization): SpeakerRange[] {
    const data: JsonDiarization = typeof text === "string" ? JSON.parse(stripBom(text)) as JsonDiarization : text;
    if (!data || !Array.isArray(data.segments)) {
      throw new Error("JSON needs a segments array.");
    }

    const speakerMap: Record<string, string> = {};
    if (Array.isArray(data.speakers)) {
      data.speakers.forEach((speaker, index) => {
        const id = speaker.id || speaker.speaker || speaker.uuid || speaker.name || String(index);
        speakerMap[id] = speakerFallbackName(speaker.name || speaker.label || speaker.displayName, index);
      });
    }

    const ranges = data.segments
      .map((segment, index): SpeakerRange | null => {
        const speakerKey = segment.speaker || segment.speakerId || segment.speaker_id || segment.speakerName;
        const speaker = (speakerKey && speakerMap[speakerKey]) ||
          speakerFallbackName(segment.speakerName || segment.name || speakerKey, index);
        const start = segment.start ?? segment.startTime ?? segment.start_time;
        const end = segment.end ?? segment.endTime ?? segment.end_time;
        const duration = segment.duration ?? segment.length;
        const startMs = numberTimeToMs(start);
        let endMs = end != null ? numberTimeToMs(end) : null;

        if (startMs == null || (endMs == null && duration == null)) {
          return null;
        }

        if (endMs == null) {
          const durationMs = numberTimeToMs(duration);
          if (durationMs == null) {
            return null;
          }
          endMs = startMs + durationMs;
        }

        return {
          speaker,
          startMs,
          endMs
        };
      })
      .filter((range): range is SpeakerRange => Boolean(range))
      .sort((a, b) => a.startMs - b.startMs);

    if (!ranges.length) {
      throw new Error("JSON did not contain any usable speaker segments.");
    }

    return ranges;
  }

  function findSpeakerForTime(midMs: number, ranges: SpeakerRange[]): SpeakerAssignment {
    let best: { distance: number; range: SpeakerRange } | null = null;

    for (const range of ranges) {
      if (midMs >= range.startMs && midMs <= range.endMs) {
        return {
          speaker: range.speaker,
          matched: true,
          range
        };
      }

      const distance = Math.min(Math.abs(midMs - range.startMs), Math.abs(midMs - range.endMs));
      if (!best || distance < best.distance) {
        best = {
          distance,
          range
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

  function safeFilePart(value: string): string {
    return String(value || "output")
      .trim()
      .replace(/\s+/g, "_")
      .replace(/[<>:"/\\|?*\x00-\x1F]/g, "")
      .replace(/^_+|_+$/g, "") || "output";
  }

  function inferPrefix(fileName: string): string {
    return safeFilePart(String(fileName || "captions").replace(/\.[^.]+$/, ""));
  }

  function buildSrt(entries: OutputEntry[]): string {
    return entries.map((entry, index) => [
      String(index + 1),
      formatSrtTimestamp(entry.startMs) + " --> " + formatSrtTimestamp(entry.endMs),
      entry.text
    ].join("\n")).join("\n\n") + "\n";
  }

  function splitCaptions(args: SplitCaptionsArgs): SplitResult {
    const srtText = args && args.srtText;
    const ranges = args && args.ranges;
    const prefix = safeFilePart(args && args.prefix ? args.prefix : "captions");

    if (!Array.isArray(ranges) || !ranges.length) {
      throw new Error("At least one speaker range is required.");
    }

    const entries = parseSrt(srtText);
    if (!entries.length) {
      throw new Error("No valid SRT caption blocks were found.");
    }

    const grouped: Record<string, OutputEntry[]> = {};
    const speakerOrder: string[] = [];
    let fallbackCount = 0;

    entries.forEach((entry) => {
      const midpoint = Math.floor((entry.startMs + entry.endMs) / 2);
      const assignment = findSpeakerForTime(midpoint, ranges);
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

    const outputs = speakerOrder.map((speaker) => {
      const speakerEntries = grouped[speaker];
      return {
        speaker,
        fileName: prefix + "_" + safeFilePart(speaker) + ".srt",
        entries: speakerEntries,
        srt: buildSrt(speakerEntries)
      };
    });

    return {
      totalBlocks: entries.length,
      fallbackCount,
      speakers: speakerOrder,
      outputs
    };
  }

  return {
    buildSrt,
    findSpeakerForTime,
    formatSrtTimestamp,
    inferPrefix,
    parseCsvRows,
    parseCsvTranscript,
    parseFrameTimecode,
    parseJsonDiarization,
    parseSrt,
    parseSrtTimestamp,
    safeFilePart,
    splitCaptions
  };
}

const splitCapApi = createSplitCapCore();
if (typeof module === "object" && module.exports) {
  module.exports = splitCapApi;
}
(globalThis as SplitCapGlobal).SplitCapCore = splitCapApi;
if (typeof window !== "undefined") {
  (window as SplitCapGlobal).SplitCapCore = splitCapApi;
}
