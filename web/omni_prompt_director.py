import os
import re
import json
import uuid
import struct
import asyncio
import tempfile
import requests
from openai import OpenAI
import nodes
import folder_paths
from server import PromptServer
from aiohttp import web

from .anima_prompt_director import AnimaPromptDirector, BACKGROUND_ONLY_POSITIVE, BACKGROUND_ONLY_NEGATIVE
from .anima_character_extractor import AnimaCharacterExtractor, VALID_CATEGORIES, _characters_dir, _strip_weights
from .anima_dataset_stacker import AnimaDatasetStacker

_IMAGE_EXTS = (".png", ".webp", ".jpg", ".jpeg")


def _get_lycoris_list():
    files = []
    try:
        if "lycoris" in folder_paths.folder_names_and_paths:
            files.extend(folder_paths.get_filename_list("lycoris"))
    except Exception:
        pass
    try:
        models_dir = getattr(folder_paths, "models_dir", "")
        if models_dir:
            lyco_dir = os.path.join(models_dir, "lycoris")
            if os.path.isdir(lyco_dir):
                for root_dir, _, fnames in os.walk(lyco_dir):
                    for fn in fnames:
                        if fn.lower().endswith((".safetensors", ".pt", ".ckpt", ".bin")):
                            rel = os.path.relpath(os.path.join(root_dir, fn), lyco_dir)
                            if rel not in files:
                                files.append(rel)
    except Exception:
        pass
    return sorted(list(set(files)), key=str.casefold)


def _get_lora_list():
    try:
        return sorted(list(set(folder_paths.get_filename_list("loras"))), key=str.casefold)
    except Exception:
        return []


def _resolve_lora_or_lycoris_path(kind, name):
    if not name:
        return None
    if kind == "lycoris":
        try:
            if "lycoris" in folder_paths.folder_names_and_paths:
                p = folder_paths.get_full_path("lycoris", name)
                if p and os.path.isfile(p):
                    return p
        except Exception:
            pass
        models_dir = getattr(folder_paths, "models_dir", "")
        if models_dir:
            cand = os.path.join(models_dir, "lycoris", name)
            if os.path.isfile(cand):
                return cand
    try:
        p = folder_paths.get_full_path("loras", name)
        if p and os.path.isfile(p):
            return p
    except Exception:
        pass
    return None


def _extract_triggers_from_safetensors_header(file_path):
    """Read safetensors JSON metadata header without loading tensor weights."""
    if not file_path or not file_path.lower().endswith(".safetensors") or not os.path.isfile(file_path):
        return []
    try:
        with open(file_path, "rb") as f:
            header_len_bytes = f.read(8)
            if len(header_len_bytes) < 8:
                return []
            header_len = struct.unpack("<Q", header_len_bytes)[0]
            if header_len <= 0 or header_len > 10 * 1024 * 1024:
                return []
            header_json = json.loads(f.read(header_len).decode("utf-8", errors="ignore"))
        meta = header_json.get("__metadata__", {})
        if not isinstance(meta, dict):
            return []

        triggers = []
        tp = meta.get("modelspec.trigger_phrase")
        if isinstance(tp, str) and tp.strip():
            for part in tp.split(","):
                p = part.strip()
                if p and p not in triggers:
                    triggers.append(p)

        tf_raw = meta.get("ss_tag_frequency")
        if isinstance(tf_raw, str) and tf_raw.strip():
            tf = json.loads(tf_raw)
            if isinstance(tf, dict):
                tag_scores = {}
                for _dir_name, tags_dict in tf.items():
                    if isinstance(tags_dict, dict):
                        for t, cnt in tags_dict.items():
                            t_clean = str(t).strip()
                            if t_clean:
                                tag_scores[t_clean] = tag_scores.get(t_clean, 0) + (int(cnt) if isinstance(cnt, (int, float)) else 1)
                sorted_tags = sorted(tag_scores.items(), key=lambda x: x[1], reverse=True)
                for t_clean, _ in sorted_tags[:10]:
                    if t_clean not in triggers:
                        triggers.append(t_clean)
        return triggers
    except Exception:
        return []


