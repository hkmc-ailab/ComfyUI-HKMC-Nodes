import { app } from "../../scripts/app.js";
import { api } from "../../scripts/api.js";

const SHOTS = ["指定なし", "全身", "膝上", "腰上", "上半身", "胸上", "顔"];
const ANGLES = ["指定なし", "正面", "横から", "斜め前", "斜め後ろ", "上から", "下から", "後ろから", "ダッチアングル", "逆さま", "真上", "真下"];
const TOP_TABS = [
    ["llm", "LLMモード"],
    ["normal", "通常モード"],
    ["stacker", "素材生成"],
    ["preset", "プリセット作成"],
    ["llm_settings", "LLM設定"],
    ["manage", "管理"]
];
const CHARACTER_CATEGORIES = [
    ["identity", "基本属性"], ["face", "顔・瞳"], ["hair", "髪"],
    ["body", "身体・耳・尻尾"], ["upper", "上半身衣装"], ["waist", "腰・ベルト"],
    ["lower", "下半身衣装"], ["legs", "脚・靴"], ["hands", "手・手袋"],
    ["accessories", "装飾・装備"], ["expression", "表情"], ["pose", "ポーズ"],
    ["other", "その他"]
];
const CATEGORY_IDS = new Set(CHARACTER_CATEGORIES.map(([id]) => id));
const CATEGORY_LABELS = Object.fromEntries(CHARACTER_CATEGORIES);

const DUO_POSITIONS = [
    "左 (Left)",
    "右 (Right)",
    "上 (Top)",
    "下 (Bottom)",
    "手前・左 (Foreground Left)",
    "手前・右 (Foreground Right)",
    "奥・左 (Background Left)",
    "奥・右 (Background Right)"
];
const DUO_SHOTS = ["指定なし", ...SHOTS];

const STACKER_ANGLES = [
    { id: "front", label: "正面" },
    { id: "front_left", label: "左斜前" },
    { id: "left", label: "左向き" },
    { id: "back_left", label: "左斜後" },
    { id: "back", label: "後ろ" },
    { id: "back_right", label: "右斜後" },
    { id: "right", label: "右向き" },
    { id: "front_right", label: "右斜前" },
    { id: "top", label: "上から" },
    { id: "bottom", label: "下から" },
    { id: "front_low", label: "前斜下" },
    { id: "back_low", label: "後斜下" },
    { id: "front_high", label: "前斜上" },
    { id: "back_high", label: "後斜上" }
];
const STACKER_EXPRESSIONS = [
    { id: "neutral", label: "無表情" },
    { id: "smile", label: "微笑み" },
    { id: "laugh", label: "笑い" },
    { id: "cry", label: "泣く" },
    { id: "angry", label: "怒る" },
    { id: "blush", label: "赤面" },
    { id: "surprised", label: "驚く" }
];

const HIDDEN_WIDGETS = [
    "director_work_mode", "enable_director", "character_preset", "character_tag_selection",
    "part_head", "part_upper", "part_waist", "part_lower", "part_legs", "full_back_view",
    "shot_choice", "angle_choice", "quality_prompt", "free_tags_en", "scene_prompt", "background_only",
    "llm_provider", "llm_api_key", "llm_model", "vl_llm_model", "vl_auto_switch", "creative_mode", "convert_all_to_natural",
    "enable_negative", "negative_preset", "negative_prompt", "lock_final_prompt",
    "final_positive_prompt", "scene_translation_source", "scene_translation_text",
    "manual_prompt_override", "person_mode", "duo_count_tag", "character_preset_a",
    "character_preset_b", "pos_a", "pos_b", "shot_choice_a", "shot_choice_b",
    "action_a", "action_b", "common_tags", "override_target",
    "duo_translation_source", "duo_translation_json",
    "injector_selected_ids_json", "injector_composed_prompt",
    "lora_lycoris_json",
    "stacker_current_index", "stacker_selection_json"
];

function stripWeights(text) {
    let s = String(text ?? "").trim();
    s = s.replace(/\(([^()]+?):\s*[0-9.]+\)/g, "$1");
    s = s.replace(/[()[\]]/g, "");
    s = s.replace(/\s+/g, " ").replace(/^[,\s]+|[,\s]+$/g, "");
    return s;
}

function formatStrength2(val) {
    const n = parseFloat(val);
    return Number.isFinite(n) ? n.toFixed(2) : "1.00";
}

const LORA_LYCORIS_TAB_COLORS = {
    unselected: {
        bg: "#4a2c6d",
        border: "#8b5cf6",
        text: "#f3e8ff",
    },
    selected: {
        bg: "#7e3af2",
        border: "#c4b5fd",
        text: "#ffffff",
    },
};

function applyLoraLycorisTabStyle(btn, isSelected) {
    const palette = isSelected ? LORA_LYCORIS_TAB_COLORS.selected : LORA_LYCORIS_TAB_COLORS.unselected;
    btn.style.background = palette.bg;
    btn.style.borderColor = palette.border;
    btn.style.color = palette.text;
}


function isSectionHeading(tag) {
    return /^#\s*---.*---$/.test(String(tag || "").trim());
}

function splitPromptToTags(prompt) {
    const normalized = String(prompt || "").replace(
        /(^|\n)(#\s*---[^\r\n]*?---)(?=\r?\n|$)/g,
        "$1$2,\n"
    );
    return normalized
        .split(/,(?![^()]*\))/)
        .map(tag => tag.trim())
        .filter(tag => tag);
}

function parseWeightedTag(tag) {
    const match = String(tag).match(/^\((.*):([0-9.]+)\)$/);
    if (match) {
        return {
            base: match[1],
            weight: parseFloat(match[2])
        };
    }
    return {
        base: String(tag).replace(/^\((.*)\)$/, "$1"),
        weight: 1.0
    };
}

function buildWeightedTag(base, weight) {
    weight = Math.round(weight * 10) / 10;
    if (weight === 1.0) {
        return base;
    }
    return `(${base}:${weight.toFixed(1)})`;
}

function stripAllParens(tag) {
    let result = String(tag || "").trim();
    while (result.startsWith("(") && result.endsWith(")")) {
        result = result.slice(1, -1).trim();
    }
    return result;
}

function applyEmphasisToTag(tag, action) {
    if (!tag) return tag;
    if (action === "+") {
        const parsed = parseWeightedTag(tag);
        return buildWeightedTag(parsed.base, parsed.weight + 0.1);
    }
    if (action === "-") {
        const parsed = parseWeightedTag(tag);
        return buildWeightedTag(parsed.base, parsed.weight - 0.1);
    }
    if (action === "(+)") {
        return `(${tag})`;
    }
    if (action === "(-)") {
        if (/^\(.+:[0-9.]+\)$/.test(tag)) {
            return tag;
        }
        return String(tag).replace(/^\((.*)\)$/, "$1");
    }
    return tag;
}

function installOmniDirectorStyles() {
    if (document.getElementById("omni-prompt-director-styles-v5")) return;
    const style = document.createElement("style");
    style.id = "omni-prompt-director-styles-v5";
    style.textContent = `
        .opd { display:flex;flex-direction:column;width:100%;height:100%;box-sizing:border-box;background:#000000;color:#dbe0e6;font:11px -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;overflow:hidden;border-radius:8px;border:1px solid #323844;position:relative; }
        .opd-top-tabs { flex-shrink:0;display:flex;gap:4px;padding:7px 8px 6px;border-bottom:1px solid #2b303a;background:#000000; }
        .opd-top-tabs button { flex:1;min-width:0;padding:7px 3px;background:#14161a;border:1px solid #2e333d;border-radius:6px;color:#8e97a4;font-size:10.5px;font-weight:700;cursor:pointer;white-space:nowrap;transition:background 0.12s,border-color 0.12s,color 0.12s; }
        .opd-top-tabs button:hover:not(.active) { background:#1b1e24;color:#cfd6df;border-color:#444c5b; }
        .opd-top-tabs button.active { background:#2a2e37;border-color:#565f70;color:#ffffff; }

        .opd-submode { flex-shrink:0;display:flex;align-items:center;gap:14px;padding:6px 12px;border-bottom:1px solid #242830;background:#000000; }
        .opd-submode label { display:inline-flex;align-items:center;gap:5px;cursor:pointer;font-size:11px;font-weight:600;color:#9aa5b1;white-space:nowrap; }
        .opd-submode label.selected { color:#ffffff; }
        .opd-submode input { margin:0;width:13px;height:13px;accent-color:#1987d0;cursor:pointer; }

        .opd-tabs { display:flex;flex-shrink:0;gap:4px;padding:6px 8px 0;border-bottom:1px solid #2b303a;background:#000000; }
        .opd-tabs button { flex:1;padding:7px 3px;background:#0d0e11;border:1px solid #2a2f38;border-bottom:0;border-radius:6px 6px 0 0;color:#8b949e;font-size:10.5px;font-weight:700;cursor:pointer;white-space:nowrap; }
        .opd-tabs button.active { background:#1f232b;border-color:#4c566a;color:#fff; }

        .opd-body { flex:1;min-height:0;display:flex;flex-direction:column;gap:10px;padding:11px;overflow-y:auto;overflow-x:hidden;box-sizing:border-box;background:#000000; }
        .opd-field { display:flex;flex-direction:column;gap:5px;min-width:0; }
        .opd-field>label { font-size:10px;font-weight:700;color:#aeb7c2; }
        .opd-field select,.opd-field textarea,.opd-field input { width:100%;box-sizing:border-box;min-width:0;background:#16181d;color:#e6e6e6;border:1px solid #353b47;border-radius:7px;padding:7px 8px;outline:none;font:11px -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif; }
        .opd-field textarea { min-height:60px;line-height:1.5;resize:vertical; }
        .opd-field textarea[readonly] { background:#0b0c0f;color:#aab9c7;border-color:#2e343e; }
        .opd-field textarea:focus,.opd-field input:focus,.opd-field select:focus { border-color:#5b94c3; }
        .opd-hint { color:#87939e;font-size:9px;line-height:1.45; }
        .opd-heading { padding-bottom:5px;border-bottom:1px solid #2e3440;font-size:11px;font-weight:700;color:#eef3f8;display:flex;align-items:center;justify-content:space-between;gap:6px; }
        .opd-heading.collapsed { padding-bottom:0;border-bottom:0; }
        .opd-heading-right { display:inline-flex;align-items:center;gap:10px;flex-shrink:0; }

        .opd-fold-btn { display:inline-flex;align-items:center;justify-content:center;width:22px;height:20px;padding:0;background:#1d2026;color:#dbe2ec;border:1px solid #3c4352;border-radius:5px;font-size:9px;line-height:1;cursor:pointer;flex-shrink:0;transition:background 0.12s,border-color 0.12s; }
        .opd-fold-btn:hover { background:#2a2f38;border-color:#6396c8;color:#ffffff; }

        .opd-check { display:flex;gap:7px;align-items:center;color:#bac3ce;font-size:10px;cursor:pointer; }
        .opd-check input { width:auto;accent-color:#178bd0;margin:0; }
        .opd-btn { background:#171a20;color:#dce5f0;border:1px solid #3a4250;border-radius:6px;padding:5px 9px;font-size:10px;font-weight:700;cursor:pointer;white-space:nowrap; }
        .opd-btn:hover:not(:disabled) { background:#232833;border-color:#6396c8;color:#fff; }
        .opd-btn:disabled { opacity:0.45;cursor:not-allowed; }
        .opd-btn.primary { background:#007acc;border-color:#278bd3;color:#fff; }
        .opd-btn.primary:hover:not(:disabled) { background:#1389db; }
        .opd-btn.fav { background:#166534;border-color:#22c55e;color:#ecfdf5; }
        .opd-btn.fav:hover:not(:disabled) { background:#15803d;border-color:#4ade80;color:#ffffff; }
        .opd-fav-select { max-width:130px;background:#16181d;color:#e6e6e6;border:1px solid #353b47;border-radius:6px;padding:4px 6px;font-size:10px; }
        .opd-btn.danger { background:#291c20;border-color:#6e393e;color:#e57c82; }
        .opd-btn.danger:hover:not(:disabled) { background:#3d242a;border-color:#a64f56; }
        .opd-btn.big { padding:9px 12px;font-size:12px;border-radius:8px;width:100%; }

        .opd-card { display:flex;flex-direction:column;gap:8px;padding:10px;background:#050608;border:1px solid #323844;border-radius:8px; }
        .opd-status { min-height:15px;color:#90a8bd;font-size:10px;line-height:1.45; }
        .opd-label-green { color:#7ecf9d !important; }
        .opd-label-wine { color:#d96b7c !important; }

        /* LoRA & LyCORIS cards */
        .opd-lora-item { display:flex;flex-direction:column;gap:6px;padding:8px;background:#0a0b0e;border:1px solid #323a48;border-radius:7px; }
        .opd-lora-item.lyco { border-left:3px solid #a855f7; }
        .opd-lora-item.lora { border-left:3px solid #3b82f6; }
        .opd-lora-item.off { opacity:0.52; }
        .opd-lora-top { display:flex;align-items:center;gap:6px; }
        .opd-lora-name { flex:1;min-width:0;font-weight:700;font-size:11px;color:#eef3f8;white-space:nowrap;overflow:hidden;text-overflow:ellipsis; }
        .opd-lora-bottom { display:flex;align-items:center;gap:5px; }
        .opd-lora-trig { flex:1;min-width:0;background:#14161b !important;border:1px solid #2d3440 !important;border-radius:5px !important;padding:4px 7px !important;font-size:10px !important;font-family:Consolas,monospace !important;color:#e6e6e6 !important; }
        .opd-str-wrap { display:inline-flex;align-items:center;gap:5px;flex-shrink:0; }
        .opd-str-label { font-size:11px;font-weight:600;color:#9aa5b4;white-space:nowrap; }
        .opd-str-box { width:68px !important;background:#1a1d24 !important;color:#eef2f7 !important;border:1px solid #3d4554 !important;border-radius:7px !important;padding:4px 8px !important;font-size:12px !important;font-weight:600 !important;font-family:Consolas,monospace !important;text-align:center !important;box-sizing:border-box !important;outline:none !important; }
        .opd-str-box:focus { border-color:#5b9bd5 !important; }

        /* Visual Selector Modal */
        .opd-vis-backdrop { position:fixed;inset:0;z-index:2147483647;background:rgba(0,0,0,0.85);display:flex;align-items:center;justify-content:center;padding:24px;box-sizing:border-box; }
        .opd-vis-modal { width:820px;max-width:94vw;height:84vh;max-height:86vh;background:#0a0b0e;color:#eef2f7;border:1px solid #3a4250;border-radius:10px;display:flex;flex-direction:column;overflow:hidden;box-shadow:0 20px 50px rgba(0,0,0,0.85); }
        .opd-vis-head { flex-shrink:0;display:flex;align-items:center;justify-content:space-between;gap:10px;padding:10px 14px;border-bottom:1px solid #2a303c;background:#101217; }
        .opd-vis-grid { flex:1;min-height:0;overflow-y:auto;overflow-x:hidden;padding:12px;display:grid;grid-template-columns:repeat(4, minmax(0, 1fr));grid-auto-rows:220px;align-content:start;gap:10px;background:#050608;box-sizing:border-box; }
        .opd-vis-card { position:relative;width:100%;height:220px;border-radius:8px;overflow:hidden;background:#14171e;border:2px solid #2e3542;cursor:pointer;box-sizing:border-box;transition:transform 0.1s,border-color 0.12s,box-shadow 0.12s; }
        .opd-vis-card:hover { transform:translateY(-2px);border-color:#64748b; }
        .opd-vis-card.selected { border:2px solid #38bdf8;box-shadow:0 0 12px rgba(56,189,248,0.45); }
        .opd-vis-card img { width:100%;height:100%;object-fit:cover;display:block; }
        .opd-vis-noimg { width:100%;height:100%;display:flex;align-items:center;justify-content:center;color:#5a6577;font-size:11px;font-weight:700;padding:8px;text-align:center;box-sizing:border-box; }
        .opd-vis-chk { position:absolute;top:7px;right:7px;width:20px;height:20px;border-radius:50%;background:rgba(10,12,16,0.75);border:1.5px solid rgba(255,255,255,0.45);display:flex;align-items:center;justify-content:center;color:#fff;font-size:11px;font-weight:700;pointer-events:none; }
        .opd-vis-card.selected .opd-vis-chk { background:#0284c7;border-color:#7dd3fc; }
        .opd-vis-caption { position:absolute;left:0;right:0;bottom:0;background:rgba(0,0,0,0.72);color:#ffffff;font-size:11px;font-weight:600;padding:6px 8px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;pointer-events:none; }
        .opd-vis-foot { flex-shrink:0;display:flex;align-items:center;justify-content:space-between;gap:10px;padding:10px 14px;border-top:1px solid #2a303c;background:#101217; }

        /* Preset Model Bar */
        .ae-preset-btn { background:#18191c;border:1px solid #333842;color:#8bb4dc;font-size:10px;font-weight:bold;padding:4px 8px;border-radius:6px;cursor:pointer;user-select:none;transition:all 0.12s;line-height:1.2; }
        .ae-preset-btn.save:not(:disabled) { background:#1767a3;border-color:#4389bd;color:#f4faff; }
        .ae-preset-btn.save:hover:not(:disabled) { background:#207bbd;border-color:#65a6d7; }
        .ae-preset-btn.del:not(:disabled) { background:#87353d;border-color:#b6535d;color:#fff4f4; }
        .ae-preset-btn.del:hover:not(:disabled) { background:#a64049;border-color:#d46b75; }
        .ae-preset-btn:disabled { opacity:0.48;cursor:not-allowed; }

        /* Character tags & Duo */
        .opd-duo-card { display:flex;flex-direction:column;gap:7px;padding:9px;background:#050608;border:1px solid #323844;border-radius:8px; }
        .opd-duo-badge { font-size:11px;font-weight:700;color:#8bb4dc; }
        .opd-duo-badge.b { color:#e09b78; }
        .opd-pos-grid { display:grid;grid-template-columns:1fr auto 1fr;gap:6px;align-items:end; }
        .opd-character { display:flex;flex-direction:column;gap:6px;flex-shrink:0;min-height:0; }
        .opd-character-bar { display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap; }
        .opd-character-title { font-size:10px;font-weight:700;color:#bdc6d1; }
        .opd-character-tools { display:flex;align-items:center;gap:4px; }
        .opd-character-list { display:flex;flex-direction:column;gap:2px;overflow-y:auto;max-height:240px;min-height:70px;box-sizing:border-box;background:#08090c;border:1px solid #303843;border-radius:6px;padding:5px; }
        .opd-character-group { display:flex;flex-direction:column;min-width:0;border-bottom:1px solid #262b33; }
        .opd-character-group:last-child { border-bottom:0; }
        .opd-character-head { display:flex;gap:6px;align-items:center;min-height:28px;padding:2px 4px; }
        .opd-character-items { display:flex;flex-direction:column;gap:1px;padding:0 6px 5px 22px; }
        .opd-character-item { display:flex;gap:6px;align-items:flex-start;padding:2px 0;cursor:pointer;color:#bcc7d2;font:10px/1.4 Consolas,monospace;overflow-wrap:anywhere; }

        .opd-ext-tabs { display:flex;gap:4px;border-bottom:1px solid #2e3440;padding-bottom:6px;flex-shrink:0; }
        .opd-ext-tabs button { flex:1;padding:6px 4px;background:#0d0e11;border:1px solid #323844;border-radius:5px;color:#9da5b1;font-size:10px;font-weight:700;cursor:pointer; }
        .opd-ext-tabs button.active { background:#176ba7;border-color:#3a93d4;color:#fff; }

        /* Manage tab */
        .opd-manage-grid { display:grid;grid-template-columns:1fr;gap:8px; }
        .opd-manage-item { display:flex;align-items:center;gap:10px;padding:11px 12px;background:#16181c;border:1px solid #2e333c;border-radius:8px;cursor:pointer;user-select:none;transition:border-color 0.12s,background 0.12s; }
        .opd-manage-item:hover { background:#1c1f25;border-color:#444c5b; }
        .opd-manage-item input[type="checkbox"] { width:15px;height:15px;margin:0;accent-color:#1987d0;cursor:pointer;flex-shrink:0; }
        .opd-manage-item span { font-size:12px;font-weight:700;color:#eef2f7; }
        .opd-manage-links { display:flex;justify-content:flex-end;gap:14px;font-size:11px;color:#9aa5b4; }
        .opd-manage-links button { background:none;border:none;color:#aeb8c4;text-decoration:underline;cursor:pointer;font-size:11px;padding:0; }
        .opd-manage-links button:hover { color:#ffffff; }
        .opd-manage-exec { width:100%;padding:11px 14px;background:#8b3a42;border:1px solid #b5545e;border-radius:8px;color:#ffffff;font-size:12px;font-weight:700;cursor:pointer;transition:background 0.12s; }
        .opd-manage-exec:hover:not(:disabled) { background:#a3444d;border-color:#cf6872; }
        .opd-manage-exec:disabled { opacity:0.45;cursor:not-allowed; }

        .opd-field-head { display:flex;align-items:center;justify-content:flex-start;gap:2em;flex-wrap:wrap; }
        .opd-field-head>label { font-size:10px;font-weight:700;color:#aeb7c2;margin:0; }
        .opd-mode-radios { display:inline-flex;align-items:center;gap:10px; }
        .opd-mode-radio { display:inline-flex;align-items:center;gap:4px;font-size:10px;font-weight:600;color:#9aa5b4;cursor:pointer;user-select:none; }
        .opd-mode-radio.active { color:#ffffff; }
        .opd-mode-radio input[type="radio"] { width:auto;margin:0;accent-color:#1987d0;cursor:pointer; }

        .opd-block-box { display:flex;flex-direction:column;background:#08090c;border:1px solid #353b47;border-radius:7px;min-height:84px;box-sizing:border-box;overflow:hidden; }
        .opd-block-toolbar { display:flex;align-items:center;gap:4px;padding:5px 7px;background:#11141a;border-bottom:1px solid #2b313d;flex-shrink:0; }
        .opd-emp-btn { background:#181c24;color:#cbd5e1;border:1px solid #343c4b;border-radius:5px;padding:3px 9px;font-size:11px;font-weight:700;font-family:Consolas,monospace;cursor:pointer;line-height:1.3;transition:background 0.1s,border-color 0.1s,color 0.1s; }
        .opd-emp-btn:hover:not(:disabled) { background:#252c3a;border-color:#6396c8;color:#ffffff; }
        .opd-emp-btn:disabled { opacity:0.4;cursor:not-allowed; }
        .opd-tag-chips { display:flex;flex-wrap:wrap;gap:5px;align-items:center;padding:8px; }

        .opd-tag-chip { display:inline-flex;align-items:center;gap:5px;padding:4px 7px;background:#161920;border:1px solid #374151;border-radius:6px;color:#e5e7eb;font:10.5px/1.3 Consolas,monospace;cursor:grab;user-select:none; }
        .opd-tag-chip:active { cursor:grabbing; }
        .opd-tag-chip.selected { background:#183247;border-color:#38bdf8;color:#ffffff;box-shadow:0 0 0 1px rgba(56,189,248,0.35); }
        .opd-tag-chip.heading { background:#fff3bf;border:1px solid #e6c65c;color:#654f16;font-weight:700;cursor:default; }
        .opd-tag-chip.heading .opd-tag-del { display:none; }
        .opd-tag-heading-break { flex-basis:100%;height:0;min-height:0;margin:0;padding:0; }
        .opd-tag-chip.dragging { opacity:0.45; }
        .opd-tag-del { display:inline-flex;align-items:center;justify-content:center;width:14px;height:14px;border-radius:4px;color:#9ca3af;font-size:11px;font-weight:700;cursor:pointer; }
        .opd-tag-del:hover { background:#7f1d1d;color:#fecaca; }
    `;
    document.head.appendChild(style);
}

