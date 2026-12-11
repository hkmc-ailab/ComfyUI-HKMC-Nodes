import os
import re
import json
import asyncio
import requests
from openai import OpenAI
from server import PromptServer
from aiohttp import web

VALID_CATEGORIES = {
    "identity", "face", "hair", "body", "upper", "waist", "lower",
    "legs", "hands", "accessories", "expression", "pose", "other"
}


def _characters_dir():
    base_dir = os.path.join(os.path.dirname(__file__), "characters")
    os.makedirs(base_dir, exist_ok=True)
    return base_dir


def _strip_weights(text):
    """Ensure no Danbooru/SD weight syntax like (tag:1.2) or [tag] remains."""
    s = str(text or "").strip()
    s = re.sub(r"\(([^()]+?):\s*[0-9.]+\)", r"\1", s)
    s = s.replace("(", "").replace(")", "").replace("[", "").replace("]", "")
    s = re.sub(r"\s+", " ", s).strip(" ,")
    return s


_ANIMA_EXTRACTOR_PRESET_FILES = {"models": "llm_models.json"}

def _extractor_preset_path(kind):
    if kind not in _ANIMA_EXTRACTOR_PRESET_FILES:
        raise ValueError("不明なプリセット種別です")
    return os.path.join(os.path.dirname(__file__), "presets", _ANIMA_EXTRACTOR_PRESET_FILES[kind])

def _extractor_read_presets(kind):
    try:
        with open(_extractor_preset_path(kind), encoding="utf-8") as f:
            data = json.load(f)
    except FileNotFoundError:
        return {}
    if not isinstance(data, dict):
        raise ValueError("プリセットファイルの形式が不正です")
    return data

@PromptServer.instance.routes.get("/anima/extractor/presets/{kind}")
async def extractor_get_presets(request):
    try:
        return web.json_response(_extractor_read_presets(request.match_info["kind"]), headers={"Cache-Control": "no-store"})
    except Exception as exc:
        return web.json_response({"error": str(exc)}, status=400)

@PromptServer.instance.routes.post("/anima/extractor/presets/{kind}")
async def extractor_change_presets(request):
    try:
        kind = request.match_info["kind"]
        body = await request.json()
        name = body["name"].strip()
        group = body["provider"].strip() if kind == "models" else "styles"
        if not name or not group:
            raise ValueError("名前を入力してください")
        data = _extractor_read_presets(kind)
        entries = data.setdefault(group, {})
        if body["action"] == "delete":
            entries.pop(name, None)
        elif body["action"] == "save":
            value = name if kind == "models" else body["value"]
            if not isinstance(value, str) or not value.strip():
                raise ValueError("内容を入力してください")
            if name in entries and not body.get("overwrite"):
                raise ValueError("同名のプリセットが存在します")
            entries[name] = value
        else:
            raise ValueError("不明な操作です")
        path = _extractor_preset_path(kind)
        os.makedirs(os.path.dirname(path), exist_ok=True)
        import tempfile
        fd, tmp = tempfile.mkstemp(dir=os.path.dirname(path), suffix=".tmp")
        try:
            with os.fdopen(fd, "w", encoding="utf-8") as f:
                json.dump(data, f, ensure_ascii=False, indent=2)
            os.replace(tmp, path)
        finally:
            if os.path.exists(tmp):
                os.unlink(tmp)
        return web.json_response(data)
    except Exception as exc:
        return web.json_response({"error": str(exc)}, status=400)


@PromptServer.instance.routes.get("/anima/extractor/list_characters")
async def list_character_files(request):
    try:
        base_dir = _characters_dir()
        files = []
        for fn in os.listdir(base_dir):
            if not fn.lower().endswith(".json"):
                continue
            fp = os.path.join(base_dir, fn)
            try:
                with open(fp, "r", encoding="utf-8") as f:
                    parsed = json.load(f)
                if isinstance(parsed, dict) and parsed.get("format") == "anima_character_v2" and isinstance(parsed.get("tags"), list):
                    files.append(fn)
            except Exception:
                continue
        files.sort(key=str.casefold)
        return web.json_response({"success": True, "files": files}, headers={"Cache-Control": "no-store"})
    except Exception as e:
        return web.json_response({"success": False, "error": str(e)}, status=500)