def _extract_model_triggers_and_preview(full_path):
    """
    Extract trigger words from Stability Matrix / Civitai sidecar JSON files
    (.cm-info.json, .civitai.info, .json) or safetensors header, and find preview image path.
    """
    if not full_path or not os.path.isfile(full_path):
        return "", None

    base_no_ext = os.path.splitext(full_path)[0]
    triggers = []

    def add_trigger_val(val):
        if isinstance(val, str):
            for part in val.split(","):
                p = part.strip()
                if p and p not in triggers:
                    triggers.append(p)
        elif isinstance(val, list):
            for item in val:
                add_trigger_val(item)

    sidecar_candidates = [
        f"{base_no_ext}.cm-info.json",
        f"{full_path}.cm-info.json",
        f"{base_no_ext}.civitai.info",
        f"{full_path}.civitai.info",
        f"{base_no_ext}.json",
    ]
    for sc in sidecar_candidates:
        if not os.path.isfile(sc):
            continue
        try:
            with open(sc, "r", encoding="utf-8", errors="ignore") as f:
                data = json.load(f)
            if isinstance(data, dict):
                for key in ("trainedWords", "TrainedWords", "triggerWords", "TriggerWords", "trigger_words", "activation text", "activation_text"):
                    if key in data:
                        add_trigger_val(data[key])
                for sub_key in ("ModelVersion", "modelVersion", "civitai", "metadata"):
                    sub = data.get(sub_key)
                    if isinstance(sub, dict):
                        for key in ("trainedWords", "TrainedWords", "triggerWords", "trigger_words"):
                            if key in sub:
                                add_trigger_val(sub[key])
        except Exception:
            pass
        if triggers:
            break

    if not triggers:
        triggers = _extract_triggers_from_safetensors_header(full_path)

    preview_path = None
    preview_candidates = [
        f"{base_no_ext}.preview{ext}" for ext in _IMAGE_EXTS
    ] + [
        f"{base_no_ext}{ext}" for ext in _IMAGE_EXTS
    ] + [
        f"{full_path}.preview{ext}" for ext in _IMAGE_EXTS
    ]
    for pc in preview_candidates:
        if os.path.isfile(pc):
            preview_path = pc
            break

    return ", ".join(triggers), preview_path


def _pos_to_english_phrase(pos_label, fallback="on the left"):
    s = str(pos_label or "").lower()
    if "foreground left" in s or "手前・左" in s:
        return "in the foreground on the left"
    if "foreground right" in s or "手前・右" in s:
        return "in the foreground on the right"
    if "background left" in s or "奥・左" in s:
        return "in the background on the left"
    if "background right" in s or "奥・右" in s:
        return "in the background on the right"
    if "left" in s or "左" in s:
        return "on the left"
    if "right" in s or "右" in s:
        return "on the right"
    if "top" in s or "上" in s:
        return "in the upper part of the frame"
    if "bottom" in s or "下" in s:
        return "in the lower part of the frame"
    return fallback


def _split_clean_tags(raw_text):
    if not raw_text:
        return []
    parts = re.split(r",(?![^()]*\))", str(raw_text))
    cleaned = []
    seen = set()
    for p in parts:
        t = p.strip().strip(",").strip()
        if not t:
            continue
        low = t.lower()
        if low in seen:
            continue
        seen.add(low)
        cleaned.append(t)
    return cleaned


def _is_redundant_or_negative_duo_tag(tag):
    low = str(tag or "").strip().lower()
    if not low:
        return True
    if re.match(r"^character\s*[ab]\b", low):
        return True
    if re.match(r"^no\s+", low):
        return True
    redundant_exact = {
        "entire figure visible",
        "head to toe framing",
        "distinct color zones",
        "clean color separation",
        "consistent clothing colors",
        "consistent ear colors",
        "distinct ear color zones",
        "simple unadorned neck gaiter",
        "uniform black color",
        "plain black footwear",
        "clean outfit design",
        "natural hair gravity",
    }
    if low in redundant_exact:
        return True
    return False