if (!window._omni_director_stacker_hooked) {
    window._omni_director_stacker_hooked = true;
    let autoIndexCounter = 0;
    let lastQueueTime = 0;

    const origGraphToPrompt = app.graphToPrompt;
    app.graphToPrompt = async function () {
        const res = await origGraphToPrompt.apply(this, arguments);
        const p = res?.output;
        if (p) {
            const now = Date.now();
            if (now - lastQueueTime > 3000) {
                autoIndexCounter = 0;
            }
            lastQueueTime = now;

            for (const [id, node] of Object.entries(p)) {
                if (node.class_type === "OmniPromptDirector" && node.inputs?.director_work_mode === "stacker") {
                    node.inputs["stacker_current_index"] = autoIndexCounter;
                    const gNode = app.graph?.getNodeById?.(Number(id));
                    const w = gNode?.widgets?.find(x => x.name === "stacker_current_index");
                    if (w) w.value = autoIndexCounter;
                }
            }
            autoIndexCounter++;
        }
        return res;
    };
}

app.registerExtension({
    name: "HKMC.OmniPromptDirectorUI",
    async beforeRegisterNodeDef(nodeType, nodeData) {
        if (nodeData.name !== "OmniPromptDirector") return;

        const prevCreated = nodeType.prototype.onNodeCreated;
        nodeType.prototype.onNodeCreated = function () {
            prevCreated?.apply(this, arguments);
            installOmniDirectorStyles();
            const node = this;
            const get = name => node.widgets?.find(w => w.name === name);

            for (const name of HIDDEN_WIDGETS) {
                const w = get(name);
                if (!w) continue;
                w.type = "hidden";
                w.computeSize = () => [0, -4];
                w.draw = () => {};
                if (w.inputEl) w.inputEl.style.display = "none";
            }

            let topTab = get("director_work_mode")?.value === "stacker"
                ? "stacker"
                : (get("llm_provider")?.value === "None (Raw Tag)" ? "normal" : "llm");
            let lastGenerationTopTab = ["llm", "normal", "stacker"].includes(topTab) ? topTab : "llm";

            let personMode = get("person_mode")?.value === "2人用" ? "2人用" : "1人用";
            let lastProvider = (get("llm_provider")?.value && get("llm_provider")?.value !== "None (Raw Tag)")
                ? String(get("llm_provider")?.value)
                : "Ollama (Local)";

            let llmSubTab = "キャラ設定 ＆ シチュエーション";
            let normalSubTab = "プロンプト";
            let stackerSubTab = "full";

            let lycorisCollapsed = true;
            let loraCollapsed = false;

            let modeBuffers = {
                llm: {
                    positive: topTab === "llm" ? String(get("final_positive_prompt")?.value ?? "") : "",
                    negative: topTab === "llm" ? String(get("negative_prompt")?.value ?? "") : "",
                    locked: topTab === "llm" ? get("lock_final_prompt")?.value === true : false
                },
                normal: {
                    positive: topTab === "normal" ? String(get("final_positive_prompt")?.value ?? "") : "",
                    negative: topTab === "normal" ? String(get("negative_prompt")?.value ?? "") : ""
                }
            };
            let qualityBuffers = {
                llm: topTab === "llm" ? String(get("quality_prompt")?.value ?? "") : "",
                stacker: topTab === "stacker" ? String(get("quality_prompt")?.value ?? "") : ""
            };

            let normalPositiveUsed = "";
            let normalNegativeUsed = "";
            let llmPositiveUsed = "";
            let llmNegativeUsed = "";
            let refreshUsed = null;

            let generationPending = false;
            let generationRevision = 0;
            let generationSerial = 0;
            let previewSerial = 0;
            let previewTimer = null;

            let availableModels = { lycoris: [], loras: [], lycoris_items: [], lora_items: [] };
            let loraFavorites = { lycoris: {}, loras: {} };
            const selectedFavoriteName = { lycoris: "", loras: "" };
            let characterFilesList = [];

            let extSubTab = "input";
            let extRawPrompt = "";
            let extData = null;
            let extDirty = false;
            let extFilter = "all";
            let extClassifying = false;
            let pairState = {
                a: { data: null, filename: "", dirty: false },
                b: { data: null, filename: "", dirty: false },
                pairs: [],
                comparing: false,
                notice: "AとBのJSONを読み込み、［重複・競合を比較解析］を押してください。ウェイトは一切使用せず同じ意味の別表現に変換します。"
            };

            let manageChecks = {
                llm: true,
                normal: true,
                stacker: true
            };

            const promptFieldModes = {
                final_positive_prompt: "A",
                negative_prompt: "A",
            };

            const tagSlots = {
                single: { widget: "character_preset", bucket: "presets", activePreset: "", loadingPreset: "", error: "", tags: [], serial: 0, promise: null, scrollTop: 0, expanded: new Set(), collapsed: false },
                a: { widget: "character_preset_a", bucket: "presets_a", activePreset: "", loadingPreset: "", error: "", tags: [], serial: 0, promise: null, scrollTop: 0, expanded: new Set(), collapsed: true },
                b: { widget: "character_preset_b", bucket: "presets_b", activePreset: "", loadingPreset: "", error: "", tags: [], serial: 0, promise: null, scrollTop: 0, expanded: new Set(), collapsed: true }
            };

            const status = make("div", undefined, "opd-status");

            const set = (name, value, invalidate = true) => {
                const w = get(name);
                if (!w || w.value === value) return;
                const old = w.value;
                w.value = value;
                if (w.inputEl) w.inputEl.value = value;
                node.onWidgetChanged?.(name, value, old, w);
                w.callback?.(value);

                if (lastGenerationTopTab === "llm") {
                    if (name === "final_positive_prompt") modeBuffers.llm.positive = String(value ?? "");
                    if (name === "negative_prompt") modeBuffers.llm.negative = String(value ?? "");
                    if (name === "lock_final_prompt") modeBuffers.llm.locked = value === true;
                    if (name === "quality_prompt") qualityBuffers.llm = String(value ?? "");
                } else if (lastGenerationTopTab === "normal") {
                    if (name === "final_positive_prompt") modeBuffers.normal.positive = String(value ?? "");
                    if (name === "negative_prompt") modeBuffers.normal.negative = String(value ?? "");
                } else if (lastGenerationTopTab === "stacker") {
                    if (name === "quality_prompt") qualityBuffers.stacker = String(value ?? "");
                }

                if (invalidate && lastGenerationTopTab === "llm") {
                    if (name === "final_positive_prompt") {
                        set("manual_prompt_override", true, false);
                    } else if (!["lock_final_prompt", "manual_prompt_override", "lora_lycoris_json"].includes(name)) {
                        generationRevision++;
                        if (get("manual_prompt_override")?.value) set("manual_prompt_override", false, false);
                        refreshLivePreview();
                    }
                    llmPositiveUsed = "";
                    llmNegativeUsed = "";
                    refreshUsed?.();
                } else if (invalidate && lastGenerationTopTab === "normal") {
                    normalPositiveUsed = "";
                    normalNegativeUsed = "";
                    refreshUsed?.();
                }
                node.setDirtyCanvas?.(true, true);
            };

            function make(tag, text, cls) {
                const e = document.createElement(tag);
                if (text !== undefined) e.textContent = text;
                if (cls) e.className = cls;
                if (tag === "button") e.type = "button";
                return e;
            }

            const readLoraLycorisState = () => {
                try {
                    const parsed = JSON.parse(String(get("lora_lycoris_json")?.value || "{}"));
                    return {
                        lycoris: Array.isArray(parsed.lycoris) ? parsed.lycoris : [],
                        loras: Array.isArray(parsed.loras) ? parsed.loras : [],
                    };
                } catch (_) {
                    return { lycoris: [], loras: [] };
                }
            };
            const saveLoraLycorisState = (st) => {
                set("lora_lycoris_json", JSON.stringify(st), false);
            };

            const getAutoTriggersForModel = (sectionKey, modelName) => {
                const items = sectionKey === "lycoris"
                    ? (availableModels.lycoris_items?.length ? availableModels.lycoris_items : availableModels.lora_items)
                    : availableModels.lora_items;
                const found = (items || []).find(it => it.name === modelName);
                return found?.triggers || "";
            };

            const appendTriggerWords = (triggerText) => {
                const clean = String(triggerText || "").trim().replace(/^[,\s]+|[,\s]+$/g, "");
                if (!clean) return false;
                const targetWidget = lastGenerationTopTab === "normal" ? "final_positive_prompt" : "quality_prompt";
                const cur = String(get(targetWidget)?.value || "").trim().replace(/[,\s]+$/g, "");
                const existing = new Set(cur.split(",").map(s => s.trim().toLowerCase()).filter(Boolean));
                const toAdd = clean.split(",").map(s => s.trim()).filter(t => t && !existing.has(t.toLowerCase()));
                if (!toAdd.length) return false;
                const next = cur ? `${cur}, ${toAdd.join(", ")}` : toAdd.join(", ");
                set(targetWidget, next, true);
                return true;
            };

            const root = make("div", undefined, "opd");
            const topTabBar = make("div", undefined, "opd-top-tabs");
            const subModeBar = make("div", undefined, "opd-submode");
            const tabBar = make("div", undefined, "opd-tabs");
            const body = make("div", undefined, "opd-body");
            root.append(topTabBar, subModeBar, tabBar, body);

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

            const addField = (parent, title, control, hint, labelClass = "") => {
                const wrap = make("div", undefined, "opd-field");
                const lbl = make("label", title);
                if (labelClass) lbl.classList.add(labelClass);
                wrap.append(lbl, control);
                if (hint) wrap.appendChild(make("div", hint, "opd-hint"));
                parent.appendChild(wrap);
                return control;
            };

            const textInput = (name, title, rows = 0, hint = "", parent = body, labelClass = "") => {
                const e = make(rows ? "textarea" : "input");
                if (rows) e.rows = rows;
                else e.type = name === "llm_api_key" ? "password" : "text";
                e.value = String(get(name)?.value ?? "");
                e.oninput = () => set(name, e.value);
                return addField(parent, title, e, hint, labelClass);
            };

            const choice = (name, title, options, parent = body, labelClass = "") => {
                const e = make("select");
                for (const [val, lbl] of options) {
                    const o = make("option", lbl);
                    o.value = val;
                    e.appendChild(o);
                }
                e.value = String(get(name)?.value ?? options[0]?.[0] ?? "");
                e.onchange = () => {
                    set(name, e.value);
                    if (name === "llm_provider") lastProvider = e.value;
                };
                return addField(parent, title, e, "", labelClass);
            };

            const readOnlyField = (title, getter, rows = 4, parent = body) => {
                const e = make("textarea");
                e.rows = rows;
                e.readOnly = true;
                const update = () => {
                    e.value = getter() || "";
                    e.placeholder = "Queue実行後に展開済みプロンプトを表示します";
                };
                update();
                addField(parent, title, e);
                return update;
            };

            const modePromptField = (name, title, rows = 4, hint = "", parent = body, labelClass = "", extraAttrs = null) => {
                const wrap = make("div", undefined, "opd-field");
                const head = make("div", undefined, "opd-field-head");
                const lbl = make("label", title);
                if (labelClass) lbl.classList.add(labelClass);

                const radioGroup = make("div", undefined, "opd-mode-radios");
                const curMode = promptFieldModes[name] === "A" ? "A" : "B";
                const radioName = `opd-pmode-${node.id}-${name}-${topTab}`;

                const modeOptions = [
                    { code: "A", label: "テキスト" },
                    { code: "B", label: "タグブロック" },
                ];
                for (const { code: mVal, label: mLabel } of modeOptions) {
                    const rLbl = make("label", undefined, `opd-mode-radio${curMode === mVal ? " active" : ""}`);
                    const rInp = document.createElement("input");
                    rInp.type = "radio";
                    rInp.name = radioName;
                    rInp.checked = curMode === mVal;
                    rInp.onchange = () => {
                        if (!rInp.checked) return;
                        promptFieldModes[name] = mVal;
                        draw();
                    };
                    rLbl.append(rInp, document.createTextNode(mLabel));
                    radioGroup.appendChild(rLbl);
                }

                head.append(lbl, radioGroup);
                wrap.appendChild(head);

                const ta = make("textarea");
                ta.rows = rows;
                ta.value = String(get(name)?.value ?? "");
                if (extraAttrs && typeof extraAttrs === "object") {
                    for (const [k, v] of Object.entries(extraAttrs)) {
                        ta.setAttribute(k, String(v));
                    }
                }

                if (curMode === "A") {
                    ta.oninput = () => set(name, ta.value);
                    wrap.appendChild(ta);
                } else {
                    ta.style.display = "none";
                    ta.oninput = () => set(name, ta.value);
                    wrap.appendChild(ta);

                    let selectedIndices = [];
                    let dragIdx = null;

                    const box = make("div", undefined, "opd-block-box");
                    const toolbar = make("div", undefined, "opd-block-toolbar");

                    const empActions = [
                        { act: "+", label: "+" },
                        { act: "-", label: "-" },
                        { act: "(+)", label: "(+)" },
                        { act: "(-)", label: "(-)" },
                        { act: "group", label: "( )" },
                    ];

                    const empButtons = [];

                    const syncToolbarState = () => {
                        const hasSelection = selectedIndices.length > 0;
                        for (const b of empButtons) {
                            b.disabled = !hasSelection;
                        }
                    };

                    const applyGroupOrEmphasis = (action) => {
                        let tags = splitPromptToTags(String(get(name)?.value ?? ""));
                        if (selectedIndices.length === 0) return;

                        const sorted = selectedIndices
                            .filter(i => i >= 0 && i < tags.length && !isSectionHeading(tags[i]))
                            .sort((a, b) => a - b);
                        if (sorted.length === 0) return;

                        if (action === "group") {
                            const minIndex = sorted[0];
                            const groupIndex = sorted.find(index => {
                                const tag = tags[index];
                                return tag.startsWith("(") && tag.endsWith(")") && /,/.test(stripAllParens(tag));
                            });

                            if (groupIndex !== undefined) {
                                const inner = stripAllParens(tags[groupIndex]);
                                const parts = inner
                                    .split(/,(?![^()]*\))/)
                                    .map(part => part.trim())
                                    .filter(Boolean);
                                tags.splice(groupIndex, 1, ...parts);
                                selectedIndices = [];
                            } else {
                                if (sorted.length <= 1) {
                                    alert("グループ化するタグを2つ以上選択してください。");
                                    return;
                                }
                                const bases = sorted.map(index => parseWeightedTag(tags[index]).base);
                                const grouped = `(${bases.join(", ")})`;
                                tags = tags.filter((_, index) => !sorted.includes(index));
                                tags.splice(minIndex, 0, grouped);
                                selectedIndices = [minIndex];
                            }
                        } else {
                            sorted.forEach(index => {
                                if (!tags[index]) return;
                                tags[index] = applyEmphasisToTag(tags[index], action);
                            });
                        }

                        const nextText = tags
                            .reduce((acc, tag, i) => {
                                if (isSectionHeading(tag)) {
                                    const prefix = acc ? `${acc.replace(/[,\s]+$/, "")},\n\n` : "";
                                    return `${prefix}${tag}\n`;
                                }
                                if (!acc) return tag;
                                if (acc.endsWith("\n")) return `${acc}${tag}`;
                                return `${acc}, ${tag}`;
                            }, "")
                            .replace(/\n{3,}/g, "\n\n")
                            .trim();
                        ta.value = nextText;
                        set(name, nextText);
                        renderChips();
                    };

                    for (const { act, label } of empActions) {
                        const empBtn = make("button", label, "opd-emp-btn");
                        empBtn.onclick = (e) => {
                            e.stopPropagation();
                            applyGroupOrEmphasis(act);
                        };
                        empButtons.push(empBtn);
                        toolbar.appendChild(empBtn);
                    }

                    const chipsWrap = make("div", undefined, "opd-tag-chips");

                    const renderChips = () => {
                        chipsWrap.replaceChildren();
                        const currentVal = String(get(name)?.value ?? "");
                        ta.value = currentVal;
                        const tags = splitPromptToTags(currentVal);

                        selectedIndices = selectedIndices.filter(i => i >= 0 && i < tags.length && !isSectionHeading(tags[i]));
                        syncToolbarState();

                        if (!tags.length) {
                            chipsWrap.appendChild(make("div", "タグがありません", "opd-hint"));
                            return;
                        }

                        tags.forEach((tag, idx) => {
                            const isHeading = isSectionHeading(tag);
                            const isSelected = !isHeading && selectedIndices.includes(idx);
                            if (isHeading && chipsWrap.childElementCount > 0) {
                                chipsWrap.appendChild(make("div", undefined, "opd-tag-heading-break"));
                            }
                            const chip = make("span", undefined, `opd-tag-chip${isHeading ? " heading" : (isSelected ? " selected" : "")}`);
                            chip.draggable = !isHeading;

                            const txtSpan = make("span", tag);
                            if (isHeading) {
                                chip.appendChild(txtSpan);
                                chipsWrap.appendChild(chip);
                                return;
                            }

                            const delSpan = make("span", "×", "opd-tag-del");
                            delSpan.title = "削除";
                            delSpan.onclick = (e) => {
                                e.stopPropagation();
                                const latestTags = splitPromptToTags(String(get(name)?.value ?? ""));
                                latestTags.splice(idx, 1);
                                const nextText = latestTags.join(", ");
                                ta.value = nextText;
                                selectedIndices = [];
                                set(name, nextText);
                                renderChips();
                            };

                            chip.append(txtSpan, delSpan);

                            chip.onclick = (e) => {
                                e.stopPropagation();
                                if (selectedIndices.includes(idx)) {
                                    selectedIndices = selectedIndices.filter(i => i !== idx);
                                } else {
                                    selectedIndices.push(idx);
                                }
                                renderChips();
                            };

                            chip.addEventListener("dragstart", (e) => {
                                if (isHeading) { e.preventDefault(); return; }
                                dragIdx = idx;
                                chip.classList.add("dragging");
                                if (e.dataTransfer) {
                                    e.dataTransfer.effectAllowed = "move";
                                    try { e.dataTransfer.setData("text/plain", String(idx)); } catch (_) {}
                                }
                            });

                            chip.addEventListener("dragover", (e) => {
                                e.preventDefault();
                                if (dragIdx === null || dragIdx === idx || isSectionHeading(tag)) return;
                                const latestTags = splitPromptToTags(String(get(name)?.value ?? ""));
                                if (dragIdx < 0 || dragIdx >= latestTags.length || isSectionHeading(latestTags[dragIdx])) return;
                                const [moved] = latestTags.splice(dragIdx, 1);
                                latestTags.splice(idx, 0, moved);
                                selectedIndices = [];
                                dragIdx = idx;
                                const nextText = latestTags.join(", ");
                                ta.value = nextText;
                                set(name, nextText);
                                renderChips();
                            });

                            chip.addEventListener("drop", (e) => {
                                e.preventDefault();
                                dragIdx = null;
                                renderChips();
                            });

                            chip.addEventListener("dragend", () => {
                                dragIdx = null;
                                renderChips();
                            });

                            chipsWrap.appendChild(chip);
                        });
                    };

                    box.onclick = (e) => {
                        if (!e.target.closest(".opd-tag-chip") && !e.target.closest(".opd-block-toolbar")) {
                            selectedIndices = [];
                            syncToolbarState();
                            renderChips();
                        }
                    };

                    box.append(toolbar, chipsWrap);
                    wrap.appendChild(box);
                    renderChips();
                }

                if (hint) wrap.appendChild(make("div", hint, "opd-hint"));
                parent.appendChild(wrap);
                return ta;
            };

            const postLlmJson = async (path, bodyObj) => {
                const controller = new AbortController();
                const timer = setTimeout(() => controller.abort(), 900000);
                try {
                    const url = typeof api.apiURL === "function" ? api.apiURL(path) : path;
                    const res = await fetch(url, {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify(bodyObj),
                        signal: controller.signal
                    });
                    const json = await res.json();
                    if (!res.ok || !json.success) throw Error(json.error || `HTTP ${res.status}`);
                    return json;
                } catch (err) {
                    if (err.name === "AbortError") throw Error("LLM処理がタイムアウトしました（15分経過）。");
                    throw err;
                } finally {
                    clearTimeout(timer);
                }
            };

            const normalizeExtractorJson = raw => {
                const parsed = typeof raw === "string" ? JSON.parse(raw) : raw;
                if (!parsed || parsed.format !== "anima_character_v2" || !Array.isArray(parsed.tags)) {
                    throw Error("Anima Character v2形式のJSONではありません");
                }
                const tags = parsed.tags.map((row, index) => {
                    if (!row || typeof row.text !== "string" || !CATEGORY_IDS.has(row.category)) {
                        throw Error(`${index + 1}行目のタグまたは分類が不正です`);
                    }
                    return { id: index, text: row.text, category: row.category, locked: !!row.locked };
                });
                return { format: "anima_character_v2", version: 2, tags, original_prompt: String(parsed.original_prompt ?? "") };
            };

            const refreshCharacterPresetLists = async () => {
                try {
                    const res = await api.fetchApi("/anima/extractor/list_characters", { cache: "no-store" });
                    const json = await res.json();
                    if (res.ok && json.success) {
                        characterFilesList = json.files || [];
                        const displayNames = ["None", ...characterFilesList.map(fn => fn.replace(/\.json$/i, "").replace(/^anima_/i, ""))];
                        for (const wName of ["character_preset", "character_preset_a", "character_preset_b"]) {
                            const w = get(wName);
                            if (w && w.options) w.options.values = displayNames;
                        }
                    }
                } catch (_) {}
            };

            const selectionState = () => {
                try {
                    const parsed = JSON.parse(String(get("character_tag_selection")?.value || "{}"));
                    if (parsed && parsed.version === 1 && parsed.presets) {
                        return { version: 1, presets: parsed.presets || {}, presets_a: parsed.presets_a || {}, presets_b: parsed.presets_b || {} };
                    }
                } catch (_) {}
                return { version: 1, presets: {}, presets_a: {}, presets_b: {} };
            };

            const disabledTags = (preset, slotKey = "single") => {
                const slot = tagSlots[slotKey];
                const state = selectionState();
                const map = state[slot.bucket] || {};
                const values = Object.prototype.hasOwnProperty.call(map, preset) ? map[preset] : [];
                return new Set(Array.isArray(values) ? values.filter(x => typeof x === "string") : []);
            };

            const saveDisabledTags = (disabled, slotKey = "single") => {
                const slot = tagSlots[slotKey];
                const preset = String(get(slot.widget)?.value ?? "None");
                if (preset === "None" || slot.activePreset !== preset || slot.error) return;
                const state = selectionState();
                const map = { ...(state[slot.bucket] || {}) };
                const valid = new Set(slot.tags.map(x => x.key));
                const keys = [...disabled].filter(key => valid.has(key));
                if (keys.length) map[preset] = keys;
                else delete map[preset];
                const prevBodyScroll = body.scrollTop;
                const prevListScroll = tagSlots[slotKey]?.scrollTop ?? 0;
                set("character_tag_selection", JSON.stringify({ ...state, [slot.bucket]: map }), false);
                draw();
                requestAnimationFrame(() => {
                    body.scrollTop = prevBodyScroll;
                    const listEl = body.querySelector(".opd-character-list");
                    if (listEl) listEl.scrollTop = prevListScroll;
                    requestAnimationFrame(() => {
                        body.scrollTop = prevBodyScroll;
                        if (listEl) listEl.scrollTop = prevListScroll;
                    });
                });
            };

            const loadCharacterTags = (force = false, slotKey = "single") => {
                const slot = tagSlots[slotKey];
                const preset = String(get(slot.widget)?.value ?? "None");
                if (preset === "None") {
                    slot.activePreset = "None";
                    slot.tags = [];
                    slot.error = "";
                    return Promise.resolve([]);
                }
                if (!force && slot.activePreset === preset && !slot.error) return Promise.resolve(slot.tags);
                if (!force && slot.loadingPreset === preset && slot.promise) return slot.promise;
                const serial = ++slot.serial;
                slot.activePreset = "";
                slot.loadingPreset = preset;
                slot.error = "";
                slot.tags = [];
                draw();
                const task = (async () => {
                    try {
                        const response = await api.fetchApi(`/anima/director/character_tags?preset=${encodeURIComponent(preset)}`, { cache: "no-store" });
                        const result = await response.json();
                        if (!response.ok) throw new Error(result.error || `HTTP ${response.status}`);
                        if (serial !== slot.serial) return [];
                        slot.tags = (result.tags || []).filter(t => t && typeof t.key === "string");
                        slot.activePreset = preset;
                        slot.error = "";
                        return slot.tags;
                    } catch (error) {
                        if (serial !== slot.serial) return [];
                        slot.error = String(error.message || error);
                        slot.activePreset = preset;
                        slot.tags = [];
                        return [];
                    } finally {
                        if (serial === slot.serial) {
                            slot.loadingPreset = "";
                            slot.promise = null;
                            draw();
                        }
                    }
                })();
                slot.promise = task;
                return task;
            };

            const renderCharacterSelection = (host = body, slotKey = "single", collapsible = false) => {
                const slot = tagSlots[slotKey];
                const preset = String(get(slot.widget)?.value ?? "None");
                const section = make("div", undefined, "opd-character");
                host.appendChild(section);
                const toolbar = make("div", undefined, "opd-character-bar");
                const title = make("div", collapsible ? "適用タグ選択（JSON分類）" : "キャラクター特徴の適用（JSON分類）", "opd-character-title");
                const tools = make("div", undefined, "opd-character-tools");
                const makeTool = (label, cb) => {
                    const b = make("button", label, "opd-btn");
                    b.style.padding = "3px 6px";
                    b.onclick = cb;
                    tools.appendChild(b);
                    return b;
                };
                toolbar.append(title, tools);
                section.appendChild(toolbar);

                if (preset === "None") {
                    section.appendChild(make("div", "キャラクターJSONを選択するとタグ一覧が表示されます。", "opd-hint"));
                    return section;
                }
                if (slot.loadingPreset === preset || (slot.activePreset !== preset && !slot.error)) {
                    section.appendChild(make("div", "JSONの分類を読み込んでいます…", "opd-hint"));
                    return section;
                }
                if (slot.error) {
                    section.appendChild(make("div", `読み込み失敗: ${slot.error}`, "opd-hint"));
                    makeTool("再読込", () => loadCharacterTags(true, slotKey));
                    return section;
                }

                const disabled = disabledTags(preset, slotKey);
                const enabledCount = slot.tags.filter(t => !disabled.has(t.key)).length;
                section.appendChild(make("div", `適用 ${enabledCount} / ${slot.tags.length} タグ`, "opd-hint"));

                if (collapsible) {
                    const foldB = make("button", slot.collapsed ? "タグを開く" : "タグを閉じる", "opd-btn");
                    foldB.style.padding = "3px 7px";
                    foldB.onclick = () => {
                        slot.collapsed = !slot.collapsed;
                        draw();
                    };
                    tools.appendChild(foldB);
                    if (slot.collapsed) return section;
                }

                const list = make("div", undefined, "opd-character-list");
                const commit = nextDisabled => { slot.scrollTop = list.scrollTop; saveDisabledTags(nextDisabled, slotKey); };
                makeTool("全選択", () => commit(new Set()));
                makeTool("全解除", () => commit(new Set(slot.tags.map(t => t.key))));
                makeTool("更新", () => { slot.scrollTop = 0; loadCharacterTags(true, slotKey); });

                for (const [category, label] of CHARACTER_CATEGORIES) {
                    const items = slot.tags.filter(tag => tag.category === category);
                    const count = items.filter(tag => !disabled.has(tag.key)).length;
                    const group = make("div", undefined, "opd-character-group");
                    const head = make("div", undefined, "opd-character-head");
                    const chk = make("input");
                    chk.type = "checkbox";
                    chk.checked = items.length > 0 && count === items.length;
                    chk.indeterminate = count > 0 && count < items.length;
                    chk.disabled = !items.length;
                    chk.onchange = () => {
                        const next = new Set(disabled);
                        for (const it of items) {
                            if (chk.checked) next.delete(it.key);
                            else next.add(it.key);
                        }
                        commit(next);
                    };
                    const lbl = make("span", label);
                    lbl.style.cssText = "flex:1;font-size:11px;cursor:pointer;";
                    lbl.onclick = () => { if (!chk.disabled) { chk.checked = !chk.checked; chk.onchange(); } };
                    const cnt = make("span", `${count}/${items.length}`, "opd-hint");
                    const exp = make("button", slot.expanded.has(category) ? "▲" : "▼", "opd-fold-btn");
                    exp.onclick = () => {
                        slot.scrollTop = list.scrollTop;
                        if (slot.expanded.has(category)) slot.expanded.delete(category);
                        else slot.expanded.add(category);
                        draw();
                    };
                    head.append(chk, lbl, cnt, exp);
                    group.appendChild(head);

                    if (slot.expanded.has(category)) {
                        const inner = make("div", undefined, "opd-character-items");
                        for (const item of items) {
                            const row = make("div", undefined, "opd-character-item");
                            row.style.alignItems = "center";

                            const addBtn = make("button", "+", "opd-btn");
                            addBtn.title = topTab === "stacker" ? "ベース品質の末尾に挿入" : "自由記述（英語）の末尾に挿入";
                            addBtn.style.cssText = "padding:0 5px;height:18px;line-height:16px;font-size:11px;";
                            addBtn.onclick = (e) => {
                                e.preventDefault();
                                e.stopPropagation();
                                const cleanTag = String(item.text || "").trim().replace(/^[,\s]+|[,\s]+$/g, "");
                                if (!cleanTag) return;
                                if (topTab === "stacker") {
                                    const current = String(get("quality_prompt")?.value ?? "").trim().replace(/[,\s]+$/g, "");
                                    const nextValue = current ? `${current}, ${cleanTag}` : cleanTag;
                                    qualityBuffers.stacker = nextValue;
                                    set("quality_prompt", nextValue, false);
                                } else {
                                    const current = String(get("free_tags_en")?.value ?? "").trim().replace(/[,\s]+$/g, "");
                                    const nextValue = current ? `${current}, ${cleanTag}` : cleanTag;
                                    set("free_tags_en", nextValue, false);
                                }
                                draw();
                                addBtn.textContent = "✓";
                                setTimeout(() => {
                                    if (addBtn.isConnected) addBtn.textContent = "+";
                                }, 600);
                            };

                            const labelWrap = make("label");
                            labelWrap.style.cssText = "display:flex;gap:6px;align-items:flex-start;flex:1;min-width:0;cursor:pointer;";
                            const tgl = make("input");
                            tgl.type = "checkbox";
                            tgl.checked = !disabled.has(item.key);
                            tgl.onchange = () => {
                                const next = new Set(disabled);
                                if (tgl.checked) next.delete(item.key);
                                else next.add(item.key);
                                commit(next);
                            };
                            labelWrap.append(tgl, make("span", item.text));

                            row.append(addBtn, labelWrap);
                            inner.appendChild(row);
                        }
                        group.appendChild(inner);
                    }
                    list.appendChild(group);
                }
                section.appendChild(list);
                list.scrollTop = slot.scrollTop;
                return section;
            };

            const formatDuoPosPhrase = (posLabel, fallback = "on the left") => {
                const s = String(posLabel || "").toLowerCase();
                if (s.includes("foreground left") || s.includes("手前・左")) return "In the foreground on the left";
                if (s.includes("foreground right") || s.includes("手前・右")) return "In the foreground on the right";
                if (s.includes("background left") || s.includes("奥・左")) return "In the background on the left";
                if (s.includes("background right") || s.includes("奥・右")) return "In the background on the right";
                if (s.includes("left") || s.includes("左")) return "On the left";
                if (s.includes("right") || s.includes("右")) return "On the right";
                if (s.includes("top") || s.includes("上")) return "In the upper part of the frame";
                if (s.includes("bottom") || s.includes("下")) return "In the lower part of the frame";
                return fallback === "on the right" ? "On the right" : "On the left";
            };

            const applyDuoPositionFormat = (promptText) => {
                const raw = String(promptText || "");
                if (!raw.trim() || personMode !== "2人用") return raw;

                const prefixA = formatDuoPosPhrase(get("pos_a")?.value, "on the left");
                const prefixB = formatDuoPosPhrase(get("pos_b")?.value, "on the right");

                const normalized = raw
                    .replace(/\r\n/g, "\n")
                    .replace(/[ \t]*(#\s*---[^ \r\n]*?---)[ \t]*/g, "\n$1\n");

                const lines = normalized.split("\n");
                const sections = [];
                let current = { heading: "", bodyLines: [] };

                for (const line of lines) {
                    const trimmed = line.trim();
                    if (/^#\s*---.*---$/.test(trimmed)) {
                        if (current.heading || current.bodyLines.some(l => l.trim())) {
                            sections.push(current);
                        }
                        current = { heading: trimmed, bodyLines: [] };
                    } else {
                        current.bodyLines.push(line);
                    }
                }
                if (current.heading || current.bodyLines.some(l => l.trim())) {
                    sections.push(current);
                }

                const cleanBody = (text, isCharSection, prefix) => {
                    let s = String(text || "")
                        .replace(/\bcharacter\s+[AB]\s+on\s+the\s+(?:left|right|top|bottom)(?:\s+side)?\s*,?\s*/gi, "")
                        .replace(/\bcharacter\s+[AB]\s*\([^)]*\)\s*,?\s*/gi, "")
                        .replace(/,\s*,+/g, ", ")
                        .replace(/^\s*,\s*/, "")
                        .trim();

                    if (isCharSection) {
                        s = s
                            .replace(/^(?:character\s+[AB]\s*,?\s*)+/i, "")
                            .replace(/^(?:on\s+the\s+(?:left|right)|in\s+the\s+(?:foreground|background)\s+on\s+the\s+(?:left|right)|in\s+the\s+(?:upper|lower)\s+part\s+of\s+the\s+frame)\s*,?\s*/i, "")
                            .replace(/^\s*,\s*/, "")
                            .trim();
                        return s ? `${prefix}, ${s}` : prefix;
                    }
                    return s;
                };

                const out = sections.map((sec) => {
                    const bodyText = sec.bodyLines.join("\n").trim();
                    const upper = sec.heading.toUpperCase();
                    if (upper.includes("CHARACTER A")) {
                        return `${sec.heading}\n${cleanBody(bodyText, true, prefixA)}`;
                    }
                    if (upper.includes("CHARACTER B")) {
                        return `${sec.heading}\n${cleanBody(bodyText, true, prefixB)}`;
                    }
                    const cleaned = cleanBody(bodyText, false, "");
                    return sec.heading ? (cleaned ? `${sec.heading}\n${cleaned}` : sec.heading) : cleaned;
                });

                return out.filter(Boolean).join("\n\n").trim();
            };

            const refreshLivePreview = () => {
                if (lastGenerationTopTab !== "llm") return;
                if (previewTimer) clearTimeout(previewTimer);
                const serial = ++previewSerial;
                previewTimer = setTimeout(async () => {
                    const payload = {};
                    for (const name of HIDDEN_WIDGETS) if (get(name)) payload[name] = get(name).value;
                    payload.enable_director = true;
                    payload.enable_negative = true;
                    payload.lock_final_prompt = false;
                    payload.manual_prompt_override = false;
                    payload.final_positive_prompt = "";
                    payload.live_preview = true;
                    payload.request_id = `opd-prev-${node.id || "node"}-${serial}`;
                    try {
                        const response = await api.fetchApi("/anima/director/generate_prompt", {
                            method: "POST",
                            headers: { "Content-Type": "application/json" },
                            body: JSON.stringify(payload)
                        });
                        const data = await response.json();
                        if (!response.ok || serial !== previewSerial || lastGenerationTopTab !== "llm" || generationPending) return;
                        if (get("manual_prompt_override")?.value) return;
                        const preview = applyDuoPositionFormat(String(data.positive || ""));
                        set("final_positive_prompt", preview, false);
                        const field = root.querySelector('[data-opd-generated-positive="true"]');
                        if (field && document.activeElement !== field) field.value = preview;
                    } catch (_) {}
                }, 200);
            };

            const generatePromptWithLLM = async () => {
                if (generationPending || lastGenerationTopTab !== "llm") return;
                generationPending = true;
                const serial = ++generationSerial;
                const revision = generationRevision;
                const requestId = `opd-${node.id || "node"}-${Date.now()}-${serial}`;
                set("lock_final_prompt", false, false);
                status.textContent = "LLMで英語プロンプトを生成しています…";
                draw();

                const payload = {};
                for (const name of HIDDEN_WIDGETS) if (get(name)) payload[name] = get(name).value;
                payload.enable_director = true;
                payload.enable_negative = true;
                payload.lock_final_prompt = false;
                payload.final_positive_prompt = "";
                payload.manual_prompt_override = false;
                payload.live_preview = false;
                payload.request_id = requestId;

                try {
                    const response = await api.fetchApi("/anima/director/generate_prompt", {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify(payload)
                    });
                    const data = await response.json();
                    if (!response.ok) throw new Error(data.error || `HTTP ${response.status}`);
                    if (generationRevision !== revision || lastGenerationTopTab !== "llm") return;
                    let positive = typeof data.positive === "string" ? data.positive.trim() : "";
                    if (!positive) throw new Error("生成されたポジティブプロンプトが空です。");
                    positive = applyDuoPositionFormat(positive);

                    set("scene_translation_source", data.scene_translation_source || "", false);
                    set("scene_translation_text", data.scene_translation_text || "", false);
                    set("duo_translation_source", data.duo_translation_source || "", false);
                    set("duo_translation_json", data.duo_translation_json || "{}", false);
                    set("manual_prompt_override", !!get("convert_all_to_natural")?.value, false);
                    set("final_positive_prompt", positive, false);
                    set("lock_final_prompt", true, false);
                    status.textContent = "プロンプト生成完了！Queueでそのまま実行できます。";
                } catch (err) {
                    status.textContent = `生成エラー: ${err.message}`;
                } finally {
                    generationPending = false;
                    draw();
                }
            };

            const loadLoraFavorites = async () => {
                try {
                    const res = await api.fetchApi("/omni/director/lora_favorites", { cache: "no-store" });
                    if (res.ok) {
                        const data = await res.json();
                        if (data.success && data.favorites) {
                            loraFavorites = {
                                lycoris: data.favorites.lycoris || {},
                                loras: data.favorites.loras || {},
                            };
                        }
                    }
                } catch (_) {}
            };

            const loadModelsAndPresets = async () => {
                try {
                    const [mRes] = await Promise.all([
                        api.fetchApi("/omni/director/models_list", { cache: "no-store" }),
                        refreshCharacterPresetLists(),
                        loadLoraFavorites()
                    ]);
                    if (mRes.ok) availableModels = await mRes.json();
                    draw();
                } catch (_) {}
            };

            const openVisualModelModal = (sectionKey, titleText, itemsList, kindForPreview) => {
                const llState = readLoraLycorisState();
                const selectedSet = new Set();

                const backdrop = make("div", undefined, "opd-vis-backdrop");
                const modal = make("div", undefined, "opd-vis-modal");

                const head = make("div", undefined, "opd-vis-head");
                const hTitle = make("div", `${titleText} - ヴィジュアルモード選択（複数選択可）`);
                hTitle.style.cssText = "font-size:12px;font-weight:700;color:#fff;";
                const closeTop = make("button", "✕ 閉じる", "opd-btn");
                head.append(hTitle, closeTop);

                const grid = make("div", undefined, "opd-vis-grid");
                const countLbl = make("span", "選択中: 0 件", "opd-hint");
                countLbl.style.fontSize = "11px";

                const updateCount = () => {
                    countLbl.textContent = `選択中: ${selectedSet.size} 件`;
                    confirmBtn.disabled = selectedSet.size === 0;
                    confirmBtn.textContent = `選択した ${selectedSet.size} 件を追加`;
                };

                if (!itemsList || !itemsList.length) {
                    const empty = make("div", "表示できるモデルが見つかりません。", "opd-hint");
                    empty.style.gridColumn = "1 / -1";
                    grid.appendChild(empty);
                } else {
                    for (const item of itemsList) {
                        const card = make("div", undefined, "opd-vis-card");
                        card.title = item.name;

                        const chk = make("div", "", "opd-vis-chk");
                        const cap = make("div", item.display_name, "opd-vis-caption");

                        if (item.has_preview) {
                            const img = document.createElement("img");
                            img.src = `/omni/director/model_preview?kind=${encodeURIComponent(kindForPreview)}&name=${encodeURIComponent(item.name)}`;
                            img.loading = "lazy";
                            img.onerror = () => {
                                img.remove();
                                card.insertBefore(make("div", item.display_name, "opd-vis-noimg"), chk);
                            };
                            card.appendChild(img);
                        } else {
                            card.appendChild(make("div", item.display_name, "opd-vis-noimg"));
                        }

                        card.append(chk, cap);

                        card.onclick = () => {
                            if (selectedSet.has(item.name)) {
                                selectedSet.delete(item.name);
                                card.classList.remove("selected");
                                chk.textContent = "";
                            } else {
                                selectedSet.add(item.name);
                                card.classList.add("selected");
                                chk.textContent = "✓";
                            }
                            updateCount();
                        };

                        grid.appendChild(card);
                    }
                }

                const foot = make("div", undefined, "opd-vis-foot");
                const cancelBtn = make("button", "キャンセル", "opd-btn");
                const confirmBtn = make("button", "選択した 0 件を追加", "opd-btn primary");
                confirmBtn.disabled = true;

                const cleanup = () => backdrop.remove();
                backdrop.onclick = (e) => {
                    if (e.target === backdrop) e.stopPropagation();
                };
                closeTop.onclick = cleanup;
                cancelBtn.onclick = cleanup;

                confirmBtn.onclick = () => {
                    for (const modelName of selectedSet) {
                        llState[sectionKey].push({
                            id: `${sectionKey}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
                            name: modelName,
                            strength: 1.0,
                            enabled: true,
                            trigger: getAutoTriggersForModel(sectionKey, modelName)
                        });
                    }
                    saveLoraLycorisState(llState);
                    cleanup();
                    draw();
                };

                const rightBtns = make("div");
                rightBtns.style.cssText = "display:flex;gap:8px;";
                rightBtns.append(cancelBtn, confirmBtn);
                foot.append(countLbl, rightBtns);

                modal.append(head, grid, foot);
                backdrop.appendChild(modal);
                document.body.appendChild(backdrop);
            };

            const renderLoraLycorisTab = () => {
                const llState = readLoraLycorisState();
                const destLabel = lastGenerationTopTab === "normal" ? "［ポジティブプロンプト］" : "［品質・スタイル］";

                const bulkTransferBtn = make("button", "選択中のトリガーワードを一括転記", "opd-btn");
                bulkTransferBtn.style.cssText = "width:100%;padding:8px 12px;font-size:11px;";
                bulkTransferBtn.onclick = () => {
                    const triggers = [];
                    for (const item of [...llState.lycoris, ...llState.loras]) {
                        if (item.enabled !== false && item.trigger && item.trigger.trim()) {
                            triggers.push(item.trigger.trim());
                        }
                    }
                    if (!triggers.length) {
                        alert("有効化されているLyCORIS / LoRAにトリガーワードが入力されていません。");
                        return;
                    }
                    const added = appendTriggerWords(triggers.join(", "));
                    alert(added ? `選択中のトリガーワードを${destLabel}に一括転記しました！` : `すべてのトリガーワードは既に${destLabel}に含まれています。`);
                };
                body.appendChild(bulkTransferBtn);

                const buildModelSection = (sectionKey, titleText, badgeClass, modelOptions, visualItems, fallbackToLora, previewKind, isCollapsed, onToggleCollapse) => {
                    const card = make("div", undefined, "opd-card");
                    const head = make("div", undefined, `opd-heading${isCollapsed ? " collapsed" : ""}`);
                    head.append(make("span", titleText));

                    const rightGroup = make("div", undefined, "opd-heading-right");

                    const foldBtn = make("button", isCollapsed ? "▼" : "▲", "opd-fold-btn");
                    foldBtn.title = isCollapsed ? "開く" : "閉じる";
                    foldBtn.onclick = onToggleCollapse;

                    if (!isCollapsed) {
                        const favMap = loraFavorites[sectionKey] || {};
                        const favNames = Object.keys(favMap).sort((a, b) => a.localeCompare(b, "ja"));
                        let curFav = selectedFavoriteName[sectionKey] || "";
                        if (curFav && !Object.prototype.hasOwnProperty.call(favMap, curFav)) {
                            curFav = "";
                            selectedFavoriteName[sectionKey] = "";
                        }

                        const favSel = make("select", undefined, "opd-fav-select");
                        favSel.title = "お気に入りから呼び出し";
                        favSel.appendChild(new Option(favNames.length ? "お気に入り選択..." : "お気に入りなし", ""));
                        for (const fn of favNames) {
                            favSel.appendChild(new Option(fn, fn));
                        }
                        favSel.value = curFav;
                        favSel.onchange = () => {
                            const picked = favSel.value;
                            selectedFavoriteName[sectionKey] = picked;
                            if (!picked || !Array.isArray(favMap[picked])) {
                                draw();
                                return;
                            }
                            const cloned = favMap[picked].map((it, idx) => ({
                                id: `${sectionKey}_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 6)}`,
                                name: String(it.name || ""),
                                strength: Number.isFinite(parseFloat(it.strength)) ? parseFloat(it.strength) : 1.0,
                                enabled: it.enabled !== false,
                                trigger: String(it.trigger || ""),
                            }));
                            llState[sectionKey] = cloned;
                            saveLoraLycorisState(llState);
                            draw();
                        };

                        const favSaveBtn = make("button", "お気に入り登録", "opd-btn fav");
                        favSaveBtn.title = "現在の設定をお気に入り登録";
                        favSaveBtn.onclick = async () => {
                            const defaultName = curFav || "";
                            const inputName = window.prompt("お気に入り名を入力してください", defaultName);
                            if (inputName === null) return;
                            const cleanName = inputName.trim();
                            if (!cleanName) {
                                alert("お気に入り名を入力してください。");
                                return;
                            }
                            const snapshot = (llState[sectionKey] || []).map((it, idx) => ({
                                id: it.id || `${sectionKey}_${idx}`,
                                name: String(it.name || ""),
                                strength: Number.isFinite(parseFloat(it.strength)) ? parseFloat(it.strength) : 1.0,
                                enabled: it.enabled !== false,
                                trigger: String(it.trigger || ""),
                            }));
                            let overwrite = false;
                            if (Object.prototype.hasOwnProperty.call(favMap, cleanName)) {
                                if (!window.confirm(`「${cleanName}」は既に存在します。上書きしますか？`)) return;
                                overwrite = true;
                            }
                            try {
                                const res = await api.fetchApi("/omni/director/lora_favorites", {
                                    method: "POST",
                                    headers: { "Content-Type": "application/json" },
                                    body: JSON.stringify({
                                        action: "save",
                                        section: sectionKey,
                                        name: cleanName,
                                        items: snapshot,
                                        overwrite,
                                    }),
                                });
                                const data = await res.json();
                                if (!res.ok || !data.success) {
                                    throw new Error(data.error || `HTTP ${res.status}`);
                                }
                                loraFavorites = {
                                    lycoris: data.favorites?.lycoris || loraFavorites.lycoris,
                                    loras: data.favorites?.loras || loraFavorites.loras,
                                };
                                selectedFavoriteName[sectionKey] = cleanName;
                                draw();
                            } catch (err) {
                                alert(`お気に入り登録エラー: ${err.message}`);
                            }
                        };

                        rightGroup.append(favSel, favSaveBtn);

                        if (curFav) {
                            const renameBtn = make("button", "名前変更", "opd-btn");
                            renameBtn.title = "選択中のお気に入り名を変更";
                            renameBtn.onclick = async () => {
                                const nextNameRaw = window.prompt("新しいお気に入り名を入力してください", curFav);
                                if (nextNameRaw === null) return;
                                const nextName = nextNameRaw.trim();
                                if (!nextName) {
                                    alert("新しい名前を入力してください。");
                                    return;
                                }
                                if (nextName === curFav) return;
                                try {
                                    const res = await api.fetchApi("/omni/director/lora_favorites", {
                                        method: "POST",
                                        headers: { "Content-Type": "application/json" },
                                        body: JSON.stringify({
                                            action: "rename",
                                            section: sectionKey,
                                            old_name: curFav,
                                            new_name: nextName,
                                        }),
                                    });
                                    const data = await res.json();
                                    if (!res.ok || !data.success) {
                                        throw new Error(data.error || `HTTP ${res.status}`);
                                    }
                                    loraFavorites = {
                                        lycoris: data.favorites?.lycoris || loraFavorites.lycoris,
                                        loras: data.favorites?.loras || loraFavorites.loras,
                                    };
                                    selectedFavoriteName[sectionKey] = nextName;
                                    draw();
                                } catch (err) {
                                    alert(`名前変更エラー: ${err.message}`);
                                }
                            };

                            const delFavBtn = make("button", "削除", "opd-btn danger");
                            delFavBtn.title = "選択中のお気に入りを削除";
                            delFavBtn.onclick = async () => {
                                if (!window.confirm(`お気に入り「${curFav}」を削除しますか？`)) return;
                                try {
                                    const res = await api.fetchApi("/omni/director/lora_favorites", {
                                        method: "POST",
                                        headers: { "Content-Type": "application/json" },
                                        body: JSON.stringify({
                                            action: "delete",
                                            section: sectionKey,
                                            name: curFav,
                                        }),
                                    });
                                    const data = await res.json();
                                    if (!res.ok || !data.success) {
                                        throw new Error(data.error || `HTTP ${res.status}`);
                                    }
                                    loraFavorites = {
                                        lycoris: data.favorites?.lycoris || loraFavorites.lycoris,
                                        loras: data.favorites?.loras || loraFavorites.loras,
                                    };
                                    selectedFavoriteName[sectionKey] = "";
                                    draw();
                                } catch (err) {
                                    alert(`削除エラー: ${err.message}`);
                                }
                            };

                            rightGroup.append(renameBtn, delFavBtn);
                        }

                        const visBtn = make("button", "ヴィジュアルモード選択", "opd-btn");
                        visBtn.onclick = () => {
                            const listForModal = visualItems && visualItems.length
                                ? visualItems
                                : (fallbackToLora ? availableModels.lora_items : []);
                            const pKind = (visualItems && visualItems.length) ? previewKind : "loras";
                            openVisualModelModal(sectionKey, titleText, listForModal, pKind);
                        };
                        rightGroup.appendChild(visBtn);
                    }

                    rightGroup.appendChild(foldBtn);
                    head.appendChild(rightGroup);
                    card.appendChild(head);

                    if (isCollapsed) {
                        body.appendChild(card);
                        return;
                    }

                    const sel = make("select");
                    sel.style.cssText = "width:100%;background:#16181d;color:#e6e6e6;border:1px solid #353b47;border-radius:6px;padding:6px 8px;font-size:11px;";
                    const listToUse = modelOptions.length ? modelOptions : (fallbackToLora ? availableModels.loras : []);
                    sel.appendChild(new Option(listToUse.length ? "プルダウンから選択して追加..." : "該当モデルが見つかりません", ""));
                    for (const fn of listToUse) sel.appendChild(new Option(fn, fn));

                    sel.onchange = () => {
                        if (!sel.value) return;
                        const chosen = sel.value;
                        llState[sectionKey].push({
                            id: `${sectionKey}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
                            name: chosen,
                            strength: 1.0,
                            enabled: true,
                            trigger: getAutoTriggersForModel(sectionKey, chosen)
                        });
                        saveLoraLycorisState(llState);
                        draw();
                    };
                    card.appendChild(sel);

                    const itemsArr = llState[sectionKey];
                    if (itemsArr.length) {
                        itemsArr.forEach((item, idx) => {
                            const rowCard = make("div", undefined, `opd-lora-item ${badgeClass}${item.enabled === false ? " off" : ""}`);
                            const top = make("div", undefined, "opd-lora-top");

                            const tgl = make("input");
                            tgl.type = "checkbox";
                            tgl.checked = item.enabled !== false;
                            tgl.title = "ON / OFF 切り替え";
                            tgl.style.accentColor = sectionKey === "lycoris" ? "#a855f7" : "#3b82f6";
                            tgl.onchange = () => {
                                item.enabled = tgl.checked;
                                saveLoraLycorisState(llState);
                                draw();
                            };

                            const nameEl = make("div", item.name, "opd-lora-name");
                            nameEl.title = item.name;

                            const strWrap = make("div", undefined, "opd-str-wrap");
                            const strLbl = make("span", "強度:", "opd-str-label");
                            const strInp = make("input", undefined, "opd-str-box");
                            strInp.type = "number";
                            strInp.step = "0.05";
                            strInp.min = "-5";
                            strInp.max = "5";
                            strInp.value = formatStrength2(item.strength ?? 1.0);
                            strInp.oninput = () => {
                                const v = parseFloat(strInp.value);
                                item.strength = Number.isFinite(v) ? v : 1.0;
                                saveLoraLycorisState(llState);
                            };
                            strInp.onblur = () => {
                                strInp.value = formatStrength2(item.strength ?? 1.0);
                            };
                            strWrap.append(strLbl, strInp);

                            const delBtn = make("button", "削除", "opd-btn danger");
                            delBtn.style.padding = "3px 7px";
                            delBtn.onclick = () => {
                                llState[sectionKey].splice(idx, 1);
                                saveLoraLycorisState(llState);
                                draw();
                            };

                            top.append(tgl, nameEl, strWrap, delBtn);

                            const bottom = make("div", undefined, "opd-lora-bottom");
                            const trigInp = make("input", undefined, "opd-lora-trig");
                            trigInp.type = "text";
                            trigInp.placeholder = "トリガーワードを入力（カンマ区切り）";
                            trigInp.value = String(item.trigger || "");
                            trigInp.oninput = () => {
                                item.trigger = trigInp.value;
                                saveLoraLycorisState(llState);
                            };

                            const transBtn = make("button", "＋ 転記", "opd-btn");
                            transBtn.title = `このトリガーワードを${destLabel}の末尾に転記`;
                            transBtn.onclick = () => {
                                if (!trigInp.value.trim()) {
                                    alert("トリガーワードを入力してください。");
                                    return;
                                }
                                const ok = appendTriggerWords(trigInp.value);
                                transBtn.textContent = ok ? "✓ 転記済" : "済";
                                setTimeout(() => { if (transBtn.isConnected) transBtn.textContent = "＋ 転記"; }, 900);
                            };

                            bottom.append(trigInp, transBtn);
                            rowCard.append(top, bottom);
                            card.appendChild(rowCard);
                        });
                    }
                    body.appendChild(card);
                };

                buildModelSection(
                    "lycoris",
                    "LyCORISを読み込む",
                    "lyco",
                    availableModels.lycoris,
                    availableModels.lycoris_items,
                    true,
                    "lycoris",
                    lycorisCollapsed,
                    () => { lycorisCollapsed = !lycorisCollapsed; draw(); }
                );
                buildModelSection(
                    "loras",
                    "LoRAを読み込む",
                    "lora",
                    availableModels.loras,
                    availableModels.lora_items,
                    false,
                    "loras",
                    loraCollapsed,
                    () => { loraCollapsed = !loraCollapsed; draw(); }
                );
            };

            const askFilename = (title, defaultValue) => new Promise((resolve) => {
                const backdrop = make("div", undefined, "opd-vis-backdrop");
                const box = make("div");
                box.style.cssText = "width:340px;max-width:92vw;background:#0a0b0e;border:1px solid #5b7089;border-radius:8px;padding:14px;display:flex;flex-direction:column;gap:10px;box-sizing:border-box;";

                const lbl = make("div", title);
                lbl.style.cssText = "font-size:12px;font-weight:700;color:#eef2f7;";

                const inp = make("input");
                inp.type = "text";
                inp.value = defaultValue;
                inp.style.cssText = "width:100%;box-sizing:border-box;background:#16181d;color:#e6e6e6;border:1px solid #353b47;border-radius:6px;padding:7px 8px;font:11px Consolas,monospace;outline:none;";

                const row = make("div");
                row.style.cssText = "display:flex;gap:8px;justify-content:flex-end;";
                const cancel = make("button", "キャンセル", "opd-btn");
                const ok = make("button", "保存", "opd-btn primary");

                let done = false;
                const finish = (v) => {
                    if (done) return;
                    done = true;
                    backdrop.remove();
                    resolve(v);
                };

                cancel.onclick = () => finish(null);
                ok.onclick = () => finish(inp.value);
                backdrop.onclick = (e) => { if (e.target === backdrop) e.stopPropagation(); };
                inp.onkeydown = (e) => {
                    if (e.key === "Enter") finish(inp.value);
                    if (e.key === "Escape") finish(null);
                };

                row.append(cancel, ok);
                box.append(lbl, inp, row);
                backdrop.appendChild(box);
                document.body.appendChild(backdrop);
                inp.focus();
                inp.select();
            });

            const renderPresetCreatorTab = () => {
                const extProvider = () => {
                    const p = String(get("llm_provider")?.value || "Ollama (Local)");
                    return p === "None (Raw Tag)" ? (lastProvider || "Ollama (Local)") : p;
                };
                const extApiKey = () => String(get("llm_api_key")?.value || "");
                const extModel = () => String(get("llm_model")?.value || "");

                const subBar = make("div", undefined, "opd-ext-tabs");
                for (const [subId, subLbl] of [["input", "入力・抽出"], ["review", "分類を確認・編集"], ["pair", "ペア比較・調整"]]) {
                    const b = make("button", subLbl);
                    if (extSubTab === subId) b.classList.add("active");
                    b.onclick = () => {
                        extSubTab = subId;
                        if (subId === "pair") refreshCharacterPresetLists().then(draw);
                        else draw();
                    };
                    subBar.appendChild(b);
                }
                body.appendChild(subBar);

                if (extSubTab === "input") {
                    const card = make("div", undefined, "opd-card");
                    card.style.flex = "1";
                    const ta = make("textarea");
                    ta.style.cssText = "flex:1;min-height:140px;font-family:Consolas,monospace;resize:none;";
                    ta.placeholder = "キャラクターの全身プロンプトをカンマ区切りで入力";
                    ta.value = extRawPrompt;
                    ta.oninput = () => { extRawPrompt = ta.value; };
                    addField(card, "全身キャラクタープロンプト", ta);

                    card.appendChild(make(
                        "div",
                        "［分類を実行］を押すとLLMがタグを自動分類し、完了後に［分類を確認・編集］タブへ自動で移動します。再実行してもロック済み（🔒）の手動修正は保護されます。",
                        "opd-hint"
                    ));

                    const runBtn = make("button", extClassifying ? "⏳ LLMで分類中..." : "分類を実行", "opd-btn primary big");
                    runBtn.disabled = extClassifying;
                    runBtn.onclick = async () => {
                        if (extClassifying) return;
                        const promptText = extRawPrompt.trim();
                        if (!promptText) {
                            alert("全身キャラクタープロンプトを入力してください。");
                            ta.focus();
                            return;
                        }
                        extClassifying = true;
                        draw();
                        try {
                            const json = await postLlmJson("/anima/extractor/classify", {
                                character_prompt: promptText,
                                llm_provider: extProvider(),
                                llm_api_key: extApiKey(),
                                llm_model: extModel()
                            });
                            if (json.formatted_text) {
                                const incoming = normalizeExtractorJson(json.formatted_text);
                                if (extDirty && extData && !confirm("未保存の手動編集があります。新しいLLM分類結果で置き換えますか？")) {
                                    return;
                                }
                                if (extData) {
                                    const protectedTags = extData.tags.filter(t => t.locked);
                                    for (const old of protectedTags) {
                                        const matching = incoming.tags.find(t => t.text === old.text);
                                        if (matching) {
                                            matching.category = old.category;
                                            matching.locked = true;
                                        }
                                    }
                                }
                                extData = incoming;
                                extDirty = false;
                                extFilter = "all";
                                extSubTab = "review";
                            }
                        } catch (err) {
                            alert(`分類エラー: ${err.message}`);
                        } finally {
                            extClassifying = false;
                            draw();
                        }
                    };
                    card.appendChild(runBtn);
                    body.appendChild(card);
                    return;
                }

                if (extSubTab === "review") {
                    const toolbar = make("div");
                    toolbar.style.cssText = "display:flex;flex-wrap:wrap;align-items:center;gap:5px;flex-shrink:0;";

                    const fSel = make("select");
                    fSel.style.cssText = "flex:1;min-width:110px;background:#16181d;color:#e6e6e6;border:1px solid #353b47;border-radius:6px;padding:5px;font-size:11px;";
                    fSel.appendChild(new Option("全分類", "all"));
                    for (const [val, name] of CHARACTER_CATEGORIES) fSel.appendChild(new Option(name, val));
                    fSel.value = extFilter;
                    fSel.onchange = () => { extFilter = fSel.value; draw(); };

                    const cntSpan = make("span", extData ? `${extData.tags.length}タグ` : "0件", "opd-hint");
                    const addBtn = make("button", "＋ タグ追加", "opd-btn");
                    addBtn.onclick = () => {
                        if (!extData) extData = { format: "anima_character_v2", version: 2, tags: [], original_prompt: extRawPrompt };
                        extData.tags.push({ id: extData.tags.length, text: "", category: extFilter === "all" ? "other" : extFilter, locked: false });
                        extDirty = true;
                        draw();
                    };

                    const jsonInp = document.createElement("input");
                    jsonInp.type = "file";
                    jsonInp.accept = ".json,application/json";
                    jsonInp.style.display = "none";
                    jsonInp.onchange = async () => {
                        const file = jsonInp.files?.[0];
                        if (!file) return;
                        try {
                            const raw = await file.text();
                            const incoming = normalizeExtractorJson(raw.replace(/^\uFEFF/, ""));
                            if (extDirty && !confirm("未保存の編集を破棄して読み込みますか？")) return;
                            extData = incoming;
                            extDirty = false;
                            extFilter = "all";
                            draw();
                        } catch (err) {
                            alert(`読込失敗: ${err.message}`);
                        } finally {
                            jsonInp.value = "";
                        }
                    };
                    const importBtn = make("button", "JSON読込", "opd-btn");
                    importBtn.onclick = () => { jsonInp.value = ""; jsonInp.click(); };

                    toolbar.append(fSel, cntSpan, addBtn, importBtn, jsonInp);
                    body.appendChild(toolbar);

                    const sourceCoverage = () => {
                        if (!extData) return "";
                        const original = (extData.original_prompt || "").split(/[,、\n]+/).map(s => s.trim()).filter(Boolean);
                        const texts = new Set(extData.tags.map(t => t.text.trim().toLocaleLowerCase()));
                        const excluded = new Set(["1girl", "1boy", "solo", "masterpiece", "best quality", "amazing quality", "absurdres", "highres", "newest", "anime style", "very aesthetic"]);
                        const missing = original.filter(t => !excluded.has(t.toLowerCase()) && !texts.has(t.toLocaleLowerCase()));
                        return missing.length ? `元タグの未保持: ${missing.length}件（${missing.slice(0, 3).join(" / ")}${missing.length > 3 ? "…" : ""}）` : "元タグの保持チェック: OK";
                    };

                    const noticeEl = make("div", "", "opd-hint");
                    noticeEl.textContent = !extData
                        ? "未分類：［入力・抽出］で分類を実行するか、JSONを読み込んでください。"
                        : `${extDirty ? "● 手動編集あり（未保存） / " : ""}${sourceCoverage()}`;
                    body.appendChild(noticeEl);

                    const listEl = make("div");
                    listEl.style.cssText = "flex:1;min-height:140px;overflow-y:auto;border:1px solid #303843;border-radius:6px;padding:5px;background:#08090c;";
                    if (extData) {
                        const visible = extData.tags.map((tag, index) => ({ tag, index })).filter(({ tag }) => extFilter === "all" || tag.category === extFilter);
                        visible.forEach(({ tag, index }, vIdx) => {
                            const row = make("div");
                            row.style.cssText = "display:flex;gap:4px;align-items:center;padding:4px 2px;border-bottom:1px solid #242932;";

                            const tInp = make("input");
                            tInp.style.cssText = "flex:1;min-width:0;background:#16181d;color:#eee;border:1px solid #353b47;border-radius:5px;padding:5px 6px;font-size:11px;";
                            tInp.value = tag.text;
                            tInp.oninput = () => { tag.text = tInp.value; extDirty = true; };

                            const cSel = make("select");
                            cSel.style.cssText = "width:108px;flex:0 0 108px;background:#16181d;color:#eee;border:1px solid #353b47;border-radius:5px;padding:4px;font-size:10px;";
                            for (const [val, name] of CHARACTER_CATEGORIES) cSel.appendChild(new Option(name, val));
                            cSel.value = tag.category;
                            cSel.onchange = () => { tag.category = cSel.value; extDirty = true; draw(); };

                            const lockBtn = make("button", tag.locked ? "🔒" : "🔓", "opd-btn");
                            lockBtn.style.padding = "4px 6px";
                            lockBtn.title = "手動修正を保護するロック";
                            lockBtn.onclick = () => { tag.locked = !tag.locked; extDirty = true; draw(); };

                            const upBtn = make("button", "▲", "opd-btn");
                            upBtn.style.padding = "4px 5px";
                            upBtn.disabled = vIdx === 0;
                            upBtn.onclick = () => {
                                const targetIdx = visible[vIdx - 1].index;
                                [extData.tags[targetIdx], extData.tags[index]] = [extData.tags[index], extData.tags[targetIdx]];
                                extDirty = true;
                                draw();
                            };

                            const downBtn = make("button", "▼", "opd-btn");
                            downBtn.style.padding = "4px 5px";
                            downBtn.disabled = vIdx === visible.length - 1;
                            downBtn.onclick = () => {
                                const targetIdx = visible[vIdx + 1].index;
                                [extData.tags[index], extData.tags[targetIdx]] = [extData.tags[targetIdx], extData.tags[index]];
                                extDirty = true;
                                draw();
                            };

                            const delBtn = make("button", "×", "opd-btn danger");
                            delBtn.style.padding = "4px 6px";
                            delBtn.onclick = () => { extData.tags.splice(index, 1); extDirty = true; draw(); };

                            row.append(tInp, cSel, lockBtn, upBtn, downBtn, delBtn);
                            listEl.appendChild(row);
                        });
                    }
                    body.appendChild(listEl);

                    const footer = make("div");
                    footer.style.cssText = "display:flex;gap:6px;flex-shrink:0;";

                    const saveBtn = make("button", "プリセットを保存", "opd-btn primary");
                    saveBtn.style.flex = "1";
                    saveBtn.onclick = async () => {
                        if (!extData || !extData.tags.length) {
                            alert("分類結果がありません。先に分類を実行してください。");
                            return;
                        }
                        if (extData.tags.some(t => !t.text.trim())) {
                            alert("空欄のタグがあります。修正または削除してください。");
                            return;
                        }
                        const missing = sourceCoverage();
                        if (missing.startsWith("元タグの未保持") && !confirm(`${missing}\nこのまま保存しますか？`)) return;

                        let filename = (await askFilename("charactersフォルダへ保存するファイル名", "anima_character.json"))?.trim();
                        if (!filename) return;
                        if (!filename.toLowerCase().endsWith(".json")) filename += ".json";

                        const content = JSON.stringify({
                            ...extData,
                            tags: extData.tags.map((t, id) => ({ ...t, id }))
                        }, null, 2);

                        try {
                            const response = await api.fetchApi("/anima/save_character", {
                                method: "POST",
                                headers: { "Content-Type": "application/json" },
                                body: JSON.stringify({ filename, content })
                            });
                            const result = await response.json();
                            if (!response.ok || !result.success) throw Error(result.error || `HTTP ${response.status}`);
                            extDirty = false;
                            await refreshCharacterPresetLists();
                            draw();
                            alert(`保存完了: ${result.filename}`);
                        } catch (err) {
                            alert(`保存失敗: ${err.message}`);
                        }
                    };

                    const promptViewBtn = make("button", "プロンプト表示", "opd-btn");
                    promptViewBtn.onclick = () => {
                        if (!extData || !Array.isArray(extData.tags)) {
                            alert("分類結果がありません。");
                            return;
                        }
                        const flatPrompt = extData.tags.map(t => String(t.text ?? "").replace(/[\r\n]+/g, " ").trim()).filter(Boolean).join(", ");
                        const dialog = make("div");
                        dialog.style.cssText = "position:absolute;inset:42px 10px 10px;background:#0a0b0e;border:1px solid #5b7089;border-radius:8px;padding:10px;display:flex;flex-direction:column;gap:8px;z-index:30;";

                        const topBar = make("div");
                        topBar.style.cssText = "display:flex;align-items:center;justify-content:space-between;gap:6px;";
                        const copyBtn = make("button", "📋 コピー", "opd-btn primary");
                        copyBtn.onclick = async () => {
                            try {
                                await navigator.clipboard.writeText(flatPrompt);
                                copyBtn.textContent = "✓ コピー完了";
                                setTimeout(() => { if (copyBtn.isConnected) copyBtn.textContent = "📋 コピー"; }, 1400);
                            } catch (_) {
                                pArea.select();
                                document.execCommand("copy");
                            }
                        };
                        topBar.append(make("span", "現在のプロンプト（カンマ区切り）", "opd-character-title"), copyBtn);

                        const pArea = make("textarea");
                        pArea.readOnly = true;
                        pArea.style.cssText = "flex:1;background:#050608;color:#dbe4ee;border:1px solid #303843;border-radius:6px;padding:8px;font:11px/1.6 Consolas,monospace;resize:none;";
                        pArea.value = flatPrompt;

                        const closeBtn = make("button", "閉じる", "opd-btn");
                        closeBtn.onclick = () => dialog.remove();

                        dialog.append(topBar, pArea, closeBtn);
                        root.appendChild(dialog);
                    };

                    footer.append(saveBtn, promptViewBtn);
                    body.appendChild(footer);
                    return;
                }

                if (extSubTab === "pair") {
                    const headerGrid = make("div");
                    headerGrid.style.cssText = "display:grid;grid-template-columns:1fr 1fr;gap:7px;flex-shrink:0;";

                    const buildSideBox = (sideKey, titleText, colorHex) => {
                        const box = make("div", undefined, "opd-card");
                        box.style.padding = "7px";
                        const top = make("div");
                        top.style.cssText = "display:flex;justify-content:space-between;align-items:center;";
                        const st = pairState[sideKey];
                        const infoTxt = st.data ? `${st.dirty ? "● " : ""}${st.data.tags.length}タグ` : "未読込";
                        const bdg = make("span", titleText);
                        bdg.style.cssText = `font-weight:700;color:${colorHex};font-size:11px;`;
                        top.append(bdg, make("span", infoTxt, "opd-hint"));

                        const row = make("div");
                        row.style.cssText = "display:flex;gap:4px;align-items:center;";
                        const sel = make("select");
                        sel.style.cssText = "flex:1;min-width:0;background:#16181d;color:#e6e6e6;border:1px solid #353b47;border-radius:5px;padding:4px;font-size:10px;";
                        sel.appendChild(new Option("プリセット選択...", ""));
                        for (const fn of characterFilesList) sel.appendChild(new Option(fn, fn));
                        if (st.filename && characterFilesList.includes(st.filename)) sel.value = st.filename;

                        sel.onchange = async () => {
                            if (!sel.value) return;
                            try {
                                const res = await api.fetchApi(`/anima/extractor/get_character?filename=${encodeURIComponent(sel.value)}`, { cache: "no-store" });
                                const json = await res.json();
                                if (!res.ok || !json.success) throw Error(json.error || `HTTP ${res.status}`);
                                pairState[sideKey] = { data: normalizeExtractorJson(json.data), filename: json.filename, dirty: false };
                                pairState.pairs = [];
                                draw();
                            } catch (err) {
                                alert(`読込失敗: ${err.message}`);
                            }
                        };

                        const refB = make("button", "↻", "opd-btn");
                        refB.style.padding = "4px 6px";
                        refB.onclick = () => refreshCharacterPresetLists().then(draw);

                        const fInp = document.createElement("input");
                        fInp.type = "file";
                        fInp.accept = ".json,application/json";
                        fInp.style.display = "none";
                        fInp.onchange = async () => {
                            const f = fInp.files?.[0];
                            if (!f) return;
                            try {
                                const txt = await f.text();
                                pairState[sideKey] = { data: normalizeExtractorJson(txt.replace(/^\uFEFF/, "")), filename: f.name, dirty: false };
                                pairState.pairs = [];
                                draw();
                            } catch (err) {
                                alert(`読込失敗: ${err.message}`);
                            } finally {
                                fInp.value = "";
                            }
                        };
                        const loadB = make("button", "読込", "opd-btn");
                        loadB.style.padding = "4px 6px";
                        loadB.onclick = () => { fInp.value = ""; fInp.click(); };

                        row.append(sel, refB, loadB, fInp);
                        box.append(top, row);
                        return box;
                    };

                    headerGrid.append(
                        buildSideBox("a", "キャラクターA", "#78b4e8"),
                        buildSideBox("b", "キャラクターB", "#e8a078")
                    );
                    body.appendChild(headerGrid);

                    const actBar = make("div");
                    actBar.style.cssText = "display:flex;flex-wrap:wrap;gap:4px;align-items:center;flex-shrink:0;";

                    const cmpBtn = make("button", pairState.comparing ? "⏳ 解析中..." : "🔍 重複・競合を比較解析", "opd-btn primary");
                    cmpBtn.disabled = pairState.comparing;
                    cmpBtn.onclick = async () => {
                        if (!pairState.a.data || !pairState.b.data) {
                            alert("キャラクターAとBの両方のJSONを読み込んでください。");
                            return;
                        }
                        pairState.comparing = true;
                        pairState.notice = "AとBのタグを比較解析しています…";
                        draw();
                        try {
                            const json = await postLlmJson("/anima/extractor/compare_pair", {
                                tags_a: pairState.a.data.tags,
                                tags_b: pairState.b.data.tags,
                                llm_provider: extProvider(),
                                llm_api_key: extApiKey(),
                                llm_model: extModel()
                            });
                            pairState.pairs = (json.pairs || []).map(p => ({
                                ...p,
                                alt_a: stripWeights(p.alt_a),
                                alt_b: stripWeights(p.alt_b),
                                checked: true,
                                applied_a: false,
                                applied_b: false
                            }));
                            pairState.notice = pairState.pairs.length
                                ? `検出完了: ${pairState.pairs.length}件の重複・競合候補が見つかりました。`
                                : "重複・競合するタグは見つかりませんでした。";
                        } catch (err) {
                            pairState.notice = `解析エラー: ${err.message}`;
                            alert(`比較解析エラー: ${err.message}`);
                        } finally {
                            pairState.comparing = false;
                            draw();
                        }
                    };

                    const rephraseSide = async (pair, side) => {
                        const isA = side === "a";
                        const targetTag = isA ? pairState.a.data?.tags[pair.index_a] : pairState.b.data?.tags[pair.index_b];
                        const otherTag = isA ? pairState.b.data?.tags[pair.index_b] : pairState.a.data?.tags[pair.index_a];
                        if (!targetTag || targetTag.locked) return;

                        const cachedAlt = stripWeights(isA ? pair.alt_a : pair.alt_b);
                        const alreadyApplied = isA ? pair.applied_a : pair.applied_b;
                        if (cachedAlt && !alreadyApplied && cachedAlt.toLowerCase() !== targetTag.text.trim().toLowerCase()) {
                            targetTag.text = cachedAlt;
                            if (isA) pair.applied_a = true;
                            else pair.applied_b = true;
                            pairState[side].dirty = true;
                            draw();
                            return;
                        }

                        const json = await postLlmJson("/anima/extractor/rephrase_single", {
                            target_text: targetTag.text,
                            other_text: otherTag?.text || "",
                            category: targetTag.category,
                            avoid: [targetTag.text, otherTag?.text || "", cachedAlt],
                            llm_provider: extProvider(),
                            llm_api_key: extApiKey(),
                            llm_model: extModel()
                        });
                        const nextText = stripWeights(json.text);
                        if (nextText) {
                            targetTag.text = nextText;
                            if (isA) { pair.alt_a = nextText; pair.applied_a = true; }
                            else { pair.alt_b = nextText; pair.applied_b = true; }
                            pairState[side].dirty = true;
                            draw();
                        }
                    };

                    const runBulkSide = async (side) => {
                        const targets = pairState.pairs.filter(p => p.checked !== false);
                        if (!targets.length) {
                            alert("一括変換する項目にチェックを入れてください。");
                            return;
                        }
                        try {
                            for (const pair of targets) {
                                await rephraseSide(pair, side);
                            }
                        } catch (err) {
                            alert(`一括変換エラー: ${err.message}`);
                        }
                    };

                    const bulkABtn = make("button", "⚡ 一括(A側)", "opd-btn");
                    bulkABtn.disabled = !pairState.pairs.length;
                    bulkABtn.onclick = () => runBulkSide("a");

                    const bulkBBtn = make("button", "⚡ 一括(B側)", "opd-btn");
                    bulkBBtn.disabled = !pairState.pairs.length;
                    bulkBBtn.onclick = () => runBulkSide("b");

                    const allChkBtn = make("button", "全選択", "opd-btn");
                    allChkBtn.disabled = !pairState.pairs.length;
                    allChkBtn.onclick = () => { pairState.pairs.forEach(p => p.checked = true); draw(); };

                    const clrChkBtn = make("button", "全解除", "opd-btn");
                    clrChkBtn.disabled = !pairState.pairs.length;
                    clrChkBtn.onclick = () => { pairState.pairs.forEach(p => p.checked = false); draw(); };

                    actBar.append(cmpBtn, bulkABtn, bulkBBtn, allChkBtn, clrChkBtn);
                    body.appendChild(actBar);
                    body.appendChild(make("div", pairState.notice, "opd-hint"));

                    const pList = make("div");
                    pList.style.cssText = "flex:1;min-height:130px;overflow-y:auto;border:1px solid #303843;border-radius:6px;padding:6px;background:#08090c;display:flex;flex-direction:column;gap:6px;";

                    for (const pair of pairState.pairs) {
                        const tagA = pairState.a.data?.tags[pair.index_a];
                        const tagB = pairState.b.data?.tags[pair.index_b];
                        if (!tagA || !tagB) continue;

                        const card = make("div", undefined, "opd-card");
                        card.style.padding = "6px";

                        const meta = make("div");
                        meta.style.cssText = "display:flex;align-items:center;gap:5px;flex-wrap:wrap;";
                        const chk = document.createElement("input");
                        chk.type = "checkbox";
                        chk.checked = pair.checked !== false;
                        chk.onchange = () => { pair.checked = chk.checked; };

                        const isConf = pair.type === "conflict";
                        const bdg = make("span", isConf ? "競合注意" : "重複");
                        bdg.style.cssText = `font-size:9px;font-weight:700;padding:1px 5px;border-radius:4px;${isConf ? "background:#4a3319;color:#ffca7a;" : "background:#1b3854;color:#8cc8ff;"}`;
                        const rsn = make("span", `[${CATEGORY_LABELS[tagA.category] || tagA.category}⇔${CATEGORY_LABELS[tagB.category] || tagB.category}] ${pair.reason || ""}`, "opd-hint");
                        meta.append(chk, bdg, rsn);

                        const sRow = make("div");
                        sRow.style.cssText = "display:flex;align-items:center;gap:4px;";

                        const inpA = make("input");
                        inpA.style.cssText = "flex:1;min-width:0;background:#16181d;color:#eee;border:1px solid #353b47;border-radius:4px;padding:4px 5px;font:10px Consolas,monospace;";
                        inpA.value = tagA.text;
                        inpA.disabled = !!tagA.locked;
                        inpA.oninput = () => { tagA.text = stripWeights(inpA.value); pairState.a.dirty = true; };

                        const btnA = make("button", tagA.locked ? "🔒" : "A変換", "opd-btn");
                        btnA.style.padding = "4px 6px";
                        btnA.disabled = !!tagA.locked;
                        btnA.onclick = async () => {
                            btnA.disabled = true;
                            try { await rephraseSide(pair, "a"); } catch (e) { alert(e.message); draw(); }
                        };

                        const inpB = make("input");
                        inpB.style.cssText = "flex:1;min-width:0;background:#16181d;color:#eee;border:1px solid #353b47;border-radius:4px;padding:4px 5px;font:10px Consolas,monospace;";
                        inpB.value = tagB.text;
                        inpB.disabled = !!tagB.locked;
                        inpB.oninput = () => { tagB.text = stripWeights(inpB.value); pairState.b.dirty = true; };

                        const btnB = make("button", tagB.locked ? "🔒" : "B変換", "opd-btn");
                        btnB.style.padding = "4px 6px";
                        btnB.disabled = !!tagB.locked;
                        btnB.onclick = async () => {
                            btnB.disabled = true;
                            try { await rephraseSide(pair, "b"); } catch (e) { alert(e.message); draw(); }
                        };

                        sRow.append(inpA, btnA, make("span", "⇔", "opd-hint"), inpB, btnB);
                        card.append(meta, sRow);
                        pList.appendChild(card);
                    }
                    body.appendChild(pList);

                    const pFoot = make("div");
                    pFoot.style.cssText = "display:flex;gap:6px;flex-shrink:0;";
                    const saveSide = async (side) => {
                        const st = pairState[side];
                        if (!st.data) { alert(`キャラ${side.toUpperCase()}のJSONがありません。`); return; }
                        let fn = (await askFilename(`charactersフォルダへ保存するファイル名（キャラ${side.toUpperCase()}）`, st.filename || `anima_character_${side}.json`))?.trim();
                        if (!fn) return;
                        if (!fn.toLowerCase().endsWith(".json")) fn += ".json";
                        const content = JSON.stringify({
                            ...st.data,
                            tags: st.data.tags.map((t, id) => ({ ...t, id, text: stripWeights(t.text) }))
                        }, null, 2);
                        const res = await api.fetchApi("/anima/save_character", {
                            method: "POST",
                            headers: { "Content-Type": "application/json" },
                            body: JSON.stringify({ filename: fn, content })
                        });
                        const d = await res.json();
                        if (!res.ok || !d.success) alert(`保存失敗: ${d.error}`);
                        else {
                            st.filename = d.filename;
                            st.dirty = false;
                            await refreshCharacterPresetLists();
                            draw();
                            alert(`保存完了 (${side.toUpperCase()}): ${d.filename}`);
                        }
                    };
                    const sABtn = make("button", "AをJSON保存", "opd-btn primary");
                    sABtn.style.flex = "1";
                    sABtn.onclick = () => saveSide("a");
                    const sBBtn = make("button", "BをJSON保存", "opd-btn primary");
                    sBBtn.style.flex = "1";
                    sBBtn.onclick = () => saveSide("b");
                    pFoot.append(sABtn, sBBtn);
                    body.appendChild(pFoot);
                }
            };

            const renderManageTab = () => {
                const card = make("div", undefined, "opd-card");
                card.style.padding = "14px";
                card.style.gap = "12px";

                const titleEl = make("div", "入力内容の消去");
                titleEl.style.cssText = "font-size:14px;font-weight:700;color:#ffffff;";
                const descEl = make("div", "消去したいタブにチェックを入れてください。チェックを外したタブの入力は保持します。");
                descEl.style.cssText = "font-size:11px;color:#9aa5b4;";

                const grid = make("div", undefined, "opd-manage-grid");
                const itemsSpec = [
                    ["llm", "LLMモードの入力内容の初期化"],
                    ["normal", "通常モードの入力内容の初期化"],
                    ["stacker", "素材生成の入力内容の初期化"]
                ];

                for (const [mKey, mLabel] of itemsSpec) {
                    const row = make("label", undefined, "opd-manage-item");
                    const chk = document.createElement("input");
                    chk.type = "checkbox";
                    chk.checked = !!manageChecks[mKey];
                    chk.onchange = () => {
                        manageChecks[mKey] = chk.checked;
                        draw();
                    };
                    row.append(chk, make("span", mLabel));
                    grid.appendChild(row);
                }

                const linksRow = make("div", undefined, "opd-manage-links");
                const allBtn = make("button", "全選択");
                allBtn.type = "button";
                allBtn.onclick = () => {
                    manageChecks.llm = true;
                    manageChecks.normal = true;
                    manageChecks.stacker = true;
                    draw();
                };
                const noneBtn = make("button", "全解除");
                noneBtn.type = "button";
                noneBtn.onclick = () => {
                    manageChecks.llm = false;
                    manageChecks.normal = false;
                    manageChecks.stacker = false;
                    draw();
                };
                linksRow.append(allBtn, noneBtn);

                const noteEl = make("div", "※ LLM設定・保存済みキャラクターJSONは消去しません。", "opd-hint");

                const selectedCount = Object.values(manageChecks).filter(Boolean).length;
                const execBtn = make("button", `🗑 選択した${selectedCount}項目を消去`, "opd-manage-exec");
                execBtn.disabled = selectedCount === 0;
                execBtn.onclick = () => {
                    if (selectedCount === 0) return;
                    if (!confirm(`選択した ${selectedCount} 項目の入力内容を初期化しますか？`)) return;

                    if (manageChecks.llm) {
                        set("character_preset", "None", false);
                        set("character_preset_a", "None", false);
                        set("character_preset_b", "None", false);
                        set("character_tag_selection", '{"version":1,"presets":{}}', false);
                        set("shot_choice", "上半身", false);
                        set("angle_choice", "正面", false);
                        set("shot_choice_a", "指定なし", false);
                        set("shot_choice_b", "指定なし", false);
                        set("pos_a", "左 (Left)", false);
                        set("pos_b", "右 (Right)", false);
                        set("action_a", "", false);
                        set("action_b", "", false);
                        set("common_tags", "", false);
                        set("free_tags_en", "", false);
                        set("scene_prompt", "", false);
                        set("background_only", false, false);
                        set("quality_prompt", "", false);
                        set("negative_preset", "None", false);
                        set("scene_translation_source", "", false);
                        set("scene_translation_text", "", false);
                        set("duo_translation_source", "", false);
                        set("duo_translation_json", "{}", false);
                        set("injector_selected_ids_json", "[]", false);
                        set("injector_composed_prompt", "", false);
                        set("lora_lycoris_json", '{"lycoris":[],"loras":[]}', false);
                        set("manual_prompt_override", false, false);
                        modeBuffers.llm = {
                            positive: "",
                            negative: "",
                            locked: false
                        };
                        llmPositiveUsed = "";
                        llmNegativeUsed = "";
                        if (lastGenerationTopTab === "llm") {
                            set("final_positive_prompt", "", false);
                            set("negative_prompt", "", false);
                            set("lock_final_prompt", false, false);
                        }
                    }

                    if (manageChecks.normal) {
                        modeBuffers.normal = {
                            positive: "",
                            negative: ""
                        };
                        normalPositiveUsed = "";
                        normalNegativeUsed = "";
                        if (lastGenerationTopTab === "normal") {
                            set("final_positive_prompt", "", false);
                            set("negative_prompt", "", false);
                        }
                        if (!manageChecks.llm) {
                            set("lora_lycoris_json", '{"lycoris":[],"loras":[]}', false);
                        }
                    }

                    if (manageChecks.stacker) {
                        set("quality_prompt", "", false);
                        set("negative_prompt", "", false);
                        set("stacker_current_index", 0, false);
                        set("stacker_selection_json", "{}", false);
                        if (!manageChecks.llm) {
                            set("character_preset", "None", false);
                            set("character_tag_selection", '{"version":1,"presets":{}}', false);
                        }
                    }

                    node.setDirtyCanvas?.(true, true);
                    alert("選択した項目の入力内容を初期化しました。");
                    draw();
                };

                card.append(titleEl, descEl, grid, linksRow, noteEl, execBtn);
                body.appendChild(card);
            };

            const renderLlmSettingsTab = () => {
                const card = make("div", undefined, "opd-card");
                card.appendChild(make("div", "LLM設定", "opd-heading"));

                const provWrap = make("div", undefined, "opd-field");
                provWrap.appendChild(make("label", "LLMプロバイダー"));
                const provSel = make("select");
                for (const [val, lbl] of [["Ollama (Local)", "Ollama (Local)"], ["Gemini (Cloud)", "Gemini (Cloud)"], ["ChatGPT (OpenAI)", "OpenAI"]]) {
                    const o = make("option", lbl);
                    o.value = val;
                    provSel.appendChild(o);
                }
                provSel.value = lastProvider || "Ollama (Local)";
                provWrap.appendChild(provSel);
                card.appendChild(provWrap);

                const modelWrap = make("div", undefined, "opd-field");
                modelWrap.appendChild(make("label", "モデル名"));
                const modelInp = make("input");
                modelInp.type = "text";
                modelInp.placeholder = "例: qwen3.5:9b / gemini-3.8-flash / gpt-4o-mini";
                modelInp.value = String(get("llm_model")?.value ?? "");
                modelInp.oninput = () => set("llm_model", modelInp.value, false);
                modelWrap.appendChild(modelInp);

                const presetBar = make("div");
                presetBar.style.cssText = "display:flex;gap:6px;align-items:center;flex-wrap:wrap;";
                const presetSel = make("select");
                presetSel.style.cssText = "flex:1;min-width:100px;background:#16181d;color:#eee;border:1px solid #353b47;border-radius:6px;padding:5px;font-size:11px;";
                const savePresetBtn = make("button", "登録", "ae-preset-btn save");
                const delPresetBtn = make("button", "削除", "ae-preset-btn del");
                const presetStatus = make("div", "", "opd-hint");

                let pData = {};
                let busy = false;
                let loaded = false;
                const currentGroup = () => String(provSel.value || "Ollama (Local)");

                const refreshPresets = (chosen = "") => {
                    presetSel.replaceChildren(new Option("登録済みモデル", ""));
                    const entries = pData[currentGroup()] || {};
                    for (const name of Object.keys(entries).sort()) {
                        presetSel.appendChild(new Option(name, name));
                    }
                    presetSel.value = Object.prototype.hasOwnProperty.call(entries, chosen) ? chosen : "";
                };

                const presetRequest = async (reqBody) => {
                    const res = await api.fetchApi(
                        "/anima/director/presets/models",
                        reqBody
                            ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(reqBody) }
                            : { cache: "no-store" }
                    );
                    const result = await res.json();
                    if (!res.ok) throw new Error(result.error || "プリセットの取得に失敗しました");
                    return result;
                };

                const runPresetOp = async (fn) => {
                    if (busy) return;
                    busy = true;
                    presetSel.disabled = savePresetBtn.disabled = delPresetBtn.disabled = true;
                    try {
                        await fn();
                        presetStatus.textContent = "";
                    } catch (e) {
                        presetStatus.textContent = e.message;
                    } finally {
                        busy = false;
                        presetSel.disabled = savePresetBtn.disabled = delPresetBtn.disabled = !loaded;
                    }
                };

                presetSel.onchange = () => {
                    const val = pData[currentGroup()]?.[presetSel.value];
                    if (typeof val === "string") {
                        modelInp.value = val;
                        set("llm_model", val, false);
                    }
                };

                savePresetBtn.onclick = () => runPresetOp(async () => {
                    const val = modelInp.value.trim();
                    if (!val) throw new Error("モデル名を入力してください");
                    const grp = currentGroup();
                    const exists = Object.prototype.hasOwnProperty.call(pData[grp] || {}, val);
                    if (exists) return;
                    pData = await presetRequest({ action: "save", provider: grp, name: val, value: val, overwrite: exists });
                    refreshPresets(val);
                });

                delPresetBtn.onclick = () => runPresetOp(async () => {
                    const name = presetSel.value;
                    const grp = currentGroup();
                    if (!name || !window.confirm(`「${name}」を削除しますか？`)) return;
                    pData = await presetRequest({ action: "delete", provider: grp, name });
                    refreshPresets();
                });

                provSel.onchange = () => {
                    lastProvider = provSel.value;
                    if (lastGenerationTopTab === "llm") {
                        set("llm_provider", lastProvider, false);
                    }
                    refreshPresets(modelInp.value.trim());
                };

                presetBar.append(presetSel, savePresetBtn, delPresetBtn);
                modelWrap.append(presetBar, presetStatus);
                card.appendChild(modelWrap);

                refreshPresets();
                runPresetOp(async () => {
                    pData = await presetRequest();
                    loaded = true;
                    refreshPresets(modelInp.value.trim());
                });
                const vlWrap = make("div", undefined, "opd-field");
                const vlHead = make("div");
                vlHead.style.cssText = "display:flex;align-items:center;justify-content:space-between;gap:8px;";
                vlHead.appendChild(make("label", "画像読込用VLモデル（Ollama等）"));

                let vlAuto = get("vl_auto_switch")?.value !== false;
                const switchBtn = make("button", vlAuto ? "切替: 自動" : "切替: 手動", "opd-btn");
                switchBtn.classList.toggle("primary", vlAuto);
                switchBtn.title = "画像読込時にVLモデルへ自動切替するか、手動指定モデルを使うか切替";
                switchBtn.onclick = () => {
                    vlAuto = !vlAuto;
                    set("vl_auto_switch", vlAuto, false);
                    switchBtn.textContent = vlAuto ? "切替: 自動" : "切替: 手動";
                    switchBtn.classList.toggle("primary", vlAuto);
                };
                vlHead.appendChild(switchBtn);

                const vlInp = make("input");
                vlInp.type = "text";
                vlInp.placeholder = "例: qwen3-vl:8b / qwen3-vl:4b";
                vlInp.value = String(get("vl_llm_model")?.value ?? "");
                vlInp.oninput = () => set("vl_llm_model", vlInp.value, false);

                vlWrap.append(vlHead, vlInp, make("div", "自動時は画像ありの解析だけVLモデルを使用し、テキスト生成は上のモデルに戻ります。", "opd-hint"));
                card.appendChild(vlWrap);
                textInput("llm_api_key", "APIキー（クラウド利用時のみ）", 0, "", card);
                choice("creative_mode", "演出の自由度", [["オフ", "忠実"], ["控えめ (光・空気感)", "控えめ"], ["リッチ (小物・情景追加)", "自由"]], card);

                const natRow = make("label", undefined, "opd-check");
                const natChk = make("input");
                natChk.type = "checkbox";
                natChk.checked = !!get("convert_all_to_natural")?.value;
                natChk.onchange = () => set("convert_all_to_natural", natChk.checked, false);
                natRow.append(natChk, document.createTextNode("全体を自然言語に変換する"));
                card.appendChild(natRow);

                body.appendChild(card);
            };

            const draw = () => {
                refreshUsed = null;
                topTabBar.replaceChildren();
                subModeBar.replaceChildren();
                tabBar.replaceChildren();
                body.replaceChildren();

                for (const [tKey, tLabel] of TOP_TABS) {
                    const btn = make("button", tLabel);
                    if (topTab === tKey) btn.classList.add("active");
                    btn.onclick = () => {
                        if (topTab === tKey) return;
                        topTab = tKey;
                        if (tKey === "llm") {
                            lastGenerationTopTab = "llm";
                            set("director_work_mode", "director", false);
                            set("llm_provider", lastProvider, false);
                            set("final_positive_prompt", modeBuffers.llm.positive, false);
                            set("negative_prompt", modeBuffers.llm.negative, false);
                            set("lock_final_prompt", modeBuffers.llm.locked, false);
                        } else if (tKey === "normal") {
                            lastGenerationTopTab = "normal";
                            set("director_work_mode", "director", false);
                            set("llm_provider", "None (Raw Tag)", false);
                            set("final_positive_prompt", modeBuffers.normal.positive, false);
                            set("negative_prompt", modeBuffers.normal.negative, false);
                            set("lock_final_prompt", false, false);
                        } else if (tKey === "stacker") {
                            lastGenerationTopTab = "stacker";
                            set("director_work_mode", "stacker", false);
                        } else if (tKey === "preset") {
                            refreshCharacterPresetLists();
                        }
                        draw();
                    };
                    topTabBar.appendChild(btn);
                }

                if (topTab === "llm") {
                    subModeBar.style.display = "flex";
                    for (const [pVal, pLbl] of [["1人用", "1人用"], ["2人用", "2人用"]]) {
                        const lbl = make("label");
                        if (personMode === pVal) lbl.classList.add("selected");
                        const rad = make("input");
                        rad.type = "radio";
                        rad.name = `opd-person-${node.id}`;
                        rad.checked = personMode === pVal;
                        rad.onchange = () => {
                            if (!rad.checked) return;
                            personMode = pVal;
                            set("person_mode", pVal, false);
                            draw();
                        };
                        lbl.append(rad, document.createTextNode(pLbl));
                        subModeBar.appendChild(lbl);
                    }

                    tabBar.style.display = "flex";
                    for (const sName of ["キャラ設定 ＆ シチュエーション", "プロンプト", "画像からプロンプト抽出（Beta）", "LoRA / LyCORIS"]) {
                        const b = make("button", sName);
                        const isActive = llmSubTab === sName;
                        if (isActive) b.classList.add("active");
                        if (sName === "LoRA / LyCORIS") {
                            applyLoraLycorisTabStyle(b, isActive);
                        }
                        b.onclick = () => { llmSubTab = sName; draw(); };
                        tabBar.appendChild(b);
                    }

                    if (llmSubTab === "キャラ設定 ＆ シチュエーション") {
                        if (personMode === "1人用") {
                            const presets = get("character_preset")?.options?.values || ["None"];
                            const pSel = choice("character_preset", "キャラクタープリセット（JSON）", presets.map(x => [x, x]));
                            pSel.onchange = () => {
                                set("character_preset", pSel.value);
                                loadCharacterTags(false, "single");
                                draw();
                            };
                            const grid2 = make("div");
                            grid2.style.cssText = "display:grid;grid-template-columns:1fr 1fr;gap:7px;";
                            choice("shot_choice", "ショット", SHOTS.map(x => [x, x]), grid2);
                            choice("angle_choice", "アングル", ANGLES.map(x => [x, x]), grid2);
                            body.appendChild(grid2);

                            const bgRow = make("label", undefined, "opd-check");
                            const bgChk = make("input");
                            bgChk.type = "checkbox";
                            const bgAvail = get("character_preset")?.value === "None";
                            bgChk.checked = bgAvail && !!get("background_only")?.value;
                            bgChk.disabled = !bgAvail;
                            bgChk.onchange = () => set("background_only", bgChk.checked);
                            bgRow.append(bgChk, document.createTextNode("背景のみ（キャラなし構図）"));
                            body.appendChild(bgRow);

                            textInput("free_tags_en", "自由記述（英語）", 3, "LLM変換なしでそのままプロンプトへ反映", body, "opd-label-green");
                            textInput("scene_prompt", "イラストの詳細（背景・シチュエーション等を日本語で記入）", 5, "", body, "opd-label-green");
                            renderCharacterSelection(body, "single", true);
                        } else {
                            const countOpts = get("duo_count_tag")?.options?.values || ["2girls", "1girl, 1boy", "2boys"];
                            const topG = make("div");
                            topG.style.cssText = "display:grid;grid-template-columns:1fr 1fr;gap:7px;";
                            choice("duo_count_tag", "人数指定タグ", countOpts.map(x => [x, x]), topG);
                            choice("angle_choice", "アングル", ANGLES.map(x => [x, x]), topG);
                            body.appendChild(topG);

                            const posCard = make("div", undefined, "opd-duo-card");
                            const posGrid = make("div", undefined, "opd-pos-grid");
                            choice("pos_a", "キャラAの位置", DUO_POSITIONS.map(x => [x, x]), posGrid);
                            const swapBtn = make("button", "⇄ 入替", "opd-btn");
                            swapBtn.onclick = () => {
                                const a = get("pos_a")?.value;
                                const b = get("pos_b")?.value;
                                set("pos_a", b, false);
                                set("pos_b", a, true);
                                draw();
                            };
                            posGrid.appendChild(swapBtn);
                            choice("pos_b", "キャラBの位置", DUO_POSITIONS.map(x => [x, x]), posGrid);
                            posCard.appendChild(posGrid);
                            body.appendChild(posCard);

                            const presetsList = get("character_preset")?.options?.values || ["None"];
                            for (const [sk, title, cls, pw, sw, aw] of [
                                ["a", "キャラクターA", "", "character_preset_a", "shot_choice_a", "action_a"],
                                ["b", "キャラクターB", "b", "character_preset_b", "shot_choice_b", "action_b"]
                            ]) {
                                const card = make("div", undefined, "opd-duo-card");
                                card.appendChild(make("div", title, `opd-duo-badge ${cls}`));
                                const rG = make("div");
                                rG.style.cssText = "display:grid;grid-template-columns:1.3fr 1fr;gap:7px;";
                                const ps = choice(pw, "プリセット（JSON）", presetsList.map(x => [x, x]), rG);
                                ps.onchange = () => { set(pw, ps.value); loadCharacterTags(false, sk); draw(); };
                                choice(sw, "ショット", DUO_SHOTS.map(x => [x, x]), rG);
                                card.appendChild(rG);
                                renderCharacterSelection(card, sk, true);
                                textInput(aw, `${title}の行動・動作（日本語）`, 2, "", card);
                                body.appendChild(card);
                            }
                            textInput("common_tags", "共通タグ（英語）", 2, "", body, "opd-label-green");
                            textInput("scene_prompt", "イラストの詳細（背景・シチュエーション等を日本語で記入）", 3, "", body, "opd-label-green");
                        }
                    } else if (llmSubTab === "プロンプト") {
                        textInput("quality_prompt", "品質・スタイル（LoRA/LyCORISトリガー転記先）", 3, "", body, "opd-label-green");
                        const negatives = get("negative_preset")?.options?.values || ["None"];
                        choice("negative_preset", "ネガティブプリセット", negatives.map(x => [x, x]), body, "opd-label-wine");
                        modePromptField("negative_prompt", "ネガティブプロンプト", 3, "", body, "opd-label-wine");
                        modePromptField("final_positive_prompt", "生成ポジティブ（編集可能）", 7, "", body, "opd-label-green", { "data-opd-generated-positive": "true" });

                        const genBtn = make("button", generationPending ? "⏳ プロンプト生成中…" : "プロンプト生成", "opd-btn primary big");
                        genBtn.disabled = generationPending;
                        genBtn.onclick = generatePromptWithLLM;
                        body.append(genBtn, status);
                        const uPos = readOnlyField("実際に使用したポジティブプロンプト", () => llmPositiveUsed, 4);
                        const uNeg = readOnlyField("実際に使用したネガティブプロンプト", () => llmNegativeUsed, 4);
                        refreshUsed = () => { uPos(); uNeg(); };
                    } else if (llmSubTab === "画像からプロンプト抽出（Beta）") {
                        const card = make("div", undefined, "opd-card");
                        card.appendChild(make("div", "参照画像から構図・ポーズを抽出", "opd-heading"));

                        const fileInp = document.createElement("input");
                        fileInp.type = "file";
                        fileInp.accept = "image/*";
                        fileInp.style.display = "none";

                        const pickBtn = make("button", "📁 画像を選択）", "opd-btn");
                        pickBtn.onclick = () => { fileInp.value = ""; fileInp.click(); };

                        const previewWrap = make("div");
                        previewWrap.style.cssText = "display:flex;align-items:center;justify-content:center;min-height:140px;background:#08090c;border:1px solid #303843;border-radius:6px;overflow:hidden;";
                        const previewImg = document.createElement("img");
                        previewImg.style.cssText = "max-width:100%;max-height:220px;display:none;object-fit:contain;";
                        const emptyHint = make("div", "未選択（ポーズ参照画像を読み込んでください）", "opd-hint");
                        previewWrap.append(emptyHint, previewImg);

                        let imageBase64 = "";
                        fileInp.onchange = () => {
                            const f = fileInp.files?.[0];
                            if (!f) return;
                            const reader = new FileReader();
                            reader.onload = () => {
                                const dataUrl = String(reader.result || "");
                                imageBase64 = dataUrl.includes(",") ? dataUrl.split(",")[1] : dataUrl;
                                previewImg.src = dataUrl;
                                previewImg.style.display = "block";
                                emptyHint.style.display = "none";
                            };
                            reader.readAsDataURL(f);
                        };

                        const outArea = make("textarea");
                        outArea.rows = 4;
                        outArea.placeholder = "抽出された英語タグ（ショット・アングル・ポーズ・視線）";
                        outArea.style.cssText = "min-height:140px;background:#08090c;border:1px solid #303843;border-radius:6px;padding:8px;color:#e6e6e6;font:11px/1.5 Consolas,monospace;resize:vertical;box-sizing:border-box;";
                        outArea.value = node._opdExtractedPoseText || "";
                        outArea.oninput = () => { node._opdExtractedPoseText = outArea.value; };

                        const runBtn = make("button", "VLモデルで構図・ポーズを抽出", "opd-btn primary big");
                        const localStatus = make("div", "", "opd-status");

                        runBtn.onclick = async () => {
                            if (!imageBase64) {
                                alert("先に画像を選択してください。");
                                return;
                            }
                            runBtn.disabled = true;
                            localStatus.textContent = "VLモデルで画像を解析中…";
                            try {
                                const prov = String(get("llm_provider")?.value || "None (Raw Tag)");
                                const effectiveProv = prov === "None (Raw Tag)" ? (lastProvider || "Ollama (Local)") : prov;
                                const res = await postLlmJson("/omni/director/extract_pose_from_image", {
                                    image_base64: imageBase64,
                                    llm_provider: effectiveProv,
                                    llm_model: String(get("llm_model")?.value || ""),
                                    vl_llm_model: String(get("vl_llm_model")?.value || ""),
                                    vl_auto_switch: get("vl_auto_switch")?.value !== false,
                                });
                                const extracted = String(res.prompt || "").trim();
                                outArea.value = extracted;
                                node._opdExtractedPoseText = extracted;
                                localStatus.textContent = `完了（使用モデル: ${res.model_used || "unknown"}）`;
                            } catch (err) {
                                localStatus.textContent = `抽出エラー: ${err.message}`;
                            } finally {
                                runBtn.disabled = false;
                            }
                        };

                        const actRow = make("div");
                        actRow.style.cssText = "display:flex;gap:6px;";
                        const appendBtn = make("button", "自由記述（英語）へ追記", "opd-btn");
                        appendBtn.style.flex = "1";
                        appendBtn.onclick = () => {
                            const addTxt = outArea.value.trim();
                            if (!addTxt) return;
                            const cur = String(get("free_tags_en")?.value || "").trim();
                            set("free_tags_en", cur ? `${cur}, ${addTxt}` : addTxt, false);
                        };
                        const replaceBtn = make("button", "自由記述（英語）を置換", "opd-btn");
                        replaceBtn.style.flex = "1";
                        replaceBtn.onclick = () => {
                            set("free_tags_en", outArea.value.trim(), false);
                        };
                        actRow.append(appendBtn, replaceBtn);

                        card.append(fileInp, pickBtn, previewWrap, runBtn, localStatus, outArea, actRow);
                        body.appendChild(card);
                    } else if (llmSubTab === "LoRA / LyCORIS") {
                        renderLoraLycorisTab();
                    }

                    const activeSlots = personMode === "2人用" ? ["a", "b"] : ["single"];
                    for (const sk of activeSlots) {
                        const sl = tagSlots[sk];
                        const pVal = get(sl.widget)?.value;
                        if (pVal && pVal !== "None" && sl.activePreset !== pVal && sl.loadingPreset !== pVal) {
                            queueMicrotask(() => loadCharacterTags(false, sk));
                        }
                    }
                } else if (topTab === "normal") {
                    subModeBar.style.display = "none";
                    tabBar.style.display = "flex";
                    for (const sName of ["プロンプト", "LoRA / LyCORIS"]) {
                        const b = make("button", sName);
                        const isActive = normalSubTab === sName;
                        if (isActive) b.classList.add("active");
                        if (sName === "LoRA / LyCORIS") {
                            applyLoraLycorisTabStyle(b, isActive);
                        }
                        b.onclick = () => { normalSubTab = sName; draw(); };
                        tabBar.appendChild(b);
                    }

                    if (normalSubTab === "プロンプト") {
                        modePromptField("final_positive_prompt", "ポジティブプロンプト", 8, "__xxx__ ワイルドカード対応", body, "opd-label-green");
                        const uPos = readOnlyField("実際に使用したポジティブプロンプト", () => normalPositiveUsed, 4);
                        modePromptField("negative_prompt", "ネガティブプロンプト", 5, "", body, "opd-label-wine");
                        const uNeg = readOnlyField("実際に使用したネガティブプロンプト", () => normalNegativeUsed, 4);
                        refreshUsed = () => { uPos(); uNeg(); };
                    } else {
                        renderLoraLycorisTab();
                    }
                } else if (topTab === "stacker") {
                    subModeBar.style.display = "none";
                    tabBar.style.display = "none";

                    const presets = get("character_preset")?.options?.values || ["None"];
                    const pSel = choice("character_preset", "キャラクタープリセット（JSON）", presets.map(x => [x, x]));
                    pSel.onchange = () => {
                        set("character_preset", pSel.value, false);
                        loadCharacterTags(false, "single");
                        draw();
                    };
                    textInput("quality_prompt", "ベース品質・トリガーワード", 2, "", body, "opd-label-green");
                    textInput("negative_prompt", "ネガティブプロンプト", 2, "", body, "opd-label-wine");

                    let selState = {};
                    try { selState = JSON.parse(String(get("stacker_selection_json")?.value || "{}")); } catch (_) {}
                    for (const k of ["full", "upper", "face", "face_expressions"]) {
                        if (!selState[k] || typeof selState[k] !== "object") selState[k] = {};
                    }
                    const saveStacker = () => set("stacker_selection_json", JSON.stringify(selState), false);

                    const card = make("div", undefined, "opd-card");
                    const sTabRow = make("div", undefined, "opd-ext-tabs");
                    for (const [stId, stLbl] of [["full", "全身 (14)"], ["upper", "上半身 (14)"], ["face", "顔 (14)"], ["tags", "タグ指定"]]) {
                        const b = make("button", stLbl);
                        if (stackerSubTab === stId) b.classList.add("active");
                        b.onclick = () => { stackerSubTab = stId; draw(); };
                        sTabRow.appendChild(b);
                    }
                    card.appendChild(sTabRow);

                    if (stackerSubTab === "tags") {
                        renderCharacterSelection(card, "single", false);
                    } else {
                        const ctrlRow = make("div");
                        ctrlRow.style.cssText = "display:flex;gap:5px;align-items:center;";
                        const bAll = make("button", "全選択", "opd-btn");
                        bAll.onclick = () => { STACKER_ANGLES.forEach(a => selState[stackerSubTab][a.id] = true); saveStacker(); draw(); };
                        const bClr = make("button", "全解除", "opd-btn danger");
                        bClr.onclick = () => { STACKER_ANGLES.forEach(a => selState[stackerSubTab][a.id] = false); saveStacker(); draw(); };

                        const backIds = new Set(["back_left", "back", "back_right", "back_low", "back_high"]);
                        const fullCount = Object.values(selState.full || {}).filter(Boolean).length;
                        const upperCount = Object.values(selState.upper || {}).filter(Boolean).length;
                        const faceEntries = Object.entries(selState.face || {}).filter(([, v]) => Boolean(v));
                        const exprCount = Object.values(selState.face_expressions || {}).filter(Boolean).length;
                        let faceTotal = 0;
                        if (faceEntries.length > 0) {
                            const backCount = faceEntries.filter(([k]) => backIds.has(k)).length;
                            const frontCount = faceEntries.length - backCount;
                            faceTotal = exprCount > 0 ? (frontCount * exprCount) + backCount : faceEntries.length;
                        }
                        const totalCount = fullCount + upperCount + faceTotal;
                        const badge = make("span", `選択中: ${totalCount} 枚 (Batch count: ${totalCount})`, "opd-hint");
                        badge.style.cssText = "margin-left:auto;font-size:10px;color:#c0d1e3;font-weight:700;";

                        ctrlRow.append(bAll, bClr, badge);
                        card.appendChild(ctrlRow);

                        const grid = make("div");
                        grid.style.cssText = "display:grid;grid-template-columns:repeat(7,1fr);gap:4px;";
                        for (const a of STACKER_ANGLES) {
                            const on = !!selState[stackerSubTab][a.id];
                            const btn = make("button", a.label, on ? "opd-btn primary" : "opd-btn");
                            btn.style.padding = "5px 0";
                            btn.onclick = () => { selState[stackerSubTab][a.id] = !on; saveStacker(); draw(); };
                            grid.appendChild(btn);
                        }
                        card.appendChild(grid);

                        if (stackerSubTab === "face") {
                            card.appendChild(make("div", "表情バリエーション（アングル × 選択表情）", "opd-hint"));
                            const eGrid = make("div");
                            eGrid.style.cssText = "display:grid;grid-template-columns:repeat(7,1fr);gap:4px;";
                            for (const ex of STACKER_EXPRESSIONS) {
                                const on = !!selState.face_expressions[ex.id];
                                const btn = make("button", ex.label, on ? "opd-btn primary" : "opd-btn");
                                btn.style.padding = "4px 0";
                                btn.onclick = () => { selState.face_expressions[ex.id] = !on; saveStacker(); draw(); };
                                eGrid.appendChild(btn);
                            }
                            card.appendChild(eGrid);
                        }
                    }
                    body.appendChild(card);
                } else if (topTab === "preset") {
                    subModeBar.style.display = "none";
                    tabBar.style.display = "none";
                    renderPresetCreatorTab();
                } else if (topTab === "llm_settings") {
                    subModeBar.style.display = "none";
                    tabBar.style.display = "none";
                    renderLlmSettingsTab();
                } else if (topTab === "manage") {
                    subModeBar.style.display = "none";
                    tabBar.style.display = "none";
                    renderManageTab();
                }

                node.setDirtyCanvas?.(true, true);
            };

            const MIN_WIDTH = 560;
            const MIN_HEIGHT = 680;
            const widget = node.addDOMWidget("omni_prompt_director_panel", "custom", root, {
                serialize: false,
                hideOnZoom: false,
                getMinHeight: () => 460,
                getHeight: () => "100%",
                afterResize: () => {
                    root.style.width = "100%";
                    root.style.height = "100%";
                }
            });
            widget.serialize = false;
            root.style.width = "100%";
            root.style.height = "100%";

            const prevResize = node.onResize;
            node.onResize = function (size) {
                if (Array.isArray(size)) {
                    size[0] = Math.max(MIN_WIDTH, size[0]);
                    size[1] = Math.max(MIN_HEIGHT, size[1]);
                }
                prevResize?.apply(this, arguments);
                root.style.width = "100%";
                root.style.height = "100%";
            };
            node.setSize?.([Math.max(node.size?.[0] || 0, MIN_WIDTH), Math.max(node.size?.[1] || 0, 760)]);

            node._omniDirectorExecuted = (data) => {
                if (!data) return;
                const positive = data.positive_used?.[0];
                const negative = data.negative_used?.[0];
                if (typeof positive !== "string" || typeof negative !== "string") return;
                if (lastGenerationTopTab === "normal") {
                    normalPositiveUsed = positive;
                    normalNegativeUsed = negative;
                } else if (lastGenerationTopTab === "llm") {
                    llmPositiveUsed = positive;
                    llmNegativeUsed = negative;
                }
                refreshUsed?.();
            };

            const prevExecuted = node.onExecuted;
            node.onExecuted = function (msg) {
                prevExecuted?.apply(this, arguments);
                this._omniDirectorExecuted?.(msg);
            };

            const prevConfigure = node.onConfigure;
            node.onConfigure = function () {
                const res = prevConfigure?.apply(this, arguments);
                queueMicrotask(() => {
                    const qVal = String(get("quality_prompt")?.value ?? "");
                    if (isStacker) {
                        qualityBuffers.stacker = qVal;
                    } else if (prov !== "None (Raw Tag)") {
                        qualityBuffers.llm = qVal;
                    }
                    const isStacker = get("director_work_mode")?.value === "stacker";
                    const prov = get("llm_provider")?.value;
                    if (isStacker) {
                        topTab = "stacker";
                        lastGenerationTopTab = "stacker";
                    } else if (prov === "None (Raw Tag)") {
                        topTab = "normal";
                        lastGenerationTopTab = "normal";
                    } else {
                        topTab = "llm";
                        lastGenerationTopTab = "llm";
                        if (prov) lastProvider = prov;
                    }
                    personMode = get("person_mode")?.value === "2人用" ? "2人用" : "1人用";
                    draw();
                });
                return res;
            };

            draw();
            loadModelsAndPresets();
            queueMicrotask(() => refreshLivePreview());
        };
    }
});