@PromptServer.instance.routes.get("/anima/extractor/get_character")
async def get_character_file(request):
    try:
        filename = str(request.query.get("filename", "")).strip()
        if not filename or os.path.basename(filename) != filename or not filename.lower().endswith(".json"):
            return web.json_response({"success": False, "error": "無効なファイル名です"}, status=400)
        fp = os.path.join(_characters_dir(), filename)
        if not os.path.isfile(fp):
            return web.json_response({"success": False, "error": "ファイルが見つかりません"}, status=404)
        with open(fp, "r", encoding="utf-8") as f:
            parsed = json.load(f)
        if not isinstance(parsed, dict) or parsed.get("format") != "anima_character_v2":
            return web.json_response({"success": False, "error": "v2形式のJSONではありません"}, status=400)
        return web.json_response({"success": True, "filename": filename, "data": parsed}, headers={"Cache-Control": "no-store"})
    except Exception as e:
        return web.json_response({"success": False, "error": str(e)}, status=500)


@PromptServer.instance.routes.post("/anima/save_character")
async def save_character_file(request):
    try:
        data = await request.json()
        filename = data.get("filename", "").strip()
        content = data.get("content", "").strip()

        if not filename:
            return web.json_response({"success": False, "error": "ファイル名が空です。"}, status=400)

        base_dir = _characters_dir()

        clean_name = re.sub(r'[\\/*?:"<>|]', "", filename)
        if not clean_name.lower().endswith((".json", ".txt")):
            clean_name = f"{clean_name}.json"
        if clean_name in (".", "..") or not clean_name.strip(". "):
            return web.json_response({"success": False, "error": "ファイル名が無効です"}, status=400)

        file_path = os.path.join(base_dir, clean_name)
        if clean_name.lower().endswith(".json"):
            try:
                parsed = json.loads(content)
                if not isinstance(parsed, dict) or parsed.get("format") != "anima_character_v2" or not isinstance(parsed.get("tags"), list):
                    raise ValueError("v2プリセットではありません")
                if len(parsed["tags"]) > 1000:
                    raise ValueError("タグ数が上限を超えています")
                for i, tag in enumerate(parsed["tags"]):
                    if not isinstance(tag, dict) or not isinstance(tag.get("text"), str) or not tag["text"].strip() or tag.get("category") not in VALID_CATEGORIES:
                        raise ValueError(f"タグ {i + 1} の内容または分類が不正です")
            except (ValueError, TypeError, AttributeError) as exc:
                return web.json_response({"success": False, "error": f"JSON形式エラー: {exc}"}, status=400)
        with open(file_path, "w", encoding="utf-8") as f:
            f.write(content)

        print(f"[AnimaCharacterExtractor] Character preset saved: {file_path}")
        return web.json_response({"success": True, "path": file_path, "filename": clean_name})
    except Exception as e:
        print(f"[AnimaCharacterExtractor] Save Error: {e}")
        return web.json_response({"success": False, "error": str(e)}, status=500)


