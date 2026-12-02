import { app } from "../../scripts/app.js";
import { api } from "../../scripts/api.js";

function installInjectorStyles() {
    if (document.getElementById("anima-injector-styles-v2")) return;
    const style = document.createElement("style");
    style.id = "anima-injector-styles-v2";
    style.textContent = `
        .api1 { display:flex;flex-direction:column;width:100%;height:100%;box-sizing:border-box;background:#000;color:#dbe0e6;font:11px -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;overflow:hidden;border-radius:8px;padding:12px;gap:11px; }
        .api1-top { display:flex;flex-direction:column;gap:5px;flex-shrink:0; }
        .api1-top-header { display:flex;justify-content:space-between;align-items:center; }
        .api1-label { font-size:10px;font-weight:600;color:#aeb7c2; }
        .api1-clear { background:#1d2229;color:#c5d3e0;border:1px solid #3b444f;border-radius:5px;font-size:10px;padding:4px 7px;cursor:pointer; }
        .api1-clear:hover:not(:disabled) { border-color:#6a9ac5; }
        .api1-clear:disabled { opacity:0.4;cursor:not-allowed; }
        .api1-preview { width:100%;height:68px;box-sizing:border-box;background:#141416;color:#aab9c7;border:1px solid #34383e;border-radius:8px;padding:8px;font:11px/1.5 -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;resize:none;outline:none; }
        .api1-preview:focus { border-color:#5b94c3; }

        /* 登録・編集・削除ボタン（維持） */
        .api1-toolbar { display:flex;gap:6px;flex-shrink:0; }
        .api1-btn { flex:1;padding:6px 4px;border-radius:6px;font-size:11px;font-weight:700;cursor:pointer;border:1px solid #383838;background:#1b1e24;color:#d6dee8;transition:0.12s; }
        .api1-btn:hover:not(:disabled) { border-color:#5b94c3;background:#232933;color:#fff; }
        .api1-btn:disabled { opacity:0.4;cursor:not-allowed; }
        .api1-btn.primary { background:#007acc;border-color:#278bd3;color:#fff; }
        .api1-btn.primary:hover:not(:disabled) { background:#1289db; }
        .api1-btn.danger:hover:not(:disabled) { background:#4a1c20;border-color:#c94a53;color:#ffd6d9; }

        /* 一覧エリア（DirectorのJSONリスト準拠・10件固定高さ＋下スクロール） */
        .api1-list-wrap { display:flex;flex-direction:column;flex:1;min-height:0;gap:5px; }
        .api1-list-header { display:flex;justify-content:space-between;align-items:center; }
        .api1-list-title { font-size:10px;font-weight:700;color:#bdc6d1; }
        .api1-list-summary { font-size:10px;color:#91a4b6; }
        .api1-list { display:flex;flex-direction:column;gap:2px;height:310px;max-height:310px;overflow-y:auto;overflow-x:hidden;background:#121416;border:1px solid #303843;border-radius:6px;padding:5px;box-sizing:border-box; }
        .api1-item { display:flex;align-items:center;gap:7px;height:28px;min-height:28px;max-height:28px;padding:0 6px;box-sizing:border-box;border-bottom:1px solid #292f36;border-radius:4px;cursor:pointer;user-select:none;color:#d1d8e0;font-size:11px; }
        .api1-item:last-child { border-bottom:0; }
        .api1-item:hover { background:#1c2128; }
        .api1-item.selected { background:#183247;color:#ffffff;font-weight:600; }
        .api1-item input[type="checkbox"] { margin:0;accent-color:#1987d0;flex:0 0 auto;cursor:pointer; }
        .api1-item-name { flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis; }
        .api1-empty { padding:24px 10px;text-align:center;color:#91a4b6;font-size:10px;line-height:1.5; }
        .api1-status { font-size:10px;color:#90a8bd;line-height:1.5;min-height:15px;flex-shrink:0; }

        /* モーダル（Director準拠デザイン） */
        .api1-modal-backdrop { position:fixed;inset:0;background:rgba(0,0,0,0.75);display:flex;align-items:center;justify-content:center;z-index:10050;font:11px -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif; }
        .api1-modal { width:440px;max-width:92vw;background:#0b0c0e;color:#dbe0e6;border:1px solid #383838;border-radius:8px;padding:14px;box-shadow:0 16px 40px rgba(0,0,0,0.75);display:flex;flex-direction:column;gap:11px; }
        .api1-modal-title { font-size:11px;font-weight:700;color:#fff;border-bottom:1px solid #353535;padding-bottom:6px; }
        .api1-modal-field { display:flex;flex-direction:column;gap:5px; }
        .api1-modal-field label { font-size:10px;font-weight:600;color:#aeb7c2; }
        .api1-modal-field input, .api1-modal-field textarea { width:100%;box-sizing:border-box;background:#202020;color:#e6e6e6;border:1px solid #383838;border-radius:8px;padding:8px;font:11px -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;outline:none; }
        .api1-modal-field input:focus, .api1-modal-field textarea:focus { border-color:#5b94c3; }
        .api1-modal-field textarea { min-height:110px;resize:vertical;line-height:1.5; }
        .api1-modal-error { color:#ff7b85;font-size:10px;min-height:14px; }
        .api1-modal-actions { display:flex;justify-content:flex-end;gap:7px;margin-top:2px; }
        .api1-modal-actions button { padding:7px 14px;border-radius:7px;font-size:11px;font-weight:600;cursor:pointer;border:1px solid #383838;background:#171717;color:#aab4bf; }
        .api1-modal-actions button:hover { border-color:#5b94c3;color:#fff; }
        .api1-modal-actions button.save { background:#007acc;border:1px solid #278bd3;border-radius:8px;color:#fff;font-weight:700; }
        .api1-modal-actions button.save:hover { background:#158ce0; }
    `;
    document.head.appendChild(style);
}

