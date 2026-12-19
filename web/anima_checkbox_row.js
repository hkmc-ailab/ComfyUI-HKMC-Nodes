import { app } from "../../scripts/app.js";
import { api } from "../../scripts/api.js";

const SHOTS = ["全身", "膝上", "腰上", "上半身", "胸上", "顔"];
const ANGLES = ["正面", "横から", "斜め前", "斜め後ろ", "上から", "下から", "後ろから", "ダッチアングル", "逆さま", "真上", "真下"];
const TABS = ["考案", "プロンプト", "LLM設定"];
const CHARACTER_CATEGORIES = [
    ["identity", "基本属性"], ["face", "顔・瞳"], ["hair", "髪"],
    ["body", "身体・耳・尻尾"], ["upper", "上半身衣装"], ["waist", "腰・ベルト"],
    ["lower", "下半身衣装"], ["legs", "脚・靴"], ["hands", "手・手袋"],
    ["accessories", "装飾・装備"], ["expression", "表情"], ["pose", "ポーズ"],
    ["other", "その他"]
];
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
const HIDDEN = ["enable_director", "character_preset", "character_tag_selection", "part_head", "part_upper", "part_waist", "part_lower", "part_legs", "full_back_view", "shot_choice", "angle_choice", "quality_prompt", "scene_prompt", "background_only", "llm_provider", "llm_api_key", "llm_model", "creative_mode", "convert_all_to_natural", "enable_negative", "negative_preset", "negative_prompt", "lock_final_prompt", "final_positive_prompt", "scene_translation_source", "scene_translation_text", "manual_prompt_override", "person_mode", "duo_count_tag", "character_preset_a", "character_preset_b", "pos_a", "pos_b", "shot_choice_a", "shot_choice_b", "action_a", "action_b", "common_tags", "override_target", "duo_translation_source", "duo_translation_json"];

function installAnimaStyles() {
    if (document.getElementById("anima-director-styles-v5")) return;
    const style = document.createElement("style");
    style.id = "anima-director-styles-v5";
    style.textContent = `
        .ad5 { display:flex;flex-direction:column;width:100%;height:100%;box-sizing:border-box;background:#000;color:#dbe0e6;font:11px -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;overflow:hidden;border-radius:8px; }
        .ad5-mode { flex-shrink:0;display:flex;gap:7px;padding:10px 10px 8px;border-bottom:1px solid #272727; }
        .ad5-mode label { flex:1;display:flex;align-items:center;justify-content:center;gap:7px;padding:7px 4px;cursor:pointer;background:#171717;border:1px solid #383838;border-radius:7px;font-weight:600;color:#aab4bf; }
        .ad5-mode label.selected { background:#183247;border-color:#4384b4;color:white; }
        .ad5-mode input { margin:0;accent-color:#1987d0; }
        .ad5-submode { flex-shrink:0;display:flex;align-items:center;gap:14px;padding:6px 12px;border-bottom:1px solid #272727; }
        .ad5-submode label { display:inline-flex;align-items:center;gap:5px;cursor:pointer;font-size:11px;font-weight:600;color:#9aa5b1;white-space:nowrap; }
        .ad5-submode label.selected { color:#ffffff; }
        .ad5-submode input { margin:0;width:13px;height:13px;accent-color:#1987d0;cursor:pointer; }
        .ad5-duo-card { display:flex;flex-direction:column;gap:7px;padding:9px;background:#101215;border:1px solid #333842;border-radius:8px; }
        .ad5-duo-card-head { display:flex;align-items:center;justify-content:space-between;gap:6px; }
        .ad5-duo-badge { font-size:11px;font-weight:700;color:#8bb4dc; }
        .ad5-duo-badge.b { color:#e09b78; }
        .ad5-pos-grid { display:grid;grid-template-columns:1fr auto 1fr;gap:6px;align-items:end; }
        .ad5-swap-btn { padding:7px 9px;background:#1d2229;color:#c5d3e0;border:1px solid #3b444f;border-radius:7px;font-size:11px;font-weight:700;cursor:pointer; }
        .ad5-swap-btn:hover { border-color:#6a9ac5;color:#fff; }
        .ad5-tabs { display:flex;flex-shrink:0;gap:5px;padding:6px 10px 0;border-bottom:1px solid #282828; }
        .ad5-tabs button { flex:1;padding:7px 3px;background:#141416;border:1px solid #24262b;border-bottom:0;border-radius:6px 6px 0 0;color:#8b949e;font-size:11px;font-weight:600;cursor:pointer; }
        .ad5-tabs button.active { background:#2c2f36;border-color:#4a4f5a;color:#fff; }
        .ad5-body { flex:1;min-height:0;display:flex;flex-direction:column;gap:11px;padding:12px;overflow-y:auto;overflow-x:hidden;box-sizing:border-box; }
        .ad5-field { display:flex;flex-direction:column;gap:5px;min-width:0; }
        .ad5-field>label { font-size:10px;font-weight:600;color:#aeb7c2; }
        .ad5-field select,.ad5-field textarea,.ad5-field input { width:100%;box-sizing:border-box;min-width:0;background:#202020;color:#e6e6e6;border:1px solid #383838;border-radius:8px;padding:8px;outline:none;font:11px -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif; }
        .ad5-field textarea { min-height:62px;line-height:1.5;resize:vertical; }
        .ad5-field.ad5-expand { flex:1 1 auto;min-height:105px; }
        .ad5-field.ad5-expand textarea { flex:1 1 auto;min-height:80px; }
        .ad5-body.ad5-normal .ad5-field { flex:1 1 auto;min-height:100px; }
        .ad5-body.ad5-normal .ad5-field textarea { flex:1 1 auto;min-height:70px; }
        .ad5-field textarea[readonly] { background:#141416;color:#aab9c7;border-color:#34383e;resize:vertical; }
        .ad5-field textarea:focus,.ad5-field input:focus,.ad5-field select:focus { border-color:#5b94c3; }
        .ad5-hint { color:#87939e;font-size:9px;line-height:1.5; }
        .ad5-heading { padding-bottom:6px;border-bottom:1px solid #353535;font-size:11px;font-weight:700; }
        .ad5-check { display:flex;gap:7px;align-items:center;color:#bac3ce;font-size:10px; }
        .ad5-check input { width:auto;accent-color:#178bd0; }
        .ad5-button { flex-shrink:0;padding:10px;background:#007acc;color:#fff;border:1px solid #278bd3;border-radius:8px;font-size:12px;font-weight:700;cursor:pointer; }
        .ad5-button:disabled { background:#303030;color:#888;border-color:#444;cursor:wait; }
        .ad5-status { min-height:16px;color:#90a8bd;font-size:10px;line-height:1.5; }
        .ad5-character { display:flex;flex-direction:column;gap:7px;flex-shrink:0;min-height:0; }
        .ad5-character-bar { display:flex;justify-content:space-between;align-items:center;gap:7px;flex-wrap:wrap; }
        .ad5-character-title { font-size:10px;font-weight:700;color:#bdc6d1; }
        .ad5-character-tools { display:flex;align-items:center;gap:5px; }
        .ad5-character-tools button { background:#1d2229;color:#c5d3e0;border:1px solid #3b444f;border-radius:5px;font-size:10px;padding:4px 7px;cursor:pointer; }
        .ad5-character-tools button:hover { border-color:#6a9ac5; }
        .ad5-character-summary { font-size:10px;color:#91a4b6; }
        .ad5-character-list { display:flex;flex-direction:column;gap:2px;overflow-y:auto;max-height:265px;min-height:78px;box-sizing:border-box;background:#121416;border:1px solid #303843;border-radius:6px;padding:5px; }
        .ad5-character-group { display:flex;flex-direction:column;min-width:0;border-bottom:1px solid #292f36; }
        .ad5-character-group:last-child { border-bottom:0; }
        .ad5-character-head { display:flex;gap:7px;align-items:center;min-height:34px;padding:3px 5px; }
        .ad5-character-head input,.ad5-character-item input { margin:0;accent-color:#1987d0;flex:0 0 auto; }
        .ad5-character-label { flex:1;min-width:0;font-size:11px;color:#d1d8e0;cursor:pointer; }
        .ad5-character-count { font-size:10px;color:#8599ad;white-space:nowrap; }
        .ad5-character-expand { display:flex;align-items:center;justify-content:center;flex:0 0 27px;width:27px;height:23px;box-sizing:border-box;background:#22262b;border:1px solid #626b76;border-radius:5px;color:#fff;font-family:Arial,sans-serif;font-size:10px;font-weight:700;line-height:1;cursor:pointer; }
        .ad5-character-expand:hover { background:#373d44;border-color:#f0f0f0; }
        .ad5-character-expand:focus-visible { outline:2px solid #dce5ef;outline-offset:1px; }
        .ad5-character-items { display:flex;flex-direction:column;gap:1px;padding:0 6px 5px 24px; }
        .ad5-character-item { display:flex;gap:8px;align-items:flex-start;padding:3px 0;cursor:pointer;color:#bcc7d2;font:10px/1.45 Consolas,monospace;overflow-wrap:anywhere; }
        .ad5-character-item input { margin-top:2px; }
        .ad5-character-notice { font-size:10px;line-height:1.5;color:#91a4b6; }
        .ad5-preset-btn {
            background: #18191c;
            border: 1px solid #333842;
            color: #8bb4dc;
            font-size: 10px;
            font-weight: bold;
            padding: 4px 8px;
            border-radius: 6px;
            cursor: pointer;
            user-select: none;
            transition: all 0.12s;
            line-height: 1.2;
            appearance: none;
            box-shadow: none;
            background-image: none;
        }
        .ad5-preset-btn.save:not(:disabled) {
            background: #1767a3; border-color: #4389bd; color: #f4faff;
        }
        .ad5-preset-btn.save:hover:not(:disabled) {
            background: #207bbd; border-color: #65a6d7;
        }
        .ad5-preset-btn.del:not(:disabled) {
            background: #87353d; border-color: #b6535d; color: #fff4f4;
        }
        .ad5-preset-btn.del:hover:not(:disabled) {
            background: #a64049; border-color: #d46b75;
        }
        .ad5-preset-btn:disabled {
            opacity: 0.48; cursor: not-allowed;
        }
        .ad5-label-green {
            color: #7ecf9d !important;
        }
    `;
    document.head.appendChild(style);
}