_RULES_DIRNAME = "rules"


def _load_duo_rules_text():
    base_dir = os.path.dirname(os.path.abspath(__file__))
    rules_dir = os.path.join(base_dir, _RULES_DIRNAME)
    if not os.path.isdir(rules_dir):
        return ""

    chunks = []
    for fn in sorted(os.listdir(rules_dir), key=str.casefold):
        if not fn.lower().endswith(".txt"):
            continue
        fp = os.path.join(rules_dir, fn)
        if not os.path.isfile(fp):
            continue
        try:
            with open(fp, "r", encoding="utf-8") as f:
                content = f.read().strip()
            if content:
                chunks.append(f"### {fn}\n{content}")
        except Exception:
            pass
    return "\n\n".join(chunks)


def _call_llm_for_duo_optimization(prompt_text, rules_text, pos_a, pos_b, provider, api_key, model):
    """
    LLMで全体プロンプトを再成形する。
    利用できない・失敗した場合は None を返し、呼び出し側でルールベースへフォールバックする。
    """
    prov = str(provider or "").strip()
    mdl = str(model or "").strip()
    if not prov or prov == "None (Raw Tag)" or not mdl:
        return None

    system_instruction = (
        "You are a prompt optimizer for 2-character anime image generation.\n"
        "Follow the rules below strictly while preserving core visual traits, colors, and requested framing.\n"
        "Remove 'Character A' / 'Character B' labels and convert positions into natural English.\n"
        "Consolidate shared tags into COMPOSITION & COMMON without duplicates.\n"
        "Output ONLY the final optimized prompt text.\n\n"
        + (rules_text or "")
    )
    user_payload = (
        f"pos_a: {pos_a}\n"
        f"pos_b: {pos_b}\n\n"
        f"--- CURRENT PROMPT ---\n{prompt_text}"
    )

    try:
        if prov == "Ollama (Local)":
            base_url = os.environ.get("OLLAMA_HOST", "http://127.0.0.1:11434").rstrip("/")
            r = requests.post(
                f"{base_url}/api/chat",
                json={
                    "model": mdl,
                    "stream": False,
                    "options": {
                        "num_ctx": 8192,
                    },
                    "messages": [
                        {"role": "system", "content": system_instruction},
                        {"role": "user", "content": user_payload},
                    ],
                },
                timeout=300,
            )
            if not r.ok:
                print(f"[OmniPromptDirector] Ollama 400 detail: {r.text}")
            r.raise_for_status()
            out = (r.json().get("message") or {}).get("content", "").strip()
            return out or None

        if prov == "ChatGPT (OpenAI)":
            key = (api_key or os.environ.get("OPENAI_API_KEY", "")).strip()
            if not key:
                return None
            client = OpenAI(api_key=key)
            resp = client.chat.completions.create(
                model=mdl,
                messages=[
                    {"role": "system", "content": system_instruction},
                    {"role": "user", "content": user_payload},
                ],
            )
            out = (resp.choices[0].message.content or "").strip()
            return out or None

        if prov == "Gemini (Cloud)":
            key = (api_key or os.environ.get("GEMINI_API_KEY", "")).strip()
            if not key:
                return None
            r = requests.post(
                f"https://generativelanguage.googleapis.com/v1beta/models/{mdl}:generateContent",
                params={"key": key},
                json={
                    "system_instruction": {"parts": [{"text": system_instruction}]},
                    "contents": [{"parts": [{"text": user_payload}]}],
                },
                timeout=120,
            )
            r.raise_for_status()
            cands = r.json().get("candidates") or []
            parts = ((cands[0].get("content") or {}).get("parts") or []) if cands else []
            out = "".join(p.get("text", "") for p in parts if isinstance(p, dict)).strip()
            return out or None
    except Exception as exc:
        print(f"[OmniPromptDirector] LLM duo optimization fallback: {exc}")
        return None

    return None


