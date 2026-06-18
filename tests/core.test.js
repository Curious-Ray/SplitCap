const assert = require("node:assert/strict");
const Core = require("../shared/splitcap-core");

const diarizationJson = JSON.stringify({
  speakers: [
    { id: "a", name: "Nathan" },
    { id: "b", name: "George AI" }
  ],
  segments: [
    { speaker: "a", start: 0, duration: 2 },
    { speaker: "b", start: 2, duration: 3 }
  ]
});

const srt = [
  "1",
  "00:00:00,200 --> 00:00:01,000",
  "Opening line.",
  "",
  "2",
  "00:00:02,200 --> 00:00:03,000",
  "Reply line.",
  "",
  "3",
  "00:00:05,200 --> 00:00:05,900",
  "Nearest speaker line."
].join("\n");

const ranges = Core.parseJsonDiarization(diarizationJson);
assert.equal(ranges.length, 2);
assert.equal(ranges[0].speaker, "Nathan");
assert.equal(ranges[0].startMs, 0);
assert.equal(ranges[0].endMs, 2000);

const result = Core.splitCaptions({
  srtText: srt,
  ranges,
  prefix: "episode"
});

assert.equal(result.totalBlocks, 3);
assert.equal(result.fallbackCount, 1);
assert.deepEqual(result.speakers, ["Nathan", "George AI"]);
assert.equal(result.outputs.length, 2);
assert.equal(result.outputs[0].fileName, "episode_Nathan.srt");
assert.equal(result.outputs[1].fileName, "episode_George_AI.srt");
assert.match(result.outputs[0].srt, /00:00:00,200 --> 00:00:01,000/);
assert.match(result.outputs[1].srt, /Nearest speaker line\./);

const csv = [
  "Speaker Name,Start Time,End Time",
  "Nathan,00:00:00:00,00:00:02:00",
  "\"George AI\",00:00:02:00,00:00:05:00"
].join("\n");
const csvRanges = Core.parseCsvTranscript(csv, { fps: 25 });
assert.equal(csvRanges[1].speaker, "George AI");
assert.equal(csvRanges[1].startMs, 2000);
assert.equal(csvRanges[1].endMs, 5000);

assert.equal(Core.parseSrtTimestamp("00:00:01.5"), 1500);
assert.equal(Core.formatSrtTimestamp(3723004), "01:02:03,004");
assert.equal(Core.safeFilePart("George / AI:*"), "George__AI");

console.log("core tests passed");
