import { app } from "../../scripts/app.js";
import { api } from "../../scripts/api.js";

let hvmPostExecution = false;

const hvmOriginalGraphToPrompt = app.graphToPrompt;

app.graphToPrompt = async function (...args) {
    if (!hvmPostExecution) window._hkmcTriggerBombExecutionV2?.();
    const result = await hvmOriginalGraphToPrompt.apply(
        this, args
    );

    if (!hvmPostExecution && result?.output) {
        for (const data of Object.values(result.output)) {
            if (data.class_type === "HKMCH3LatentSourceSwitch") data.inputs.use_stored = false;
            if (data.class_type === "HKMCVideoManager") data.inputs.source_item_id = "";
        }
        for (const [id, data] of Object.entries(result.output)) {
            if (data.class_type === "HKMCVideoReporter") {
                delete result.output[id];
            }
        }
    }

    return result;
};

const MAX_ITEM_OPTIONS = [30, 50, 70, 100];
const SYNC_WIDGET_NAMES = [
    "filename_prefix",
    "container",
    "codec",
    "bit_depth",
    "quality",
    "audio_codec",
    "audio_bitrate",
    "save_metadata",
    "crop_to_audio",
    "save_video",
    "selected_item_id",
];

function installVideoManagerStyles() {
    if (document.getElementById("hkmc-video-manager-styles-v6")) return;
    const style = document.createElement("style");
    style.id = "hkmc-video-manager-styles-v6";
    style.textContent = `
        .hvm-root {
            --hvm-preview-height: 180px;
            display: flex;
            flex-direction: column;
            width: 100%;
            height: 100%;
            box-sizing: border-box;
            background: #000000;
            color: #dbe0e6;
            font: 11px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
            border: 1px solid #323844;
            border-radius: 8px;
            padding: 8px;
            gap: 8px;
            overflow: hidden;
        }
        .hvm-card {
            background: #050608;
            border: 1px solid #323844;
            border-radius: 8px;
            padding: 7px;
            display: flex;
            flex-direction: column;
            gap: 6px;
            flex-shrink: 0;
        }
        .hvm-row {
            display: flex;
            align-items: center;
            gap: 6px;
            flex-wrap: wrap;
        }
        .hvm-label {
            font-size: 10px;
            font-weight: 600;
            color: #9aa5b4;
            white-space: nowrap;
        }
        .hvm-select {
            background: #16181d;
            color: #e6e6e6;
            border: 1px solid #353b47;
            border-radius: 6px;
            padding: 4px 7px;
            font-size: 10px;
            outline: none;
        }
        .hvm-btn {
            background: #171a20;
            color: #dce5f0;
            border: 1px solid #3a4250;
            border-radius: 6px;
            padding: 5px 9px;
            font-size: 10px;
            font-weight: 700;
            cursor: pointer;
            white-space: nowrap;
        }
        .hvm-btn:hover:not(:disabled) {
            background: #232833;
            border-color: #6396c8;
            color: #ffffff;
        }
        .hvm-btn:disabled {
            opacity: 0.45;
            cursor: not-allowed;
        }
        .hvm-btn.active, .hvm-btn.primary {
            background: #007acc;
            border-color: #4ea5e6;
            color: #ffffff;
        }
        /* Match PromptDirector GUI primary action buttons. */
        .hvm-btn.hvm-h3-action {
            background: #007acc;
            color: #ffffff;
            transition: background 0.15s, transform 0.05s;
            box-shadow: 0 2px 6px rgba(0, 0, 0, 0.4);
        }
        .hvm-btn.hvm-h3-action:hover:not(:disabled) {
            background: #0088e6;
        }
        .hvm-btn.hvm-h3-action:active:not(:disabled) {
            transform: scale(0.99);
        }
        .hvm-btn.hvm-h3-action:disabled {
            background: #2b2b2b;
            color: #6e7681;
        }
        .hvm-toggle-pill {
            display: inline-flex;
            align-items: center;
            gap: 5px;
            padding: 4px 10px;
            border-radius: 999px;
            font-size: 10px;
            font-weight: 700;
            cursor: pointer;
            user-select: none;
            border: 1px solid #353b47;
            background: #16181d;
            color: #9aa5b4;
        }
        .hvm-toggle-pill.on {
            background: #164e36;
            border-color: #2ea06b;
            color: #b7f7d8;
        }
        .hvm-preview-card {
            background: #050608;
            border: 1px solid #323844;
            border-radius: 8px;
            padding: 7px;
            display: flex;
            flex-direction: column;
            gap: 6px;
            flex-shrink: 0;
        }
        .hvm-preview-grid {
            display: grid;
            grid-template-columns: minmax(0, 1fr);
            gap: 8px;
        }
        .hvm-preview-grid.compare {
            grid-template-columns: repeat(2, minmax(0, 1fr));
        }
        .hvm-video-wrap {
            position: relative;
            height: var(--hvm-preview-height);
            min-height: 110px;
            background: #000000;
            border: 1px solid #2b3240;
            border-radius: 6px;
            overflow: hidden;
        }
        .hvm-video-wrap.dragover {
            border-color: #38bdf8;
            box-shadow: inset 0 0 18px rgba(56, 189, 248, 0.35);
        }
        .hvm-video-wrap video {
            width: 100%;
            height: 100%;
            object-fit: contain;
            display: block;
        }
        .hvm-pane-tag {
            position: absolute;
            left: 8px;
            top: 8px;
            padding: 2px 6px;
            border-radius: 4px;
            font-size: 9px;
            font-weight: 700;
            background: rgba(0, 0, 0, 0.8);
            color: #e2e8f0;
            pointer-events: none;
        }
        .hvm-resizer {
            height: 12px;
            background: #12151b;
            border: 1px solid #2b3240;
            border-radius: 5px;
            display: flex;
            align-items: center;
            justify-content: center;
            color: #7c8b9e;
            font-size: 11px;
            cursor: row-resize;
            user-select: none;
        }
        .hvm-thumbs-4col {
            display: grid;
            grid-template-columns: repeat(4, minmax(0, 1fr));
            gap: 8px;
            flex: 1 1 0;
            min-height: 0;
            overflow-y: auto;
            overflow-x: hidden;
            padding: 7px;
            background: #050608;
            border: 1px solid #323844;
            border-radius: 8px;
            box-sizing: border-box;
            align-content: start;
        }
        .hvm-thumb-item {
            display: flex;
            flex-direction: column;
            gap: 3px;
            min-width: 0;
        }
        .hvm-thumb {
            position: relative;
            width: 100%;
            aspect-ratio: 16 / 9;
            border-radius: 6px;
            overflow: hidden;
            border: 2px solid #353b47;
            background: #0e1015;
            cursor: pointer;
            box-sizing: border-box;
        }
        .hvm-thumb.selected {
            border-color: #38bdf8;
            box-shadow: 0 0 0 1px #38bdf8;
        }
        .hvm-thumb video {
            width: 100%;
            height: 100%;
            object-fit: cover;
            pointer-events: none;
            display: block;
        }
        .hvm-thumb-overlay {
            position: absolute;
            inset: 0;
            display: flex;
            align-items: flex-end;
            justify-content: space-between;
            padding: 5px;
            background: linear-gradient(to top, rgba(0, 0, 0, 0.78), rgba(0, 0, 0, 0));
            opacity: 0;
            transition: opacity 0.12s;
            pointer-events: none;
        }
        .hvm-thumb:hover .hvm-thumb-overlay {
            opacity: 1;
        }
        .hvm-detail-btn {
            pointer-events: auto;
            background: rgba(17, 24, 39, 0.92);
            color: #f8fafc;
            border: 1px solid #60a5fa;
            border-radius: 4px;
            padding: 2px 6px;
            font-size: 9px;
            font-weight: 700;
            cursor: pointer;
        }
        .hvm-detail-btn:hover {
            background: #2563eb;
        }
        .hvm-thumb-actions {
            position: absolute;
            top: 3px;
            right: 3px;
            display: flex;
            gap: 3px;
            opacity: 0;
            transition: opacity 0.12s;
        }
        .hvm-thumb:hover .hvm-thumb-actions {
            opacity: 1;
        }
        .hvm-thumb-icon {
            width: 20px;
            height: 20px;
            border-radius: 4px;
            border: 1px solid rgba(255, 255, 255, 0.28);
            background: rgba(10, 11, 14, 0.88);
            color: #ffffff;
            font-size: 10px;
            line-height: 1;
            padding: 0;
            display: flex;
            align-items: center;
            justify-content: center;
            cursor: pointer;
        }
        .hvm-thumb-icon.del:hover {
            background: #dc2626;
            border-color: #f87171;
        }
        .hvm-thumb-icon.save:hover {
            background: #0284c7;
            border-color: #38bdf8;
        }
        .hvm-thumb-name {
            color: #ffffff;
            font-size: 9.5px;
            line-height: 1.25;
            text-align: center;
            white-space: nowrap;
            overflow: hidden;
            text-overflow: ellipsis;
            user-select: none;
        }
        .hvm-modal-backdrop {
            position: fixed;
            inset: 0;
            background: rgba(0, 0, 0, 0.72);
            display: flex;
            align-items: center;
            justify-content: center;
            z-index: 99999;
        }
        .hvm-modal {
            width: min(560px, 92vw);
            background: #0b0e14;
            color: #e5e7eb;
            border: 1px solid #3b4659;
            border-radius: 10px;
            padding: 16px;
            display: flex;
            flex-direction: column;
            gap: 12px;
            font: 12px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
        }
        .hvm-modal-table {
            width: 100%;
            border-collapse: collapse;
        }
        .hvm-modal-table th,
        .hvm-modal-table td {
            border-bottom: 1px solid #1f2937;
            padding: 6px 8px;
            text-align: left;
            word-break: break-all;
        }
        .hvm-modal-table th {
            width: 36%;
            color: #93c5fd;
            font-weight: 700;
        }
    `;
    document.head.appendChild(style);
}