@PromptServer.instance.routes.post("/omni/director/optimize_duo_prompt")
async def omni_director_optimize_duo_prompt(request):
    try:
        body = await request.json()
        if not isinstance(body, dict):
            return web.json_response({"success": False, "error": "不正なリクエスト形式です"}, status=400)

        positive = str(body.get("positive", "") or "")
        pos_a = str(body.get("pos_a", "") or "")
        pos_b = str(body.get("pos_b", "") or "")
        provider = str(body.get("llm_provider", "") or "")
        api_key = str(body.get("llm_api_key", "") or "")
        model = str(body.get("llm_model", "") or "")

        rules_text = _load_duo_rules_text()
        llm_result = await asyncio.to_thread(
            _call_llm_for_duo_optimization,
            positive,
            rules_text,
            pos_a,
            pos_b,
            provider,
            api_key,
            model,
        )

        if llm_result:
            optimized = llm_result
            mode_used = "llm+rules"
        else:
            optimized = _optimize_duo_prompt_text(positive, pos_a=pos_a, pos_b=pos_b)
            mode_used = "fallback_rules"

        return web.json_response(
            {"success": True, "positive": optimized, "mode": mode_used},
            headers={"Cache-Control": "no-store"},
        )
    except Exception as exc:
        return web.json_response({"success": False, "error": str(exc)}, status=400)


@PromptServer.instance.routes.get("/omni/director/models_list")
async def omni_director_models_list(request):
    lyco_names = _get_lycoris_list()
    lora_names = _get_lora_list()

    lyco_items = []
    for name in lyco_names:
        fp = _resolve_lora_or_lycoris_path("lycoris", name)
        trig, prev = _extract_model_triggers_and_preview(fp)
        lyco_items.append({
            "name": name,
            "display_name": os.path.basename(name),
            "triggers": trig,
            "has_preview": prev is not None,
        })

    lora_items = []
    for name in lora_names:
        fp = _resolve_lora_or_lycoris_path("loras", name)
        trig, prev = _extract_model_triggers_and_preview(fp)
        lora_items.append({
            "name": name,
            "display_name": os.path.basename(name),
            "triggers": trig,
            "has_preview": prev is not None,
        })

    return web.json_response(
        {
            "lycoris": lyco_names,
            "loras": lora_names,
            "lycoris_items": lyco_items,
            "lora_items": lora_items,
        },
        headers={"Cache-Control": "no-store"},
    )


@PromptServer.instance.routes.get("/omni/director/model_preview")
async def omni_director_model_preview(request):
    kind = str(request.query.get("kind", "loras")).strip()
    name = str(request.query.get("name", "")).strip()
    fp = _resolve_lora_or_lycoris_path(kind, name)
    _, prev = _extract_model_triggers_and_preview(fp)
    if not prev or not os.path.isfile(prev):
        return web.Response(status=404)
    return web.FileResponse(prev, headers={"Cache-Control": "no-store"})


_FAVORITES_FILENAME = "omni_lora_lycoris_favorites.json"


def _get_lora_lycoris_favorites_path():
    base_dir = _characters_dir()
    os.makedirs(base_dir, exist_ok=True)
    return os.path.join(base_dir, _FAVORITES_FILENAME)


def _normalize_favorites_store(raw):
    if not isinstance(raw, dict):
        raw = {}
    out = {"lycoris": {}, "loras": {}}
    for sec in ("lycoris", "loras"):
        sec_map = raw.get(sec, {})
        if isinstance(sec_map, dict):
            for fav_name, entries in sec_map.items():
                clean_name = str(fav_name or "").strip()
                if not clean_name or not isinstance(entries, list):
                    continue
                norm_entries = []
                for idx, it in enumerate(entries):
                    if not isinstance(it, dict):
                        continue
                    m_name = str(it.get("name", "")).strip()
                    if not m_name:
                        continue
                    try:
                        st_val = float(it.get("strength", 1.0))
                    except Exception:
                        st_val = 1.0
                    norm_entries.append({
                        "id": str(it.get("id") or f"{sec}_fav_{idx}"),
                        "name": m_name,
                        "strength": st_val,
                        "enabled": bool(it.get("enabled", True)),
                        "trigger": str(it.get("trigger", "") or ""),
                    })
                out[sec][clean_name] = norm_entries
    return out


