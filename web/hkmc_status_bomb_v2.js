import { app } from "../../scripts/app.js";

const MASTER_TYPE_V2 = "HKMCMasterBombSwitchV2";
const CHILD_TYPE_V2 = "HKMCChildBombGateV2";
const SIG_TYPE_V2 = "HKMC_BOMB_SIG_V2";

function collectAllGraphsV2() {
    const root = app.graph;
    const graphs = new Set();
    if (!root) return Array.from(graphs);
    graphs.add(root);

    const explore = (g) => {
        if (!g) return;
        if (g._nodes) {
            g._nodes.forEach(n => {
                const inner = n.subgraph || n.inner_graph;
                if (inner && !graphs.has(inner)) {
                    graphs.add(inner);
                    explore(inner);
                }
            });
        }
        if (g.subgraphs) {
            const list = g.subgraphs instanceof Map ? Array.from(g.subgraphs.values()) : Object.values(g.subgraphs);
            list.forEach(sg => {
                if (sg && !graphs.has(sg)) {
                    graphs.add(sg);
                    explore(sg);
                }
            });
        }
    };
    explore(root);

    return Array.from(graphs);
}

function findLinkGloballyV2(linkId, allGraphs) {
    if (linkId == null) return null;
    for (const g of allGraphs) {
        if (g.links) {
            if (Array.isArray(g.links) && g.links[linkId]) return g.links[linkId];
            if (g.links instanceof Map && g.links.has(linkId)) return g.links.get(linkId);
            if (typeof g.links === "object" && g.links[linkId]) return g.links[linkId];
        }
    }
    return null;
}

function findNodeGloballyV2(nodeId, allGraphs) {
    if (nodeId == null) return null;
    for (const g of allGraphs) {
        if (g.getNodeById) {
            const n = g.getNodeById(nodeId);
            if (n) return n;
        }
        if (g._nodes) {
            const n = g._nodes.find(item => item && item.id === nodeId);
            if (n) return n;
        }
    }
    return null;
}

function isMasterV2Node(n) {
    if (!n) return false;
    return n.type === MASTER_TYPE_V2 || n.comfyClass === MASTER_TYPE_V2;
}

function isChildV2Node(n) {
    if (!n) return false;
    return n.type === CHILD_TYPE_V2 || n.comfyClass === CHILD_TYPE_V2;
}

function getMasterSignalV2(allGraphs) {
    for (const g of allGraphs) {
        if (!g._nodes) continue;
        for (const n of g._nodes) {
            if (isMasterV2Node(n) && n.mode !== 2 && n.mode !== 4) {
                const wEnabled = n.widgets?.find(w => w.name === "enabled");
                const wVal = n.widgets?.find(w => w.name === "value");
                const isEnabled = wEnabled ? !!wEnabled.value : false;
                const countVal = wVal ? (parseInt(wVal.value, 10) || 0) : 0;
                return isEnabled ? countVal : 0;
            }
        }
    }
    return null;
}