@PromptServer.instance.routes.post("/anima/extractor/compare_pair")
async def compare_character_pair(request):
    try:
        payload = await request.json()
        tags_a = payload.get("tags_a", [])
        tags_b = payload.get("tags_b", [])
        provider = str(payload.get("llm_provider", "Ollama (Local)"))
        api_key = str(payload.get("llm_api_key", ""))
        model_name = str(payload.get("llm_model", ""))

        if not isinstance(tags_a, list) or not isinstance(tags_b, list):
            return web.json_response({"success": False, "error": "タグリストが不正です"}, status=400)
        if not tags_a or not tags_b:
            return web.json_response({"success": False, "error": "キャラクターAとBの両方のJSONを読み込んでください"}, status=400)

        list_a = [
            {"index": i, "category": str(t.get("category", "other")), "text": str(t.get("text", "")).strip(), "locked": bool(t.get("locked", False))}
            for i, t in enumerate(tags_a) if isinstance(t, dict) and str(t.get("text", "")).strip()
        ]
        list_b = [
            {"index": i, "category": str(t.get("category", "other")), "text": str(t.get("text", "")).strip(), "locked": bool(t.get("locked", False))}
            for i, t in enumerate(tags_b) if isinstance(t, dict) and str(t.get("text", "")).strip()
        ]

        sys_inst = (
            "You are an expert anime image-generation prompt engineer (Danbooru / Anima / SDXL).\n"
            "Compare Character A's tag list and Character B's tag list for a simultaneous two-character illustration.\n"
            "Your task is to detect:\n"
            "1. 'duplicate': Exact same tags OR semantically identical / heavily overlapping tags between Character A and Character B (e.g. 'dark bronze skin' vs 'dark bronze skin', 'large breasts' vs 'big breasts', 'short black hair' vs 'long black hair' sharing 'black hair', 'bare feet in sandals' vs 'barefoot sandals').\n"
            "2. 'conflict': Pairs of tags that are NOT identical in meaning, but are likely to cause feature bleeding, color contamination, or stereotype override when both characters are generated together (e.g. A has 'black tank top' and B has 'black hair' where 'black' may bleed; or B has dark skin while also having 'timid/shy' + 'white dress' + 'hime-cut' which triggers pale-skin bias against A; or both have 'looking at viewer' when interacting).\n\n"
            "For EVERY detected pair (index_a, index_b), provide BOTH:\n"
            "- 'alt_a': A synonym / alternative English phrasing for Character A's tag that preserves the EXACT SAME visual meaning as Character A's original tag, using completely different words from Character B's tag.\n"
            "- 'alt_b': A synonym / alternative English phrasing for Character B's tag that preserves the EXACT SAME visual meaning as Character B's original tag, using completely different words from Character A's tag.\n"
            "- 'reason': A brief Japanese explanation (15-35 Japanese characters) of why they overlap or might bleed.\n\n"
            "STRICT RULES (MUST FOLLOW):\n"
            "- NEVER use prompt weights, parentheses, or numbers like '(tag:1.2)' or '(tag:1.1)'. Plain words/phrases ONLY.\n"
            "- Keep the exact visual meaning of each character's original tag. Do NOT change colors, body types, or outfits into different concepts—rephrase them using rich, distinct English synonyms (e.g., 'dark bronze skin' -> 'rich deep brown skin', 'large breasts' -> 'ample bust', 'black hair' -> 'jet-black hair' or 'raven hair').\n"
            "- Output ONLY a valid JSON object with exact structure:\n"
            "{\"pairs\":[{\"type\":\"duplicate\",\"index_a\":0,\"index_b\":2,\"alt_a\":\"...\",\"alt_b\":\"...\",\"reason\":\"...\"}]}\n"
            "If no duplicates or conflicts exist, return {\"pairs\":[]}. No markdown fences, no commentary.\n\n"
            f"Character A tags:\n{json.dumps(list_a, ensure_ascii=False)}\n\n"
            f"Character B tags:\n{json.dumps(list_b, ensure_ascii=False)}"
        )

        extractor = AnimaCharacterExtractor()
        raw = await asyncio.to_thread(extractor.call_llm, sys_inst, provider, api_key, model_name, 0.2, True)
        cleaned = re.sub(r"<think>[\s\S]*?</think>", "", raw, flags=re.I).strip()
        cleaned = re.sub(r"^```(?:json)?\s*|\s*```$", "", cleaned, flags=re.I).strip()
        try:
            parsed = json.loads(cleaned)
        except Exception:
            m = re.search(r"\{[\s\S]*\}", cleaned)
            if not m:
                print(f"[AnimaCharacterExtractor] Raw unparseable response: {cleaned[:500]}")
                raise ValueError("LLMの比較結果からJSONを読み取れませんでした。")
            parsed = json.loads(m.group(0))

        raw_pairs = parsed.get("pairs", []) if isinstance(parsed, dict) else []
        valid_a = {item["index"]: item for item in list_a}
        valid_b = {item["index"]: item for item in list_b}

        seen_pairs = set()
        results = []

        llm_by_pair = {}
        for row in raw_pairs:
            if not isinstance(row, dict):
                continue
            try:
                ia = int(row.get("index_a"))
                ib = int(row.get("index_b"))
            except (TypeError, ValueError):
                continue
            if ia in valid_a and ib in valid_b:
                llm_by_pair[(ia, ib)] = row

        for ia, item_a in valid_a.items():
            for ib, item_b in valid_b.items():
                if item_a["text"].casefold() == item_b["text"].casefold():
                    row = llm_by_pair.get((ia, ib), {})
                    alt_a = _strip_weights(row.get("alt_a", ""))
                    alt_b = _strip_weights(row.get("alt_b", ""))
                    reason = str(row.get("reason", "") or "").strip() or "完全一致タグ（特徴混ざり防止）"
                    seen_pairs.add((ia, ib))
                    results.append({
                        "type": "duplicate",
                        "index_a": ia,
                        "index_b": ib,
                        "text_a": item_a["text"],
                        "text_b": item_b["text"],
                        "cat_a": item_a["category"],
                        "cat_b": item_b["category"],
                        "locked_a": item_a["locked"],
                        "locked_b": item_b["locked"],
                        "alt_a": alt_a,
                        "alt_b": alt_b,
                        "reason": reason,
                    })

        for (ia, ib), row in llm_by_pair.items():
            if (ia, ib) in seen_pairs:
                continue
            seen_pairs.add((ia, ib))
            item_a = valid_a[ia]
            item_b = valid_b[ib]
            ptype = "conflict" if str(row.get("type", "")).lower() == "conflict" else "duplicate"
            alt_a = _strip_weights(row.get("alt_a", ""))
            alt_b = _strip_weights(row.get("alt_b", ""))
            reason = str(row.get("reason", "") or "").strip() or ("競合・色移りの可能性" if ptype == "conflict" else "類似・重複表現")
            results.append({
                "type": ptype,
                "index_a": ia,
                "index_b": ib,
                "text_a": item_a["text"],
                "text_b": item_b["text"],
                "cat_a": item_a["category"],
                "cat_b": item_b["category"],
                "locked_a": item_a["locked"],
                "locked_b": item_b["locked"],
                "alt_a": alt_a,
                "alt_b": alt_b,
                "reason": reason,
            })

        return web.json_response({"success": True, "pairs": results})
    except Exception as e:
        print(f"[AnimaCharacterExtractor] Compare Error: {e}")
        return web.json_response({"success": False, "error": str(e)}, status=500)