def _read_lora_lycoris_favorites():
    fp = _get_lora_lycoris_favorites_path()
    if not os.path.isfile(fp):
        return {"lycoris": {}, "loras": {}}
    try:
        with open(fp, "r", encoding="utf-8") as f:
            data = json.load(f)
        return _normalize_favorites_store(data)
    except Exception:
        return {"lycoris": {}, "loras": {}}


def _write_lora_lycoris_favorites(store):
    fp = _get_lora_lycoris_favorites_path()
    norm = _normalize_favorites_store(store)
    with open(fp, "w", encoding="utf-8") as f:
        json.dump(norm, f, ensure_ascii=False, indent=2)
    return norm


@PromptServer.instance.routes.get("/omni/director/lora_favorites")
async def omni_director_get_lora_favorites(request):
    try:
        store = _read_lora_lycoris_favorites()
        return web.json_response({"success": True, "favorites": store}, headers={"Cache-Control": "no-store"})
    except Exception as exc:
        return web.json_response({"success": False, "error": str(exc)}, status=500)


@PromptServer.instance.routes.post("/omni/director/lora_favorites")
async def omni_director_post_lora_favorites(request):
    try:
        body = await request.json()
        if not isinstance(body, dict):
            return web.json_response({"success": False, "error": "不正なリクエスト形式です"}, status=400)

        action = str(body.get("action", "")).strip()
        section = str(body.get("section", "")).strip()
        if section not in ("lycoris", "loras"):
            return web.json_response({"success": False, "error": "section は lycoris または loras を指定してください"}, status=400)

        store = _read_lora_lycoris_favorites()
        sec_map = store[section]

        if action == "save":
            name = str(body.get("name", "")).strip()
            if not name:
                return web.json_response({"success": False, "error": "お気に入り名を入力してください"}, status=400)
            items = body.get("items", [])
            if not isinstance(items, list):
                return web.json_response({"success": False, "error": "items が不正です"}, status=400)
            overwrite = bool(body.get("overwrite", False))
            if name in sec_map and not overwrite:
                return web.json_response({"success": False, "error": "同名のお気に入りが既に存在します", "exists": True}, status=409)
            sec_map[name] = items
            norm = _write_lora_lycoris_favorites(store)
            return web.json_response({"success": True, "favorites": norm, "name": name})

        if action == "rename":
            old_name = str(body.get("old_name", "")).strip()
            new_name = str(body.get("new_name", "")).strip()
            if not old_name or old_name not in sec_map:
                return web.json_response({"success": False, "error": "変更元のお気に入りが見つかりません"}, status=404)
            if not new_name:
                return web.json_response({"success": False, "error": "新しい名前を入力してください"}, status=400)
            if new_name != old_name and new_name in sec_map:
                return web.json_response({"success": False, "error": "同じ名前のお気に入りが既に存在します"}, status=409)
            if new_name != old_name:
                sec_map[new_name] = sec_map.pop(old_name)
            norm = _write_lora_lycoris_favorites(store)
            return web.json_response({"success": True, "favorites": norm, "name": new_name})

        if action == "delete":
            name = str(body.get("name", "")).strip()
            if not name or name not in sec_map:
                return web.json_response({"success": False, "error": "削除対象のお気に入りが見つかりません"}, status=404)
            sec_map.pop(name, None)
            norm = _write_lora_lycoris_favorites(store)
            return web.json_response({"success": True, "favorites": norm})

        return web.json_response({"success": False, "error": "未対応の action です"}, status=400)
    except Exception as exc:
        return web.json_response({"success": False, "error": str(exc)}, status=400)