function formatBytes(bytes) {
    if (!Number.isFinite(bytes) || bytes < 0) return "不明";
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function formatDuration(sec) {
    if (typeof sec !== "number" || !Number.isFinite(sec)) return "不明";
    const m = Math.floor(sec / 60);
    const s = (sec % 60).toFixed(2).padStart(5, "0");
    return `${m}:${s} (${sec.toFixed(2)}s)`;
}

async function restoreWorkflowFromObject(workflowObj) {
    if (!workflowObj || typeof workflowObj !== "object") return;
    if (typeof app.loadGraphData === "function") {
        await app.loadGraphData(workflowObj, true, true, null);
        app.graph?.setDirtyCanvas?.(true, true);
    }
}

function openDetailModal(item, info) {
    const existing = document.getElementById("hvm-detail-modal");
    existing?.remove();

    const backdrop = document.createElement("div");
    backdrop.id = "hvm-detail-modal";
    backdrop.className = "hvm-modal-backdrop";
    backdrop.onclick = (e) => {
        if (e.target === backdrop) backdrop.remove();
    };

    const modal = document.createElement("div");
    modal.className = "hvm-modal";

    const title = document.createElement("div");
    title.style.cssText = "display:flex;justify-content:space-between;align-items:center;gap:8px;font-weight:700;font-size:14px;";
    const titleText = document.createElement("span");
    titleText.textContent = `動画詳細: ${item.filename || ""}`;

    const btnGroup = document.createElement("div");
    btnGroup.style.cssText = "display:flex;gap:6px;align-items:center;";

    const workflowObj = info?.workflow || null;
    if (workflowObj) {
        const restoreBtn = document.createElement("button");
        restoreBtn.className = "hvm-btn primary";
        restoreBtn.textContent = "復元";
        restoreBtn.title = "埋め込まれたワークフローで復元します";
        restoreBtn.onclick = async () => {
            await restoreWorkflowFromObject(workflowObj);
            backdrop.remove();
        };
        btnGroup.appendChild(restoreBtn);
    }

    const closeBtn = document.createElement("button");
    closeBtn.className = "hvm-btn";
    closeBtn.textContent = "閉じる";
    closeBtn.onclick = () => backdrop.remove();
    btnGroup.appendChild(closeBtn);
    title.append(titleText, btnGroup);

    const rows = [
        ["ファイル名", item.filename || ""],
        ["保存種別", item.folder_type === "temp" ? "一時プレビュー (temp)" : "保存済み (output)"],
        ["保存先パス", info?.path || "不明"],
        ["ファイルサイズ", formatBytes(info?.size_bytes)],
        ["解像度", info?.resolution || "不明"],
        ["長さ", formatDuration(info?.duration_sec)],
        ["FPS", info?.fps != null ? `${info.fps}` : "不明"],
        ["ビデオコーデック", info?.video_codec || "不明"],
        ["ビデオビットレート", info?.video_bitrate || "不明"],
        ["オーディオコーデック", info?.audio_codec || "なし"],
        ["オーディオビットレート", info?.audio_bitrate || "なし"],
        ["サンプリングレート", info?.sample_rate || "なし"],
        ["総ビットレート", info?.total_bitrate || "不明"],
        ["meta情報", workflowObj ? "あり（復元可能）" : (info?.has_metadata ? "一部あり（Workflowなし）" : "なし")],
        ["生成Seed", Array.isArray(info?.seeds) && info.seeds.length
            ? info.seeds.map((x) => `${x.seed} [${x.node_type || x.node_id} / ${x.input}]`).join("、")
            : "取得できません（prompt未保存、またはseed入力なし）"],
        ["更新日時", info?.modified_at ? new Date(info.modified_at * 1000).toLocaleString("ja-JP") : "不明"],
    ];

    const table = document.createElement("table");
    table.className = "hvm-modal-table";
    for (const [k, v] of rows) {
        const tr = document.createElement("tr");
        const th = document.createElement("th");
        const td = document.createElement("td");
        th.textContent = k;
        td.textContent = String(v);
        tr.append(th, td);
        table.appendChild(tr);
    }

    modal.append(title, table);
    backdrop.appendChild(modal);
    document.body.appendChild(backdrop);
}

app.registerExtension({
    name: "HKMC.VideoManagerUI",
    async beforeRegisterNodeDef(nodeType, nodeData) {
        if (nodeData.name !== "HKMCVideoManager") return;

        const origCreated = nodeType.prototype.onNodeCreated;
        nodeType.prototype.onNodeCreated = function () {
            origCreated?.apply(this, arguments);
            installVideoManagerStyles();
            const node = this;
            const getW = (name) => node.widgets?.find((w) => w.name === name);

            let items = [];
            let maxDisplay = Number(node.properties?.max_display || 30);
            if (!MAX_ITEM_OPTIONS.includes(maxDisplay)) maxDisplay = 30;

            let selectedId = String(getW("selected_item_id")?.value || "");
            let compareAId = "";
            let compareBId = "";
            let compareMode = false;
            let previewHeight = 180;

            const setWidget = (name, value) => {
                const w = getW(name);
                if (!w) return;
                w.value = value;
                w.callback?.(value);
            };

            const syncConfigToBackend = async (extra = {}) => {
                const payload = { ...extra };
                for (const name of SYNC_WIDGET_NAMES) {
                    const w = getW(name);
                    if (w !== undefined) payload[name] = w.value;
                }
                try {
                    await api.fetchApi("/h3/video_manager/sync_config", {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify(payload),
                    });
                } catch (_) {}
            };

            for (const w of node.widgets || []) {
                if (!SYNC_WIDGET_NAMES.includes(w.name) || w._hkmc_sync_hooked) continue;
                w._hkmc_sync_hooked = true;
                const origCb = w.callback;
                w.callback = function () {
                    const res = origCb?.apply(this, arguments);
                    syncConfigToBackend();
                    return res;
                };
            }

            const videoUrl = (it) => {
                if (!it) return "";
                const q = new URLSearchParams({
                    filename: it.filename || "",
                    subfolder: it.subfolder || "",
                    type: it.folder_type || "output",
                });
                return `/api/view?${q.toString()}`;
            };

            const triggerDownload = (it) => {
                if (!it) return;
                const a = document.createElement("a");
                a.href = videoUrl(it);
                a.download = it.filename || "video.mp4";
                document.body.appendChild(a);
                a.click();
                a.remove();
            };

            const openDetails = async (it) => {
                try {
                    const res = await api.fetchApi(`/h3/video_manager/info?id=${encodeURIComponent(it.id)}`, { cache: "no-store" });
                    const data = await res.json();
                    openDetailModal(it, data.success ? data.info : null);
                } catch {
                    openDetailModal(it, null);
                }
            };

            const root = document.createElement("div");
            root.className = "hvm-root";

            const topCard = document.createElement("div");
            topCard.className = "hvm-card";
            const topRow = document.createElement("div");
            topRow.className = "hvm-row";

            const savePill = document.createElement("div");
            savePill.className = "hvm-toggle-pill";
            const syncSavePill = () => {
                const on = getW("save_video")?.value !== false;
                savePill.classList.toggle("on", on);
                savePill.textContent = on ? "💾 自動保存: ON" : "👁 自動保存: OFF";
            };
            savePill.onclick = () => {
                const next = !(getW("save_video")?.value !== false);
                setWidget("save_video", next);
                syncSavePill();
                syncConfigToBackend({ save_video: next });
            };
            syncSavePill();

            const picker = document.createElement("input");
            picker.type = "file";
            picker.accept = "video/*,.mp4,.webm,.mov,.mkv";
            picker.multiple = true;
            picker.hidden = true;

            const importFiles = async (fileList) => {
                const files = Array.from(fileList || []);
                if (!files.length) return;
                const fd = new FormData();
                for (const f of files) fd.append("files", f, f.name);
                const res = await api.fetchApi("/h3/video_manager/import", { method: "POST", body: fd });
                const data = await res.json();
                if (data.success) {
                    items = data.items || [];
                    if (data.selected_id) {
                        selectedId = data.selected_id;
                        setWidget("selected_item_id", selectedId);
                        syncConfigToBackend({ selected_item_id: selectedId });
                    }
                    render();
                }
            };
            picker.onchange = () => importFiles(picker.files);

            const loadBtn = document.createElement("button");
            loadBtn.type = "button";
            loadBtn.className = "hvm-btn";
            loadBtn.textContent = "📂 動画読込";
            loadBtn.onclick = () => picker.click();

            const limitLabel = document.createElement("span");
            limitLabel.className = "hvm-label";
            limitLabel.style.marginLeft = "auto";
            limitLabel.textContent = "表示上限:";

            const limitSelect = document.createElement("select");
            limitSelect.className = "hvm-select";
            for (const n of MAX_ITEM_OPTIONS) {
                const opt = document.createElement("option");
                opt.value = String(n);
                opt.textContent = String(n);
                limitSelect.appendChild(opt);
            }
            limitSelect.value = String(maxDisplay);
            limitSelect.onchange = () => {
                const v = parseInt(limitSelect.value, 10);
                if (MAX_ITEM_OPTIONS.includes(v)) {
                    maxDisplay = v;
                    node.properties = node.properties || {};
                    node.properties.max_display = v;
                    render();
                }
            };

            topRow.append(savePill, loadBtn, picker, limitLabel, limitSelect);
            topCard.appendChild(topRow);

            const previewCard = document.createElement("div");
            previewCard.className = "hvm-preview-card";
            const previewGrid = document.createElement("div");
            previewGrid.className = "hvm-preview-grid";

            const makePane = (title) => {
                const wrap = document.createElement("div");
                wrap.className = "hvm-video-wrap";
                const tag = document.createElement("span");
                tag.className = "hvm-pane-tag";
                tag.textContent = title;
                const video = document.createElement("video");
                video.controls = true;
                video.preload = "metadata";
                wrap.append(tag, video);
                wrap.ondragover = (e) => { e.preventDefault(); wrap.classList.add("dragover"); };
                wrap.ondragleave = () => wrap.classList.remove("dragover");
                wrap.ondrop = async (e) => {
                    e.preventDefault();
                    wrap.classList.remove("dragover");
                    await importFiles(e.dataTransfer?.files);
                };
                return { wrap, video };
            };

            const paneA = makePane("MAIN / A");
            const paneB = makePane("COMPARE B");
            paneB.wrap.style.display = "none";
            previewGrid.append(paneA.wrap, paneB.wrap);

            const resizer = document.createElement("div");
            resizer.className = "hvm-resizer";
            resizer.textContent = "⋯";
            resizer.onmousedown = (e) => {
                e.preventDefault();
                const startY = e.clientY;
                const startH = previewHeight;
                const onMove = (ev) => {
                    previewHeight = Math.max(110, Math.min(480, startH + (ev.clientY - startY)));
                    root.style.setProperty("--hvm-preview-height", `${previewHeight}px`);
                };
                const onUp = () => {
                    window.removeEventListener("mousemove", onMove);
                    window.removeEventListener("mouseup", onUp);
                };
                window.addEventListener("mousemove", onMove);
                window.addEventListener("mouseup", onUp);
            };
            previewCard.append(previewGrid, resizer);

            const ctrlRow = document.createElement("div");
            ctrlRow.className = "hvm-row";
            ctrlRow.style.justifyContent = "space-between";

            const leftCtrl = document.createElement("div");
            leftCtrl.className = "hvm-row";

            const playBtn = document.createElement("button");
            playBtn.type = "button";
            playBtn.className = "hvm-btn";
            playBtn.textContent = "▶ 同期再生";
            playBtn.onclick = () => {
                paneA.video.play?.().catch(() => {});
                if (compareMode && paneB.video.src) {
                    paneB.video.currentTime = paneA.video.currentTime;
                    paneB.video.play?.().catch(() => {});
                }
            };
            const pauseBtn = document.createElement("button");
            pauseBtn.type = "button";
            pauseBtn.className = "hvm-btn";
            pauseBtn.textContent = "⏸️ 一時停止";
            pauseBtn.onclick = () => [paneA.video, paneB.video].forEach((v) => v.pause?.());

            const vol = document.createElement("input");
            vol.type = "range";
            vol.min = "0";
            vol.max = "100";
            vol.value = "80";
            vol.style.width = "90px";
            vol.oninput = () => {
                const g = Math.max(0, Math.min(1, Number(vol.value) / 100));
                paneA.video.volume = g;
                paneB.video.volume = g;
            };
            leftCtrl.append(playBtn, pauseBtn, vol);

            const compareGroup = document.createElement("div");
            compareGroup.className = "hvm-row";
            compareGroup.style.marginLeft = "auto";

            const compareBtn = document.createElement("button");
            compareBtn.type = "button";
            compareBtn.className = "hvm-btn hvm-h3-action";
            compareBtn.textContent = "⚖️ 2画面比較";

            const setA = document.createElement("button");
            setA.type = "button";
            setA.className = "hvm-btn hvm-h3-action";
            setA.textContent = "Aにセット";

            const setB = document.createElement("button");
            setB.type = "button";
            setB.className = "hvm-btn hvm-h3-action";
            setB.textContent = "Bにセット";

            compareBtn.onclick = () => {
                compareMode = !compareMode;
                compareBtn.classList.toggle("active", compareMode);
                previewGrid.classList.toggle("compare", compareMode);
                paneB.wrap.style.display = compareMode ? "block" : "none";
                render();
            };

            compareGroup.append(compareBtn, setA, setB);
            ctrlRow.append(leftCtrl, compareGroup);

            const thumbs = document.createElement("div");
            thumbs.className = "hvm-thumbs-4col";

            const render = () => {
                thumbs.replaceChildren();
                const visibleItems = items.slice(0, maxDisplay);
                const cur = visibleItems.find((x) => x.id === selectedId) || visibleItems[0] || null;
                if (cur) selectedId = cur.id;

                const itemA = visibleItems.find((x) => x.id === compareAId) || cur;
                const itemB = visibleItems.find((x) => x.id === compareBId) || visibleItems[1] || cur;
                paneA.video.src = itemA ? videoUrl(itemA) : "";
                paneB.video.src = compareMode && itemB ? videoUrl(itemB) : "";

                setA.disabled = !cur;
                setB.disabled = !cur;
                setA.className = `hvm-btn hvm-h3-action ${cur && itemA?.id === cur.id ? "active" : ""}`;
                setB.className = `hvm-btn hvm-h3-action ${cur && itemB?.id === cur.id ? "active" : ""}`;
                setA.onclick = cur ? () => { compareAId = cur.id; render(); } : null;
                setB.onclick = cur ? () => { compareBId = cur.id; render(); } : null;

                for (const it of visibleItems) {
                    const itemWrap = document.createElement("div");
                    itemWrap.className = "hvm-thumb-item";

                    const card = document.createElement("div");
                    card.className = `hvm-thumb ${it.id === selectedId ? "selected" : ""}`;
                    card.title = it.filename || "";

                    const v = document.createElement("video");
                    v.src = videoUrl(it);
                    v.muted = true;
                    v.preload = "metadata";

                    const overlay = document.createElement("div");
                    overlay.className = "hvm-thumb-overlay";
                    const detailBtn = document.createElement("button");
                    detailBtn.type = "button";
                    detailBtn.className = "hvm-detail-btn";
                    detailBtn.textContent = "[詳細]";
                    detailBtn.onclick = (e) => {
                        e.stopPropagation();
                        openDetails(it);
                    };
                    overlay.appendChild(detailBtn);

                    const actions = document.createElement("div");
                    actions.className = "hvm-thumb-actions";

                    const saveBtn = document.createElement("button");
                    saveBtn.type = "button";
                    saveBtn.className = "hvm-thumb-icon save";
                    saveBtn.textContent = "💾";
                    saveBtn.title = "個別保存";
                    saveBtn.onclick = (e) => {
                        e.stopPropagation();
                        triggerDownload(it);
                    };

                    const delBtn = document.createElement("button");
                    delBtn.type = "button";
                    delBtn.className = "hvm-thumb-icon del";
                    delBtn.textContent = "×";
                    delBtn.title = "一覧から削除";
                    delBtn.onclick = async (e) => {
                        e.stopPropagation();
                        const res = await api.fetchApi("/h3/video_manager/delete", {
                            method: "POST",
                            headers: { "Content-Type": "application/json" },
                            body: JSON.stringify({ id: it.id }),
                        });
                        const data = await res.json();
                        if (data.success) {
                            items = data.items || [];
                            if (selectedId === it.id) {
                                selectedId = items[0]?.id || "";
                                setWidget("selected_item_id", selectedId);
                                syncConfigToBackend({ selected_item_id: selectedId });
                            }
                            render();
                        }
                    };
                    actions.append(saveBtn, delBtn);

                    card.append(v, overlay, actions);
                    card.onclick = () => {
                        selectedId = it.id;
                        setWidget("selected_item_id", selectedId);
                        syncConfigToBackend({ selected_item_id: selectedId });
                        render();
                    };

                    const nameEl = document.createElement("div");
                    nameEl.className = "hvm-thumb-name";
                    nameEl.textContent = it.filename || "";
                    nameEl.title = it.filename || "";

                    itemWrap.append(card, nameEl);
                    thumbs.appendChild(itemWrap);
                }
            };

            const hideNames = [
                "save_video", "clip_label", "video_path", "selected_item_id", "source_item_id", "fps",
                "crop_to_audio",
            ];
            for (const w of node.widgets || []) {
                if (hideNames.includes(w.name)) {
                    w.type = "hidden";
                    w.computeSize = () => [0, -4];
                    w.draw = () => {};
                    if (w.inputEl) w.inputEl.style.display = "none";
                }
            }

            const postCard = document.createElement("div");
            postCard.className = "hvm-card";

            const postTitle = document.createElement("div");
            postTitle.className = "hvm-label";
            postTitle.style.fontWeight = "700";
            postTitle.style.color = "#eef3f8";
            const titleFor = (el, name, color) => {
                el.textContent = "生成後の工程選択（";
                const span = document.createElement("span");
                span.textContent = name;
                span.style.color = color;
                el.append(span, document.createTextNode("）"));
            };
            titleFor(postTitle, "Image", "#8bb4dc");
            const latentTitle = postTitle.cloneNode(false);
            titleFor(latentTitle, "Latent", "#e29bd5");
            const latentChecks = document.createElement("div");
            latentChecks.className = "hvm-row";

            const postChecks = document.createElement("div");
            postChecks.className = "hvm-row";

            const postState = {
                clip: false, upscale: false,
                rtx: true,
                color: true,
            };

            const findMasterBombV2 = () => {
                const nodes = app.graph?._nodes || [];
                return nodes.find(
                    (n) => n && (n.type === "HKMCMasterBombSwitchV2" || n.comfyClass === "HKMCMasterBombSwitchV2")
                ) || null;
            };

            const syncPostBombSwitch = () => {
                const mask = (postState.rtx ? 1 : 0) | (postState.color ? 2 : 0);
                const master = findMasterBombV2();
                if (master) {
                    const wEnabled = master.widgets?.find((w) => w.name === "enabled");
                    const wValue = master.widgets?.find((w) => w.name === "value");
                    if (wEnabled) {
                        wEnabled.value = mask > 0;
                        wEnabled.callback?.(wEnabled.value);
                    }
                    if (wValue) {
                        wValue.value = mask;
                        wValue.callback?.(wValue.value);
                    }
                }
                if (typeof window._hkmcTriggerBombExecutionV2 === "function") {
                    window._hkmcTriggerBombExecutionV2();
                }
                app.graph?.setDirtyCanvas?.(true, true);
            };

            const makePostCheck = (key, label) => {
                const wrap = document.createElement("label");
                wrap.style.cssText = "display:inline-flex;align-items:center;gap:5px;cursor:pointer;font-size:11px;";
                const cb = document.createElement("input");
                cb.type = "checkbox";
                cb.checked = !!postState[key];
                cb.onchange = () => {
                    postState[key] = cb.checked;
                    syncPostBombSwitch();
                };
                wrap.append(cb, document.createTextNode(label));
                return wrap;
            };

            const runPostBtn = document.createElement("button");
            runPostBtn.type = "button";
            runPostBtn.className = "hvm-btn primary hvm-h3-action";
            runPostBtn.style.cssText = "width:100%;padding:8px 12px;font-size:11px;";
            runPostBtn.textContent = "選択中の動画で生成後工程を実行";
            runPostBtn.onclick = async () => {
                if (!selectedId) {
                    alert("先にサムネイルから動画を選んでね。");
                    return;
                }

                const latentRun = postState.clip || postState.upscale;
                const imageRun = postState.rtx || postState.color;
                if (latentRun && imageRun) { alert("検証版ではLatentとImageを別々に実行してください。"); return; }
                if (!latentRun && !imageRun) {
                    alert("工程を選択してください。");
                    return;
                }

                const sourceId = selectedId;
                const source = items.find(it => it.id === sourceId);
                if (latentRun && !source?.latent_id) {
                    alert("この動画にはLatent IDがありません。新しいワークフローで生成してください。"); return;
                }
                runPostBtn.disabled = true;

                try {
                    setWidget("selected_item_id", selectedId);

                    await syncConfigToBackend({
                        selected_item_id: selectedId
                    });

                    syncPostBombSwitch();

                    hvmPostExecution = true;

                    let promptData;

                    try {
                        if (latentRun) {
                            if (typeof window._hkmcTriggerBombExecutionV2 !== "function") throw new Error("Status Bomb v2 が必要です。");
                            window._hkmcTriggerBombExecutionV2({clip: postState.clip, upscale: postState.upscale});
                        }
                        promptData = await app.graphToPrompt();
                    } finally {
                        hvmPostExecution = false;
                        if (latentRun) window._hkmcTriggerBombExecutionV2?.();
                    }

                    const { output, workflow } = promptData;

                    const unique = (type) => {
                        const matches = Object.entries(output).filter(([,d]) => d.class_type === type);
                        if (matches.length !== 1) throw new Error(type + " を一意に特定できません。");
                        return matches[0];
                    };
                    let targets;
                    if (latentRun) {
                        const [managerId, manager] = unique("HKMCVideoManager");
                        const [switchId, route] = unique("HKMCH3LatentSourceSwitch");
                        const [loaderId, loader] = unique("H3LatentLoader");
                        const [saveId, saver] = unique("HKMCH3LatentAssetSave");
                        const [latentSwitchId, latentSwitch] = unique("Latent Input Switch");
                        const hasUpscale = Object.values(output).some(d => d.class_type === "MMH3UltimateUpscale");
                        if (hasUpscale !== postState.upscale) throw new Error("グループのLatent Upscale設定をチェック欄と一致させてください。");
                        if (postState.clip) {
                            const control = latentSwitch.inputs.boolean;
                            const flag = Array.isArray(control) ? output[control[0]]?.inputs?.value : control;
                            if (Array.isArray(control)) {
                                const flagNode = output[control[0]];
                                if (!flagNode || !("value" in flagNode.inputs)) throw new Error("クリップ切替を特定できません。");
                                flagNode.inputs.value = true;
                            } else latentSwitch.inputs.boolean = true;
                            if (!Object.values(output).some(d => d.class_type === "HKMC_H3StreamLiveExtensionAVToLatent")) throw new Error("クリップ工程が有効化されていません。");
                        } else {
                            // Remove the clip branch from the selected dependency path.
                            if (hasUpscale) unique("MMH3UltimateUpscale")[1].inputs.latent = [switchId, 0];
                            else saver.inputs.latent = [switchId, 0];
                            const audioNodes = Object.entries(output).filter(([,d]) => d.class_type === "VAEDecodeAudio" && JSON.stringify(d.inputs.samples) === JSON.stringify([saveId,0]));
                            if (audioNodes.length !== 1) throw new Error("最終音声Decodeを特定できません。");
                            manager.inputs.audio = [audioNodes[0][0],0];
                        }
                        route.inputs.use_stored = true;
                        loader.inputs.latent_id = source.latent_id;
                        manager.inputs.latent_id = [saveId,1];
                        manager.inputs.source_item_id = sourceId;
                        manager.inputs.clip_label = postState.clip ? (postState.upscale ? "Clip_Upscale" : "Clip") : "Latent_Upscale";
                        targets = [managerId];
                    } else {
                    const [, videoLoader] = unique("HKMCVideoLoader");
                    videoLoader.inputs.selected_item_id = sourceId;
                    const reporterIds = Object.entries(output)
                        .filter(([id, data]) =>
                            data.class_type === "HKMCVideoReporter"
                        )
                        .map(([id]) => String(id));

                    if (reporterIds.length !== 1) {
                        throw new Error(
                            "HKMC-VideoReporterを一意に特定できません。"
                        );
                    }

                    output[reporterIds[0]].inputs.source_item_id = sourceId;
                    targets = reporterIds;
                    }
                    console.log("[HKMC-VideoManager] 部分実行対象:", targets);

                    const response = await api.fetchApi("/prompt", {
                        method: "POST",
                        headers: {
                            "Content-Type": "application/json"
                        },
                        body: JSON.stringify({
                            client_id: api.clientId,
                            prompt: output,
                            partial_execution_targets: targets,
                            extra_data: {
                                extra_pnginfo: {
                                    workflow: workflow
                                }
                            }
                        })
                    });

                    if (!response.ok) {
                        throw new Error(await response.text());
                    }

                    const result = await response.json();

                    console.log(
                        "[HKMC-VideoManager] 部分実行受付完了:",
                        result
                    );

                } catch (error) {
                    console.error("[HKMC-VideoManager]", error);
                    alert(`生成後工程の実行に失敗しました。\n${error.message}`);
                } finally {
                    runPostBtn.disabled = false;
                }
            };

            latentChecks.append(makePostCheck("clip", "クリップ生成"), makePostCheck("upscale", "Latent Upscale"));
            postChecks.append(makePostCheck("rtx", "RTX Upscale & Refiner"), makePostCheck("color", "色調整"));
            postCard.append(latentTitle, latentChecks, postTitle, postChecks, runPostBtn);

            root.append(topCard, previewCard, ctrlRow, thumbs, postCard);

            const domW = node.addDOMWidget("hkmc_video_manager_ui", "custom", root, {
                serialize: false,
                hideOnZoom: false,
                getMinHeight: () => 340,
                computeSize: (width) => [width, Math.max(340, (node.size?.[1] || 700) - 340)],
            });
            domW.serialize = false;

            const origResize = node.onResize;
            node.onResize = function (size) {
                origResize?.apply(this, arguments);
                const h = Math.max(340, (size?.[1] || 700) - 340);
                domW.computedHeight = h;
                root.style.height = `${h}px`;
            };

            root.addEventListener("wheel", (e) => {
                const canvas = app.canvas;
                const ds = canvas?.ds;
                if (!canvas || !ds || typeof ds.changeScale !== "function") return;
                let el = e.target;
                while (el && el !== root && el.parentElement) {
                    if (el instanceof HTMLElement) {
                        const style = window.getComputedStyle(el);
                        const canScrollY = (style.overflowY === "auto" || style.overflowY === "scroll") && el.scrollHeight > el.clientHeight + 1;
                        if (canScrollY) {
                            const atTop = el.scrollTop <= 0 && e.deltaY < 0;
                            const atBottom = el.scrollTop + el.clientHeight >= el.scrollHeight - 1 && e.deltaY > 0;
                            if (!atTop && !atBottom) return;
                        }
                    }
                    el = el.parentElement;
                }
                e.preventDefault();
                e.stopPropagation();
                const prevScale = Number(ds.scale) || 1;
                const delta = e.deltaY < 0 ? 1.1 : 1 / 1.1;
                const nextScale = Math.max(0.1, Math.min(10, prevScale * delta));
                const rect = canvas.canvas?.getBoundingClientRect?.();
                const localPos = rect ? [e.clientX - rect.left, e.clientY - rect.top] : undefined;
                ds.changeScale(nextScale, localPos);
                canvas.setDirty?.(true, true);
            }, { passive: false });

            const onUpdated = (ev) => {
                const detail = ev?.detail;
                if (!detail || !Array.isArray(detail.items)) return;
                items = detail.items;
                if (detail.selected_id) {
                    selectedId = detail.selected_id;
                    setWidget("selected_item_id", selectedId);
                }
                render();
            };
            api.addEventListener("hkmc_video_manager_updated", onUpdated);

            const origConfigure = node.onConfigure;
            node.onConfigure = function () {
                origConfigure?.apply(this, arguments);
                const savedMax = Number(node.properties?.max_display);
                if (MAX_ITEM_OPTIONS.includes(savedMax)) {
                    maxDisplay = savedMax;
                    limitSelect.value = String(savedMax);
                }
                syncSavePill();
                syncConfigToBackend();
                render();
            };

            const origRemoved = node.onRemoved;
            node.onRemoved = function () {
                api.removeEventListener("hkmc_video_manager_updated", onUpdated);
                origRemoved?.apply(this, arguments);
            };

            api.fetchApi("/h3/video_manager/items", { cache: "no-store" })
                .then((r) => r.json())
                .then((d) => {
                    if (d.success && Array.isArray(d.items)) {
                        items = d.items;
                        syncConfigToBackend();
                        render();
                    }
                })
                .catch(() => render());
        };
    },
});
