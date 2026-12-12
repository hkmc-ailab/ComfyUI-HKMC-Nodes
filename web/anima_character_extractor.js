import { app } from "../../scripts/app.js";
import { api } from "../../scripts/api.js";

const CATEGORIES = [
    ["identity", "基本属性"], ["face", "顔・瞳"], ["hair", "髪"],
    ["body", "身体・耳・尻尾"], ["upper", "上半身衣装"], ["waist", "腰・ベルト"],
    ["lower", "下半身衣装"], ["legs", "脚・靴"], ["hands", "手・手袋"],
    ["accessories", "装飾・装備"], ["expression", "表情"], ["pose", "ポーズ"], ["other", "その他"]
];
const CATEGORY_IDS = new Set(CATEGORIES.map(([id]) => id));
const CATEGORY_LABELS = Object.fromEntries(CATEGORIES);

function stripWeights(text) {
    let s = String(text ?? "").trim();
    s = s.replace(/\(([^()]+?):\s*[0-9.]+\)/g, "$1");
    s = s.replace(/[()[\]]/g, "");
    s = s.replace(/\s+/g, " ").replace(/^[,\s]+|[,\s]+$/g, "");
    return s;
}

app.registerExtension({
    name: "Anima.CharacterExtractor",
    async beforeRegisterNodeDef(nodeType, nodeData) {
        if (nodeData.name !== "AnimaCharacterExtractor") return;
        const previousCreated = nodeType.prototype.onNodeCreated;
        nodeType.prototype.onNodeCreated = function () {
            previousCreated?.apply(this, arguments);
            const node = this;
            const wMap = Object.fromEntries((node.widgets || []).map(w => [w.name, w]));
            for (const name of ["character_prompt", "llm_provider", "llm_api_key", "llm_model"]) {
                const w = wMap[name];
                if (!w) continue;
                w.type = "hidden";
                w.computeSize = () => [0, -4];
                w.draw = () => {};
                if (w.inputEl) {
                    w.inputEl.style.display = "none";
                    w.inputEl.style.height = "0";
                    w.inputEl.style.minHeight = "0";
                    w.inputEl.style.margin = "0";
                    w.inputEl.style.padding = "0";
                    w.inputEl.style.border = "0";
                }
            }
            const el = (tag, css = "", text = "") => {
                const result = document.createElement(tag);
                result.style.cssText = css;
                if (text) result.textContent = text;
                if (tag === "button") result.type = "button";
                return result;
            };
            const buttonCss = "background:#242932;color:#dce5f0;border:1px solid #404954;border-radius:5px;padding:6px 9px;font-size:11px;cursor:pointer;";
            const fieldCss = "width:100%;min-width:0;box-sizing:border-box;background:#1c2026;color:#e5e9f0;border:1px solid #414851;border-radius:5px;padding:7px;font:11px/1.5 sans-serif;";
            if (!document.getElementById("anima-extractor-preset-styles")) {
                const st = document.createElement("style");
                st.id = "anima-extractor-preset-styles";
                st.textContent = `
                    .ae-preset-btn {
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
                    .ae-preset-btn.save:not(:disabled) {
                        background: #1767a3; border-color: #4389bd; color: #f4faff;
                    }
                    .ae-preset-btn.save:hover:not(:disabled) {
                        background: #207bbd; border-color: #65a6d7;
                    }
                    .ae-preset-btn.del:not(:disabled) {
                        background: #87353d; border-color: #b6535d; color: #fff4f4;
                    }
                    .ae-preset-btn.del:hover:not(:disabled) {
                        background: #a64049; border-color: #d46b75;
                    }
                    .ae-preset-btn:disabled {
                        opacity: 0.48; cursor: not-allowed;
                    }
                `;
                document.head.appendChild(st);
            }
            const root = el("div", "display:flex;flex-direction:column;width:100%;height:100%;min-height:0;overflow:hidden;box-sizing:border-box;background:#15171b;color:#dce0e8;border:1px solid #353a44;border-radius:7px;font-family:Arial,sans-serif;");
            const tabs = el("div", "display:flex;flex:0 0 35px;gap:5px;padding:5px 6px 0;background:#181b20;box-sizing:border-box;border-bottom:1px solid #343943;");
            const pages = {};
            const tabButtons = {};
            for (const [id, name] of [["input", "入力・抽出"], ["review", "分類を確認・編集"], ["pair", "ペア比較・調整"], ["llm", "LLM設定"]]) {
                const btn = el("button", "flex:1;min-width:0;border:1px solid #414753;border-radius:5px 5px 0 0;padding:3px;font-size:11px;font-weight:600;cursor:pointer;", name);
                tabs.appendChild(btn);
                tabButtons[id] = btn;
                pages[id] = el("div", "display:none;flex:1;min-height:0;flex-direction:column;gap:8px;padding:10px;box-sizing:border-box;overflow:hidden;");
            }
            let currentTab = "input";
            let refreshPairPresets = () => {};
            const switchTab = id => {
                currentTab = id;
                for (const [key, page] of Object.entries(pages)) {
                    page.style.display = key === id ? "flex" : "none";
                    tabButtons[key].style.background = key === id ? "#176ba7" : "#242831";
                    tabButtons[key].style.color = key === id ? "white" : "#9da5b1";
                }
                if (id === "pair") refreshPairPresets();
                app.graph?.setDirtyCanvas?.(true, true);
            };
            for (const id of Object.keys(tabButtons)) tabButtons[id].onclick = () => switchTab(id);
            const label = text => el("div", "font-size:10px;font-weight:600;color:#aab5c4;", text);
            const input = el("textarea", fieldCss + "flex:1;min-height:80px;resize:none;font-family:Consolas,monospace;");
            input.value = String(wMap.character_prompt?.value ?? "");
            input.placeholder = "キャラクターの全身プロンプトをカンマ区切りで入力";
            input.oninput = () => {
                if (wMap.character_prompt) {
                    wMap.character_prompt.value = input.value;
                    wMap.character_prompt.callback?.(input.value);
                }
            };
            const help = el("div", "font-size:10px;line-height:1.6;color:#9da9b8;", "［分類を実行］を押すとLLMがタグを自動分類し、完了後に［分類を確認・編集］タブへ自動で移動します。再実行してもロック済み（🔒）の手動修正は保護されます。");
            const runClassifyBtn = el("button", buttonCss + "background:#176196;color:white;border-color:#3285c0;font-weight:700;padding:8px 12px;", "分類を実行");
            runClassifyBtn.onmouseenter = () => { if (!runClassifyBtn.disabled) runClassifyBtn.style.background = "#1d75b5"; };
            runClassifyBtn.onmouseleave = () => { if (!runClassifyBtn.disabled) runClassifyBtn.style.background = "#176196"; };
            pages.input.append(label("全身キャラクタープロンプト"), input, help, runClassifyBtn);

            const toolbar = el("div", "display:flex;flex-wrap:wrap;align-items:center;gap:6px;flex:0 0 auto;");
            const filter = el("select", fieldCss + "flex:1;max-width:190px;");
            for (const [value, name] of [["all", "全分類"], ...CATEGORIES]) {
                const opt = el("option", "", name);
                opt.value = value;
                filter.appendChild(opt);
            }
            const counter = el("span", "font-size:10px;color:#aab4c3;white-space:nowrap;");
            const add = el("button", buttonCss, "＋ タグ追加");
            const importBtn = el("button", buttonCss, "JSON読込");
            toolbar.append(filter, counter, add, importBtn);
            const notice = el("div", "flex:0 0 auto;font-size:10px;line-height:1.5;color:#c0cbd8;");
            const list = el("div", "flex:1;min-height:0;overflow:auto;border:1px solid #343b46;border-radius:6px;padding:5px;box-sizing:border-box;background:#191c22;");
            const footer = el("div", "display:flex;flex:0 0 auto;gap:6px;");
            const save = el("button", buttonCss + "flex:1;background:#176196;color:white;border-color:#3285c0;font-weight:600;", "プリセットを保存");
            const promptBtn = el("button", buttonCss, "プロンプト表示");
            footer.append(save, promptBtn);
            pages.review.append(toolbar, notice, list, footer);

            const llmLabel = (title, control) => {
                const wrap = el("div", "display:flex;flex-direction:column;gap:5px;");
                wrap.append(label(title), control);
                return wrap;
            };
            const provider = el("select", fieldCss);
            const choices = wMap.llm_provider?.options?.values || ["Ollama (Local)", "Gemini (Cloud)", "ChatGPT (OpenAI)"];
            for (const name of choices) {
                const opt = el("option", "", name);
                opt.value = name;
                provider.appendChild(opt);
            }
            provider.value = wMap.llm_provider?.value ?? choices[0];
            const apiKey = el("input", fieldCss);
            apiKey.type = "password";
            apiKey.autocomplete = "off";
            apiKey.value = String(wMap.llm_api_key?.value ?? "");
            const model = el("input", fieldCss);
            model.value = String(wMap.llm_model?.value ?? "");
            model.placeholder = "例: qwen2.5:7b-instruct-q5_K_M";
            for (const [ctrl, name, event] of [[provider, "llm_provider", "change"], [apiKey, "llm_api_key", "input"], [model, "llm_model", "input"]]) {
                ctrl.addEventListener(event, () => {
                    if (wMap[name]) {
                        wMap[name].value = ctrl.value;
                        wMap[name].callback?.(ctrl.value);
                    }
                });
            }
            const presetField = (wrap, kind) => {
                const models = kind === "models";
                const inp = wrap?.querySelector(models ? "input" : "textarea");
                if (!wrap || !inp) return wrap;
                const bar = el("div", "display:flex;gap:6px;align-items:center;flex-wrap:wrap;");
                const select = el("select", "flex:1;min-width:100px;background:#202020;color:#eee;border:1px solid #555;border-radius:6px;padding:5px;font-size:11px;");
                const saveBtn = el("button", "", "登録");
                const delBtn = el("button", "", "削除");
                saveBtn.className = "ae-preset-btn save";
                delBtn.className = "ae-preset-btn del";
                const presetStatus = el("div", "font-size:11px;color:#aaa;");
                const group = () => models ? String(provider.value || "Ollama (Local)") : "styles";
                let pData = {}, busy = false, loaded = false;
                const refresh = (chosen = "") => {
                    select.replaceChildren();
                    const placeholder = el("option", "", models ? "登録済みモデル" : "プリセットを選択");
                    placeholder.value = "";
                    select.appendChild(placeholder);
                    for (const name of Object.keys(pData[group()] || {}).sort()) {
                        const o = el("option", "", name);
                        o.value = name;
                        select.appendChild(o);
                    }
                    select.value = Object.prototype.hasOwnProperty.call(pData[group()] || {}, chosen) ? chosen : "";
                };
                const request = async (reqBody) => {
                    const res = await api.fetchApi(`/anima/extractor/presets/${kind}`, reqBody ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(reqBody) } : { cache: "no-store" });
                    const result = await res.json();
                    if (!res.ok) throw new Error(result.error || "プリセットの取得に失敗しました");
                    return result;
                };
                const run = async (fn) => {
                    if (busy) return;
                    busy = true; select.disabled = saveBtn.disabled = delBtn.disabled = true;
                    try { await fn(); presetStatus.textContent = ""; }
                    catch (e) { presetStatus.textContent = e.message; }
                    finally { busy = false; select.disabled = saveBtn.disabled = delBtn.disabled = !loaded; }
                };
                select.onchange = () => {
                    const value = pData[group()]?.[select.value];
                    if (typeof value === "string") {
                        inp.value = value;
                        inp.dispatchEvent(new Event("input", { bubbles: true }));
                    }
                };
                saveBtn.onclick = () => run(async () => {
                    const value = inp.value;
                    if (!value.trim()) throw new Error("内容を入力してください");
                    const name = models ? value.trim() : window.prompt("プリセット名", select.value || "")?.trim();
                    if (!name) return;
                    const prov = group();
                    const exists = Object.prototype.hasOwnProperty.call(pData[prov] || {}, name);
                    if (exists && (models || !window.confirm(`「${name}」を上書きしますか？`))) return;
                    pData = await request({ action: "save", provider: prov, name, value, overwrite: exists });
                    refresh(group() === prov ? name : "");
                });
                delBtn.onclick = () => run(async () => {
                    const name = select.value, prov = group();
                    if (!name || !window.confirm(`「${name}」を削除しますか？`)) return;
                    pData = await request({ action: "delete", provider: prov, name });
                    refresh();
                });
                bar.append(select, saveBtn, delBtn);
                wrap.append(bar, presetStatus);
                provider.addEventListener("change", () => refresh(inp.value.trim()));
                refresh();
                run(async () => { pData = await request(); loaded = true; refresh(models ? inp.value.trim() : ""); });
                return wrap;
            };
            pages.llm.append(llmLabel("プロバイダー", provider), presetField(llmLabel("モデル名", model), "models"), llmLabel("APIキー（環境変数を使う場合は空欄）", apiKey));

            let data = null;
            let dirty = false;
            const normalized = raw => {
                const parsed = typeof raw === "string" ? JSON.parse(raw) : raw;
                if (!parsed || parsed.format !== "anima_character_v2" || !Array.isArray(parsed.tags)) throw Error("Anima Character v2形式のJSONではありません");
                const tags = parsed.tags.map((row, index) => {
                    if (!row || typeof row.text !== "string" || !CATEGORY_IDS.has(row.category)) throw Error(`${index + 1}行目のタグまたは分類が不正です`);
                    return { id: index, text: row.text, category: row.category, locked: !!row.locked };
                });
                return { format: "anima_character_v2", version: 2, tags, original_prompt: String(parsed.original_prompt ?? "") };
            };
            const currentJSON = () => {
                if (!data) throw Error("分類結果がありません。先にQueueを実行してください");
                return JSON.stringify({ ...data, tags: data.tags.map((tag, id) => ({ ...tag, id })) }, null, 2);
            };
            const sourceCoverage = () => {
                if (!data) return "";
                const original = (data.original_prompt || "").split(/[,、\n]+/).map(s => s.trim()).filter(Boolean);
                const texts = new Set(data.tags.map(t => t.text.trim().toLocaleLowerCase()));
                const excluded = new Set(["1girl", "1boy", "solo", "masterpiece", "best quality", "amazing quality", "absurdres", "highres", "newest", "anime style", "very aesthetic"]);
                const missing = original.filter(t => !excluded.has(t.toLowerCase()) && !texts.has(t.toLocaleLowerCase()));
                return missing.length ? `元タグの未保持: ${missing.length}件（${missing.slice(0, 3).join(" / ")}${missing.length > 3 ? "…" : ""}）` : "元タグの保持チェック: OK";
            };
            const render = () => {
                const prevScroll = list.scrollTop;
                list.replaceChildren();
                if (!data) {
                    notice.textContent = "未分類：Queueを実行するか、JSONを読み込んでください。";
                    counter.textContent = "0件";
                    return;
                }
                counter.textContent = `${data.tags.length}タグ`;
                notice.textContent = `${dirty ? "● 手動編集あり（未保存） / " : ""}${sourceCoverage()} / 変更は保存するまでプリセットに反映されません`;
                const visible = data.tags.map((tag, index) => ({ tag, index })).filter(({ tag }) => filter.value === "all" || tag.category === filter.value);
                visible.forEach(({ tag, index }, vIdx) => {
                    const row = el("div", "display:flex;gap:4px;align-items:center;padding:5px 3px;border-bottom:1px solid #2b3039;box-sizing:border-box;");
                    const textInput = el("input", fieldCss + "flex:1;min-width:0;padding:6px;", "");
                    textInput.value = tag.text;
                    textInput.title = "元タグの文字列。編集可能";
                    textInput.oninput = () => { tag.text = textInput.value; dirty = true; notice.textContent = `● 手動編集あり（未保存） / ${sourceCoverage()}`; };
                    const category = el("select", fieldCss + "width:118px;flex:0 0 118px;padding:5px 3px;");
                    for (const [value, name] of CATEGORIES) {
                        const option = el("option", "", name);
                        option.value = value;
                        category.appendChild(option);
                    }
                    category.value = tag.category;
                    category.onchange = () => { tag.category = category.value; dirty = true; render(); };
                    const lock = el("button", buttonCss + "padding:5px 6px;", tag.locked ? "🔒" : "🔓");
                    lock.title = "手動修正を保護する印。分類結果の再読込時にも保護する";
                    lock.onclick = () => { tag.locked = !tag.locked; dirty = true; render(); };

                    const moveUp = el("button", buttonCss + "padding:5px 5px;font-size:10px;", "▲");
                    moveUp.title = "上へ移動";
                    if (vIdx === 0) {
                        moveUp.disabled = true;
                        moveUp.style.opacity = "0.4";
                        moveUp.style.cursor = "default";
                    } else {
                        moveUp.onclick = () => {
                            const targetIdx = visible[vIdx - 1].index;
                            [data.tags[targetIdx], data.tags[index]] = [data.tags[index], data.tags[targetIdx]];
                            dirty = true;
                            render();
                        };
                    }

                    const moveDown = el("button", buttonCss + "padding:5px 5px;font-size:10px;", "▼");
                    moveDown.title = "下へ移動";
                    if (vIdx === visible.length - 1) {
                        moveDown.disabled = true;
                        moveDown.style.opacity = "0.4";
                        moveDown.style.cursor = "default";
                    } else {
                        moveDown.onclick = () => {
                            const targetIdx = visible[vIdx + 1].index;
                            [data.tags[index], data.tags[targetIdx]] = [data.tags[targetIdx], data.tags[index]];
                            dirty = true;
                            render();
                        };
                    }

                    const remove = el("button", "background:#261d20;color:#e07878;border:1px solid #6b3a3a;border-radius:5px;padding:5px 7px;font-size:11px;font-weight:600;cursor:pointer;", "×");
                    remove.title = "タグ削除";
                    remove.onmouseenter = () => { remove.style.background = "#38262b"; remove.style.borderColor = "#9e5454"; };
                    remove.onmouseleave = () => { remove.style.background = "#261d20"; remove.style.borderColor = "#6b3a3a"; };
                    remove.onclick = () => { data.tags.splice(index, 1); dirty = true; render(); };
                    row.append(textInput, category, lock, moveUp, moveDown, remove);
                    list.appendChild(row);
                });
                list.scrollTop = prevScroll;
            };
            const loadData = (raw, fromQueue = false) => {
                const incoming = normalized(raw);
                if (fromQueue && dirty && data && !confirm("未保存の手動編集があります。新しいLLM分類結果で置き換えますか？")) return;
                if (fromQueue && data) {
                    const protectedTags = data.tags.filter(tag => tag.locked);
                    for (const old of protectedTags) {
                        const matching = incoming.tags.find(tag => tag.text === old.text);
                        if (matching) {
                            matching.category = old.category;
                            matching.locked = true;
                        }
                    }
                }
                data = incoming;
                dirty = false;
                render();
            };
            filter.onchange = render;
            add.onclick = () => {
                if (!data) data = { format: "anima_character_v2", version: 2, tags: [], original_prompt: input.value };
                data.tags.push({ id: data.tags.length, text: "", category: filter.value === "all" ? "other" : filter.value, locked: false });
                dirty = true;
                render();
                list.scrollTop = list.scrollHeight;
            };
            const jsonFileInput = el("input", "display:none;");
            jsonFileInput.type = "file";
            jsonFileInput.accept = ".json,application/json";
            toolbar.appendChild(jsonFileInput);
            importBtn.onclick = () => {
                jsonFileInput.value = "";
                jsonFileInput.click();
            };
            jsonFileInput.onchange = async () => {
                const file = jsonFileInput.files?.[0];
                if (!file) return;
                importBtn.disabled = true;
                try {
                    const raw = await file.text();
                    const incoming = normalized(raw.replace(/^\uFEFF/, ""));
                    if (dirty && !confirm("未保存の編集を破棄して読み込みますか？")) return;
                    loadData(incoming);
                    filter.value = "all";
                    render();
                    switchTab("review");
                } catch (err) {
                    alert(`読込失敗: ${err.message}`);
                } finally {
                    jsonFileInput.value = "";
                    importBtn.disabled = false;
                }
            };
            let classifying = false;
            runClassifyBtn.onclick = async () => {
                if (classifying) return;
                const promptText = String(input.value ?? "").trim();
                if (!promptText) {
                    alert("全身キャラクタープロンプトを入力してください。");
                    input.focus();
                    return;
                }
                classifying = true;
                runClassifyBtn.disabled = true;
                runClassifyBtn.style.opacity = "0.7";
                runClassifyBtn.style.cursor = "wait";
                runClassifyBtn.textContent = "⏳ LLMで分類中...";
                try {
                    const json = await postLlmJson("/anima/extractor/classify", {
                        character_prompt: promptText,
                        llm_provider: provider.value,
                        llm_api_key: apiKey.value,
                        llm_model: model.value
                    });
                    if (json.formatted_text) {
                        loadData(json.formatted_text, true);
                        filter.value = "all";
                        render();
                        switchTab("review");
                    }
                } catch (err) {
                    alert(`分類エラー: ${err.message}`);
                } finally {
                    classifying = false;
                    runClassifyBtn.disabled = false;
                    runClassifyBtn.style.opacity = "1";
                    runClassifyBtn.style.cursor = "pointer";
                    runClassifyBtn.textContent = "分類を実行";
                }
            };
            promptBtn.onclick = () => {
                try {
                    if (!data || !Array.isArray(data.tags)) throw Error("分類結果がありません。先に分類を実行するか、JSONを読み込んでください");
                    const flatPrompt = data.tags
                        .map(t => String(t.text ?? "").replace(/[\r\n]+/g, " ").trim())
                        .filter(Boolean)
                        .join(", ");
                    const topBar = el("div", "display:flex;align-items:center;justify-content:space-between;gap:6px;flex:0 0 auto;");
                    const copyBtn = el("button", buttonCss + "background:#176196;color:white;border-color:#3285c0;font-weight:600;padding:4px 10px;", "📋コピー");
                    copyBtn.onclick = async () => {
                        try {
                            if (navigator.clipboard?.writeText) {
                                await navigator.clipboard.writeText(flatPrompt);
                            } else {
                                panel.focus();
                                panel.select();
                                document.execCommand("copy");
                            }
                            const orig = copyBtn.textContent;
                            copyBtn.textContent = "✓ コピー完了";
                            copyBtn.style.background = "#1e7a4c";
                            copyBtn.style.borderColor = "#38a169";
                            setTimeout(() => {
                                if (copyBtn.isConnected) {
                                    copyBtn.textContent = orig;
                                    copyBtn.style.background = "#176196";
                                    copyBtn.style.borderColor = "#3285c0";
                                }
                            }, 1500);
                        } catch (_) {
                            panel.focus();
                            panel.select();
                            document.execCommand("copy");
                        }
                    };
                    topBar.append(label("現在のプロンプト（カンマ区切り・読み取り専用）"), copyBtn);
                    const panel = el("textarea", fieldCss + "flex:1;min-height:0;resize:none;font-family:Consolas,monospace;line-height:1.6;");
                    panel.value = flatPrompt;
                    const dialog = el("div", "position:absolute;inset:40px 10px 10px;background:#171b22;border:1px solid #64758c;border-radius:6px;padding:9px;display:flex;flex-direction:column;gap:7px;z-index:20;box-sizing:border-box;");
                    const close = el("button", buttonCss, "閉じる");
                    close.onclick = () => dialog.remove();
                    dialog.append(topBar, panel, close);
                    panel.readOnly = true;
                    root.appendChild(dialog);
                    root.style.position = "relative";
                } catch (err) { alert(err.message); }
            };
            save.onclick = async () => {
                let content;
                try {
                    if (data?.tags.some(t => !t.text.trim())) throw Error("空欄のタグがあります。修正または削除してください");
                    const missing = sourceCoverage();
                    if (missing.startsWith("元タグの未保持") && !confirm(`${missing}\nこのまま保存しますか？`)) return;
                    content = currentJSON();
                } catch (err) { alert(err.message); return; }
                let filename = prompt("charactersフォルダへ保存するファイル名", "anima_character.json");
                if (!filename?.trim()) return;
                filename = filename.trim();
                if (!filename.toLowerCase().endsWith(".json")) filename += ".json";
                try {
                    const response = await api.fetchApi("/anima/save_character", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ filename, content }) });
                    const result = await response.json();
                    if (!response.ok || !result.success) throw Error(result.error || `HTTP ${response.status}`);
                    dirty = false;
                    render();
                    alert(`保存完了: ${result.filename}\nStackerのプリセット一覧に表示されない場合はノードを再作成してください。`);
                } catch (err) { alert(`保存失敗: ${err.message}`); }
            };

            let pairState = {
                a: { data: null, filename: "", dirty: false },
                b: { data: null, filename: "", dirty: false },
                pairs: [],
                comparing: false
            };

            const pairHeaderGrid = el("div", "display:grid;grid-template-columns:1fr 1fr;gap:8px;flex:0 0 auto;");
            const buildSideLoader = (sideKey, titleText, accentColor) => {
                const box = el("div", "display:flex;flex-direction:column;gap:5px;padding:7px;background:#191c22;border:1px solid #343b46;border-radius:6px;min-width:0;");
                const topRow = el("div", "display:flex;align-items:center;justify-content:space-between;gap:4px;");
                const badge = el("span", `font-size:11px;font-weight:700;color:${accentColor};`, titleText);
                const info = el("span", "font-size:10px;color:#9da9b8;white-space:nowrap;", "未読込");
                topRow.append(badge, info);

                const selRow = el("div", "display:flex;gap:4px;align-items:center;");
                const select = el("select", fieldCss + "flex:1;padding:4px 5px;font-size:10px;");
                const refreshBtn = el("button", buttonCss + "padding:4px 6px;font-size:10px;", "↻");
                refreshBtn.title = "charactersフォルダのJSON一覧を更新";
                const fileBtn = el("button", buttonCss + "padding:4px 6px;font-size:10px;", "読込");
                fileBtn.title = "ローカルJSONファイルを選択して読込";
                const fileInp = el("input", "display:none;");
                fileInp.type = "file";
                fileInp.accept = ".json,application/json";

                const applyLoaded = (rawObj, fname) => {
                    const norm = normalized(rawObj);
                    pairState[sideKey] = { data: norm, filename: fname || "", dirty: false };
                    pairState.pairs = [];
                    updatePairInfo();
                    renderPairs();
                };

                select.onchange = async () => {
                    const fn = select.value;
                    if (!fn) return;
                    try {
                        const res = await api.fetchApi(`/anima/extractor/get_character?filename=${encodeURIComponent(fn)}`, { cache: "no-store" });
                        const json = await res.json();
                        if (!res.ok || !json.success) throw Error(json.error || `HTTP ${res.status}`);
                        applyLoaded(json.data, json.filename);
                    } catch (err) {
                        alert(`読込失敗 (${sideKey.toUpperCase()}): ${err.message}`);
                    }
                };
                refreshBtn.onclick = () => refreshPairPresets();
                fileBtn.onclick = () => { fileInp.value = ""; fileInp.click(); };
                fileInp.onchange = async () => {
                    const f = fileInp.files?.[0];
                    if (!f) return;
                    try {
                        const txt = await f.text();
                        applyLoaded(txt.replace(/^\uFEFF/, ""), f.name);
                        select.value = "";
                    } catch (err) {
                        alert(`読込失敗 (${sideKey.toUpperCase()}): ${err.message}`);
                    } finally {
                        fileInp.value = "";
                    }
                };

                selRow.append(select, refreshBtn, fileBtn, fileInp);
                box.append(topRow, selRow);
                return { box, select, info };
            };

            const sideAUI = buildSideLoader("a", "キャラクターA", "#78b4e8");
            const sideBUI = buildSideLoader("b", "キャラクターB", "#e8a078");
            pairHeaderGrid.append(sideAUI.box, sideBUI.box);

            const updatePairInfo = () => {
                for (const [k, ui] of [["a", sideAUI], ["b", sideBUI]]) {
                    const st = pairState[k];
                    if (!st.data) {
                        ui.info.textContent = "未読込";
                    } else {
                        ui.info.textContent = `${st.dirty ? "● " : ""}${st.data.tags.length}タグ`;
                    }
                }
            };

            refreshPairPresets = async () => {
                try {
                    const res = await api.fetchApi("/anima/extractor/list_characters", { cache: "no-store" });
                    const json = await res.json();
                    if (!res.ok || !json.success) return;
                    for (const [k, ui] of [["a", sideAUI], ["b", sideBUI]]) {
                        const prev = ui.select.value || pairState[k].filename;
                        ui.select.replaceChildren();
                        const placeholder = el("option", "", "プリセットを選択...");
                        placeholder.value = "";
                        ui.select.appendChild(placeholder);
                        for (const fn of json.files || []) {
                            const opt = el("option", "", fn);
                            opt.value = fn;
                            ui.select.appendChild(opt);
                        }
                        if (prev && (json.files || []).includes(prev)) ui.select.value = prev;
                    }
                } catch (_) {}
            };

            const pairActionBar = el("div", "display:flex;flex-wrap:wrap;align-items:center;gap:5px;flex:0 0 auto;");
            const compareBtn = el("button", buttonCss + "background:#176196;color:white;border-color:#3285c0;font-weight:700;", "🔍 重複・競合を比較解析");
            const bulkConvertABtn = el("button", buttonCss + "background:#21476b;color:#e4f2ff;border-color:#3c75ab;font-weight:600;", "⚡ 一括変換 (A側)");
            const bulkConvertBBtn = el("button", buttonCss + "background:#5e3422;color:#ffece3;border-color:#9c583b;font-weight:600;", "⚡ 一括変換 (B側)");
            const checkAllBtn = el("button", buttonCss + "padding:4px 7px;font-size:10px;", "全選択");
            const uncheckAllBtn = el("button", buttonCss + "padding:4px 7px;font-size:10px;", "全解除");
            pairActionBar.append(compareBtn, bulkConvertABtn, bulkConvertBBtn, checkAllBtn, uncheckAllBtn);

            const pairNotice = el("div", "flex:0 0 auto;font-size:10px;line-height:1.5;color:#c0cbd8;", "AとBのJSONを読み込み、［重複・競合を比較解析］を押してください。ウェイトは一切使用せず同じ意味の別表現に変換します。");
            const pairList = el("div", "flex:1;min-height:0;overflow:auto;border:1px solid #343b46;border-radius:6px;padding:6px;box-sizing:border-box;background:#191c22;display:flex;flex-direction:column;gap:6px;");

            const pairFooter = el("div", "display:flex;flex:0 0 auto;gap:6px;");
            const saveABtn = el("button", buttonCss + "flex:1;background:#176196;color:white;border-color:#3285c0;font-weight:600;", "AをJSON保存");
            const saveBBtn = el("button", buttonCss + "flex:1;background:#176196;color:white;border-color:#3285c0;font-weight:600;", "BをJSON保存");
            pairFooter.append(saveABtn, saveBBtn);

            pages.pair.append(pairHeaderGrid, pairActionBar, pairNotice, pairList, pairFooter);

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
            const rephraseSingleSide = async (pair, side, btnEl) => {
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
                    updatePairInfo();
                    renderPairs();
                    return;
                }

                const origLabel = btnEl.textContent;
                btnEl.disabled = true;
                btnEl.textContent = "…";
                try {
                    const avoid = [targetTag.text, otherTag?.text || "", cachedAlt];
                    const json = await postLlmJson("/anima/extractor/rephrase_single", {
                        target_text: targetTag.text,
                        other_text: otherTag?.text || "",
                        category: targetTag.category,
                        avoid,
                        llm_provider: provider.value,
                        llm_api_key: apiKey.value,
                        llm_model: model.value
                    });
                    const nextText = stripWeights(json.text);
                    if (nextText) {
                        targetTag.text = nextText;
                        if (isA) { pair.alt_a = nextText; pair.applied_a = true; }
                        else { pair.alt_b = nextText; pair.applied_b = true; }
                        pairState[side].dirty = true;
                        updatePairInfo();
                        renderPairs();
                    }
                } catch (err) {
                    alert(`変換エラー: ${err.message}`);
                } finally {
                    if (btnEl.isConnected) {
                        btnEl.disabled = false;
                        btnEl.textContent = origLabel;
                    }
                }
            };

            const renderPairs = () => {
                const prevScroll = pairList.scrollTop;
                pairList.replaceChildren();
                const hasPairs = pairState.pairs.length > 0;
                bulkConvertABtn.disabled = !hasPairs || pairState.comparing;
                bulkConvertBBtn.disabled = !hasPairs || pairState.comparing;
                checkAllBtn.disabled = !hasPairs;
                uncheckAllBtn.disabled = !hasPairs;

                if (!pairState.a.data || !pairState.b.data) {
                    pairList.appendChild(el("div", "font-size:11px;color:#8c96a6;padding:8px;", "キャラクターAとキャラクターBの両方のJSONを選択してください。"));
                    return;
                }
                if (!hasPairs) {
                    pairList.appendChild(el("div", "font-size:11px;color:#8c96a6;padding:8px;", "検出項目はありません。［重複・競合を比較解析］を実行するとここに一覧表示されます。"));
                    return;
                }

                pairState.pairs.forEach((pair) => {
                    const tagA = pairState.a.data.tags[pair.index_a];
                    const tagB = pairState.b.data.tags[pair.index_b];
                    if (!tagA || !tagB) return;

                    const card = el("div", "display:flex;flex-direction:column;gap:5px;padding:7px;background:#14171c;border:1px solid #2e3540;border-radius:6px;");

                    const metaRow = el("div", "display:flex;align-items:center;gap:6px;flex-wrap:wrap;");
                    const chk = el("input", "margin:0;accent-color:#1987d0;cursor:pointer;");
                    chk.type = "checkbox";
                    chk.checked = pair.checked !== false;
                    chk.onchange = () => { pair.checked = chk.checked; };

                    const isConflict = pair.type === "conflict";
                    const typeBadge = el(
                        "span",
                        `font-size:9px;font-weight:700;padding:2px 6px;border-radius:4px;${isConflict ? "background:#4a3319;color:#ffca7a;border:1px solid #7a5226;" : "background:#1b3854;color:#8cc8ff;border:1px solid #326494;"}`,
                        isConflict ? "競合注意" : "重複"
                    );
                    const catSpan = el("span", "font-size:9px;color:#8d99a8;", `[${CATEGORY_LABELS[tagA.category] || tagA.category} ⇔ ${CATEGORY_LABELS[tagB.category] || tagB.category}]`);
                    const reasonSpan = el("span", "font-size:10px;color:#c5cfdc;flex:1;min-width:120px;", pair.reason || "");
                    metaRow.append(chk, typeBadge, catSpan, reasonSpan);

                    const sideRow = el("div", "display:flex;align-items:center;gap:5px;width:100%;");

                    const boxA = el("div", "display:flex;align-items:center;gap:4px;flex:1;min-width:0;");
                    const inpA = el("input", fieldCss + `flex:1;min-width:0;padding:5px 6px;font-family:Consolas,monospace;font-size:11px;${pair.applied_a ? "border-color:#3a8059;background:#17241e;" : ""}`);
                    inpA.value = tagA.text;
                    inpA.disabled = !!tagA.locked;
                    inpA.title = tagA.locked ? "ロック中のタグです" : "キャラクターAのタグ（直接編集可能）";
                    inpA.oninput = () => {
                        tagA.text = stripWeights(inpA.value);
                        pairState.a.dirty = true;
                        updatePairInfo();
                    };
                    const btnA = el("button", buttonCss + "padding:5px 7px;font-size:10px;font-weight:600;white-space:nowrap;background:#21476b;border-color:#3c75ab;color:#e4f2ff;", tagA.locked ? "🔒" : "Aを変換");
                    btnA.disabled = !!tagA.locked;
                    btnA.title = tagA.locked ? "ロック中のため変換不可" : "同じ意味の別表現にAのタグを書き換えます";
                    btnA.onclick = () => rephraseSingleSide(pair, "a", btnA);
                    boxA.append(inpA, btnA);

                    const sep = el("span", "font-size:11px;color:#788496;flex:0 0 auto;", "⇔");

                    const boxB = el("div", "display:flex;align-items:center;gap:4px;flex:1;min-width:0;");
                    const inpB = el("input", fieldCss + `flex:1;min-width:0;padding:5px 6px;font-family:Consolas,monospace;font-size:11px;${pair.applied_b ? "border-color:#3a8059;background:#17241e;" : ""}`);
                    inpB.value = tagB.text;
                    inpB.disabled = !!tagB.locked;
                    inpB.title = tagB.locked ? "ロック中のタグです" : "キャラクターBのタグ（直接編集可能）";
                    inpB.oninput = () => {
                        tagB.text = stripWeights(inpB.value);
                        pairState.b.dirty = true;
                        updatePairInfo();
                    };
                    const btnB = el("button", buttonCss + "padding:5px 7px;font-size:10px;font-weight:600;white-space:nowrap;background:#5e3422;border-color:#9c583b;color:#ffece3;", tagB.locked ? "🔒" : "Bを変換");
                    btnB.disabled = !!tagB.locked;
                    btnB.title = tagB.locked ? "ロック中のため変換不可" : "同じ意味の別表現にBのタグを書き換えます";
                    btnB.onclick = () => rephraseSingleSide(pair, "b", btnB);
                    boxB.append(inpB, btnB);

                    sideRow.append(boxA, sep, boxB);
                    card.append(metaRow, sideRow);
                    pairList.appendChild(card);
                });

                pairList.scrollTop = prevScroll;
            };

            compareBtn.onclick = async () => {
                if (!pairState.a.data || !pairState.b.data) {
                    alert("キャラクターAとキャラクターBの両方のJSONを読み込んでください。");
                    return;
                }
                if (pairState.comparing) return;
                pairState.comparing = true;
                compareBtn.disabled = true;
                compareBtn.textContent = "⏳ LLMで比較解析中...";
                pairNotice.textContent = "AとBのタグを比較して、重複表現と同時生成時の競合リスクを解析しています…";
                renderPairs();

                try {
                    const json = await postLlmJson("/anima/extractor/compare_pair", {
                        tags_a: pairState.a.data.tags,
                        tags_b: pairState.b.data.tags,
                        llm_provider: provider.value,
                        llm_api_key: apiKey.value,
                        llm_model: model.value
                    });
                    pairState.pairs = (json.pairs || []).map(p => ({
                        ...p,
                        alt_a: stripWeights(p.alt_a),
                        alt_b: stripWeights(p.alt_b),
                        checked: true,
                        applied_a: false,
                        applied_b: false
                    }));
                    pairNotice.textContent = pairState.pairs.length
                        ? `検出完了: ${pairState.pairs.length}件の重複・競合候補が見つかりました（初期状態は全チェック済み）。`
                        : "重複・競合するタグは見つかりませんでした。";
                } catch (err) {
                    pairNotice.textContent = `解析エラー: ${err.message}`;
                    alert(`比較解析エラー: ${err.message}`);
                } finally {
                    pairState.comparing = false;
                    compareBtn.disabled = false;
                    compareBtn.textContent = "🔍 重複・競合を比較解析";
                    renderPairs();
                }
            };

            const runBulkConvert = async (side) => {
                const isA = side === "a";
                const targetData = isA ? pairState.a.data : pairState.b.data;
                const otherData = isA ? pairState.b.data : pairState.a.data;
                if (!targetData || !otherData) return;

                const targets = pairState.pairs.filter(p => p.checked !== false);
                if (!targets.length) {
                    alert("一括変換する項目にチェックを入れてください。");
                    return;
                }

                const btn = isA ? bulkConvertABtn : bulkConvertBBtn;
                const origText = btn.textContent;
                bulkConvertABtn.disabled = true;
                bulkConvertBBtn.disabled = true;
                btn.textContent = `⏳ ${isA ? "A" : "B"}側を一括変換中...`;

                let convertedCount = 0;
                let skippedLocked = 0;
                try {
                    for (const pair of targets) {
                        const idxT = isA ? pair.index_a : pair.index_b;
                        const idxO = isA ? pair.index_b : pair.index_a;
                        const tagT = targetData.tags[idxT];
                        const tagO = otherData.tags[idxO];
                        if (!tagT) continue;
                        if (tagT.locked) {
                            skippedLocked++;
                            continue;
                        }
                        let replacement = stripWeights(isA ? pair.alt_a : pair.alt_b);
                        if (!replacement || replacement.toLowerCase() === tagT.text.trim().toLowerCase()) {
                            const json = await postLlmJson("/anima/extractor/rephrase_single", {
                                target_text: tagT.text,
                                other_text: tagO?.text || "",
                                category: tagT.category,
                                avoid: [tagT.text, tagO?.text || ""],
                                llm_provider: provider.value,
                                llm_api_key: apiKey.value,
                                llm_model: model.value
                            });
                            replacement = stripWeights(json.text);
                        }
                        if (replacement && replacement.toLowerCase() !== tagT.text.trim().toLowerCase()) {
                            tagT.text = replacement;
                            if (isA) { pair.alt_a = replacement; pair.applied_a = true; }
                            else { pair.alt_b = replacement; pair.applied_b = true; }
                            pairState[side].dirty = true;
                            convertedCount++;
                        }
                    }
                    updatePairInfo();
                    renderPairs();
                    pairNotice.textContent = `${isA ? "キャラクターA" : "キャラクターB"}側で ${convertedCount}件 変換しました${skippedLocked ? `（ロック中 ${skippedLocked}件スキップ）` : ""}。保存ボタンでJSONに反映できます。`;
                } catch (err) {
                    alert(`一括変換エラー: ${err.message}`);
                } finally {
                    btn.textContent = origText;
                    renderPairs();
                }
            };

            bulkConvertABtn.onclick = () => runBulkConvert("a");
            bulkConvertBBtn.onclick = () => runBulkConvert("b");
            checkAllBtn.onclick = () => { pairState.pairs.forEach(p => { p.checked = true; }); renderPairs(); };
            uncheckAllBtn.onclick = () => { pairState.pairs.forEach(p => { p.checked = false; }); renderPairs(); };

            const savePairSide = async (side) => {
                const st = pairState[side];
                if (!st.data) {
                    alert(`キャラクター${side.toUpperCase()}のJSONが読み込まれていません。`);
                    return;
                }
                if (st.data.tags.some(t => !String(t.text || "").trim())) {
                    alert("空欄のタグがあります。入力または修正してください。");
                    return;
                }
                const sanitizedTags = st.data.tags.map((tag, id) => ({
                    ...tag,
                    id,
                    text: stripWeights(tag.text)
                }));
                const content = JSON.stringify({ ...st.data, tags: sanitizedTags }, null, 2);
                const defaultName = st.filename || `anima_character_${side}.json`;
                let filename = prompt(`charactersフォルダへ保存するファイル名（キャラ${side.toUpperCase()}）`, defaultName);
                if (!filename?.trim()) return;
                filename = filename.trim();
                if (!filename.toLowerCase().endsWith(".json")) filename += ".json";

                try {
                    const response = await api.fetchApi("/anima/save_character", {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({ filename, content })
                    });
                    const result = await response.json();
                    if (!response.ok || !result.success) throw Error(result.error || `HTTP ${response.status}`);
                    st.filename = result.filename;
                    st.dirty = false;
                    updatePairInfo();
                    await refreshPairPresets();
                    alert(`保存完了 (${side.toUpperCase()}): ${result.filename}`);
                } catch (err) {
                    alert(`保存失敗 (${side.toUpperCase()}): ${err.message}`);
                }
            };

            saveABtn.onclick = () => savePairSide("a");
            saveBBtn.onclick = () => savePairSide("b");

            renderPairs();

            root.append(tabs, pages.input, pages.review, pages.pair, pages.llm);
            const panel = node.addDOMWidget("extractor_panel", "custom", root, { serialize: false, hideOnZoom: false, getHeight: () => Math.max(400, (node.size?.[1] || 650) - 95) });
            panel.computeSize = width => [width || 640, Math.max(400, (node.size?.[1] || 650) - 95)];
            node.resultWidget = { get value() { return data ? currentJSON() : ""; }, set value(value) { try { loadData(value, true); } catch (err) { notice.textContent = `分類結果の解析に失敗: ${err.message}`; } } };
            const previousResize = node.onResize;
            node.onResize = function (size) {
                previousResize?.apply(this, arguments);
                this.size[0] = Math.max(620, this.size[0]);
                this.size[1] = Math.max(540, this.size[1]);
                root.style.height = `${Math.max(400, this.size[1] - 95)}px`;
                root.style.width = "100%";
            };
            switchTab("input");
            render();
            node.setSize([660, 680]);
            node.onResize(node.size);
        };
        const previousExecuted = nodeType.prototype.onExecuted;
        nodeType.prototype.onExecuted = function (message) {
            previousExecuted?.apply(this, arguments);
            if (message?.formatted_text?.[0] !== undefined && this.resultWidget) this.resultWidget.value = message.formatted_text[0];
        };
    }
});
