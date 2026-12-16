import { app } from "../../scripts/app.js";
import { api } from "../../scripts/api.js";

const HIDDEN_WIDGETS = [
    "auto_save",
    "file_format",
    "save_metadata",
    "filename_prefix",
    "max_items",
    "seed",
    "control_after_generate",
    "last_seed",
    "selected_item_id",
    "upscale_mode",
    "upscale_options_json",
];

const MAX_ITEM_OPTIONS = [10, 20, 30, 50, 70, 100];

function installImageManagerStyles() {
    if (document.getElementById("hkmc-image-manager-styles-v5")) return;
    const style = document.createElement("style");
    style.id = "hkmc-image-manager-styles-v5";
    style.textContent = `
        .him-root {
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
            overflow: hidden;
            padding: 9px;
            gap: 8px;
            position: relative;
        }
        .him-root.dragover {
            border: 2px solid #38bdf8;
            box-shadow: inset 0 0 24px rgba(56, 189, 248, 0.25);
        }
        .him-card {
            display: flex;
            flex-direction: column;
            gap: 7px;
            background: #050608;
            border: 1px solid #323844;
            border-radius: 8px;
            padding: 9px;
            flex-shrink: 0;
        }
        .him-row {
            display: flex;
            align-items: center;
            gap: 6px;
            flex-wrap: wrap;
        }
        .him-title {
            font-size: 11px;
            font-weight: 700;
            color: #eef3f8;
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 6px;
        }
        .him-title.upscale-title {
            font-size: 13.2px;
        }
        .him-label {
            font-size: 10px;
            font-weight: 600;
            color: #9aa5b4;
            white-space: nowrap;
        }
        .him-input, .him-select {
            background: #16181d;
            color: #e6e6e6;
            border: 1px solid #353b47;
            border-radius: 6px;
            padding: 5px 7px;
            font-size: 11px;
            outline: none;
            box-sizing: border-box;
        }
        .him-input:focus, .him-select:focus {
            border-color: #5b94c3;
        }
        .him-btn {
            background: #171a20;
            color: #dce5f0;
            border: 1px solid #3a4250;
            border-radius: 6px;
            padding: 5px 9px;
            font-size: 10px;
            font-weight: 700;
            cursor: pointer;
            white-space: nowrap;
            transition: background 0.12s, border-color 0.12s;
        }
        .him-btn:hover:not(:disabled) {
            background: #232833;
            border-color: #6396c8;
            color: #fff;
        }
        .him-btn:disabled {
            opacity: 0.45;
            cursor: not-allowed;
        }
        .him-btn.primary {
            background: #007acc;
            border-color: #278bd3;
            color: #fff;
        }
        .him-btn.primary:hover:not(:disabled) {
            background: #1389db;
        }
        .him-btn.upscale {
            background: #007acc;
            border-color: #278bd3;
            color: #fff;
            font-size: 12px;
            font-weight: 700;
            padding: 10px 14px;
            min-height: 38px;
            border-radius: 8px;
            width: 100%;
        }
        .him-btn.upscale:hover:not(:disabled) {
            background: #1389db;
            border-color: #4ea5e6;
        }
        .him-btn.danger {
            background: #291c20;
            border-color: #6e393e;
            color: #e57c82;
        }
        .him-btn.danger:hover:not(:disabled) {
            background: #3d242a;
            border-color: #a64f56;
        }
        .him-toggle-pill {
            display: inline-flex;
            align-items: center;
            gap: 5px;
            padding: 4px 9px;
            border-radius: 999px;
            font-size: 10px;
            font-weight: 700;
            cursor: pointer;
            user-select: none;
            border: 1px solid #353b47;
            background: #16181d;
            color: #9aa5b4;
        }
        .him-toggle-pill.on {
            background: #164e36;
            border-color: #2ea06b;
            color: #b7f7d8;
        }
        .him-meta-pill {
            display: inline-flex;
            align-items: center;
            gap: 4px;
            padding: 4px 8px;
            border-radius: 6px;
            font-size: 10px;
            font-weight: 700;
            cursor: pointer;
            user-select: none;
            border: 1px solid #353b47;
            background: #16181d;
            color: #9aa5b4;
            transition: opacity 0.12s, background 0.12s, border-color 0.12s;
        }
        .him-meta-pill.on {
            background: #183247;
            border-color: #4384b4;
            color: #ffffff;
        }
        .him-meta-pill.disabled {
            opacity: 0.4;
            cursor: not-allowed;
            pointer-events: none;
        }
        .him-preview-box {
            display: flex;
            flex-direction: column;
            gap: 6px;
            background: #050608;
            border: 1px solid #323844;
            border-radius: 8px;
            padding: 7px;
            flex: 1 1 200px;
            min-height: 150px;
            overflow: hidden;
        }
        .him-preview-img-wrap {
            flex: 1;
            min-height: 0;
            display: flex;
            align-items: center;
            justify-content: center;
            background: #000000;
            border: 1px solid #222730;
            border-radius: 6px;
            overflow: hidden;
            position: relative;
            cursor: zoom-in;
        }
        .him-preview-img-wrap img {
            max-width: 100%;
            max-height: 100%;
            object-fit: contain;
            display: block;
        }
        .him-lightbox {
            position: fixed;
            inset: 0;
            z-index: 2147483647;
            background: rgba(0, 0, 0, 0.92);
            display: flex;
            flex-direction: column;
            align-items: center;
            justify-content: center;
            padding: 24px;
            box-sizing: border-box;
            cursor: zoom-out;
            user-select: none;
        }
        .him-lightbox-stage {
            position: relative;
            display: inline-flex;
            align-items: center;
            justify-content: center;
            max-width: calc(94vw - 96px);
            max-height: 85vh;
        }
        .him-lightbox img {
            max-width: calc(94vw - 96px);
            max-height: 85vh;
            object-fit: contain;
            border-radius: 6px;
            box-shadow: 0 12px 40px rgba(0, 0, 0, 0.85);
            cursor: default;
            display: block;
        }
        .him-lightbox-nav {
            position: absolute;
            top: 50%;
            transform: translateY(-50%);
            background: transparent;
            border: none;
            box-shadow: none;
            color: #ffffff;
            font-size: 36px;
            font-weight: 700;
            line-height: 1;
            padding: 10px 8px;
            display: flex;
            align-items: center;
            justify-content: center;
            cursor: pointer;
            z-index: 2147483647;
            text-shadow: 0 2px 10px rgba(0, 0, 0, 0.9);
            transition: transform 0.1s, opacity 0.12s;
            opacity: 0.9;
        }
        .him-lightbox-nav:hover {
            opacity: 1;
            transform: translateY(-50%) scale(1.12);
        }
        .him-lightbox-nav.prev {
            right: 100%;
            margin-right: 4px;
        }
        .him-lightbox-nav.next {
            left: 100%;
            margin-left: 4px;
        }
        .him-lightbox-bar {
            margin-top: 12px;
            display: flex;
            align-items: center;
            gap: 10px;
            background: #0a0b0e;
            border: 1px solid #323844;
            border-radius: 999px;
            padding: 6px 14px;
            color: #e2e8f0;
            font: 12px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
            cursor: default;
        }
        .him-preview-meta {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 6px;
            font-size: 10px;
            color: #a8b4c4;
            flex-wrap: wrap;
        }
        .him-badge {
            display: inline-block;
            padding: 2px 7px;
            border-radius: 4px;
            font-size: 9.5px;
            font-weight: 700;
        }
        .him-badge.base {
            background: #183247;
            color: #93c5fd;
            border: 1px solid #4384b4;
        }
        .him-badge.hires1 {
            background: #4d3e18;
            color: #f3dfa2;
            border: 1px solid #b89b44;
        }
        .him-badge.hires2 {
            background: #4d2220;
            color: #f5c2bd;
            border: 1px solid #a84b43;
        }
        .him-badge.detailer, .him-badge.transp, .him-badge.up {
            background: #3b1754;
            color: #e9d5ff;
            border: 1px solid #9b4dca;
        }
        .him-badge.saved {
            background: #14532d;
            color: #bbf7d0;
            border: 1px solid #22c55e;
        }
        .him-badge.temp {
            background: #16181d;
            color: #d4d4d8;
            border: 1px solid #353b47;
        }
        .him-thumbs {
            display: grid;
            grid-template-columns: repeat(auto-fill, minmax(74px, 1fr));
            grid-auto-rows: 74px;
            align-content: start;
            gap: 8px;
            height: 172px;
            max-height: 172px;
            min-height: 90px;
            overflow-y: auto;
            overflow-x: hidden;
            background: #050608;
            border: 1px solid #323844;
            border-radius: 8px;
            padding: 8px;
            box-sizing: border-box;
            flex-shrink: 0;
        }
        .him-thumb {
            position: relative;
            width: 100%;
            height: 74px;
            border-radius: 6px;
            overflow: hidden;
            background: #0e1015;
            border: 2px solid #353b47;
            cursor: pointer;
            box-sizing: border-box;
            transition: transform 0.08s, border-color 0.12s, box-shadow 0.12s;
        }
        .him-thumb:hover {
            transform: translateY(-1px);
            border-color: #6b7b92;
        }
        .him-thumb.stage-hires1 {
            border: 2px solid #b89b44;
            box-shadow: 0 0 8px rgba(184, 155, 68, 0.45);
        }
        .him-thumb.stage-hires2 {
            border: 2px solid #a84b43;
            box-shadow: 0 0 8px rgba(168, 75, 67, 0.45);
        }
        .him-thumb.stage-detailer,
        .him-thumb.stage-transp,
        .him-thumb.upscaled {
            border: 2px solid #9b4dca;
            box-shadow: 0 0 8px rgba(155, 77, 202, 0.45);
        }
        .him-thumb.selected {
            outline: 2px solid #38bdf8;
            outline-offset: 1px;
        }
        .him-thumb.stage-hires1.selected {
            outline: 2px solid #fde047;
            outline-offset: 1px;
        }
        .him-thumb.stage-hires2.selected {
            outline: 2px solid #fca5a5;
            outline-offset: 1px;
        }
        .him-thumb.stage-detailer.selected,
        .him-thumb.stage-transp.selected,
        .him-thumb.upscaled.selected {
            outline: 2px solid #f0abfc;
            outline-offset: 1px;
        }
        .him-thumb img {
            width: 100%;
            height: 100%;
            object-fit: cover;
            display: block;
        }
        .him-thumb-tag {
            position: absolute;
            left: 3px;
            bottom: 3px;
            background: rgba(0, 0, 0, 0.78);
            color: #e2e8f0;
            font-size: 8px;
            font-weight: 700;
            padding: 1px 4px;
            border-radius: 3px;
            pointer-events: none;
        }
        .him-thumb.stage-hires1 .him-thumb-tag {
            background: rgba(112, 92, 34, 0.92);
            color: #fef3c7;
        }
        .him-thumb.stage-hires2 .him-thumb-tag {
            background: rgba(112, 43, 38, 0.92);
            color: #fee2e2;
        }
        .him-thumb.stage-detailer .him-thumb-tag,
        .him-thumb.stage-transp .him-thumb-tag,
        .him-thumb.upscaled .him-thumb-tag {
            background: rgba(88, 28, 135, 0.92);
            color: #f3e8ff;
        }
        .him-thumb-actions {
            position: absolute;
            top: 2px;
            right: 2px;
            display: flex;
            gap: 2px;
            opacity: 0;
            transition: opacity 0.12s;
        }
        .him-thumb:hover .him-thumb-actions {
            opacity: 1;
        }
        .him-thumb-mini-btn {
            width: 18px;
            height: 18px;
            border-radius: 4px;
            border: 1px solid rgba(255,255,255,0.25);
            background: rgba(10, 11, 14, 0.88);
            color: #fff;
            font-size: 9px;
            padding: 0;
            display: flex;
            align-items: center;
            justify-content: center;
            cursor: pointer;
        }
        .him-thumb-mini-btn:hover {
            background: #007acc;
        }
        .him-thumb-mini-btn.del:hover {
            background: #dc2626;
        }
        .him-check-grid {
            display: flex;
            flex-wrap: wrap;
            gap: 10px;
            align-items: center;
        }
        .him-check {
            display: inline-flex;
            align-items: center;
            gap: 6px;
            font-size: 13.2px;
            font-weight: 600;
            color: #dbe3ec;
            cursor: pointer;
            user-select: none;
        }
        .him-check input[type="checkbox"],
        .him-check input[type="radio"] {
            margin: 0;
            accent-color: #1987d0;
            cursor: pointer;
            transform: scale(1.2);
            transform-origin: center;
        }
        .him-thumbs-bar {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 8px;
            padding: 2px 2px 0 2px;
            flex-shrink: 0;
            flex-wrap: wrap;
        }
    `;
    document.head.appendChild(style);
}