let activePostV2 = null;
export function triggerBombExecutionV2(post = activePostV2, strict = false) {
    try {
        const rootGraph = app.graph;
        if (!rootGraph) return;

        const allGraphs = collectAllGraphsV2();
        const childNodes = [];

        allGraphs.forEach(g => {
            if (!g._nodes) return;
            g._nodes.forEach(n => {
                if (isChildV2Node(n)) {
                    childNodes.push({ node: n, graph: g });
                }
            });
        });

        if (childNodes.length === 0) return;

        const signal = getMasterSignalV2(allGraphs);
        if (signal === null) return;

        let anyModeChanged = false;

        childNodes.forEach(({ node: child, graph: childGraph }) => {
            const clipIndexWidget = child.widgets?.find(w => w.name === "clip_index");
            const actionWidget = child.widgets?.find(w => w.name === "action");
            const invertWidget = child.widgets?.find(w => w.name === "invert");
            const modeWidget = child.widgets?.find(w => w.name === "match_mode");

            const clipIndex = clipIndexWidget ? (parseInt(clipIndexWidget.value, 10) || 1) : 1;
            const actionStr = actionWidget ? actionWidget.value : "mute";
            const isInvert = invertWidget ? !!invertWidget.value : false;
            const matchMode = modeWidget
                ? modeWidget.value
                : (child.widgets_values_named?.match_mode || (Array.isArray(child.widgets_values) ? child.widgets_values[3] : "range") || "range");

            let effectiveSignal = signal;
            const role = child.properties?.hkmc_latent_role;
            if (role) {
                // Read promoted widgets on the actual subgraph instance, not stale inner defaults.
                const groups = (rootGraph._nodes || []).filter(n =>
                    ["enabled_9", "enabled_8", "value_2"].every(name =>
                        n.inputs?.some(input => input.name === name)) &&
                    n.inputs?.some(input => input.name === "latent_signal"));
                if (groups.length !== 1) throw new Error("HKMC Latent settings group not unique");
                const group = groups[0];
                const get = name => group.widgets?.find(w => w.name === name)?.value;
                const count = Number(get("value_2"));
                const clip = get("enabled_9");
                const upscale = get("enabled_8");
                if (!Number.isInteger(count) || typeof clip !== "boolean" || typeof upscale !== "boolean") {
                    throw new Error("HKMC Latent promoted widgets unavailable");
                }
                effectiveSignal = role === "clip" ? ((post ? post.clip : clip) ? count : 0) : ((post ? post.upscale : upscale) ? 8 : 0);
            }
            let shouldBomb = false;
            if (effectiveSignal === 0) {
                shouldBomb = false;
            } else if (matchMode === "bitmask") {
                shouldBomb = ((effectiveSignal & clipIndex) !== 0);
            } else {
                shouldBomb = (clipIndex <= effectiveSignal);
            }

            if (isInvert) {
                shouldBomb = !shouldBomb;
            }

            const targetMode = shouldBomb ? (actionStr === "mute" ? 2 : 4) : 0;
            const searchOrder = childGraph ? [childGraph, ...allGraphs.filter(g => g !== childGraph)] : allGraphs;

            child.inputs?.forEach(input => {
                if (input.name && input.name.startsWith("target_") && input.link != null) {
                    const targetLink = findLinkGloballyV2(input.link, searchOrder);
                    if (targetLink) {
                        const targetNode = findNodeGloballyV2(targetLink.origin_id, searchOrder);
                        if (targetNode && !isMasterV2Node(targetNode) && !isChildV2Node(targetNode) && targetNode.mode !== targetMode) {
                            targetNode.mode = targetMode;
                            anyModeChanged = true;
                            if (targetNode.graph && targetNode.graph.setDirtyCanvas) {
                                targetNode.graph.setDirtyCanvas(true, true);
                            }
                        }
                    }
                }
            });
        });

        if (anyModeChanged && app.canvas) {
            app.canvas.setDirty(true, true);
        }
    } catch (error) {
        console.error("[HKMC Bomb v2]", error);
        if (post || strict) throw error;
    }
}

window._hkmcTriggerBombExecutionV2 = (post = null) => { activePostV2 = post; return triggerBombExecutionV2(post, true); };

function cleanupGhostOutputsV2(node) {
    try {
        if (node.outputs && node.outputs.length > 0) {
            for (let i = node.outputs.length - 1; i >= 0; i--) {
                node.removeOutput(i);
            }
            if (node.setDirtyCanvas) node.setDirtyCanvas(true, true);
        }
    } catch (e) {}
}

function manageChildTargetInputsV2(node) {
    try {
        if (!node.inputs) return;

        let lastConnectedSlot = 0;
        node.inputs.forEach((input) => {
            if (input.name && input.name.startsWith("target_")) {
                const slotNum = parseInt(input.name.slice(7), 10);
                if (input.link != null && !isNaN(slotNum) && slotNum > lastConnectedSlot) {
                    lastConnectedSlot = slotNum;
                }
            }
        });

        const targetCount = lastConnectedSlot + 1;

        for (let i = 1; i <= targetCount; i++) {
            const slotName = `target_${String(i).padStart(2, "0")}`;
            if (!node.inputs.some(inp => inp.name === slotName)) {
                node.addInput(slotName, "*");
            }
        }

        for (let i = node.inputs.length - 1; i >= 0; i--) {
            const input = node.inputs[i];
            if (input.name && input.name.startsWith("target_")) {
                const slotNum = parseInt(input.name.slice(7), 10);
                if (!isNaN(slotNum) && slotNum > targetCount && input.link == null) {
                    node.removeInput(i);
                }
            }
        }

        if (node.setDirtyCanvas) node.setDirtyCanvas(true, true);
    } catch (e) {}
}