class OmniPromptDirector(AnimaPromptDirector):
    """
    Anima Prompt Director / Dataset Stacker / Character Extractor を統合し、
    さらに LyCORIS → LoRA の順序読み込み・強度調整・トグルON/OFF・トリガーワード自動抽出＆転記を統合したオールインワンノード。
    """

    @classmethod
    def INPUT_TYPES(cls):
        char_list = cls.get_character_presets()
        neg_list = cls.get_negative_presets()

        return {
            "required": {
                "model": ("MODEL",),
                "clip": ("CLIP",),
                "director_work_mode": (["director", "stacker"], {"default": "director"}),
                "enable_director": ("BOOLEAN", {"default": True}),
                "character_preset": (char_list, {"default": "None"}),
                "part_head": ("BOOLEAN", {"default": True}),
                "part_upper": ("BOOLEAN", {"default": True}),
                "part_waist": ("BOOLEAN", {"default": True}),
                "part_lower": ("BOOLEAN", {"default": True}),
                "part_legs": ("BOOLEAN", {"default": True}),
                "full_back_view": ("BOOLEAN", {"default": False}),
                "shot_choice": (["全身", "膝上", "腰上", "上半身", "胸上", "顔"], {"default": "上半身"}),
                "angle_choice": (["正面", "横から", "斜め前", "斜め後ろ", "上から", "下から", "後ろから", "ダッチアングル", "逆さま", "真上", "真下"], {"default": "正面"}),
                "quality_prompt": ("STRING", {"multiline": True, "default": ""}),
                "scene_prompt": ("STRING", {"multiline": True, "default": ""}),
                "background_only": ("BOOLEAN", {"default": False}),

                "llm_provider": (["None (Raw Tag)", "Gemini (Cloud)", "ChatGPT (OpenAI)", "Ollama (Local)"], {"default": "None (Raw Tag)"}),
                "llm_api_key": ("STRING", {"default": "", "multiline": False}),
                "llm_model": ("STRING", {"default": "gemini-3.8-flash", "multiline": False}),
                "creative_mode": (["オフ", "控えめ (光・空気感)", "リッチ (小物・情景追加)"], {"default": "オフ"}),
                "convert_all_to_natural": ("BOOLEAN", {"default": False}),

                "enable_negative": ("BOOLEAN", {"default": True}),
                "negative_preset": (neg_list, {"default": "None"}),
                "negative_prompt": ("STRING", {"multiline": True, "default": ""}),

                "lock_final_prompt": ("BOOLEAN", {"default": False}),
                "final_positive_prompt": ("STRING", {"multiline": True, "default": ""}),
                "character_tag_selection": ("STRING", {"default": '{"version":1,"presets":{}}'}),
                "scene_translation_source": ("STRING", {"default": ""}),
                "scene_translation_text": ("STRING", {"default": ""}),
                "manual_prompt_override": ("BOOLEAN", {"default": False}),
                "person_mode": (["1人用", "2人用"], {"default": "1人用"}),
                "duo_count_tag": (["2girls", "1girl, 1boy", "2boys", "2girls, multiple girls", "1girl, 1boy, multiple people", "2boys, multiple boys"], {"default": "2girls"}),
                "character_preset_a": (char_list, {"default": "None"}),
                "character_preset_b": (char_list, {"default": "None"}),
                "pos_a": (["左 (Left)", "右 (Right)", "上 (Top)", "下 (Bottom)", "手前・左 (Foreground Left)", "手前・右 (Foreground Right)", "奥・左 (Background Left)", "奥・右 (Background Right)"], {"default": "左 (Left)"}),
                "pos_b": (["左 (Left)", "右 (Right)", "上 (Top)", "下 (Bottom)", "手前・左 (Foreground Left)", "手前・右 (Foreground Right)", "奥・左 (Background Left)", "奥・右 (Background Right)"], {"default": "右 (Right)"}),
                "shot_choice_a": (["指定なし", "全身", "膝上", "腰上", "上半身", "胸上", "顔"], {"default": "指定なし"}),
                "shot_choice_b": (["指定なし", "全身", "膝上", "腰上", "上半身", "胸上", "顔"], {"default": "指定なし"}),
                "action_a": ("STRING", {"multiline": True, "default": ""}),
                "action_b": ("STRING", {"multiline": True, "default": ""}),
                "common_tags": ("STRING", {"multiline": True, "default": ""}),
                "override_target": (["キャラA", "キャラB", "両方"], {"default": "キャラB"}),
                "duo_translation_source": ("STRING", {"default": ""}),
                "duo_translation_json": ("STRING", {"default": "{}"}),

                "injector_selected_ids_json": ("STRING", {"default": "[]"}),
                "injector_composed_prompt": ("STRING", {"default": ""}),

                "lora_lycoris_json": ("STRING", {"default": '{"lycoris":[],"loras":[]}'}),

                "stacker_current_index": ("INT", {"default": 0, "min": 0, "max": 999, "step": 1}),
                "stacker_selection_json": ("STRING", {"default": "{}"}),
            },
            "optional": {
                "expression_override": ("STRING", {"forceInput": True, "default": ""}),
                "auto_resolve_duo_conflict": ("BOOLEAN", {"default": True}),
            },
        }

    RETURN_TYPES = ("MODEL", "CLIP", "CONDITIONING", "CONDITIONING", "STRING")
    RETURN_NAMES = ("MODEL", "CLIP", "positive", "negative", "prompt_text")
    OUTPUT_NODE = False
    FUNCTION = "execute_omni_director"
    CATEGORY = "Omni"

    def apply_lycoris_and_loras(self, model, clip, lora_lycoris_json):
        try:
            cfg = json.loads(str(lora_lycoris_json or "{}"))
            if not isinstance(cfg, dict):
                cfg = {}
        except Exception:
            cfg = {}

        lycoris_items = cfg.get("lycoris", []) if isinstance(cfg.get("lycoris"), list) else []
        lora_items = cfg.get("loras", []) if isinstance(cfg.get("loras"), list) else []

        cur_model = model
        cur_clip = clip
        loader = nodes.LoraLoader()

        for item in lycoris_items:
            if not isinstance(item, dict) or not item.get("enabled", True):
                continue
            name = str(item.get("name", "")).strip()
            if not name or name == "None":
                continue
            strength = float(item.get("strength", 1.0))
            if strength == 0.0:
                continue
            full_path = _resolve_lora_or_lycoris_path("lycoris", name)
            if full_path and os.path.isfile(full_path):
                import comfy.utils
                import comfy.sd
                lora_sd = comfy.utils.load_torch_file(full_path, safe_load=True)
                cur_model, cur_clip = comfy.sd.load_lora_for_models(cur_model, cur_clip, lora_sd, strength, strength)
                print(f"[OmniPromptDirector] Applied LyCORIS: {name} (strength={strength:.2f})")

        for item in lora_items:
            if not isinstance(item, dict) or not item.get("enabled", True):
                continue
            name = str(item.get("name", "")).strip()
            if not name or name == "None":
                continue
            strength = float(item.get("strength", 1.0))
            if strength == 0.0:
                continue
            try:
                cur_model, cur_clip = loader.load_lora(cur_model, cur_clip, name, strength, strength)
                print(f"[OmniPromptDirector] Applied LoRA: {name} (strength={strength:.2f})")
            except Exception as exc:
                print(f"[OmniPromptDirector] Failed to load LoRA '{name}': {exc}")

        return cur_model, cur_clip

    def execute_omni_director(
        self,
        model,
        clip,
        director_work_mode="director",
        enable_director=True,
        character_preset="None",
        part_head=True,
        part_upper=True,
        part_waist=True,
        part_lower=True,
        part_legs=True,
        full_back_view=False,
        shot_choice="上半身",
        angle_choice="正面",
        quality_prompt="",
        scene_prompt="",
        background_only=False,
        llm_provider="None (Raw Tag)",
        llm_api_key="",
        llm_model="gemini-3.8-flash",
        creative_mode="オフ",
        convert_all_to_natural=False,
        enable_negative=True,
        negative_preset="None",
        negative_prompt="",
        lock_final_prompt=False,
        final_positive_prompt="",
        character_tag_selection='{"version":1,"presets":{}}',
        scene_translation_source="",
        scene_translation_text="",
        manual_prompt_override=False,
        person_mode="1人用",
        duo_count_tag="2girls",
        character_preset_a="None",
        character_preset_b="None",
        pos_a="左 (Left)",
        pos_b="右 (Right)",
        shot_choice_a="指定なし",
        shot_choice_b="指定なし",
        action_a="",
        action_b="",
        common_tags="",
        override_target="キャラB",
        duo_translation_source="",
        duo_translation_json="{}",
        injector_selected_ids_json="[]",
        injector_composed_prompt="",
        lora_lycoris_json='{"lycoris":[],"loras":[]}',
        stacker_current_index=0,
        stacker_selection_json="{}",
        expression_override="",
        auto_resolve_duo_conflict=True,
    ):
        patched_model, patched_clip = self.apply_lycoris_and_loras(model, clip, lora_lycoris_json)

        if director_work_mode == "stacker":
            stacker = AnimaDatasetStacker()
            resolved_q = self.resolve_wildcards(quality_prompt)
            resolved_neg = self.resolve_wildcards(negative_prompt)
            m_out, c_out, pos_cond, neg_cond, pos_text = stacker.generate_dataset_stack(
                patched_model,
                patched_clip,
                character_preset,
                resolved_neg,
                stacker_current_index,
                stacker_selection_json,
                **{"クオリティタグ、トリガーワード、ライティング等を入力": resolved_q},
            )
            return {
                "ui": {
                    "final_text": [pos_text],
                    "positive_used": [pos_text],
                    "negative_used": [resolved_neg],
                },
                "result": (m_out, c_out, pos_cond, neg_cond, pos_text),
            }

        effective_quality_prompt = "" if llm_provider == "None (Raw Tag)" else quality_prompt

        res = self.direct_and_encode(
            model=patched_model,
            clip=patched_clip,
            enable_director=enable_director,
            character_preset=character_preset,
            part_head=part_head,
            part_upper=part_upper,
            part_waist=part_waist,
            part_lower=part_lower,
            part_legs=part_legs,
            full_back_view=full_back_view,
            quality_prompt=effective_quality_prompt,
            scene_prompt=scene_prompt,
            llm_provider=llm_provider,
            llm_api_key=llm_api_key,
            llm_model=llm_model,
            creative_mode=creative_mode,
            convert_all_to_natural=convert_all_to_natural,
            enable_negative=enable_negative,
            negative_preset=negative_preset,
            negative_prompt=negative_prompt,
            lock_final_prompt=lock_final_prompt,
            final_positive_prompt=final_positive_prompt,
            shot_choice=shot_choice,
            angle_choice=angle_choice,
            character_tag_selection=character_tag_selection,
            scene_translation_source=scene_translation_source,
            scene_translation_text=scene_translation_text,
            manual_prompt_override=manual_prompt_override,
            background_only=background_only,
            expression_override=str(expression_override or "").strip(),
            person_mode=person_mode,
            duo_count_tag=duo_count_tag,
            character_preset_a=character_preset_a,
            character_preset_b=character_preset_b,
            pos_a=pos_a,
            pos_b=pos_b,
            shot_choice_a=shot_choice_a,
            shot_choice_b=shot_choice_b,
            action_a=action_a,
            action_b=action_b,
            common_tags=common_tags,
            override_target=override_target,
            duo_translation_source=duo_translation_source,
            duo_translation_json=duo_translation_json,
        )

        ui_data = res.get("ui", {})
        final_txt = ui_data.get("final_text", [""])[0]
        m_out, c_out, pos_cond, neg_cond = res["result"]
        return {
            "ui": ui_data,
            "result": (m_out, c_out, pos_cond, neg_cond, final_txt),
        }


NODE_CLASS_MAPPINGS = {
    "OmniPromptDirector": OmniPromptDirector,
}

NODE_DISPLAY_NAME_MAPPINGS = {
    "OmniPromptDirector": "Omni Prompt Director",
}