function getStageKey(item) {
    if (!item) return "base";
    if (item.stage_key && ["base", "hires1", "hires2", "detailer", "transp"].includes(item.stage_key)) {
        return item.stage_key;
    }
    const lbl = String(item.stage_label || "");
    if (lbl.includes("透過処理")) return "transp";
    if (lbl.includes("Hires.Fix 1")) return "hires1";
    if (lbl.includes("Hires.Fix 2")) return "hires2";
    if (lbl.includes("Detailer") || item.is_upscaled) return "detailer";
    return "base";
}

function getStageShortTag(item, stageKey) {
    if (stageKey === "transp") return "透過処理";
    if (stageKey === "hires1") return "Hires1";
    if (stageKey === "hires2") return "Hires2";
    if (stageKey === "detailer") {
        const lbl = String(item.stage_label || "");
        if (lbl.includes("Face")) return "Face";
        if (lbl.includes("Eyes")) return "Eyes";
        if (lbl.includes("Hand")) return "Hand";
        return "Detail";
    }
    return `#${String(item.seed).slice(-4)}`;
}

async function downloadItemWithWindowsDialog(item) {
    if (!item) return;
    const url = `/hkmc/image_manager/download?id=${encodeURIComponent(item.id)}`;
    const response = await api.fetchApi(url, { cache: "no-store" });
    if (!response.ok) {
        throw new Error(`ダウンロードに失敗しました (HTTP ${response.status})`);
    }
    const blob = await response.blob();
    const ext = item.format || "png";
    const suggestedName = item.filename || `image.${ext}`;

    if (typeof window.showSaveFilePicker === "function") {
        const mimeMap = {
            png: { "image/png": [".png"] },
            webp: { "image/webp": [".webp"] },
            jpg: { "image/jpeg": [".jpg", ".jpeg"] },
        };
        try {
            const handle = await window.showSaveFilePicker({
                suggestedName,
                types: [
                    {
                        description: `${ext.toUpperCase()} Image`,
                        accept: mimeMap[ext] || { "image/png": [".png"] },
                    },
                ],
            });
            const writable = await handle.createWritable();
            await writable.write(blob);
            await writable.close();
            return;
        } catch (err) {
            if (err && err.name === "AbortError") return;
        }
    }

    const blobUrl = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = blobUrl;
    a.download = suggestedName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(blobUrl), 5000);
}

