import { app } from '../../scripts/app.js';

const levels = [0.1, 0.2, 0.3, 0.5, 0.75, 1, 1.5, 2, 3, 4, 5];
const signatures = new WeakMap();
function update(node) {
    const ratio = node.widgets?.find(w => w.name === 'aspect_ratio');
    const res = node.widgets?.find(w => w.name === 'resolution');
    const multiple = node.widgets?.find(w => w.name === 'multiple');
    if (!ratio || !res || !multiple) return;
    const [a,b] = String(ratio.value).split(' ')[0].split(':').map(Number);
    const k = Number(multiple.value);
    if (!(a > 0 && b > 0 && Number.isInteger(k) && k >= 8 && k <= 256 && k % 8 === 0)) return;
    const mp = parseFloat(res.value);
    const align = x => { const q=x/k, f=Math.floor(q); return Math.max(k, (q-f===0.5 ? f+(f%2) : Math.round(q))*k); };
    const labels = levels.map(m => `${m} MP (${align(Math.sqrt(m*1048576*a/b))} × ${align(Math.sqrt(m*1048576*b/a))})`);
    const value = labels[levels.includes(mp) ? levels.indexOf(mp) : 1];
    const sig = `${ratio.value}|${k}|${value}`;
    const options = res.options;
    const old = options?.values;
    const same = Array.isArray(old) && old.length===labels.length && old.every((v,i)=>v===labels[i]);
    if (signatures.get(res) === sig && same && res.value === value) return;
    if (!same) {
        if (options) options.values = labels;
        else res.options = {values:labels};
    }
    if (res.value !== value) res.value = value;
    signatures.set(res,sig);
    node.setDirtyCanvas?.(true,true);
}
const wrapped = new WeakSet();
function bind(node) {
    for (const name of ['aspect_ratio','multiple']) {
        const w=node.widgets?.find(w=>w.name===name);
        if (!w || wrapped.has(w)) continue;
        const original=w.callback;
        try {
            w.callback=function(...args) {
                const result=original?.apply(this,args);
                update(node);
                return result;
            };
            wrapped.add(w);
        } catch {  }
    }
    update(node);
}
function scan(graph, seen=new Set()) {
    if (!graph || seen.has(graph)) return;
    seen.add(graph);
    for (const node of graph._nodes || []) {
        const sub=node.subgraph;
        const isSelector=node.comfyClass==='HKMCH3ResolutionSelector' || node.type==='HKMCH3ResolutionSelector';
        const isGroup=node.type==='d75ea91b-32a3-4f57-a609-7fbcd639843d' || (sub?._nodes || []).some(n=>n.type==='HKMCH3ResolutionSelector' || n.comfyClass==='HKMCH3ResolutionSelector');
        if (isSelector || isGroup) {
            try { bind(node); } catch(e) { if (!reported.has(node)) { reported.add(node); console.warn('[H3 Resolution Selector] Widget update failed',e); } }
        }
        if (!isGroup) scan(sub,seen);
    }
}
const reported=new WeakSet();
app.registerExtension({
    name:'HKMC.H3ResolutionSelector',
    async beforeRegisterNodeDef(nodeType,nodeData) {
        if (nodeData.name!=='HKMCH3ResolutionSelector') return;
        for (const hook of ['onNodeCreated','onConfigure']) {
            const original=nodeType.prototype[hook];
            nodeType.prototype[hook]=function(...args) {
                const result=original?.apply(this,args);
                bind(this);
                return result;
            };
        }
    },
    setup() {
        setInterval(()=>scan(app.graph),200);
    }
});
