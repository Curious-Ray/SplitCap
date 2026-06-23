"use strict";
(function () {
    "use strict";
    const Core = window.SplitCapCore;
    let outputs = [];
    function requiredElement(id) {
        const element = document.getElementById(id);
        if (!element) {
            throw new Error("Missing required element: " + id);
        }
        return element;
    }
    const form = requiredElement("splitForm");
    const sourceType = requiredElement("sourceType");
    const sourceFile = requiredElement("sourceFile");
    const srtFiles = requiredElement("srtFiles");
    const outputPrefix = requiredElement("outputPrefix");
    const csvFps = requiredElement("csvFps");
    const statusText = requiredElement("statusText");
    const summaryTitle = requiredElement("summaryTitle");
    const statsGrid = requiredElement("statsGrid");
    const outputList = requiredElement("outputList");
    const downloadZipButton = requiredElement("downloadZipButton");
    const resetButton = requiredElement("resetButton");
    function setStatus(message, isWarning = false) {
        statusText.textContent = message;
        statusText.classList.toggle("warning", isWarning);
    }
    function readFile(file) {
        return file.text();
    }
    function sourceTypeValue() {
        return sourceType.value === "json" || sourceType.value === "csv" ? sourceType.value : "auto";
    }
    function detectSourceType(file, requestedType) {
        if (requestedType !== "auto") {
            return requestedType;
        }
        const name = file.name.toLowerCase();
        if (name.endsWith(".csv")) {
            return "csv";
        }
        return "json";
    }
    function parseSource(text, file, requestedType) {
        if (!Core) {
            throw new Error("SplitCap core failed to load.");
        }
        const type = detectSourceType(file, requestedType);
        if (requestedType === "auto" && type === "json") {
            try {
                return Core.parseJsonDiarization(text);
            }
            catch (jsonError) {
                return Core.parseCsvTranscript(text, { fps: Number(csvFps.value) || 25 });
            }
        }
        if (type === "csv") {
            return Core.parseCsvTranscript(text, { fps: Number(csvFps.value) || 25 });
        }
        return Core.parseJsonDiarization(text);
    }
    function baseName(fileName) {
        if (!Core) {
            return "captions";
        }
        return Core.inferPrefix(fileName || "captions");
    }
    function outputPrefixForFile(file, multiple) {
        if (!Core) {
            return "captions";
        }
        const typed = outputPrefix.value.trim();
        if (!typed) {
            return baseName(file.name);
        }
        return multiple ? Core.safeFilePart(typed + "_" + baseName(file.name)) : Core.safeFilePart(typed);
    }
    function renderStats(stats) {
        const values = [
            stats.speakers,
            stats.blocks,
            stats.files,
            stats.fallbacks
        ];
        Array.from(statsGrid.querySelectorAll("strong")).forEach((node, index) => {
            node.textContent = String(values[index]);
        });
    }
    function createDownloadUrl(text) {
        return URL.createObjectURL(new Blob([text], { type: "text/plain;charset=utf-8" }));
    }
    function renderOutputs(results, stats) {
        outputs.forEach((item) => {
            if (item.url) {
                URL.revokeObjectURL(item.url);
            }
        });
        outputs = results.map((item) => Object.assign({}, item, { url: createDownloadUrl(item.srt) }));
        summaryTitle.textContent = outputs.length ? outputs.length + " output files" : "No files yet";
        downloadZipButton.disabled = outputs.length === 0;
        renderStats(stats);
        if (!outputs.length) {
            outputList.innerHTML = '<div class="empty-state">Select files and split captions.</div>';
            return;
        }
        outputList.innerHTML = "";
        outputs.forEach((item) => {
            const row = document.createElement("article");
            row.className = "output-item";
            const copy = document.createElement("div");
            const title = document.createElement("h3");
            title.textContent = item.fileName;
            const detail = document.createElement("p");
            detail.textContent = item.speaker + " - " + item.entries.length + " blocks";
            copy.append(title, detail);
            const link = document.createElement("a");
            link.className = "download-link";
            link.href = item.url;
            link.download = item.fileName;
            link.textContent = "Download";
            row.append(copy, link);
            outputList.append(row);
        });
    }
    function makeCrcTable() {
        const table = new Uint32Array(256);
        for (let i = 0; i < 256; i += 1) {
            let c = i;
            for (let j = 0; j < 8; j += 1) {
                c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
            }
            table[i] = c >>> 0;
        }
        return table;
    }
    const crcTable = makeCrcTable();
    function crc32(bytes) {
        let crc = -1;
        for (let i = 0; i < bytes.length; i += 1) {
            crc = (crc >>> 8) ^ crcTable[(crc ^ bytes[i]) & 0xff];
        }
        return (crc ^ -1) >>> 0;
    }
    function dosDateTime(date) {
        const time = (date.getHours() << 11) | (date.getMinutes() << 5) | Math.floor(date.getSeconds() / 2);
        const day = ((date.getFullYear() - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate();
        return { time, date: day };
    }
    function writeUint16(view, offset, value) {
        view.setUint16(offset, value, true);
    }
    function writeUint32(view, offset, value) {
        view.setUint32(offset, value >>> 0, true);
    }
    function concatParts(parts, totalLength) {
        const output = new Uint8Array(totalLength);
        let offset = 0;
        parts.forEach((part) => {
            output.set(part, offset);
            offset += part.length;
        });
        return output;
    }
    function createZip(files) {
        const encoder = new TextEncoder();
        const now = dosDateTime(new Date());
        const parts = [];
        const centralParts = [];
        let offset = 0;
        files.forEach((file) => {
            const nameBytes = encoder.encode(file.name);
            const dataBytes = encoder.encode(file.content);
            const crc = crc32(dataBytes);
            const local = new Uint8Array(30 + nameBytes.length);
            const localView = new DataView(local.buffer);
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
            const central = new Uint8Array(46 + nameBytes.length);
            const centralView = new DataView(central.buffer);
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
        const centralLength = centralParts.reduce((sum, part) => sum + part.length, 0);
        const end = new Uint8Array(22);
        const endView = new DataView(end.buffer);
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
    form.addEventListener("submit", async (event) => {
        event.preventDefault();
        try {
            if (!sourceFile.files || !sourceFile.files.length) {
                throw new Error("Choose a speaker map file.");
            }
            if (!srtFiles.files || !srtFiles.files.length) {
                throw new Error("Choose at least one SRT file.");
            }
            setStatus("Reading files...");
            const sourceText = await readFile(sourceFile.files[0]);
            const ranges = parseSource(sourceText, sourceFile.files[0], sourceTypeValue());
            const files = Array.from(srtFiles.files);
            let allOutputs = [];
            const stats = { speakers: new Set(), blocks: 0, files: 0, fallbacks: 0 };
            for (const file of files) {
                const srtText = await readFile(file);
                const result = Core.splitCaptions({
                    srtText,
                    ranges,
                    prefix: outputPrefixForFile(file, files.length > 1)
                });
                result.speakers.forEach((speaker) => stats.speakers.add(speaker));
                stats.blocks += result.totalBlocks;
                stats.fallbacks += result.fallbackCount;
                allOutputs = allOutputs.concat(result.outputs);
            }
            const summaryStats = {
                speakers: stats.speakers.size,
                blocks: stats.blocks,
                files: allOutputs.length,
                fallbacks: stats.fallbacks
            };
            renderOutputs(allOutputs, summaryStats);
            setStatus(summaryStats.files + " files ready" +
                (summaryStats.fallbacks ? " with " + summaryStats.fallbacks + " fallback matches" : "."));
        }
        catch (error) {
            renderOutputs([], { speakers: 0, blocks: 0, files: 0, fallbacks: 0 });
            setStatus(error instanceof Error ? error.message : "Something went wrong.", true);
        }
    });
    downloadZipButton.addEventListener("click", () => {
        if (!outputs.length || !Core) {
            return;
        }
        const zip = createZip(outputs.map((item) => ({ name: item.fileName, content: item.srt })));
        const url = URL.createObjectURL(new Blob([zip.buffer], { type: "application/zip" }));
        const link = document.createElement("a");
        link.href = url;
        link.download = Core.safeFilePart(outputPrefix.value || "splitcap_outputs") + ".zip";
        document.body.appendChild(link);
        link.click();
        link.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
    });
    resetButton.addEventListener("click", () => {
        form.reset();
        sourceType.value = "auto";
        csvFps.value = "25";
        renderOutputs([], { speakers: 0, blocks: 0, files: 0, fallbacks: 0 });
        setStatus("Ready");
    });
    renderOutputs([], { speakers: 0, blocks: 0, files: 0, fallbacks: 0 });
})();