function getAllGraphNodes(graph = app.graph) {
    const result = [];
    const visit = (g) => {
        if (!g || !g._nodes) return;
        for (const n of g._nodes) {
            result.push({ node: n, graph: g });
            if (n.subgraph) visit(n.subgraph);
        }
    };
    visit(graph);
    return result;
}

function syncWorkflowUpscaleBypassState(manager, isUpscaleRun, opts) {
    const topNodes = Array.isArray(app.graph?._nodes) ? app.graph._nodes : [];

    const enableH1 = isUpscaleRun && !!opts.hires1;
    const enableH2 = isUpscaleRun && !!opts.hires2;
    const enableFace = isUpscaleRun && !!opts.face;
    const enableEyes = isUpscaleRun && !!opts.eyes;
    const enableHand = isUpscaleRun && !!opts.hand;
    const enableTransp = isUpscaleRun && !!opts.transp;

    let mask = 0;
    if (enableH1) mask |= 1;
    if (enableH2) mask |= 2;
    if (enableFace) mask |= 4;
    if (enableEyes) mask |= 8;
    if (enableHand) mask |= 16;
    if (enableTransp) mask |= 32;

    const masterBombV2 = topNodes.find(
        n => n && (n.type === "HKMCMasterBombSwitchV2" || n.comfyClass === "HKMCMasterBombSwitchV2")
    );
    if (masterBombV2) {
        const wEnabled = masterBombV2.widgets?.find(w => w.name === "enabled");
        const wVal = masterBombV2.widgets?.find(w => w.name === "value");
        if (wEnabled) wEnabled.value = mask > 0;
        if (wVal) wVal.value = mask;

        if (typeof window._hkmcTriggerBombExecutionV2 === "function") {
            window._hkmcTriggerBombExecutionV2();
        }
    }

    const masterBombV1 = topNodes.find(
        n => n && (n.type === "HKMCMasterBombSwitch" || n.comfyClass === "HKMCMasterBombSwitch")
    );
    if (masterBombV1) {
        const wEnabled = masterBombV1.widgets?.find(w => w.name === "enabled");
        const wVal = masterBombV1.widgets?.find(w => w.name === "value");
        if (wEnabled) wEnabled.value = mask > 0;
        if (wVal) wVal.value = mask;

        if (typeof window._hkmcTriggerBombExecution === "function") {
            window._hkmcTriggerBombExecution();
        }
    }

    app.graph?.setDirtyCanvas?.(true, true);
}

if (!window._hkmc_image_manager_hooked) {
    window._hkmc_image_manager_hooked = true;
    const origGraphToPrompt = app.graphToPrompt;
    app.graphToPrompt = async function () {
        const gNodes = getAllGraphNodes(app.graph).map(x => x.node);
        const manager = gNodes.find(n => n.type === "HKMCImageManager" && n.mode === 0);
        let opts = { hires1: true, hires2: false, face: true, eyes: false, hand: false, transp: false, allow_duplicate: false };
        let isUpscale = false;

        if (manager) {
            const seedW = manager.widgets?.find(w => w.name === "seed");
            const upscaleModeW = manager.widgets?.find(w => w.name === "upscale_mode");
            const selIdW = manager.widgets?.find(w => w.name === "selected_item_id");
            const optsW = manager.widgets?.find(w => w.name === "upscale_options_json");

            try {
                if (optsW?.value) opts = { ...opts, ...JSON.parse(String(optsW.value)) };
            } catch (_) {}

            isUpscale = upscaleModeW?.value === true;

            syncWorkflowUpscaleBypassState(manager, isUpscale, opts);

            let rawSeed = Number(seedW?.value ?? -1);
            if (!Number.isFinite(rawSeed) || rawSeed < 0) {
                rawSeed = Math.floor(Math.random() * 1125899906842624) + 1;
            }
            const targetItemId = isUpscale ? String(selIdW?.value || "") : "";

            for (const n of gNodes) {
                if (n.type === "OmniLatentRelay") {
                    const rSeed = n.widgets?.find(w => w.name === "seed");
                    const rItem = n.widgets?.find(w => w.name === "upscale_item_id");
                    if (rSeed) rSeed.value = rawSeed;
                    if (rItem) rItem.value = targetItemId;
                }
            }

            manager._hkmcLastQueuedSeed = rawSeed;
        }

        const res = await origGraphToPrompt.apply(this, arguments);

        if (manager && res?.output) {
            const rawSeed = manager._hkmcLastQueuedSeed;
            const targetItemId = isUpscale ? String(manager.widgets?.find(w => w.name === "selected_item_id")?.value || "") : "";

            const enableH1 = isUpscale && !!opts.hires1;
            const enableH2 = isUpscale && !!opts.hires2;
            const enableFace = isUpscale && !!opts.face;
            const enableEyes = isUpscale && !!opts.eyes;
            const enableHand = isUpscale && !!opts.hand;
            const enableTransp = isUpscale && !!opts.transp;

            for (const [, promptNode] of Object.entries(res.output)) {
                if (promptNode.class_type === "HKMCImageManager") {
                    promptNode.inputs["seed"] = rawSeed;
                    if (!enableH1) delete promptNode.inputs["hires1_image"];
                    if (!enableH2) delete promptNode.inputs["hires2_image"];
                    if (!enableFace) delete promptNode.inputs["face_image"];
                    if (!enableEyes) delete promptNode.inputs["eyes_image"];
                    if (!enableHand) delete promptNode.inputs["hand_image"];
                    if (!enableTransp) delete promptNode.inputs["transp_image"];
                } else if (promptNode.class_type === "OmniLatentRelay") {
                    promptNode.inputs["seed"] = rawSeed;
                    promptNode.inputs["upscale_item_id"] = targetItemId;
                } else if (
                    promptNode.class_type === "RandomNoise" ||
                    promptNode.class_type === "SharkSampler_Beta" ||
                    promptNode.class_type === "KSampler" ||
                    promptNode.class_type === "KSamplerAdvanced" ||
                    promptNode.class_type === "Seed (rgthree)"
                ) {
                    if (promptNode.inputs && "noise_seed" in promptNode.inputs && typeof promptNode.inputs["noise_seed"] !== "object") {
                        promptNode.inputs["noise_seed"] = rawSeed;
                    }
                    if (promptNode.inputs && "seed" in promptNode.inputs && typeof promptNode.inputs["seed"] !== "object") {
                        promptNode.inputs["seed"] = rawSeed;
                    }
                }
            }
        }
        return res;
    };
}

