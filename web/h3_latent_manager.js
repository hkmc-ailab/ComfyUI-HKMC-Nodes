import { app } from "../../scripts/app.js";
import { api } from "../../scripts/api.js";

const EMPTY = "(no saved latents)";
let values = null;
let requestVersion = 0;
const installed = new WeakSet();

function update(node) {
    const widget = node.widgets?.find(w => w.name === "latent_id");
    if (!widget || !values) return;
    const previous = widget.value;
    widget.options ??= {};
    widget.options.values = [...values];
    if (!values.includes(previous)) widget.value = EMPTY;
    node.setDirtyCanvas?.(true, true);
}

function visit(graph, seen = new Set()) {
    if (!graph || seen.has(graph)) return;
    seen.add(graph);
    for (const node of graph._nodes ?? graph.nodes ?? []) {
        if (node.comfyClass === "H3LatentLoader" || node.type === "H3LatentLoader") {
            install(node);
            update(node);
        }
        if (node.subgraph) visit(node.subgraph, seen);
    }
}

async function refresh() {
    const version = ++requestVersion;
    const response = await api.fetchApi("/h3/latent_manager/list", { cache: "no-store" });
    if (!response.ok) throw new Error(`Latent list HTTP ${response.status}`);
    const data = await response.json();
    if (!Array.isArray(data.values) || !data.values.includes(EMPTY)) throw new Error("Invalid latent list");
    if (version !== requestVersion) return;
    values = data.values;
    visit(app.graph);
    app.graph?.setDirtyCanvas?.(true, true);
}
function refreshQuietly() {
    refresh().catch(error => console.warn("[H3 Latent Loader] Refresh failed", error));
}
function install(node) {
    if (installed.has(node)) return;
    installed.add(node);
    const button = node.addWidget("button", "Refresh Latent List", null, async () => {
        try { await refresh(); update(node); }
        catch (error) { alert(`H3 Latent Loader: ${error.message}`); }
    }, { serialize: false });
    button.serialize = false;
}
app.registerExtension({
    name: "HKMC.H3LatentManager",
    setup() {
        api.addEventListener("hkmc_h3_latent_saved", refreshQuietly);
        refreshQuietly();
    },
    afterConfigureGraph() { refreshQuietly(); },
    async beforeRegisterNodeDef(nodeType, nodeData) {
        if (nodeData.name !== "H3LatentLoader") return;
        const created = nodeType.prototype.onNodeCreated;
        nodeType.prototype.onNodeCreated = function (...args) {
            const result = created?.apply(this, args);
            install(this);
            refreshQuietly();
            return result;
        };
    }
});