@PromptServer.instance.routes.post("/anima/extractor/rephrase_single")
async def rephrase_single_tag(request):
    try:
        payload = await request.json()
        target_text = str(payload.get("target_text", "")).strip()
        other_text = str(payload.get("other_text", "")).strip()
        category = str(payload.get("category", "other")).strip()
        avoid_list = [str(x).strip() for x in payload.get("avoid", []) if str(x).strip()]
        provider = str(payload.get("llm_provider", "Ollama (Local)"))
        api_key = str(payload.get("llm_api_key", ""))
        model_name = str(payload.get("llm_model", ""))

        if not target_text:
            return web.json_response({"success": False, "error": "対象タグが空です"}, status=400)

        avoid_str = ", ".join(dict.fromkeys([target_text, other_text, *avoid_list]))
        sys_inst = (
            "Rewrite the given anime image-generation tag into ONE synonymous English tag or short descriptive phrase "
            "that preserves the EXACT SAME visual meaning while using different words.\n"
            f"Category context: {category}\n"
            f"Target tag to rewrite: {target_text}\n"
            f"Other character's tag (must NOT overlap with this): {other_text}\n"
            f"Forbidden phrases (do NOT output any of these): {avoid_str}\n"
            "STRICT RULES:\n"
            "- NEVER use weights, numbers, or parentheses like '(tag:1.2)'. Plain text ONLY.\n"
            "- Output ONLY the rewritten English tag/phrase with no quotes, no explanation, and no trailing punctuation."
        )

        extractor = AnimaCharacterExtractor()
        raw = await asyncio.to_thread(extractor.call_llm, sys_inst, provider, api_key, model_name, 0.45, False)
        cleaned_raw = re.sub(r"<think>[\s\S]*?</think>", "", raw or "", flags=re.I).strip()
        rewritten = _strip_weights(cleaned_raw.splitlines()[0] if cleaned_raw else "")
        if not rewritten:
            raise ValueError("言い換え候補を生成できませんでした")
        return web.json_response({"success": True, "text": rewritten})
    except Exception as e:
        return web.json_response({"success": False, "error": str(e)}, status=500)