app.registerExtension({
    name: "HKMC.ImageManagerUI",
    async beforeRegisterNodeDef(nodeType, nodeData) {
        if (nodeData.name !== "HKMCImageManager") return;

        const prevCreated = nodeType.prototype.onNodeCreated;
        nodeType.prototype.onNodeCreated = function () {
            prevCreated?.apply(this, arguments);
            installImageManagerStyles();
            const node = this;
            const allowedInputs = new Set([
                "base_image", "base_latent", "hires1_image", "hires2_image",
                "face_image", "eyes_image", "hand_image", "transp_image", "prompt", "extra_pnginfo", "unique_id"
            ]);
            if (Array.isArray(node.inputs)) {
                const seen = new Set();
                node.inputs = node.inputs.filter((inp) => {
                    if (!inp || !inp.name || !allowedInputs.has(inp.name) || seen.has(inp.name)) {
                        return false;
                    }
                    seen.add(inp.name);
                    return true;
                });
                if (!seen.has("transp_image")) {
                    node.addInput("transp_image", "IMAGE", { shape: 7, label: "transp IMAGE" });
                } else {
                    const tInp = node.inputs.find(i => i.name === "transp_image");
                    if (tInp) {
                        tInp.label = "transp IMAGE";
                        tInp.shape = 7;
                    }
                }
            }
            const get = (name) => node.widgets?.find(w => w.name === name);

            for (const name of HIDDEN_WIDGETS) {
                const w = get(name);
                if (!w) continue;
                w.type = "hidden";
                w.computeSize = () => [0, -4];
                w.draw = () => {};
                if (w.inputEl) w.inputEl.style.display = "none";
            }

            let items = [];
            let selectedId = String(get("selected_item_id")?.value || "");

            let upscaleOpts = {
                hires1: true,
                hires2: false,
                face: true,
                eyes: false,
                hand: false,
                transp: false,
                allow_duplicate: false,
            };
            try {
                const parsed = JSON.parse(String(get("upscale_options_json")?.value || "{}"));
                if (parsed && typeof parsed === "object") {
                    upscaleOpts = { ...upscaleOpts, ...parsed };
                }
            } catch (_) {}

            const saveUpscaleOpts = () => {
                const w = get("upscale_options_json");
                if (w) {
                    w.value = JSON.stringify(upscaleOpts);
                    w.callback?.(w.value);
                }
            };

            const setWidget = (name, val, dirtyCanvas = false) => {
                const w = get(name);
                if (!w) return;
                w.value = val;
                if (w.inputEl) w.inputEl.value = val;
                w.callback?.(val);
                if (dirtyCanvas) {
                    node.setDirtyCanvas?.(true, true);
                }
            };

            const root = document.createElement("div");
            root.className = "him-root";

            const importImageFiles = async (fileList) => {
                const files = Array.from(fileList || []).filter(f => /\.(png|webp|jpg|jpeg)$/i.test(f.name) || f.type.startsWith("image/"));
                if (!files.length) return;
                const fd = new FormData();
                for (const f of files) fd.append("files", f, f.name);
                try {
                    const res = await api.fetchApi("/hkmc/image_manager/import", {
                        method: "POST",
                        body: fd,
                    });
                    if (!res.ok) {
                        if (res.status === 404) {
                            alert("画像読み込みAPIが見つかりません。ComfyUIを再起動して最新コードを反映してください。");
                        }
                        return;
                    }
                    const data = await res.json();
                    if (data.success && Array.isArray(data.items)) {
                        items = data.items;
                        if (data.selected_id) {
                            selectedId = data.selected_id;
                            setWidget("selected_item_id", selectedId);
                            const imported = items.find(x => x.id === selectedId);
                            if (imported && Number.isFinite(imported.seed)) {
                                seedInput.value = String(imported.seed);
                                setWidget("seed", imported.seed);
                            }
                        }
                        renderGallery();
                    }
                } catch (err) {
                    alert(`画像読み込みエラー: ${err.message}`);
                }
            };

            const isEventInsideManager = (e) => {
                if (!root.isConnected) return false;
                if (root.contains(e.target)) return true;
                const rect = root.getBoundingClientRect();
                if (rect.width <= 0 || rect.height <= 0) return false;
                return (
                    e.clientX >= rect.left &&
                    e.clientX <= rect.right &&
                    e.clientY >= rect.top &&
                    e.clientY <= rect.bottom
                );
            };

            const onWindowDragOver = (e) => {
                if (!root.isConnected) return;
                if (isEventInsideManager(e)) {
                    e.preventDefault();
                    e.stopPropagation();
                    e.stopImmediatePropagation();
                    root.classList.add("dragover");
                } else {
                    root.classList.remove("dragover");
                }
            };

            const onWindowDrop = async (e) => {
                if (!root.isConnected) return;
                if (isEventInsideManager(e)) {
                    e.preventDefault();
                    e.stopPropagation();
                    e.stopImmediatePropagation();
                    root.classList.remove("dragover");
                    if (e.dataTransfer?.files?.length) {
                        await importImageFiles(e.dataTransfer.files);
                    }
                }
            };

            window.addEventListener("dragover", onWindowDragOver, true);
            window.addEventListener("drop", onWindowDrop, true);

            const origRemoved = node.onRemoved;
            node.onRemoved = function () {
                window.removeEventListener("dragover", onWindowDragOver, true);
                window.removeEventListener("drop", onWindowDrop, true);
                origRemoved?.apply(this, arguments);
            };

            const seedCard = document.createElement("div");
            seedCard.className = "him-card";
            const seedTitle = document.createElement("div");
            seedTitle.className = "him-title";
            seedTitle.innerHTML = `<span>🎲 Seed管理</span><span style="font-size:9px;color:#8795a8;font-weight:500;">サムネイルをダブルクリックでSeed固定</span>`;

            const seedRow = document.createElement("div");
            seedRow.className = "him-row";
            const seedInput = document.createElement("input");
            seedInput.type = "number";
            seedInput.className = "him-input";
            seedInput.style.cssText = "flex:1;min-width:110px;font-family:Consolas,monospace;";
            seedInput.value = String(get("seed")?.value ?? -1);
            seedInput.oninput = () => {
                const v = parseInt(seedInput.value, 10);
                setWidget("seed", Number.isFinite(v) ? v : -1);
            };

            const btnRand = document.createElement("button");
            btnRand.type = "button";
            btnRand.className = "him-btn";
            btnRand.textContent = "🎲 ランダム (-1)";
            btnRand.onclick = () => {
                seedInput.value = "-1";
                setWidget("seed", -1);
            };

            const btnUseSelSeed = document.createElement("button");
            btnUseSelSeed.type = "button";
            btnUseSelSeed.className = "him-btn";
            btnUseSelSeed.textContent = "♻️Seed固定";
            btnUseSelSeed.onclick = () => {
                const cur = items.find(x => x.id === selectedId);
                if (cur && Number.isFinite(cur.seed)) {
                    seedInput.value = String(cur.seed);
                    setWidget("seed", cur.seed);
                }
            };

            seedRow.append(seedInput, btnRand, btnUseSelSeed);
            seedCard.append(seedTitle, seedRow);

            const saveCard = document.createElement("div");
            saveCard.className = "him-card";
            const saveRow1 = document.createElement("div");
            saveRow1.className = "him-row";

            const autoSavePill = document.createElement("div");
            autoSavePill.className = "him-toggle-pill";
            const syncAutoSaveUI = () => {
                const isOn = get("auto_save")?.value === true;
                autoSavePill.classList.toggle("on", isOn);
                autoSavePill.textContent = isOn ? "💾 自動保存: ON (保存モード)" : "👁 自動保存: OFF (プレビュー)";
            };
            autoSavePill.onclick = () => {
                const next = !(get("auto_save")?.value === true);
                setWidget("auto_save", next);
                syncAutoSaveUI();
            };
            syncAutoSaveUI();

            const fmtLabel = document.createElement("span");
            fmtLabel.className = "him-label";
            fmtLabel.textContent = "拡張子:";
            const fmtSelect = document.createElement("select");
            fmtSelect.className = "him-select";
            for (const ext of ["png", "webp", "jpg"]) {
                const opt = document.createElement("option");
                opt.value = ext;
                opt.textContent = ext.toUpperCase();
                fmtSelect.appendChild(opt);
            }
            fmtSelect.value = String(get("file_format")?.value || "png");

            const metaPill = document.createElement("div");
            metaPill.className = "him-meta-pill";
            metaPill.title = "PNG保存時にプロンプト・ワークフローのメタ情報を埋め込むか選択します";
            const syncMetaUI = () => {
                const isPng = fmtSelect.value === "png";
                const isMetaOn = get("save_metadata")?.value !== false;
                metaPill.classList.toggle("disabled", !isPng);
                metaPill.classList.toggle("on", isPng && isMetaOn);
                metaPill.textContent = isMetaOn ? "🏷 メタ情報: 保存" : "🏷 メタ情報: なし";
            };
            metaPill.onclick = () => {
                if (fmtSelect.value !== "png") return;
                const next = !(get("save_metadata")?.value !== false);
                setWidget("save_metadata", next);
                syncMetaUI();
            };

            fmtSelect.onchange = () => {
                setWidget("file_format", fmtSelect.value);
                syncMetaUI();
            };
            syncMetaUI();

            const prefixLabel = document.createElement("span");
            prefixLabel.className = "him-label";
            prefixLabel.textContent = "接頭辞:";
            const prefixInput = document.createElement("input");
            prefixInput.type = "text";
            prefixInput.className = "him-input";
            prefixInput.style.cssText = "width:85px;";
            prefixInput.value = String(get("filename_prefix")?.value || "ComfyUI");
            prefixInput.oninput = () => setWidget("filename_prefix", prefixInput.value);

            const rightControlsGroup = document.createElement("div");
            rightControlsGroup.style.cssText = "display:inline-flex;align-items:center;gap:6px;margin-left:auto;";

            const filePickerInput = document.createElement("input");
            filePickerInput.type = "file";
            filePickerInput.accept = ".png,.webp,.jpg,.jpeg,image/png,image/webp,image/jpeg";
            filePickerInput.multiple = true;
            filePickerInput.style.display = "none";
            filePickerInput.onchange = async () => {
                if (filePickerInput.files?.length) {
                    await importImageFiles(filePickerInput.files);
                    filePickerInput.value = "";
                }
            };

            const btnLoadImg = document.createElement("button");
            btnLoadImg.type = "button";
            btnLoadImg.className = "him-btn";
            btnLoadImg.textContent = "📂 画像読込";
            btnLoadImg.title = "メタ情報付き画像を読み込んでサムネイル一覧へ追加します";
            btnLoadImg.onclick = () => {
                filePickerInput.value = "";
                filePickerInput.click();
            };

            const maxLabel = document.createElement("span");
            maxLabel.className = "him-label";
            maxLabel.textContent = "サムネイル表示上限:";

            const maxSelect = document.createElement("select");
            maxSelect.className = "him-select";
            for (const num of MAX_ITEM_OPTIONS) {
                const opt = document.createElement("option");
                opt.value = String(num);
                opt.textContent = String(num);
                maxSelect.appendChild(opt);
            }
            const syncMaxSelect = (val) => {
                const n = Number(val);
                const resolved = MAX_ITEM_OPTIONS.includes(n) ? n : 30;
                maxSelect.value = String(resolved);
                if (n !== resolved) setWidget("max_items", resolved);
            };
            syncMaxSelect(get("max_items")?.value ?? 30);
            maxSelect.onchange = () => {
                const v = parseInt(maxSelect.value, 10) || 30;
                setWidget("max_items", v);
            };

            const thumbsBar = document.createElement("div");
            thumbsBar.className = "him-thumbs-bar";

            const dupToggleBtn = document.createElement("button");
            dupToggleBtn.type = "button";
            dupToggleBtn.className = "him-btn";
            const syncDupToggleUI = () => {
                const isOn = !!upscaleOpts.allow_duplicate;
                dupToggleBtn.classList.toggle("primary", isOn);
                dupToggleBtn.textContent = isOn ? "重複表示: ON" : "重複表示: OFF";
                dupToggleBtn.title = isOn
                    ? "ON: 前回生成した同じ画像もサムネイルに表示します"
                    : "OFF: 前回生成した同じ画像はサムネイルに表示しません";
            };
            dupToggleBtn.onclick = () => {
                upscaleOpts.allow_duplicate = !upscaleOpts.allow_duplicate;
                saveUpscaleOpts();
                syncDupToggleUI();
                renderGallery();
            };
            syncDupToggleUI();

            const maxGroup = document.createElement("div");
            maxGroup.style.cssText = "display:inline-flex;align-items:center;gap:6px;margin-left:auto;";
            maxGroup.append(maxLabel, maxSelect);
            thumbsBar.append(dupToggleBtn, maxGroup);

            const clearBtn = document.createElement("button");
            clearBtn.type = "button";
            clearBtn.className = "him-btn danger";
            clearBtn.textContent = "🗑 全消去";
            clearBtn.onclick = async () => {
                if (!confirm("キャッシュとサムネイル一覧をすべて消去しますか？")) return;
                const res = await api.fetchApi("/hkmc/image_manager/clear", { method: "POST" });
                const data = await res.json();
                if (data.success) {
                    items = [];
                    selectedId = "";
                    setWidget("selected_item_id", "");
                    renderGallery();
                }
            };

            rightControlsGroup.append(btnLoadImg, filePickerInput, clearBtn);
            saveRow1.append(autoSavePill, fmtLabel, fmtSelect, metaPill, prefixLabel, prefixInput, rightControlsGroup);
            saveCard.append(saveRow1);

            const previewBox = document.createElement("div");
            previewBox.className = "him-preview-box";
            const previewImgWrap = document.createElement("div");
            previewImgWrap.className = "him-preview-img-wrap";
            const previewImg = document.createElement("img");
            previewImg.style.display = "none";
            const previewEmpty = document.createElement("div");
            previewEmpty.style.cssText = "color:#64748b;font-size:11px;text-align:center;padding:8px;";
            previewEmpty.textContent = "生成を実行、またはメタ情報付き画像をドロップ／［📂 画像読込］で表示されます";
            previewImgWrap.append(previewImg, previewEmpty);

            const openLightbox = (startItem) => {
                if (!startItem || !items.length) return;
                let currentIdx = Math.max(0, items.findIndex(x => x.id === startItem.id));

                const overlay = document.createElement("div");
                overlay.className = "him-lightbox";

                const prevBtn = document.createElement("button");
                prevBtn.type = "button";
                prevBtn.className = "him-lightbox-nav prev";
                prevBtn.textContent = "＜";
                prevBtn.title = "前の画像 (←)";

                const nextBtn = document.createElement("button");
                nextBtn.type = "button";
                nextBtn.className = "him-lightbox-nav next";
                nextBtn.textContent = "＞";
                nextBtn.title = "次の画像 (→)";

                const stage = document.createElement("div");
                stage.className = "him-lightbox-stage";
                const bigImg = document.createElement("img");
                stage.append(prevBtn, bigImg, nextBtn);

                const bar = document.createElement("div");
                bar.className = "him-lightbox-bar";
                const info = document.createElement("span");

                const saveBtn = document.createElement("button");
                saveBtn.type = "button";
                saveBtn.className = "him-btn primary";
                saveBtn.textContent = "💾 保存";
                saveBtn.title = "この画像を保存 (Windowsダイアログ)";

                const closeBtn = document.createElement("button");
                closeBtn.type = "button";
                closeBtn.className = "him-btn";
                closeBtn.textContent = "✕ 閉じる";

                const updateLightboxView = () => {
                    if (!items.length) {
                        cleanup();
                        return;
                    }
                    if (currentIdx < 0) currentIdx = items.length - 1;
                    if (currentIdx >= items.length) currentIdx = 0;
                    const item = items[currentIdx];
                    bigImg.src = itemImageUrl(item);
                    info.textContent = `${item.is_upscaled ? item.stage_label : "Base"} | Seed: ${item.seed} | ${item.width}×${item.height} (${(item.format || "png").toUpperCase()}) [${currentIdx + 1}/${items.length}]`;

                    const hasMultiple = items.length > 1;
                    prevBtn.style.display = hasMultiple ? "flex" : "none";
                    nextBtn.style.display = hasMultiple ? "flex" : "none";

                    if (selectedId !== item.id) {
                        selectedId = item.id;
                        setWidget("selected_item_id", selectedId);
                        renderGallery();
                    }
                };

                const stepImage = (delta) => {
                    if (items.length <= 1) return;
                    currentIdx = (currentIdx + delta + items.length) % items.length;
                    updateLightboxView();
                };

                const cleanup = () => {
                    window.removeEventListener("keydown", onKeyCapture, true);
                    overlay.remove();
                };

                const onKeyCapture = (e) => {
                    if (e.key === "Escape") {
                        e.preventDefault();
                        e.stopPropagation();
                        e.stopImmediatePropagation();
                        cleanup();
                    } else if (e.key === "ArrowLeft") {
                        e.preventDefault();
                        e.stopPropagation();
                        e.stopImmediatePropagation();
                        stepImage(-1);
                    } else if (e.key === "ArrowRight") {
                        e.preventDefault();
                        e.stopPropagation();
                        e.stopImmediatePropagation();
                        stepImage(1);
                    }
                };

                prevBtn.addEventListener("mousedown", (e) => {
                    e.preventDefault();
                    e.stopPropagation();
                });
                prevBtn.onclick = (e) => {
                    e.stopPropagation();
                    stepImage(-1);
                };

                nextBtn.addEventListener("mousedown", (e) => {
                    e.preventDefault();
                    e.stopPropagation();
                });
                nextBtn.onclick = (e) => {
                    e.stopPropagation();
                    stepImage(1);
                };

                saveBtn.addEventListener("mousedown", (e) => {
                    e.stopPropagation();
                });
                saveBtn.onclick = async (e) => {
                    e.stopPropagation();
                    const cur = items[currentIdx];
                    if (!cur) return;
                    try {
                        await downloadItemWithWindowsDialog(cur);
                    } catch (err) {
                        alert(err.message);
                    }
                };

                closeBtn.addEventListener("mousedown", (e) => {
                    e.stopPropagation();
                });
                closeBtn.onclick = (e) => {
                    e.stopPropagation();
                    cleanup();
                };

                bar.addEventListener("mousedown", (e) => {
                    e.stopPropagation();
                });

                overlay.addEventListener("mousedown", (e) => {
                    if (e.button === 0 && (e.target === overlay || e.target === stage)) {
                        e.preventDefault();
                        e.stopPropagation();
                        cleanup();
                    } else if (e.button === 2) {
                        e.stopPropagation();
                    }
                });
                overlay.addEventListener("contextmenu", (e) => {
                    e.stopPropagation();
                });

                window.addEventListener("keydown", onKeyCapture, true);

                bar.append(info, saveBtn, closeBtn);
                overlay.append(stage, bar);
                document.body.appendChild(overlay);
                updateLightboxView();
            };

            previewImgWrap.title = "クリックで拡大表示";
            previewImgWrap.onclick = () => {
                const cur = items.find(x => x.id === selectedId);
                if (cur) openLightbox(cur);
            };

            const previewMeta = document.createElement("div");
            previewMeta.className = "him-preview-meta";
            const metaLeft = document.createElement("div");
            metaLeft.style.cssText = "display:flex;align-items:center;gap:5px;flex-wrap:wrap;";
            const zoomHint = document.createElement("span");
            zoomHint.style.cssText = "font-size:9px;color:#7c8b9e;";
            zoomHint.textContent = "🔍 クリックで拡大";
            previewMeta.append(metaLeft, zoomHint);
            previewBox.append(previewImgWrap, previewMeta);

            const thumbsGrid = document.createElement("div");
            thumbsGrid.className = "him-thumbs";

            const upCard = document.createElement("div");
            upCard.className = "him-card";
            const upTitle = document.createElement("div");
            upTitle.className = "him-title upscale-title";
            upTitle.textContent = "アップスケール＆その他の工程選択";

            const checkGrid = document.createElement("div");
            checkGrid.className = "him-check-grid";

            const makeCheck = (key, labelText) => {
                const lbl = document.createElement("label");
                lbl.className = "him-check";
                const cb = document.createElement("input");
                cb.type = "checkbox";
                cb.checked = !!upscaleOpts[key];
                cb.onchange = () => {
                    upscaleOpts[key] = cb.checked;
                    saveUpscaleOpts();
                };
                lbl.append(cb, document.createTextNode(labelText));
                return { lbl, cb };
            };

            const chkH1 = makeCheck("hires1", "Hires.Fix 1");
            const chkH2 = makeCheck("hires2", "Hires.Fix 2");
            const chkFace = makeCheck("face", "FaceDetailer");
            const chkEyes = makeCheck("eyes", "EyesDetailer");
            const chkHand = makeCheck("hand", "HandDetailer");
            const chkTransp = makeCheck("transp", "透過処理");

            checkGrid.append(chkH1.lbl, chkH2.lbl, chkFace.lbl, chkEyes.lbl, chkHand.lbl, chkTransp.lbl);

            const runUpscaleBtn = document.createElement("button");
            runUpscaleBtn.type = "button";
            runUpscaleBtn.className = "him-btn upscale";
            runUpscaleBtn.textContent = "選択中の画像でアップスケール等を実行";

            const restoreAfterUpscale = () => {
                setWidget("upscale_mode", false, true);
            };

            runUpscaleBtn.onclick = async () => {
                const cur = items.find(x => x.id === selectedId);
                if (!cur) {
                    alert("先にサムネイルから実行したい画像を選択してください。");
                    return;
                }
                if (!upscaleOpts.hires1 && !upscaleOpts.hires2 && !upscaleOpts.face && !upscaleOpts.eyes && !upscaleOpts.hand && !upscaleOpts.transp) {
                    alert("実行するアップスケール／Detailer／その他工程に1つ以上チェックを入れてください。");
                    return;
                }

                seedInput.value = String(cur.seed);
                setWidget("seed", cur.seed);
                setWidget("selected_item_id", cur.id);
                setWidget("upscale_mode", true, true);
                syncWorkflowUpscaleBypassState(node, true, upscaleOpts);

                try {
                    await app.queuePrompt(0, 1);
                } catch (err) {
                    alert(`キュー登録エラー: ${err.message}`);
                    restoreAfterUpscale();
                }
            };

            upCard.append(upTitle, checkGrid, runUpscaleBtn);

            const itemImageUrl = (item) => {
                const params = new URLSearchParams({
                    filename: item.filename,
                    subfolder: item.subfolder || "",
                    type: item.folder_type || "temp",
                });
                return `/view?${params.toString()}`;
            };

            const getVisibleItems = () => {
                if (upscaleOpts.allow_duplicate) return items;
                const seenHashes = new Set();
                const filtered = [];
                for (const it of items) {
                    const h = it?.img_hash;
                    if (h) {
                        if (seenHashes.has(h)) continue;
                        seenHashes.add(h);
                    }
                    filtered.push(it);
                }
                return filtered;
            };

            const renderGallery = () => {
                thumbsGrid.replaceChildren();
                const visibleItems = getVisibleItems();

                if (!visibleItems.length) {
                    previewImg.style.display = "none";
                    previewEmpty.style.display = "block";
                    metaLeft.replaceChildren();
                    return;
                }

                if (!selectedId || !visibleItems.some(x => x.id === selectedId)) {
                    selectedId = visibleItems[0].id;
                    setWidget("selected_item_id", selectedId);
                }

                const activeItem = visibleItems.find(x => x.id === selectedId) || visibleItems[0];
                const activeStageKey = getStageKey(activeItem);
                previewImg.src = itemImageUrl(activeItem);
                previewImg.style.display = "block";
                previewEmpty.style.display = "none";

                metaLeft.replaceChildren();
                const stageBadge = document.createElement("span");
                stageBadge.className = `him-badge ${activeStageKey}`;
                stageBadge.textContent = activeItem.is_upscaled ? activeItem.stage_label : "Base";

                const saveBadge = document.createElement("span");
                saveBadge.className = `him-badge ${activeItem.saved ? "saved" : "temp"}`;
                saveBadge.textContent = activeItem.saved ? "保存済" : "プレビュー";

                const infoTxt = document.createElement("span");
                infoTxt.textContent = `Seed: ${activeItem.seed} | ${activeItem.width}×${activeItem.height} (${(activeItem.format || "png").toUpperCase()})`;
                metaLeft.append(stageBadge, saveBadge, infoTxt);

                for (const item of visibleItems) {
                    const sKey = getStageKey(item);
                    const card = document.createElement("div");
                    card.className = `him-thumb stage-${sKey}`;
                    if (item.is_upscaled && sKey === "detailer") card.classList.add("upscaled");
                    if (item.id === selectedId) card.classList.add("selected");
                    card.title = `Seed: ${item.seed}\n工程: ${item.stage_label}\nサイズ: ${item.width}x${item.height}`;

                    const img = document.createElement("img");
                    img.src = itemImageUrl(item);
                    img.loading = "lazy";

                    const tag = document.createElement("div");
                    tag.className = "him-thumb-tag";
                    tag.textContent = getStageShortTag(item, sKey);

                    const actions = document.createElement("div");
                    actions.className = "him-thumb-actions";

                    const dlMini = document.createElement("button");
                    dlMini.type = "button";
                    dlMini.className = "him-thumb-mini-btn";
                    dlMini.textContent = "💾";
                    dlMini.title = "この画像を保存 (Windowsダイアログ)";
                    dlMini.onclick = async (e) => {
                        e.stopPropagation();
                        try {
                            await downloadItemWithWindowsDialog(item);
                        } catch (err) {
                            alert(err.message);
                        }
                    };

                    const delMini = document.createElement("button");
                    delMini.type = "button";
                    delMini.className = "him-thumb-mini-btn del";
                    delMini.textContent = "×";
                    delMini.title = "リストから削除";
                    delMini.onclick = async (e) => {
                        e.stopPropagation();
                        if (!confirm("キャッシュと選択画像を削除しますか？")) return;
                        const res = await api.fetchApi("/hkmc/image_manager/delete", {
                            method: "POST",
                            headers: { "Content-Type": "application/json" },
                            body: JSON.stringify({ id: item.id }),
                        });
                        const data = await res.json();
                        if (data.success) {
                            items = data.items || [];
                            if (selectedId === item.id) {
                                selectedId = items[0]?.id || "";
                                setWidget("selected_item_id", selectedId);
                            }
                            renderGallery();
                        }
                    };

                    actions.append(dlMini, delMini);
                    card.append(img, tag, actions);
                    card.onclick = () => {
                        selectedId = item.id;
                        setWidget("selected_item_id", selectedId);
                        renderGallery();
                    };
                    card.ondblclick = (e) => {
                        e.stopPropagation();
                        selectedId = item.id;
                        setWidget("selected_item_id", selectedId);
                        if (Number.isFinite(item.seed)) {
                            seedInput.value = String(item.seed);
                            setWidget("seed", item.seed);
                        }
                        renderGallery();
                    };
                    thumbsGrid.appendChild(card);
                }
            };

            root.append(seedCard, saveCard, previewBox, thumbsBar, thumbsGrid, upCard);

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

            const MIN_W = 440;
            const MIN_H = 660;
            const domWidget = node.addDOMWidget("hkmc_image_manager_panel", "custom", root, {
                serialize: false,
                hideOnZoom: false,
                getMinHeight: () => 520,
                getHeight: () => "100%",
                afterResize: () => {
                    root.style.width = "100%";
                    root.style.height = "100%";
                },
            });
            domWidget.serialize = false;
            root.style.width = "100%";
            root.style.height = "100%";

            const origResize = node.onResize;
            node.onResize = function (size) {
                if (Array.isArray(size)) {
                    size[0] = Math.max(MIN_W, size[0]);
                    size[1] = Math.max(MIN_H, size[1]);
                }
                origResize?.apply(this, arguments);
                root.style.width = "100%";
                root.style.height = "100%";
            };
            node.setSize?.([Math.max(node.size?.[0] || 0, MIN_W), Math.max(node.size?.[1] || 0, MIN_H)]);

            const onRealtimeUpdate = (event) => {
                const detail = event?.detail;
                if (!detail || !Array.isArray(detail.items)) return;
                items = detail.items;
                if (typeof detail.latest_seed === "number" && Number.isFinite(detail.latest_seed)) {
                    setWidget("last_seed", detail.latest_seed);
                }
                if (items.length > 0) {
                    selectedId = items[0].id;
                    setWidget("selected_item_id", selectedId);
                }
                renderGallery();
            };

            api.addEventListener("hkmc_im_updated", onRealtimeUpdate);

            const prevOnRemovedForWs = node.onRemoved;
            node.onRemoved = function () {
                api.removeEventListener("hkmc_im_updated", onRealtimeUpdate);
                prevOnRemovedForWs?.apply(this, arguments);
            };

            node._hkmcImageManagerExecuted = (uiData) => {
                restoreAfterUpscale();
                if (!uiData) return;
                if (Array.isArray(uiData.latest_seed) && uiData.latest_seed.length > 0) {
                    const ls = Number(uiData.latest_seed[0]);
                    if (Number.isFinite(ls)) {
                        setWidget("last_seed", ls);
                    }
                }
                if (Array.isArray(uiData.manager_items)) {
                    items = uiData.manager_items;
                    if (items.length > 0) {
                        selectedId = items[0].id;
                        setWidget("selected_item_id", selectedId);
                    }
                    renderGallery();
                }
            };

            const origExecuted = node.onExecuted;
            node.onExecuted = function (message) {
                origExecuted?.apply(this, arguments);
                this._hkmcImageManagerExecuted?.(message);
            };

            const origConfigure = node.onConfigure;
            node.onConfigure = function () {
                origConfigure?.apply(this, arguments);
                seedInput.value = String(get("seed")?.value ?? -1);
                fmtSelect.value = String(get("file_format")?.value || "png");
                prefixInput.value = String(get("filename_prefix")?.value || "ComfyUI");
                syncMaxSelect(get("max_items")?.value ?? 30);
                syncAutoSaveUI();
                syncMetaUI();
                try {
                    const parsed = JSON.parse(String(get("upscale_options_json")?.value || "{}"));
                    if (parsed && typeof parsed === "object") upscaleOpts = { ...upscaleOpts, ...parsed };
                } catch (_) {}
                chkH1.cb.checked = !!upscaleOpts.hires1;
                chkH2.cb.checked = !!upscaleOpts.hires2;
                chkFace.cb.checked = !!upscaleOpts.face;
                chkEyes.cb.checked = !!upscaleOpts.eyes;
                chkHand.cb.checked = !!upscaleOpts.hand;
                chkTransp.cb.checked = !!upscaleOpts.transp;
                if (typeof upscaleOpts.allow_duplicate !== "boolean") {
                    upscaleOpts.allow_duplicate = false;
                }
                syncDupToggleUI();

                setWidget("upscale_mode", false, true);
            };

            api.fetchApi("/hkmc/image_manager/items", { cache: "no-store" })
                .then(r => r.json())
                .then(d => {
                    if (d.success && Array.isArray(d.items)) {
                        items = d.items;
                        renderGallery();
                    }
                })
                .catch(() => {});
        };
    },
});