app.registerExtension({
    name: "HKMC.AnimaPromptInjectorUI",
    async beforeRegisterNodeDef(nodeType, nodeData) {
        if (nodeData.name !== "AnimaPromptInjector") return;

        const previousCreated = nodeType.prototype.onNodeCreated;
        nodeType.prototype.onNodeCreated = function () {
            previousCreated?.apply(this, arguments);
            installInjectorStyles();

            const node = this;
            const getWidget = name => node.widgets?.find(w => w.name === name);

            for (const name of ["selected_ids_json", "composed_prompt"]) {
                const w = getWidget(name);
                if (!w) continue;
                w.type = "hidden";
                w.computeSize = () => [0, -4];
                w.draw = () => {};
                if (w.inputEl) w.inputEl.style.display = "none";
            }

            let items = [];
            let selectedIds = [];
            let statusMessage = "";

            const parseSelected = () => {
                try {
                    const parsed = JSON.parse(String(getWidget("selected_ids_json")?.value || "[]"));
                    return Array.isArray(parsed) ? parsed.filter(x => typeof x === "string") : [];
                } catch {
                    return [];
                }
            };

            const syncWidgets = () => {
                const validSet = new Set(items.map(i => i.id));
                selectedIds = selectedIds.filter(id => validSet.has(id));

                const idWidget = getWidget("selected_ids_json");
                if (idWidget) idWidget.value = JSON.stringify(selectedIds);

                const map = new Map(items.map(i => [i.id, i.prompt.trim().replace(/^[,\s]+|[,\s]+$/g, "")]));
                const composed = selectedIds.map(id => map.get(id)).filter(Boolean).join(", ");

                const compWidget = getWidget("composed_prompt");
                if (compWidget) compWidget.value = composed;

                previewBox.value = composed;
                editBtn.disabled = selectedIds.length === 0;
                deleteBtn.disabled = selectedIds.length === 0;
                clearBtn.disabled = selectedIds.length === 0;
                countSummary.textContent = `適用 ${selectedIds.length} / ${items.length} 件`;
                node.setDirtyCanvas?.(true, true);
            };

            const make = (tag, text, cls) => {
                const el = document.createElement(tag);
                if (text !== undefined) el.textContent = text;
                if (cls) el.className = cls;
                return el;
            };

            const root = make("div", undefined, "api1");

            const topBox = make("div", undefined, "api1-top");
            const topHeader = make("div", undefined, "api1-top-header");
            const topLabel = make("div", "差し込み予定プロンプト", "api1-label");
            const clearBtn = make("button", "選択解除", "api1-clear");
            clearBtn.type = "button";
            topHeader.append(topLabel, clearBtn);

            const previewBox = make("textarea", undefined, "api1-preview");
            previewBox.readOnly = true;
            previewBox.placeholder = "一覧から項目を選択すると、ここに差し込みプロンプトが表示されます（複数選択可）";
            topBox.append(topHeader, previewBox);

            const toolbar = make("div", undefined, "api1-toolbar");
            const addBtn = make("button", "＋ 登録", "api1-btn primary");
            const editBtn = make("button", "編集", "api1-btn");
            const deleteBtn = make("button", "削除", "api1-btn danger");
            addBtn.type = editBtn.type = deleteBtn.type = "button";
            toolbar.append(addBtn, editBtn, deleteBtn);

            const listWrap = make("div", undefined, "api1-list-wrap");
            const listHeader = make("div", undefined, "api1-list-header");
            const listTitle = make("div", "登録プロンプト一覧", "api1-list-title");
            const countSummary = make("div", "適用 0 / 0 件", "api1-list-summary");
            listHeader.append(listTitle, countSummary);

            const listEl = make("div", undefined, "api1-list");
            listWrap.append(listHeader, listEl);

            const statusEl = make("div", "", "api1-status");

            root.append(topBox, toolbar, listWrap, statusEl);

            const renderList = () => {
                const prevScroll = listEl.scrollTop;
                listEl.replaceChildren();

                if (!items.length) {
                    listEl.appendChild(make("div", "登録されたプロンプトはありません。「＋ 登録」から追加してください。", "api1-empty"));
                } else {
                    const selectedSet = new Set(selectedIds);
                    for (const item of items) {
                        const isSelected = selectedSet.has(item.id);
                        const row = make("div", undefined, `api1-item${isSelected ? " selected" : ""}`);
                        row.title = item.prompt;

                        const checkbox = make("input");
                        checkbox.type = "checkbox";
                        checkbox.checked = isSelected;

                        const name = make("div", item.name, "api1-item-name");
                        row.append(checkbox, name);

                        const toggleItem = () => {
                            if (selectedSet.has(item.id)) {
                                selectedIds = selectedIds.filter(id => id !== item.id);
                            } else {
                                selectedIds = [...selectedIds, item.id];
                            }
                            syncWidgets();
                            renderList();
                        };

                        checkbox.onclick = e => {
                            e.stopPropagation();
                            toggleItem();
                        };
                        row.onclick = toggleItem;

                        listEl.appendChild(row);
                    }
                }
                syncWidgets();
                listEl.scrollTop = prevScroll;
                statusEl.textContent = statusMessage;
            };

            const openModal = (editItem = null) => {
                const backdrop = make("div", undefined, "api1-modal-backdrop");
                const modal = make("div", undefined, "api1-modal");
                const title = make("div", editItem ? "プロンプトの編集" : "新規プロンプト登録", "api1-modal-title");

                const nameField = make("div", undefined, "api1-modal-field");
                nameField.append(make("label", "表示名（一覧に表示される名前）"));
                const nameInput = make("input");
                nameInput.type = "text";
                nameInput.placeholder = "例：ギャグ顔驚き";
                nameInput.value = editItem ? editItem.name : "";
                nameField.appendChild(nameInput);

                const promptField = make("div", undefined, "api1-modal-field");
                promptField.append(make("label", "差し込みプロンプト"));
                const promptInput = make("textarea");
                promptInput.placeholder = "例：exaggerated shock, white-out eyes with tiny pinpoint pupils, jaw-dropped agape mouth, giant sweatdrop, trembling";
                promptInput.value = editItem ? editItem.prompt : "";
                promptField.appendChild(promptInput);

                const errorEl = make("div", "", "api1-modal-error");

                const actions = make("div", undefined, "api1-modal-actions");
                const cancelBtn = make("button", "キャンセル");
                const saveBtn = make("button", editItem ? "更新する" : "登録する", "save");
                cancelBtn.type = saveBtn.type = "button";
                actions.append(cancelBtn, saveBtn);

                modal.append(title, nameField, promptField, errorEl, actions);
                backdrop.appendChild(modal);

                const stopKey = e => e.stopPropagation();
                modal.addEventListener("keydown", stopKey);
                modal.addEventListener("keyup", stopKey);
                modal.addEventListener("keypress", stopKey);

                const close = () => backdrop.remove();
                cancelBtn.onclick = close;
                backdrop.onclick = e => { if (e.target === backdrop) e.stopPropagation(); };

                saveBtn.onclick = async () => {
                    const name = nameInput.value.trim();
                    const prompt = promptInput.value.trim();
                    if (!name || !prompt) {
                        errorEl.textContent = "名前とプロンプトの両方を入力してください。";
                        return;
                    }
                    saveBtn.disabled = true;
                    try {
                        const res = await api.fetchApi("/anima/injector/save", {
                            method: "POST",
                            headers: { "Content-Type": "application/json" },
                            body: JSON.stringify({
                                id: editItem ? editItem.id : "",
                                name,
                                prompt
                            })
                        });
                        const data = await res.json();
                        if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
                        items = data.items || [];
                        statusMessage = editItem ? `「${name}」を更新しました。` : `「${name}」を登録しました。`;
                        close();
                        renderList();
                    } catch (err) {
                        errorEl.textContent = `保存エラー: ${err.message}`;
                        saveBtn.disabled = false;
                    }
                };

                document.body.appendChild(backdrop);
                nameInput.focus();
            };

            const loadItems = async () => {
                try {
                    const res = await api.fetchApi("/anima/injector/list", { cache: "no-store" });
                    const data = await res.json();
                    items = Array.isArray(data.items) ? data.items : [];
                    selectedIds = parseSelected();
                    renderList();
                } catch (err) {
                    statusMessage = `一覧の読み込みに失敗: ${err.message}`;
                    renderList();
                }
            };

            clearBtn.onclick = () => {
                selectedIds = [];
                statusMessage = "選択をすべて解除しました。";
                renderList();
            };

            addBtn.onclick = () => openModal(null);

            editBtn.onclick = () => {
                if (!selectedIds.length) return;
                const targetId = selectedIds[selectedIds.length - 1];
                const target = items.find(i => i.id === targetId);
                if (target) openModal(target);
            };

            deleteBtn.onclick = async () => {
                if (!selectedIds.length) return;
                const count = selectedIds.length;
                if (!confirm(`選択中の ${count} 件を削除しますか？`)) return;

                try {
                    const res = await api.fetchApi("/anima/injector/delete", {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({ ids: selectedIds })
                    });
                    const data = await res.json();
                    if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
                    items = data.items || [];
                    selectedIds = [];
                    statusMessage = `${count} 件を削除しました。`;
                    renderList();
                } catch (err) {
                    statusMessage = `削除エラー: ${err.message}`;
                    renderList();
                }
            };

            const MIN_WIDTH = 340;
            const MIN_HEIGHT = 515;
            const widget = node.addDOMWidget("anima_injector_panel", "custom", root, {
                serialize: false,
                hideOnZoom: false,
                getMinHeight: () => MIN_HEIGHT,
                getHeight: () => "100%",
                afterResize: () => {
                    root.style.width = "100%";
                    root.style.height = "100%";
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
            };

            node.setSize?.([Math.max(node.size?.[0] || 0, MIN_WIDTH), Math.max(node.size?.[1] || 0, MIN_HEIGHT)]);
            node._animaInjectorReload = loadItems;
            loadItems();
        };

        const oldConfigure = nodeType.prototype.onConfigure;
        nodeType.prototype.onConfigure = function () {
            const res = oldConfigure?.apply(this, arguments);
            queueMicrotask(() => this._animaInjectorReload?.());
            return res;
        };
    }
});