app.registerExtension({
    name: "HKMC.AnimaPromptDirectorUI",
    async beforeRegisterNodeDef(nodeType, nodeData) {
        if (nodeData.name !== "AnimaPromptDirector") return;
        const previousCreated = nodeType.prototype.onNodeCreated;
        nodeType.prototype.onNodeCreated = function () {
            previousCreated?.apply(this, arguments);
            installAnimaStyles();
            const node = this;
            const get = name => node.widgets?.find(w => w.name === name);
            let normalPositiveUsed = "";
            let normalNegativeUsed = "";
            let llmPositiveUsed = "";
            let llmNegativeUsed = "";
            let refreshUsed = null;
            let currentTab = "考案";
            let mode = get("llm_provider")?.value === "None (Raw Tag)" ? "normal" : "llm";
            let personMode = get("person_mode")?.value === "2人用" ? "2人用" : "1人用";
            let lastProvider = mode === "llm" ? get("llm_provider")?.value : "Ollama (Local)";
            const existingModeState = node.properties?.animaDirectorModeState;
            let restoringModeState = false;
            const asText = value => String(value ?? "");
            const currentPositive = () => asText(get("final_positive_prompt")?.value);
            const currentNegative = () => asText(get("negative_prompt")?.value);
            const currentLock = () => get("lock_final_prompt")?.value === true;
            let modeState = {
                llm: {
                    positive: (mode === "llm" && personMode === "1人用") ? currentPositive() : asText(existingModeState?.llm?.positive),
                    negative: (mode === "llm" && personMode === "1人用") ? currentNegative() : asText(existingModeState?.llm?.negative ?? get("negative_prompt")?.value),
                    locked: (mode === "llm" && personMode === "1人用") ? currentLock() : existingModeState?.llm?.locked === true
                },
                llm_duo: {
                    positive: (mode === "llm" && personMode === "2人用") ? currentPositive() : asText(existingModeState?.llm_duo?.positive),
                    negative: (mode === "llm" && personMode === "2人用") ? currentNegative() : asText(existingModeState?.llm_duo?.negative ?? get("negative_prompt")?.value),
                    locked: (mode === "llm" && personMode === "2人用") ? currentLock() : existingModeState?.llm_duo?.locked === true
                },
                normal: {
                    positive: mode === "normal" ? currentPositive() : asText(existingModeState?.normal?.positive),
                    negative: mode === "normal" ? currentNegative() : asText(existingModeState?.normal?.negative ?? get("negative_prompt")?.value)
                }
            };
            if (mode === "normal" && typeof existingModeState?.lastProvider === "string" && existingModeState.lastProvider !== "None (Raw Tag)") lastProvider = existingModeState.lastProvider;
            const activeLlmSlot = () => personMode === "2人用" ? "llm_duo" : "llm";
            const persistModeState = () => {
                node.properties ||= {};
                node.properties.animaDirectorModeState = {
                    version: 3,
                    activeMode: mode,
                    personMode,
                    lastProvider,
                    llm: { ...modeState.llm },
                    llm_duo: { ...modeState.llm_duo },
                    normal: { ...modeState.normal }
                };
            };
            const snapshotMode = () => {
                if (mode === "llm") {
                    modeState[activeLlmSlot()] = { positive: currentPositive(), negative: currentNegative(), locked: currentLock() };
                } else {
                    modeState.normal = { positive: currentPositive(), negative: currentNegative() };
                }
                persistModeState();
            };
            const hydrateModeState = () => {
                const saved = node.properties?.animaDirectorModeState;
                const isSaved = saved && (saved.version === 1 || saved.version === 2 || saved.version === 3);
                const savedMode = isSaved && saved.activeMode === "normal" ? "normal"
                    : isSaved && saved.activeMode === "llm" ? "llm" : null;
                const providerValue = asText(get("llm_provider")?.value);
                const widgetPersonMode = get("person_mode")?.value === "2人用" ? "2人用" : "1人用";
                const currentMode = savedMode || (providerValue === "None (Raw Tag)" ? "normal" : "llm");
                personMode = (isSaved && (saved.personMode === "2人用" || saved.personMode === "1人用")) ? saved.personMode : widgetPersonMode;
                if (isSaved) {
                    const fallbackLLM = providerValue !== "None (Raw Tag)";
                    modeState.llm = {
                        positive: asText(saved.llm?.positive ?? ((fallbackLLM && personMode === "1人用") ? currentPositive() : "")),
                        negative: asText(saved.llm?.negative ?? ((fallbackLLM && personMode === "1人用") ? currentNegative() : "")),
                        locked: typeof saved.llm?.locked === "boolean" ? saved.llm.locked : (fallbackLLM && personMode === "1人用" && currentLock())
                    };
                    modeState.llm_duo = {
                        positive: asText(saved.llm_duo?.positive ?? ((fallbackLLM && personMode === "2人用") ? currentPositive() : "")),
                        negative: asText(saved.llm_duo?.negative ?? ((fallbackLLM && personMode === "2人用") ? currentNegative() : "")),
                        locked: typeof saved.llm_duo?.locked === "boolean" ? saved.llm_duo.locked : (fallbackLLM && personMode === "2人用" && currentLock())
                    };
                    modeState.normal = {
                        positive: asText(saved.normal?.positive ?? (fallbackLLM ? "" : currentPositive())),
                        negative: asText(saved.normal?.negative ?? (fallbackLLM ? "" : currentNegative()))
                    };
                    if (typeof saved.lastProvider === "string" && saved.lastProvider !== "None (Raw Tag)" && saved.lastProvider) {
                        lastProvider = saved.lastProvider;
                    }
                } else {
                    if (currentMode === "llm") {
                        modeState[activeLlmSlot()] = { positive: currentPositive(), negative: currentNegative(), locked: currentLock() };
                    } else {
                        modeState.normal = { positive: currentPositive(), negative: currentNegative() };
                    }
                }
                mode = currentMode;
                if (mode === "llm" && providerValue !== "None (Raw Tag)" && providerValue) {
                    lastProvider = providerValue;
                }
                restoringModeState = true;
                try {
                    set("person_mode", personMode, false);
                    if (mode === "llm") {
                        const slot = modeState[activeLlmSlot()];
                        set("llm_provider", lastProvider || "Ollama (Local)", false);
                        set("final_positive_prompt", slot.positive, false);
                        set("negative_prompt", slot.negative, false);
                        set("lock_final_prompt", slot.locked && !!slot.positive.trim(), false);
                    } else {
                        set("llm_provider", "None (Raw Tag)", false);
                        set("final_positive_prompt", modeState.normal.positive, false);
                        set("negative_prompt", modeState.normal.negative, false);
                        set("lock_final_prompt", false, false);
                    }
                } finally {
                    restoringModeState = false;
                }
                snapshotMode();
                if (mode === "llm" && currentLock() && currentPositive().trim()) {
                    status.textContent = "保存済みの生成プロンプトを復元しました。Queueでそのまま使用できます。";
                }
            };
            let generationPending = false;
            let generationRevision = 0;
            let generationSerial = 0;
            let previewSerial = 0;
            let previewTimer = null;
            const tagSlots = {
                single: { widget: "character_preset", bucket: "presets", activePreset: "", loadingPreset: "", error: "", tags: [], serial: 0, promise: null, scrollTop: 0, expanded: new Set(), collapsed: false },
                a: { widget: "character_preset_a", bucket: "presets_a", activePreset: "", loadingPreset: "", error: "", tags: [], serial: 0, promise: null, scrollTop: 0, expanded: new Set(), collapsed: true },
                b: { widget: "character_preset_b", bucket: "presets_b", activePreset: "", loadingPreset: "", error: "", tags: [], serial: 0, promise: null, scrollTop: 0, expanded: new Set(), collapsed: true }
            };
            let refreshLivePreview = () => {};
            const llmOnlySources = new Set(["scene_prompt", "action_a", "action_b", "llm_provider", "llm_api_key", "llm_model", "creative_mode"]);
            const generationSources = new Set([
                "character_preset", "character_preset_a", "character_preset_b", "duo_count_tag",
                "pos_a", "pos_b", "shot_choice_a", "shot_choice_b", "action_a", "action_b", "common_tags", "override_target",
                "shot_choice", "angle_choice", "quality_prompt", "scene_prompt", "background_only",
                "llm_provider", "llm_api_key", "llm_model", "creative_mode", "convert_all_to_natural",
                "negative_preset", "negative_prompt", "full_back_view", "character_tag_selection"
            ]);
            const root = document.createElement("div"); root.className = "ad5";
            const modeBar = document.createElement("div"); modeBar.className = "ad5-mode";
            const subModeBar = document.createElement("div"); subModeBar.className = "ad5-submode";
            const tabBar = document.createElement("div"); tabBar.className = "ad5-tabs";
            const body = document.createElement("div"); body.className = "ad5-body";
            root.append(modeBar, subModeBar, tabBar, body);
            const make = (tag, text) => { const e = document.createElement(tag); if (text !== undefined) e.textContent = text; return e; };
            const set = (name, value, invalidate = true) => {
                const widget = get(name);
                if (!widget || widget.value === value) return;
                const old = widget.value;
                widget.value = value;
                if (widget.inputEl) widget.inputEl.value = value;
                node.onWidgetChanged?.(name, value, old, widget);
                widget.callback?.(value);
                if (!restoringModeState && ["final_positive_prompt", "negative_prompt", "lock_final_prompt"].includes(name)) snapshotMode();
                if (invalidate) {
                    if (mode === "llm") {
                        if (name === "final_positive_prompt") {
                            set("manual_prompt_override", true, false);
                        } else if (generationSources.has(name)) {
                            if (llmOnlySources.has(name)) generationRevision++;
                            if (get("manual_prompt_override")?.value) set("manual_prompt_override", false, false);
                            if (name === "scene_prompt" || name === "action_a" || name === "action_b") {
                                status.textContent = "日本語の行動・シーンを変更しました。［プロンプト生成］で英語に変換してください。";
                            } else {
                                status.textContent = "設定を反映しました。Queueでそのまま生成できます。";
                            }
                            refreshLivePreview();
                        }
                    }
                    if (mode === "normal") { normalPositiveUsed = ""; normalNegativeUsed = ""; }
                    else { llmPositiveUsed = ""; llmNegativeUsed = ""; }
                    refreshUsed?.();
                }
                node.setDirtyCanvas?.(true, true);
            };
            for (const name of HIDDEN) {
                const w = get(name);
                if (!w) continue;
                w.type = "hidden"; w.computeSize = () => [0,-4]; w.draw = () => {};
                if (w.inputEl) w.inputEl.style.display = "none";
            }
            const status = make("div"); status.className = "ad5-status";
            set("enable_director", true, false);
            set("enable_negative", true, false);
            const addField = (title, control, hint) => {
                const wrapper = make("div"); wrapper.className = "ad5-field";
                wrapper.append(make("label", title), control);
                if (hint) { const text = make("div", hint); text.className = "ad5-hint"; wrapper.appendChild(text); }
                body.appendChild(wrapper);
                return control;
            };
            const textInput = (name, title, rows = 0, hint = "") => {
                const e = make(rows ? "textarea" : "input");
                if (rows) e.rows = rows;
                else e.type = name === "llm_api_key" ? "password" : "text";
                e.value = String(get(name)?.value ?? "");
                e.oninput = () => set(name,e.value);
                return addField(title,e,hint);
            };
            const choice = (name, title, options) => {
                const e = make("select");
                for (const [value,label] of options) { const o = make("option",label); o.value = value; e.appendChild(o); }
                e.value = String(get(name)?.value ?? options[0]?.[0] ?? "");
                e.onchange = () => { set(name,e.value); if (name === "llm_provider") { lastProvider = e.value; persistModeState(); } };
                return addField(title,e);
            };
            const presetField = (control, kind) => {
                const row = control?.parentElement;
                const models = kind === "models";
                const input = row?.querySelector(models ? "input" : "textarea");
                if (!row || !input) return control;
                const bar = document.createElement("div");
                bar.style.cssText = "display:flex;gap:6px;align-items:center;flex-wrap:wrap;";
                const select = document.createElement("select");
                select.style.cssText = "flex:1;min-width:100px;background:#202020;color:#eee;border:1px solid #555;border-radius:6px;padding:5px;";
                const save = make("button", "登録"), del = make("button", "削除");
                save.type = del.type = "button";
                save.className = "ad5-preset-btn save";
                del.className = "ad5-preset-btn del";
                const presetStatus = document.createElement("div");
                presetStatus.style.cssText = "font-size:11px;color:#aaa;";
                const group = () => models ? String(get("llm_provider")?.value || "Ollama (Local)") : "styles";
                let data = {}, busy = false, loaded = false;
                const refresh = (chosen = "") => {
                    select.replaceChildren(new Option(models ? "登録済みモデル" : "プリセットを選択", ""));
                    for (const name of Object.keys(data[group()] || {}).sort()) select.add(new Option(name, name));
                    select.value = Object.prototype.hasOwnProperty.call(data[group()] || {}, chosen) ? chosen : "";
                };
                const request = async (reqBody) => {
                    const res = await api.fetchApi(`/anima/director/presets/${kind}`, reqBody ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(reqBody) } : { cache: "no-store" });
                    const result = await res.json();
                    if (!res.ok) throw new Error(result.error || "プリセットの取得に失敗しました");
                    return result;
                };
                const run = async (fn) => {
                    if (busy) return;
                    busy = true; select.disabled = save.disabled = del.disabled = true;
                    try { await fn(); presetStatus.textContent = ""; }
                    catch (e) { presetStatus.textContent = e.message; }
                    finally { busy = false; select.disabled = save.disabled = del.disabled = !loaded; }
                };
                select.onchange = () => {
                    const value = data[group()]?.[select.value];
                    if (typeof value === "string") { input.value = value; input.dispatchEvent(new Event("input", { bubbles: true })); }
                };
                save.onclick = () => run(async () => {
                    const value = input.value;
                    if (!value.trim()) throw new Error("内容を入力してください");
                    const name = models ? value.trim() : window.prompt("プリセット名", select.value || "")?.trim();
                    if (!name) return;
                    const provider = group();
                    const exists = Object.prototype.hasOwnProperty.call(data[provider] || {}, name);
                    if (exists && (models || !window.confirm(`「${name}」を上書きしますか？`))) return;
                    data = await request({ action: "save", provider, name, value, overwrite: exists });
                    refresh(group() === provider ? name : "");
                });
                del.onclick = () => run(async () => {
                    const name = select.value, provider = group();
                    if (!name || !window.confirm(`「${name}」を削除しますか？`)) return;
                    data = await request({ action: "delete", provider, name });
                    refresh();
                });
                bar.append(select, save, del);
                if (models) row.append(bar, presetStatus); else { row.insertBefore(bar, input); row.append(presetStatus); }
                if (models) {
                    queueMicrotask(() => {
                        const providerSel = body.querySelector("select");
                        if (providerSel && providerSel !== select) providerSel.addEventListener("change", () => refresh(input.value.trim()));
                    });
                }
                refresh();
                run(async () => { data = await request(); loaded = true; refresh(models ? input.value.trim() : ""); });
                return control;
            };
            const selectionState = () => {
                try {
                    const parsed = JSON.parse(String(get("character_tag_selection")?.value || "{}"));
                    if (parsed && parsed.version === 1 && parsed.presets && typeof parsed.presets === "object" && !Array.isArray(parsed.presets)) {
                        return { version: 1, presets: parsed.presets, presets_a: parsed.presets_a || {}, presets_b: parsed.presets_b || {} };
                    }
                } catch (error) {}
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
                set("character_tag_selection", JSON.stringify({ ...state, [slot.bucket]: map }));
                draw();
            };
            const loadCharacterTags = (force = false, slotKey = "single") => {
                const slot = tagSlots[slotKey];
                const preset = String(get(slot.widget)?.value ?? "None");
                if (preset === "None") {
                    slot.serial++;
                    slot.activePreset = "None";
                    slot.loadingPreset = "";
                    slot.tags = [];
                    slot.error = "";
                    slot.promise = null;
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
                        if (result.preset !== preset || !Array.isArray(result.tags)) throw new Error("JSONプリセットの読み込み結果が不正です");
                        if (serial !== slot.serial || get(slot.widget)?.value !== preset) return [];
                        slot.tags = result.tags.filter(tag => tag && typeof tag.key === "string" && typeof tag.text === "string" && typeof tag.category === "string");
                        slot.activePreset = preset;
                        slot.error = "";
                        return slot.tags;
                    } catch (error) {
                        if (serial !== slot.serial || get(slot.widget)?.value !== preset) return [];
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
                const section = make("div"); section.className = "ad5-character";
                host.appendChild(section);
                const toolbar = make("div"); toolbar.className = "ad5-character-bar";
                const title = make("div", collapsible ? "適用タグ選択（JSON分類）" : "キャラクター特徴の適用（JSON分類）");
                title.className = "ad5-character-title";
                const tools = make("div"); tools.className = "ad5-character-tools";
                const makeTool = (label, callback) => { const button = make("button", label); button.type = "button"; button.onclick = callback; tools.appendChild(button); return button; };
                toolbar.append(title, tools);
                section.appendChild(toolbar);
                const notice = make("div"); notice.className = "ad5-character-notice";
                if (preset === "None") {
                    notice.textContent = "キャラクターJSONを選択すると、13分類と各タグのチェックが表示されます。";
                    section.appendChild(notice);
                    return section;
                }
                if (slot.loadingPreset === preset || (slot.activePreset !== preset && !slot.error)) {
                    notice.textContent = "JSONの分類を読み込んでいます…";
                    section.appendChild(notice);
                    return section;
                }
                if (slot.error) {
                    notice.textContent = `JSONの読み込みに失敗しました：${slot.error}`;
                    makeTool("再読込", () => loadCharacterTags(true, slotKey));
                    section.appendChild(notice);
                    return section;
                }
                const disabled = disabledTags(preset, slotKey);
                const enabledCount = slot.tags.filter(t => !disabled.has(t.key)).length;
                const summary = make("div", `適用 ${enabledCount} / ${slot.tags.length} タグ`);
                summary.className = "ad5-character-summary";
                section.appendChild(summary);
                if (collapsible) {
                    const foldBtn = makeTool(slot.collapsed ? "▼ タグ一覧を開く" : "▲ 閉じる", () => {
                        slot.collapsed = !slot.collapsed;
                        draw();
                    });
                    foldBtn.style.borderColor = "#4384b4";
                    if (slot.collapsed) return section;
                }
                const list = make("div"); list.className = "ad5-character-list";
                list.style.maxHeight = collapsible ? "210px" : `${Math.max(245, Math.min(620, (node.size?.[1] || 710) - 415))}px`;
                const commit = nextDisabled => { slot.scrollTop = list.scrollTop; saveDisabledTags(nextDisabled, slotKey); };
                makeTool("全選択", () => commit(new Set()));
                makeTool("全解除", () => commit(new Set(slot.tags.map(t => t.key))));
                makeTool("更新", () => { slot.scrollTop = 0; loadCharacterTags(true, slotKey); });
                for (const [category, label] of CHARACTER_CATEGORIES) {
                    const items = slot.tags.filter(tag => tag.category === category);
                    const count = items.filter(tag => !disabled.has(tag.key)).length;
                    const group = make("div"); group.className = "ad5-character-group";
                    const header = make("div"); header.className = "ad5-character-head";
                    const checkbox = make("input"); checkbox.type = "checkbox";
                    checkbox.checked = items.length > 0 && count === items.length;
                    checkbox.indeterminate = count > 0 && count < items.length;
                    checkbox.disabled = !items.length;
                    checkbox.onchange = () => {
                        const next = new Set(disabled);
                        for (const item of items) {
                            if (checkbox.checked) next.delete(item.key);
                            else next.add(item.key);
                        }
                        commit(next);
                    };
                    const labelEl = make("label", label); labelEl.className = "ad5-character-label";
                    labelEl.onclick = () => { if (!checkbox.disabled) { checkbox.checked = !checkbox.checked; checkbox.onchange(); } };
                    const countEl = make("span", `${count}/${items.length}`); countEl.className = "ad5-character-count";
                    const expand = make("button", slot.expanded.has(category) ? "▲" : "▼");
                    expand.className = "ad5-character-expand";
                    expand.type = "button";
                    expand.title = slot.expanded.has(category) ? "個別タグを閉じる" : "個別タグを開く";
                    expand.setAttribute("aria-label", expand.title);
                    expand.setAttribute("aria-expanded", String(slot.expanded.has(category)));
                    expand.onclick = () => {
                        slot.scrollTop = list.scrollTop;
                        if (slot.expanded.has(category)) slot.expanded.delete(category);
                        else slot.expanded.add(category);
                        draw();
                    };
                    header.append(checkbox, labelEl, countEl, expand);
                    group.appendChild(header);
                    if (slot.expanded.has(category)) {
                        const inner = make("div"); inner.className = "ad5-character-items";
                        if (!items.length) {
                            const empty = make("div", "この分類にタグはありません"); empty.className = "ad5-character-notice";
                            inner.appendChild(empty);
                        }
                        for (const item of items) {
                            const row = make("label"); row.className = "ad5-character-item";
                            const toggle = make("input"); toggle.type = "checkbox";
                            toggle.checked = !disabled.has(item.key);
                            toggle.onchange = () => {
                                const next = new Set(disabled);
                                if (toggle.checked) next.delete(item.key);
                                else next.add(item.key);
                                commit(next);
                            };
                            row.append(toggle, make("span", item.text));
                            inner.appendChild(row);
                        }
                        group.appendChild(inner);
                    }
                    list.appendChild(group);
                }
                section.appendChild(list);
                list.scrollTop = slot.scrollTop;
                return null;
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
                if (!raw.trim() || mode !== "llm" || personMode !== "2人用") return raw;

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
            const readOnly = (title, getter, rows = 5) => {
                const e = make("textarea"); e.rows = rows; e.readOnly = true;
                const update = () => { e.value = getter() || ""; e.placeholder = "Queue実行後に、CLIPへ渡された展開済みプロンプトを表示します"; };
                update();
                addField(title,e,);
                return update;
            };
            refreshLivePreview = () => {
                if (mode !== "llm") return;
                if (previewTimer) clearTimeout(previewTimer);
                const serial = ++previewSerial;
                previewTimer = setTimeout(async () => {
                    const payload = {};
                    for (const name of HIDDEN) if (get(name)) payload[name] = get(name).value;
                    payload.enable_director = true;
                    payload.enable_negative = true;
                    payload.lock_final_prompt = false;
                    payload.manual_prompt_override = false;
                    payload.final_positive_prompt = "";
                    payload.live_preview = true;
                    payload.request_id = `preview-${node.id || "node"}-${serial}`;
                    try {
                        const response = await api.fetchApi("/anima/director/generate_prompt", {
                            method: "POST", headers: {"Content-Type": "application/json"},
                            body: JSON.stringify(payload)
                        });
                        const data = await response.json();
                        if (!response.ok) throw new Error(data.error || `HTTP ${response.status}`);
                        if (serial !== previewSerial || mode !== "llm" || generationPending) return;
                        if (get("manual_prompt_override")?.value) return;
                        const preview = applyDuoPositionFormat(String(data.positive || ""));
                        set("final_positive_prompt", preview, false);
                        const field = root.querySelector('[data-anima-generated-positive="true"]');
                        if (field && document.activeElement !== field) field.value = preview;
                        if (data.scene_needs_translation) {
                            status.textContent = "シーン文章は未変換です。［プロンプト生成］を押してください。";
                        }
                    } catch (error) {
                        if (serial === previewSerial) status.textContent = `プレビュー更新失敗：${error.message}`;
                    }
                }, 180);
            };
            const generate = async () => {
                if (generationPending || mode !== "llm") return;
                const slotsToCheck = personMode === "2人用" ? ["a", "b"] : ["single"];
                for (const sk of slotsToCheck) {
                    const sl = tagSlots[sk];
                    const preset = String(get(sl.widget)?.value ?? "None");
                    if (preset !== "None") {
                        await loadCharacterTags(false, sk);
                        if (sl.error || sl.activePreset !== preset || get(sl.widget)?.value !== preset) {
                            status.textContent = sl.error ? `JSONの読み込み失敗：${sl.error}` : "プリセットが変更されました。再度生成してください。";
                            draw();
                            return;
                        }
                    }
                }
                if (generationPending || mode !== "llm") return;
                generationPending = true;
                if (previewTimer) clearTimeout(previewTimer);
                previewSerial++;
                const serial = ++generationSerial;
                const revision = generationRevision;
                const requestId = `${node.id || "node"}-${Date.now()}-${serial}`;
                set("lock_final_prompt", false, false);
                status.textContent = "シーン文章をLLMで変換しています…";
                const payload = {};
                for (const name of HIDDEN) if (get(name)) payload[name] = get(name).value;
                payload.enable_director = true;
                payload.enable_negative = true;
                payload.lock_final_prompt = false;
                payload.final_positive_prompt = "";
                payload.manual_prompt_override = false;
                payload.live_preview = false;
                payload.request_id = requestId;
                draw();
                try {
                    const response = await api.fetchApi("/anima/director/generate_prompt", {
                        method: "POST", headers: {"Content-Type": "application/json"}, body: JSON.stringify(payload)
                    });
                    const data = await response.json();
                    if (!response.ok) throw new Error(data.error || `HTTP ${response.status}`);
                    if (data.request_id !== requestId) throw new Error("生成リクエストの識別番号が一致しません。");
                    if (generationRevision !== revision || mode !== "llm" || generationSerial !== serial) {
                        status.textContent = "生成中に設定が変更されたため、古い生成結果を破棄しました。再生成してください。";
                        return;
                    }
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
                    llmPositiveUsed = "";
                    llmNegativeUsed = "";
                    status.textContent = "シーンの英語変換が完了しました。今後のタグ・アングル変更は自動反映されます。";
                } catch (error) {
                    if (generationRevision !== revision || mode !== "llm") {
                        status.textContent = "設定変更により生成結果を破棄しました。再生成してください。";
                    } else {
                        status.textContent = `プロンプト生成失敗：${error.message}`;
                    }
                } finally {
                    generationPending = false;
                    draw();
                    if (!get("manual_prompt_override")?.value) refreshLivePreview();
                }
            };
            const draw = () => {
                refreshUsed = null;
                modeBar.replaceChildren(); subModeBar.replaceChildren(); tabBar.replaceChildren(); body.replaceChildren();
                body.classList.toggle("ad5-normal", mode === "normal");
                subModeBar.style.display = mode === "llm" ? "flex" : "none";
                for (const [value,label] of [["llm","LLMモード"],["normal","通常モード"]]) {
                    const row = make("label"); if (mode === value) row.classList.add("selected");
                    const radio = make("input"); radio.type = "radio"; radio.name = `ad5-mode-${node.id}`; radio.checked = value === mode;
                    radio.onchange = () => {
                        if (!radio.checked || mode === value) return;
                        snapshotMode();
                        const destKey = value === "llm" ? activeLlmSlot() : "normal";
                        const destination = { ...modeState[destKey] };
                        mode = value;
                        generationRevision++;
                        set("llm_provider", mode === "normal" ? "None (Raw Tag)" : lastProvider, false);
                        set("final_positive_prompt", destination.positive, false);
                        set("negative_prompt", destination.negative, false);
                        set("lock_final_prompt", mode === "llm" && destination.locked, false);
                        snapshotMode();
                        if (mode === "llm") status.textContent = destination.locked && destination.positive.trim()
                            ? "前回の生成済みプロンプトを復元しました。Queueで使用できます。"
                            : "［プロンプト生成］を押して英語プロンプトを作成してください。";
                        draw();
                        refreshLivePreview();
                    };
                    row.append(radio,document.createTextNode(label)); modeBar.appendChild(row);
                }
                if (mode === "llm") {
                    for (const [pVal, pLabel] of [["1人用", "1人用"], ["2人用", "2人用"]]) {
                        const row = make("label"); if (personMode === pVal) row.classList.add("selected");
                        const radio = make("input"); radio.type = "radio"; radio.name = `ad5-person-mode-${node.id}`; radio.checked = personMode === pVal;
                        radio.onchange = () => {
                            if (!radio.checked || personMode === pVal) return;
                            snapshotMode();
                            personMode = pVal;
                            set("person_mode", personMode, false);
                            const destination = { ...modeState[activeLlmSlot()] };
                            generationRevision++;
                            set("final_positive_prompt", destination.positive, false);
                            set("negative_prompt", destination.negative, false);
                            set("lock_final_prompt", destination.locked, false);
                            snapshotMode();
                            status.textContent = destination.locked && destination.positive.trim()
                                ? `${personMode}の前回プロンプトを復元しました。`
                                : `［${personMode}］に切り替えました。［プロンプト生成］で作成してください。`;
                            draw();
                            refreshLivePreview();
                        };
                        row.append(radio, document.createTextNode(pLabel));
                        subModeBar.appendChild(row);
                    }
                }
                if (mode === "normal") {
                    body.appendChild(Object.assign(make("div","通常プロンプト"),{className:"ad5-heading"}));
                    textInput("final_positive_prompt","ポジティブプロンプト",6,"presetsフォルダのtxtファイルを__xxx__形式で指定すると展開されます");
                    const updatePos = readOnly("実際に使用したポジティブプロンプト",()=>normalPositiveUsed,5);
                    textInput("negative_prompt","ネガティブプロンプト",5,"presetsフォルダのtxtファイルを__xxx__形式で指定すると展開されます");
                    const updateNeg = readOnly("実際に使用したネガティブプロンプト",()=>normalNegativeUsed,5);
                    refreshUsed = () => { updatePos(); updateNeg(); };
                } else {
                    for (const name of TABS) {
                        const b = make("button",name); if (currentTab === name) b.classList.add("active");
                        b.onclick = () => { currentTab = name; draw(); };
                        tabBar.appendChild(b);
                    }
                    if (currentTab === "考案" && personMode === "1人用") {
                        const presets = get("character_preset")?.options?.values || ["None"];
                        const presetSelect = choice("character_preset","キャラクタープリセット（JSON）",presets.map(x=>[x,x]));
                        presetSelect.onchange = () => {
                            const sl = tagSlots.single;
                            sl.serial++;
                            sl.loadingPreset = "";
                            sl.activePreset = "";
                            sl.error = "";
                            sl.tags = [];
                            sl.scrollTop = 0;
                            sl.expanded.clear();
                            set("character_preset", presetSelect.value);
                            loadCharacterTags(false, "single");
                            draw();
                        };
                        choice("shot_choice","ショット",SHOTS.map(x=>[x,x]));
                        choice("angle_choice","アングル",ANGLES.map(x=>[x,x]));
                        const bgRow = make("label"); bgRow.className = "ad5-check";
                        const bgCheck = make("input"); bgCheck.type = "checkbox";
                        const bgAvailable = get("character_preset")?.value === "None";
                        bgCheck.checked = bgAvailable && !!get("background_only")?.value;
                        bgCheck.disabled = !bgAvailable;
                        bgCheck.onchange = () => set("background_only", bgCheck.checked);
                        bgRow.append(bgCheck, document.createTextNode("背景のみ"));
                        body.appendChild(bgRow);
                        if (!bgAvailable) {
                            const bgHint = make("div", "背景のみを使用するにはキャラクタープリセットを None にしてください。");
                            bgHint.className = "ad5-hint"; body.appendChild(bgHint);
                        }
                        textInput("scene_prompt","詳細な要望を日本語で記入",6);
                        renderCharacterSelection(body, "single", false);
                    } else if (currentTab === "考案" && personMode === "2人用") {
                        const countOptions = get("duo_count_tag")?.options?.values || ["2girls", "1girl, 1boy", "2boys"];
                        const topGrid = make("div");
                        topGrid.style.cssText = "display:grid;grid-template-columns:1fr 1fr;gap:7px;";
                        const addGridChoice = (parent, wName, title, opts) => {
                            const wrap = make("div"); wrap.className = "ad5-field";
                            const sel = make("select");
                            for (const [v, l] of opts) { const o = make("option", l); o.value = v; sel.appendChild(o); }
                            sel.value = String(get(wName)?.value ?? opts[0]?.[0] ?? "");
                            sel.onchange = () => set(wName, sel.value);
                            wrap.append(make("label", title), sel);
                            parent.appendChild(wrap);
                        };
                        addGridChoice(topGrid, "duo_count_tag", "人数指定タグ", countOptions.map(x => [x, x]));
                        addGridChoice(topGrid, "angle_choice", "アングル", ANGLES.map(x => [x, x]));
                        body.appendChild(topGrid);

                        choice("override_target", "Injector上書き適用先（expression_override接続時）", [["キャラB", "キャラBに適用"], ["キャラA", "キャラAに適用"], ["両方", "A・B両方に適用"]]);

                        const posSection = make("div"); posSection.className = "ad5-duo-card";
                        const posHead = make("div"); posHead.className = "ad5-duo-card-head";
                        posHead.appendChild(Object.assign(make("div", "配置：キャラクターAとBの位置関係（被り自動防止）"), { className: "ad5-character-title" }));
                        posSection.appendChild(posHead);

                        let curPosA = String(get("pos_a")?.value || DUO_POSITIONS[0]);
                        let curPosB = String(get("pos_b")?.value || DUO_POSITIONS[1]);
                        if (curPosA === curPosB) {
                            curPosB = DUO_POSITIONS.find(p => p !== curPosA) || DUO_POSITIONS[1];
                            set("pos_b", curPosB, false);
                        }

                        const posGrid = make("div"); posGrid.className = "ad5-pos-grid";
                        const wrapA = make("div"); wrapA.className = "ad5-field";
                        const selPosA = make("select");
                        const wrapB = make("div"); wrapB.className = "ad5-field";
                        const selPosB = make("select");

                        const syncPosOptions = () => {
                            const valA = String(get("pos_a")?.value || DUO_POSITIONS[0]);
                            const valB = String(get("pos_b")?.value || DUO_POSITIONS[1]);
                            selPosA.replaceChildren();
                            selPosB.replaceChildren();
                            for (const pos of DUO_POSITIONS) {
                                const optA = make("option", pos === valB ? `${pos}（B選択中）` : pos);
                                optA.value = pos;
                                optA.disabled = (pos === valB);
                                selPosA.appendChild(optA);

                                const optB = make("option", pos === valA ? `${pos}（A選択中）` : pos);
                                optB.value = pos;
                                optB.disabled = (pos === valA);
                                selPosB.appendChild(optB);
                            }
                            selPosA.value = valA;
                            selPosB.value = valB;
                        };
                        syncPosOptions();

                        selPosA.onchange = () => {
                            if (selPosA.value === get("pos_b")?.value) return;
                            set("pos_a", selPosA.value);
                            syncPosOptions();
                        };
                        selPosB.onchange = () => {
                            if (selPosB.value === get("pos_a")?.value) return;
                            set("pos_b", selPosB.value);
                            syncPosOptions();
                        };

                        const swapBtn = make("button", "⇄ 入替");
                        swapBtn.type = "button";
                        swapBtn.className = "ad5-swap-btn";
                        swapBtn.title = "キャラAとキャラBの配置を入れ替えます";
                        swapBtn.onclick = () => {
                            const prevA = String(get("pos_a")?.value || DUO_POSITIONS[0]);
                            const prevB = String(get("pos_b")?.value || DUO_POSITIONS[1]);
                            set("pos_a", prevB, false);
                            set("pos_b", prevA, true);
                            syncPosOptions();
                        };

                        wrapA.append(make("label", "キャラAの位置"), selPosA);
                        wrapB.append(make("label", "キャラBの位置"), selPosB);
                        posGrid.append(wrapA, swapBtn, wrapB);
                        posSection.appendChild(posGrid);
                        body.appendChild(posSection);

                        const presetsList = get("character_preset")?.options?.values || ["None"];
                        const renderDuoCharCard = (slotKey, badgeText, badgeClass, presetWidget, shotWidget, actionWidget, actionLabel) => {
                            const card = make("div"); card.className = "ad5-duo-card";
                            const head = make("div"); head.className = "ad5-duo-card-head";
                            const badge = make("div", badgeText); badge.className = `ad5-duo-badge ${badgeClass}`;
                            head.appendChild(badge);
                            card.appendChild(head);

                            const rowGrid = make("div");
                            rowGrid.style.cssText = "display:grid;grid-template-columns:1.3fr 1fr;gap:7px;";

                            const pWrap = make("div"); pWrap.className = "ad5-field";
                            const pSel = make("select");
                            for (const x of presetsList) { const o = make("option", x); o.value = x; pSel.appendChild(o); }
                            pSel.value = String(get(presetWidget)?.value ?? "None");
                            pSel.onchange = () => {
                                const sl = tagSlots[slotKey];
                                sl.serial++;
                                sl.loadingPreset = "";
                                sl.activePreset = "";
                                sl.error = "";
                                sl.tags = [];
                                sl.scrollTop = 0;
                                sl.expanded.clear();
                                set(presetWidget, pSel.value);
                                loadCharacterTags(false, slotKey);
                                draw();
                            };
                            pWrap.append(make("label", "プリセット（JSON）"), pSel);

                            const sWrap = make("div"); sWrap.className = "ad5-field";
                            const sSel = make("select");
                            for (const s of DUO_SHOTS) { const o = make("option", s); o.value = s; sSel.appendChild(o); }
                            sSel.value = String(get(shotWidget)?.value ?? "指定なし");
                            sSel.onchange = () => set(shotWidget, sSel.value);
                            sWrap.append(make("label", "ショット"), sSel);

                            rowGrid.append(pWrap, sWrap);
                            card.appendChild(rowGrid);

                            renderCharacterSelection(card, slotKey, true);

                            const aWrap = make("div"); aWrap.className = "ad5-field";
                            const aTa = make("textarea");
                            aTa.rows = 2;
                            aTa.placeholder = "";
                            aTa.value = String(get(actionWidget)?.value ?? "");
                            aTa.oninput = () => set(actionWidget, aTa.value);
                            aWrap.append(make("label", actionLabel), aTa);
                            card.appendChild(aWrap);

                            body.appendChild(card);
                        };

                        renderDuoCharCard("a", "キャラクターA", "", "character_preset_a", "shot_choice_a", "action_a", "キャラAの行動・動作（日本語）");
                        renderDuoCharCard("b", "キャラクターB", "b", "character_preset_b", "shot_choice_b", "action_b", "キャラBの行動・動作（日本語）");

                        textInput("common_tags", "共通タグ（2人に共通する特徴・服装・構図タグを英語で入力）", 2,);
                        textInput("scene_prompt", "詳細な要望を日本語で記入（共通シチュエーション・背景）", 4);
                    } else if (currentTab === "プロンプト") {
                        textInput("quality_prompt","品質・スタイル",3);
                        const negatives = get("negative_preset")?.options?.values || ["None"];
                        choice("negative_preset","ネガティブプリセット",negatives.map(x=>[x,x]));
                        textInput("negative_prompt","ネガティブプロンプト",3);
                        const generatedField = textInput("final_positive_prompt","生成ポジティブ（編集可能）",7);
                        generatedField.dataset.animaGeneratedPositive = "true";
                        generatedField.previousElementSibling?.classList.add("ad5-label-green");
                        const button = make("button", generationPending ? "プロンプト生成中…" : "プロンプト生成");
                        button.className = "ad5-button";
                        button.disabled = generationPending;
                        button.onclick = generate;
                        body.appendChild(button);
                        body.appendChild(status);
                        const updatePos = readOnly("実際に使用したポジティブプロンプト",()=>llmPositiveUsed,4);
                        const updateNeg = readOnly("実際に使用したネガティブプロンプト",()=>llmNegativeUsed,4);
                        refreshUsed = () => { updatePos(); updateNeg(); };
                    } else {
                        choice("llm_provider","LLMプロバイダー",[["Ollama (Local)","Ollama (Local)"],["Gemini (Cloud)","Gemini (Cloud)"],["ChatGPT (OpenAI)","OpenAI"]]);
                        presetField(textInput("llm_model","モデル名"), "models");
                        textInput("llm_api_key","APIキー（クラウド利用時のみ）");
                        choice("creative_mode","演出の自由度",[["オフ","忠実"],["控えめ (光・空気感)","控えめ"],["リッチ (小物・情景追加)","自由"]]);
                        const row = make("label"); row.className = "ad5-check";
                        const check = make("input"); check.type = "checkbox"; check.checked = !!get("convert_all_to_natural")?.value;
                        check.onchange = () => set("convert_all_to_natural",check.checked);
                        row.append(check,document.createTextNode("全体を自然言語に変換する")); body.appendChild(row);
                    }
                }
                if (mode === "llm") {
                    const activeSlots = personMode === "2人用" ? ["a", "b"] : ["single"];
                    for (const sk of activeSlots) {
                        const sl = tagSlots[sk];
                        const pVal = get(sl.widget)?.value;
                        if (pVal && pVal !== "None" && sl.activePreset !== pVal && sl.loadingPreset !== pVal) {
                            queueMicrotask(() => loadCharacterTags(false, sk));
                        }
                    }
                }
                node.setDirtyCanvas?.(true,true);
            };
            const MIN_WIDTH = 460;
            const MIN_HEIGHT = 610;
            const widget = node.addDOMWidget("anima_director_panel", "custom", root, {
                serialize: false,
                hideOnZoom: false,
                getMinHeight: () => 380,
                getHeight: () => "100%",
                afterResize: () => {
                    root.style.height = "100%";
                    root.style.width = "100%";
                }
            });
            widget.serialize = false;
            root.style.width = "100%";
            root.style.height = "100%";
            const previousResize = node.onResize;
            node.onResize = function (size) {
                if (Array.isArray(size)) {
                    size[0] = Math.max(MIN_WIDTH, size[0]);
                    size[1] = Math.max(MIN_HEIGHT, size[1]);
                }
                previousResize?.apply(this, arguments);
                root.style.width = "100%";
                root.style.height = "100%";
                const categoryList = root.querySelector(".ad5-character-list");
                if (categoryList) categoryList.style.maxHeight = `${Math.max(245, Math.min(620, (this.size?.[1] || 710) - 415))}px`;
            };
            node.setSize?.([Math.max(node.size?.[0] || 0, MIN_WIDTH), Math.max(node.size?.[1] || 0, 710)]);
            node._animaDirectorSnapshot = snapshotMode;
            node._animaDirectorHydrate = hydrateModeState;
            node._animaDirectorDraw = () => {
                for (const sl of Object.values(tagSlots)) {
                    const configuredPreset = String(get(sl.widget)?.value ?? "None");
                    if (configuredPreset !== sl.activePreset && configuredPreset !== sl.loadingPreset) {
                        sl.serial++;
                        sl.loadingPreset = "";
                        sl.activePreset = "";
                        sl.error = "";
                        sl.tags = [];
                    }
                }
                if (!generationPending) {
                    const currentProvider = get("llm_provider")?.value;
                    mode = currentProvider === "None (Raw Tag)" ? "normal" : "llm";
                    if (mode === "llm") lastProvider = currentProvider;
                    personMode = get("person_mode")?.value === "2人用" ? "2人用" : "1人用";
                }
                draw();
            };
            node._animaDirectorExecuted = data => {
                if (!data) return;
                const positive = data.positive_used?.[0];
                const negative = data.negative_used?.[0];
                if (typeof positive !== "string" || typeof negative !== "string") return;
                if (mode === "normal") { normalPositiveUsed=positive;normalNegativeUsed=negative; }
                else { llmPositiveUsed=positive;llmNegativeUsed=negative; }
                refreshUsed?.();
            };
            draw();
            queueMicrotask(() => refreshLivePreview());
        };
        const oldSerialize = nodeType.prototype.onSerialize;
        nodeType.prototype.onSerialize = function (serialized) {
            this._animaDirectorSnapshot?.();
            const result = oldSerialize?.apply(this, arguments);
            if (serialized && this.properties?.animaDirectorModeState) {
                serialized.properties ||= {};
                serialized.properties.animaDirectorModeState = JSON.parse(JSON.stringify(this.properties.animaDirectorModeState));
            }
            return result;
        };
        const oldConfigure = nodeType.prototype.onConfigure;
        nodeType.prototype.onConfigure = function () {
            const result = oldConfigure?.apply(this,arguments);
            queueMicrotask(() => { this._animaDirectorHydrate?.(); this._animaDirectorDraw?.(); });
            return result;
        };
        const oldExecuted = nodeType.prototype.onExecuted;
        nodeType.prototype.onExecuted = function (message) {
            oldExecuted?.apply(this,arguments);
            this._animaDirectorExecuted?.(message);
        };
    }
});
