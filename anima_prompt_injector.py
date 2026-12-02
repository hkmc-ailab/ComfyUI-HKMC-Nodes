import os
import json
import uuid
from server import PromptServer
from aiohttp import web

SNIPPET_FILE = os.path.join(os.path.dirname(__file__), "presets", "injector_snippets.json")


def load_snippets():
    os.makedirs(os.path.dirname(SNIPPET_FILE), exist_ok=True)
    if not os.path.exists(SNIPPET_FILE):
        default_items = [
            {
                "id": "default_shock",
                "name": "ギャグ顔：白目驚き",
                "prompt": "exaggerated shock, white-out eyes with tiny pinpoint pupils, jaw-dropped agape mouth, giant sweatdrop, trembling"
            },
            {
                "id": "default_panic",
                "name": "ギャグ顔：ぐるぐる目パニック",
                "prompt": "frantic panic, spinning spiral eyes, wide wavy yelling mouth, flying sweatdrops, clutching head"
            }
        ]
        save_snippets(default_items)
        return default_items
    try:
        with open(SNIPPET_FILE, "r", encoding="utf-8") as f:
            data = json.load(f)
        if isinstance(data, list):
            return data
    except Exception as e:
        print(f"[AnimaPromptInjector] Failed to load JSON: {e}")
    return []


def save_snippets(items):
    os.makedirs(os.path.dirname(SNIPPET_FILE), exist_ok=True)
    with open(SNIPPET_FILE, "w", encoding="utf-8") as f:
        json.dump(items, f, ensure_ascii=False, indent=2)


@PromptServer.instance.routes.get("/anima/injector/list")
async def anima_injector_list(request):
    return web.json_response({"items": load_snippets()}, headers={"Cache-Control": "no-store"})


@PromptServer.instance.routes.post("/anima/injector/save")
async def anima_injector_save(request):
    try:
        payload = await request.json()
        name = str(payload.get("name", "")).strip()
        prompt = str(payload.get("prompt", "")).strip()
        item_id = str(payload.get("id", "")).strip()

        if not name or not prompt:
            return web.json_response({"error": "名前とプロンプトの両方を入力してください。"}, status=400)

        items = load_snippets()
        if item_id:
            updated = False
            for item in items:
                if item.get("id") == item_id:
                    item["name"] = name
                    item["prompt"] = prompt
                    updated = True
                    break
            if not updated:
                items.append({"id": item_id, "name": name, "prompt": prompt})
        else:
            item_id = uuid.uuid4().hex[:10]
            items.append({"id": item_id, "name": name, "prompt": prompt})

        save_snippets(items)
        return web.json_response({"items": items, "saved_id": item_id})
    except Exception as e:
        return web.json_response({"error": str(e)}, status=500)


@PromptServer.instance.routes.post("/anima/injector/delete")
async def anima_injector_delete(request):
    try:
        payload = await request.json()
        ids = set(payload.get("ids", []))
        if not ids:
            return web.json_response({"error": "削除対象が選択されていません。"}, status=400)

        items = [item for item in load_snippets() if item.get("id") not in ids]
        save_snippets(items)
        return web.json_response({"items": items})
    except Exception as e:
        return web.json_response({"error": str(e)}, status=500)


class AnimaPromptInjector:
    @classmethod
    def INPUT_TYPES(cls):
        return {
            "required": {
                "selected_ids_json": ("STRING", {"default": "[]"}),
                "composed_prompt": ("STRING", {"multiline": True, "default": ""}),
            }
        }

    RETURN_TYPES = ("STRING",)
    RETURN_NAMES = ("prompt",)
    FUNCTION = "inject_prompt"
    CATEGORY = "Anima"

    def inject_prompt(self, selected_ids_json="[]", composed_prompt=""):
        # 最新のJSON内容と選択ID順からプロンプトを再構築（外部編集にも対応）
        try:
            selected_ids = json.loads(selected_ids_json)
            if not isinstance(selected_ids, list):
                selected_ids = []
        except Exception:
            selected_ids = []

        if selected_ids:
            item_map = {item.get("id"): item.get("prompt", "").strip(" ,") for item in load_snippets()}
            parts = [item_map[sid] for sid in selected_ids if sid in item_map and item_map[sid]]
            if parts:
                return (", ".join(parts),)

        return (composed_prompt.strip(" ,"),)