function manageMasterOutputSlotsV2(node) {
    try {
        if (!node.outputs) return;

        const previousOutputCount = node.outputs.length;

        let lastConnectedOut = 0;
        node.outputs.forEach((out, idx) => {
            if (out.links && out.links.length > 0) {
                lastConnectedOut = idx + 1;
            }
        });

        const targetOutCount = Math.max(1, lastConnectedOut + 1);

        while (node.outputs.length < targetOutCount) {
            const nextIdx = node.outputs.length + 1;
            node.addOutput(`signal_out_${nextIdx}`, SIG_TYPE_V2);
        }

        while (node.outputs.length > targetOutCount) {
            const lastOut = node.outputs[node.outputs.length - 1];
            if (!lastOut.links || lastOut.links.length === 0) {
                node.removeOutput(node.outputs.length - 1);
            } else {
                break;
            }
        }

        if (previousOutputCount !== node.outputs.length) {
            if (typeof node.computeSize === "function" &&
                typeof node.setSize === "function") {

                const computedSize = node.computeSize();

                node.setSize([
                    node.size[0],
                    computedSize[1]
                ]);
            }
        }

        if (node.setDirtyCanvas) node.setDirtyCanvas(true, true);
    } catch (e) {}
}

function setupNodeHooksV2(node) {
    if (!node) return;
    const isMaster = isMasterV2Node(node);
    const isChild = isChildV2Node(node);

    if (isMaster && !node._bomb_v2_hooked) {
        node._bomb_v2_hooked = true;
        const origOnConnectionsChange = node.onConnectionsChange;
        node.onConnectionsChange = function (type, index, isConnected) {
            let res;
            try { if (origOnConnectionsChange) res = origOnConnectionsChange.apply(this, arguments); } catch (e) {}
            if (type === 2) manageMasterOutputSlotsV2(this);
            setTimeout(triggerBombExecutionV2, 30);
            return res;
        };
        manageMasterOutputSlotsV2(node);
    }

    if (isChild && !node._bomb_v2_hooked) {
        node._bomb_v2_hooked = true;
        cleanupGhostOutputsV2(node);
        const origOnConnectionsChange = node.onConnectionsChange;
        node.onConnectionsChange = function (type, index, isConnected) {
            let res;
            try { if (origOnConnectionsChange) res = origOnConnectionsChange.apply(this, arguments); } catch (e) {}
            if (type === 1) manageChildTargetInputsV2(this);
            setTimeout(triggerBombExecutionV2, 30);
            return res;
        };
        manageChildTargetInputsV2(node);
    }

    if ((isMaster || isChild || node.properties?.hkmc_latent_settings || node.properties?.hkmc_upscale_settings || node.inputs?.some(input => input.name === "latent_signal")) && node.widgets) {
        node.widgets.forEach(w => {
            if (!w._bomb_v2_cb_hooked) {
                w._bomb_v2_cb_hooked = true;
                const orig = w.callback;
                w.callback = function () {
                    let res;
                    try {
                        if (orig) res = orig.apply(this, arguments);
                    } catch (e) {}
                    setTimeout(triggerBombExecutionV2, 30);
                    return res;
                };
            }
        });
    }
}

app.registerExtension({
    name: "HKMC.StatusBombV2",

    nodeCreated(node) {
        setupNodeHooksV2(node);
    },

    loadedGraphNode(node) {
        setupNodeHooksV2(node);
    },

    async afterConfigureGraph() {
        const allGraphs = collectAllGraphsV2();
        allGraphs.forEach(g => {
            if (!g._nodes) return;
            g._nodes.forEach(setupNodeHooksV2);
        });
        setTimeout(triggerBombExecutionV2, 250);

        if (!window._hkmc_bomb_v2_interval) {
        }
    },

    async beforeQueuePrompt() {
        triggerBombExecutionV2(null, true);
    }
});