@PromptServer.instance.routes.post("/anima/extractor/classify")
async def classify_character_prompt(request):
    try:
        payload = await request.json()
        character_prompt = str(payload.get("character_prompt", "") or "")
        provider = str(payload.get("llm_provider", "Ollama (Local)"))
        api_key = str(payload.get("llm_api_key", ""))
        model_name = str(payload.get("llm_model", ""))

        if not character_prompt.strip():
            return web.json_response({"success": False, "error": "全身キャラクタープロンプトを入力してください。"}, status=400)

        extractor = AnimaCharacterExtractor()
        res = await asyncio.to_thread(extractor.extract_and_format, character_prompt, provider, api_key, model_name)
        formatted = res.get("ui", {}).get("formatted_text", [""])[0]
        status_msg = res.get("result", ("",))[0]
        if not formatted:
            return web.json_response({"success": False, "error": status_msg or "キャラクター特徴タグがありません。"}, status=400)
        return web.json_response({"success": True, "formatted_text": formatted, "status": status_msg})
    except Exception as e:
        print(f"[AnimaCharacterExtractor] Classify Error: {e}")
        return web.json_response({"success": False, "error": str(e)}, status=500)


class AnimaCharacterExtractor:
    @classmethod
    def INPUT_TYPES(cls):
        return {
            "required": {
                "character_prompt": ("STRING", {"multiline": True, "default": "", "label": "ここにキャラクタープロンプトを入力"}),
                "llm_provider": (
                    ["Ollama (Local)", "Gemini (Cloud)", "ChatGPT (OpenAI)"],
                    {"default": "Ollama (Local)"},
                ),
                "llm_api_key": ("STRING", {"default": ""}),
                "llm_model": ("STRING", {"default": ""}),
            }
        }

    RETURN_TYPES = ("STRING",)
    RETURN_NAMES = ("missing_prompt",)
    OUTPUT_NODE = False
    FUNCTION = "extract_and_format"
    CATEGORY = "Anima"

    def unload_ollama(self, model_name):
        if not model_name:
            return
        try:
            url = "http://localhost:11434/api/generate"
            payload = {"model": model_name, "keep_alive": 0}
            requests.post(url, json=payload, timeout=5)
            print(f"[AnimaCharacterExtractor] Ollama model '{model_name}' unloaded from VRAM.")
        except Exception:
            pass

    def call_llm(self, sys_inst, provider, api_key, model_name, temp=0.2, json_mode=False):
        if provider == "Gemini (Cloud)":
            raw_key = api_key if (api_key and api_key.strip()) else (os.getenv("GEMINI_API_KEY") or os.getenv("GOOGLE_API_KEY") or "")
            active_key = raw_key.strip().strip('"').strip("'").strip()

            if not active_key:
                raise ValueError("Gemini API Key is missing. Please set it in LLM Settings or as an environment variable (GEMINI_API_KEY or GOOGLE_API_KEY).")

            raw_model = model_name.strip() if model_name and model_name.strip() else "gemini-2.5-flash"
            clean_model = raw_model.replace("models/", "").strip()
            
            gen_cfg = {"temperature": temp}
            if json_mode:
                gen_cfg["responseMimeType"] = "application/json"

            payload = {
                "contents": [{"parts": [{"text": sys_inst}]}],
                "generationConfig": gen_cfg
            }

            headers = {
                "Content-Type": "application/json",
                "x-goog-api-key": active_key
            }

            api_versions = ["v1beta", "v1"]
            last_res = None

            for ver in api_versions:
                url = f"https://generativelanguage.googleapis.com/{ver}/models/{clean_model}:generateContent"
                res = requests.post(url, headers=headers, json=payload, timeout=600)
                last_res = res

                if res.status_code == 200:
                    try:
                        return res.json()["candidates"][0]["content"]["parts"][0]["text"].strip()
                    except Exception as parse_e:
                        raise RuntimeError(f"Geminiレスポンス解析エラー: {parse_e}")
                elif res.status_code == 404:
                    continue
                else:
                    raise RuntimeError(f"Gemini API 認証・通信エラー ({res.status_code}): {res.text}")

            err_text = last_res.text if last_res is not None else "Not Found"
            raise RuntimeError(f"指定されたモデル名 '{clean_model}' は v1beta / v1 のいずれでも見つかりませんでした (404): {err_text}")

        elif provider == "ChatGPT (OpenAI)":
            active_key = (api_key.strip() if api_key and api_key.strip() else os.getenv("OPENAI_API_KEY", "")).strip()
            if not active_key:
                raise ValueError("OpenAI API Keyが設定されていません。")
            target_model = model_name.strip() if model_name and model_name.strip() else "gpt-4o-mini"
            client = OpenAI(api_key=active_key, timeout=600.0)
            kwargs = {
                "model": target_model,
                "messages": [{
                    "role": "system",
                    "content": "You are an expert anime prompt categorizer and rewriter."
                }, {"role": "user", "content": sys_inst}],
                "temperature": temp,
            }
            if json_mode:
                kwargs["response_format"] = {"type": "json_object"}
            response = client.chat.completions.create(**kwargs)
            return (response.choices[0].message.content or "").strip()

        elif provider == "Ollama (Local)":
            target_model = model_name.strip() if model_name and model_name.strip() else "qwen2.5:7b-instruct-q5_K_M"
            url = "http://localhost:11434/api/chat"
            payload = {
                "model": target_model,
                "messages": [
                    {"role": "system", "content": "You are an expert anime prompt categorizer and rewriter. Respond directly without thinking commentary."},
                    {"role": "user", "content": sys_inst},
                ],
                "think": False,
                "stream": False,
                "keep_alive": "10m",
                "options": {"temperature": temp, "num_predict": 4096},
            }
            if json_mode:
                payload["format"] = "json"
            print(f"[AnimaCharacterExtractor] Ollama /api/chat request: model={target_model}, think=false, json_mode={json_mode}")
            res = requests.post(url, json=payload, timeout=900)
            res.raise_for_status()
            data = res.json()
            msg = data.get("message") or {}
            prompt_result = (msg.get("content") or data.get("response") or "").strip()
            prompt_result = re.sub(r"<think>[\s\S]*?</think>", "", prompt_result, flags=re.I).strip()
            return prompt_result
        else:
            raise ValueError(f"未知のLLMプロバイダー: {provider}")

    META = {"1girl", "1boy", "solo", "masterpiece", "best quality", "amazing quality", "absurdres", "highres", "newest", "anime style", "very aesthetic"}
    CATEGORIES = ("identity", "face", "hair", "body", "upper", "waist", "lower", "legs", "hands", "accessories", "expression", "pose", "other")

    def split_tags(self, prompt):
        return [tag.strip() for tag in re.split(r"[,、\n]+", prompt) if tag.strip()]

    def category_hint(self, tag):
        t = tag.lower()
        checks = (
            ("expression", r"smil|laugh|cry|angry|frown|blush|surpris|expression|tears|grin|smirk|jitome"),
            ("pose", r"looking at|looking away|looking back|pose|sitting|standing|kneeling|running|walking|arms raised|hand on|holding |pointing|waving|reaching"),
            ("hands", r"glove|mitten|finger|fingernail|nail polish|prosthetic hand|bare hands|handwear"),
            ("hair", r"hair|ponytail|twintail|braid|bangs|sidelock|ahoge|bun|fringe|hairclip|hairpin"),
            ("body", r"\b(?:inner ears?|outer ears?|ear tips?|raccoon ears?|fox ears?|cat ears?|wolf ears?|tail|fur|horns?)\b"),
            ("face", r"eye|iris|pupil|eyelash|eyebrow|freckle|mouth|lip|fang|tooth|nose|\bear\b|\bears\b|horn|face|cheek"),
            ("legs", r"boot|shoe|sock|stocking|thighhigh|footwear|barefoot|ankle|leg warmer"),
            ("lower", r"skirt|pants|trouser|shorts|jeans|underwear|panties|leggings"),
            ("waist", r"belt|waist|pouch|holster|sheath|hip|corset"),
            ("upper", r"shirt|blouse|dress|jacket|coat|cloak|cape|robe|hood|collar|sleeve|sweater|vest|armor|breastplate|turtleneck|uniform|top|bra|ribbon|bowtie|necktie|scarf|innerwear|plain clothes"),
            ("body", r"skin|tan|pale|dark complexion|body|build|breast|chest|shoulder|arm|muscle|slim|curvy|height|tail|wing"),
            ("accessories", r"necklace|pendant|earring|bracelet|ring|choker|weapon|dagger|sword|staff|hat|crown|goggles|kunai"),
            ("identity", r"girl|boy|woman|man|fox|wolf|cat|raccoon|elf|demon|human|adult|teen|child"),
        )
        if re.search(r"\b(?:kunai|dagger|sword|pouch|holster)\b.*\b(?:waist|belt|hip)\b|\b(?:waist|belt|hip)\b.*\b(?:kunai|dagger|sword|pouch|holster)\b", t):
            return "waist"
        for category, pattern in checks:
            if re.search(pattern, t):
                return category
        return "other"

    def parse_assignments(self, raw, count):
        raw = re.sub(r"^```(?:json)?\s*|\s*```$", "", raw.strip(), flags=re.I)
        data = json.loads(raw)
        rows = data.get("assignments") if isinstance(data, dict) else data
        if not isinstance(rows, list):
            raise ValueError("assignmentsが配列ではありません")
        mapping = {}
        for row in rows:
            if not isinstance(row, dict):
                continue
            try:
                idx = int(row.get("id"))
            except (ValueError, TypeError):
                continue
            category = row.get("category")
            if 0 <= idx < count and category in self.CATEGORIES:
                mapping[idx] = category
        return mapping

    def extract_and_format(self, character_prompt, llm_provider, llm_api_key, llm_model):
        if not character_prompt.strip():
            return {"ui": {"formatted_text": [""]}, "result": ("",)}
        all_tags = self.split_tags(character_prompt)
        source_tags = [t for t in all_tags if t.casefold() not in self.META]
        if not source_tags:
            return {"ui": {"formatted_text": [""]}, "result": ("キャラクター特徴タグがありません",)}
        instruction = (
            "Classify each anime character prompt tag by its numeric ID. "
            "Never rewrite tags. Return ONLY JSON in the exact shape "
            "{\"assignments\":[{\"id\":0,\"category\":\"hair\"}]}. "
            "Include every ID once. Allowed categories: " + ", ".join(self.CATEGORIES) + ". "
            "Use expression for facial emotion, pose for temporary gestures or gaze, "
            "hands for handwear, hair for hairstyles, face for facial features, "
            "upper/lower/waist/legs for clothing and body for physical attributes. "
            "Do not infer any details not in the input.\n" +
            "\n".join(f"{i}: {tag}" for i, tag in enumerate(source_tags))
        )
        mapping = {}
        warning = ""
        try:
            response = self.call_llm(instruction, llm_provider, llm_api_key, llm_model, temp=0, json_mode=True)
            mapping = self.parse_assignments(response, len(source_tags))
        except Exception as exc:
            warning = f"LLM分類に失敗したためルールベースで補完: {exc}"
        records = []
        for i, tag in enumerate(source_tags):
            category = mapping.get(i) or self.category_hint(tag)
            records.append({"id": i, "text": tag, "category": category})
        result = {
            "format": "anima_character_v2", "version": 2,
            "tags": records,
            "original_prompt": character_prompt,
        }
        output = json.dumps(result, ensure_ascii=False, indent=2)
        status = f"保持タグ {len(records)}/{len(source_tags)}・LLM分類 {len(mapping)}/{len(source_tags)}"
        if warning:
            status += "\n" + warning
        return {"ui": {"formatted_text": [output]}, "result": (status,)}


NODE_CLASS_MAPPINGS = {
    "AnimaCharacterExtractor": AnimaCharacterExtractor
}
NODE_DISPLAY_NAME_MAPPINGS = {
    "AnimaCharacterExtractor": "Anima Character Extractor"
}
