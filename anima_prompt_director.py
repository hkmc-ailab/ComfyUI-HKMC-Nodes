import os
import re
import json
import requests
from openai import OpenAI
import nodes
from server import PromptServer
from aiohttp import web

@PromptServer.instance.routes.get("/anima/shot_angles")
async def get_shot_angles(request):
    base_dir = os.path.join(os.path.dirname(__file__), "presets")
    candidates = ["presets_shot_angles.json", "shot_angles.json"]
    for c in candidates:
        p = os.path.join(base_dir, c)
        if os.path.exists(p):
            try:
                with open(p, "r", encoding="utf-8") as f:
                    return web.json_response(json.load(f))
            except Exception:
                pass
    return web.json_response({})

BACKGROUND_ONLY_POSITIVE = "anime background art, environment-focused composition, scenery as the main subject, no prominent foreground characters, no character-focused composition"
BACKGROUND_ONLY_NEGATIVE = "character portrait, character close-up, character-focused composition, prominent foreground character"

class AnimaPromptDirector:
    DEFAULT_BACK_FILTER = [
        "eye", "eyes", "pupil", "pupils", "iris", "eyeshadow", "eyelash", "eyelashes",
        "mouth", "lip", "lips", "teeth", "tongue", "nose", "blush", "forehead",
        "smile", "grin", "smirk", "frown", "expression", "looking at viewer", "looking away",
        "bangs", "sidelocks",
        "cleavage", "breast", "breasts", "navel", "collarbone", "collarbones",
        "pendant", "necklace", "necktie", "bowtie", "brooch"
    ]

    @classmethod
    def load_shot_angle_presets(cls):
        base_dir = os.path.join(os.path.dirname(__file__), "presets")
        os.makedirs(base_dir, exist_ok=True)
        json_path = os.path.join(base_dir, "shot_angles.json")
        
        default_data = {
            "shots": {
                "構図を選択...": "",
                "全身 (Full Body)": "full body",
                "広角/引き (Wide Shot)": "wide shot",
                "ニーアップ (Thigh-up)": "cowboy shot",
                "上半身 (Upper Body)": "upper body",
                "バストアップ (Bust Shot)": "bust shot, portrait",
                "クローズアップ (Close-up)": "close-up, face focus"
            },
            "angles": {
                "アングルを選択...": "",
                "正面 (Front View)": "front view",
                "煽り/見上げ (Low Angle)": "from below, looking up",
                "俯瞰/見下ろし (High Angle)": "from above, looking down",
                "斜め構図 (Dynamic Angle)": "dynamic angle, dutch angle",
                "横顔 (Side View)": "profile, from side",
                "後ろ姿 (Back View)": "from behind"
            }
        }
        
        if not os.path.exists(json_path):
            with open(json_path, "w", encoding="utf-8") as f:
                json.dump(default_data, f, ensure_ascii=False, indent=2)
            return default_data
            
        try:
            with open(json_path, "r", encoding="utf-8") as f:
                return json.load(f)
        except Exception:
            return default_data

    @classmethod
    def load_back_view_filters(cls):
        base_dir = os.path.join(os.path.dirname(__file__), "presets")
        os.makedirs(base_dir, exist_ok=True)
        txt_path = os.path.join(base_dir, "filter_back_view.txt")

        if not os.path.exists(txt_path):
            try:
                with open(txt_path, "w", encoding="utf-8") as f:
                    f.write("# 後ろ姿（Back View）モード時に自動除外するキーワード一覧\n")
                    f.write("# 1行に1単語/フレーズを記述してください（#から始まる行はコメントです）\n\n")
                    for word in cls.DEFAULT_BACK_FILTER:
                        f.write(f"{word}\n")
                print(f"[AnimaPromptDirector] Created default back-view filter: {txt_path}")
            except Exception as e:
                print(f"[AnimaPromptDirector] Failed to create filter file: {e}")
                return cls.DEFAULT_BACK_FILTER

        filter_words = []
        try:
            with open(txt_path, "r", encoding="utf-8") as f:
                for line in f:
                    line_s = line.strip()
                    if line_s and not line_s.startswith("#"):
                        filter_words.append(line_s.lower())
            return filter_words if filter_words else cls.DEFAULT_BACK_FILTER
        except Exception as e:
            print(f"[AnimaPromptDirector] Error loading {txt_path}: {e}")
            return cls.DEFAULT_BACK_FILTER

    @classmethod
    def get_character_presets(cls):
        """Only validated Extractor v2 JSON files are character presets."""
        char_dir = os.path.join(os.path.dirname(__file__), "characters")
        os.makedirs(char_dir, exist_ok=True)
        result = set()
        for filename in os.listdir(char_dir):
            if not filename.lower().endswith(".json"):
                continue
            path = os.path.join(char_dir, filename)
            try:
                with open(path, "r", encoding="utf-8") as handle:
                    data = json.load(handle)
                if not isinstance(data, dict) or data.get("format") != "anima_character_v2":
                    continue
                if not isinstance(data.get("tags"), list):
                    continue
                if not all(isinstance(t, dict) and isinstance(t.get("text"), str)
                           and isinstance(t.get("category"), str) for t in data["tags"]):
                    continue
            except (OSError, ValueError, UnicodeError):
                continue
            name = filename[:-5]
            if name.lower().startswith("anima_"):
                name = name[6:]
            result.add(name)
        return ["None"] + sorted(result, key=str.casefold)

    @classmethod
    def get_negative_presets(cls):
        """Negative TXT presets remain supported independently of character JSON."""
        negative_dir = os.path.join(os.path.dirname(__file__), "negatives")
        os.makedirs(negative_dir, exist_ok=True)
        names = set()
        for filename in os.listdir(negative_dir):
            if not filename.lower().endswith(".txt"):
                continue
            name = filename[:-4]
            if name.lower().startswith("anima_"):
                name = name[6:]
            names.add(name)
        return ["None"] + sorted(names, key=str.casefold)

    @classmethod
    def INPUT_TYPES(cls):
        char_list = cls.get_character_presets()
        neg_list = cls.get_negative_presets()
        
        return {
            "required": {
                "model": ("MODEL",),
                "clip": ("CLIP",),
                "enable_director": ("BOOLEAN", {"default": True, "label_on": "ON (有効)", "label_off": "OFF (バイパス)", "label": "Director機能"}),
                "character_preset": (char_list, {"default": "None"}),
                "part_head": ("BOOLEAN", {"default": True}),
                "part_upper": ("BOOLEAN", {"default": True}),
                "part_waist": ("BOOLEAN", {"default": True}),
                "part_lower": ("BOOLEAN", {"default": True}),
                "part_legs": ("BOOLEAN", {"default": True}),
                "full_back_view": ("BOOLEAN", {"default": False, "label": "完全な後ろ姿"}),
                "shot_choice": (["全身", "膝上", "腰上", "上半身", "胸上", "顔"], {"default": "上半身"}),
                "angle_choice": (["正面", "横から", "斜め前", "斜め後ろ", "上から", "下から", "後ろから", "ダッチアングル", "逆さま", "真上", "真下"], {"default": "正面"}),
                "quality_prompt": ("STRING", {"multiline": True, "default": "__quality__, anime style, cel-shaded, crisp outlines"}),
                "free_tags_en": ("STRING", {"multiline": True, "default": ""}),
                "scene_prompt": ("STRING", {"multiline": True, "default": ""}),
                "background_only": ("BOOLEAN", {"default": False}),
                
                "llm_provider": (["None (Raw Tag)", "Gemini (Cloud)", "ChatGPT (OpenAI)", "Ollama (Local)"], {"default": "None (Raw Tag)", "label": "[LLM] プロバイダー"}),
                "llm_api_key": ("STRING", {"default": "", "multiline": False, "label": "[LLM] API_Key"}),
                "llm_model": ("STRING", {"default": "gemini-3.8-flash", "multiline": False, "label": "[LLM] モデル名"}),
                "creative_mode": (["オフ", "控えめ (光・空気感)", "リッチ (小物・情景追加)"], {"default": "オフ", "label": "[LLM] 演出/あそび"}),
                "convert_all_to_natural": ("BOOLEAN", {"default": False, "label_on": "ON", "label_off": "OFF", "label": "全て自然言語に変換"}),
                
                "enable_negative": ("BOOLEAN", {"default": True, "label_on": "ON", "label_off": "OFF"}),
                "negative_preset": (neg_list, {"default": "None"}),
                "negative_prompt": ("STRING", {"multiline": True, "default": "worst quality, low quality, bad anatomy, blurry, 3d, realistic, watermark"}),
                
                "lock_final_prompt": ("BOOLEAN", {"default": False, "label_on": "Yes(LLM_VRAM解放)", "label_off": "No", "label": "最終プロンプトをロック"}),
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
            },
            "optional": {
                "expression_override": ("STRING", {"forceInput": True, "default": ""}),
            }
        }

    RETURN_TYPES = ("MODEL", "CLIP", "CONDITIONING", "CONDITIONING")
    RETURN_NAMES = ("MODEL", "CLIP", "positive", "negative")
    OUTPUT_NODE = False
    FUNCTION = "direct_and_encode"
    CATEGORY = "Anima"

    def filter_front_elements(self, text, is_back_view=False):
        if not text:
            return ""

        if not is_back_view:
            return re.sub(r'!(.*?)!', r'\1', text)

        filter_words = self.load_back_view_filters()
        tags = [t.strip() for t in text.split(',') if t.strip()]
        filtered_tags = []

        for tag in tags:
            keep_match = re.match(r'^!(.*?)!$', tag)
            if keep_match:
                filtered_tags.append(keep_match.group(1).strip())
                continue

            tag_lower = tag.lower()
            should_exclude = False
            for fw in filter_words:
                pattern = r'\b' + re.escape(fw) + r'\b'
                if re.search(pattern, tag_lower):
                    print(f"[AnimaPromptDirector] [Back-View Filter] Removed: '{tag}' (Matched: '{fw}')")
                    should_exclude = True
                    break

            if not should_exclude:
                filtered_tags.append(tag)

        return ", ".join(filtered_tags)

    def resolve_wildcards(self, text):
        if not text:
            return ""

        presets_dir = os.path.join(os.path.dirname(__file__), "presets")

        def replace_match(match):
            filename = match.group(1).strip()
            txt_path = os.path.join(presets_dir, f"{filename}.txt")
            if os.path.exists(txt_path):
                try:
                    with open(txt_path, "r", encoding="utf-8") as f:
                        lines = [line.strip() for line in f.readlines() if line.strip() and not line.strip().startswith("#")]
                        loaded_text = ", ".join(lines)
                        if not getattr(self, "_is_live_preview", False):
                            print(f"[AnimaPromptDirector] Loaded Wildcard: __{filename}__ from {txt_path}")
                        return loaded_text
                except Exception as e:
                    print(f"[AnimaPromptDirector] Error loading wildcard file '{txt_path}': {e}")
                    return match.group(0)
            else:
                print(f"[AnimaPromptDirector] Wildcard file not found: {txt_path}")
                return match.group(0)

        return re.sub(r'__([a-zA-Z0-9_\-\.\s]+)__', replace_match, text)

    SHOT_TAGS = {
        "全身": "full body, entire figure visible, head to toe framing",
        "膝上": "knee-up shot, composition cropped at knees, head torso and upper legs visible",
        "腰上": "waist-up shot, composition cropped at waist, head and torso visible",
        "上半身": "upper-body portrait, head and upper torso visible, close framing",
        "胸上": "tight bust portrait, composition cropped at upper chest, head neck shoulders and upper chest visible only, face prominent in frame",
        "顔": "tight head-and-shoulders close-up, face filling most of frame, only head neck and top of shoulders visible, cropped at shoulders"
    }
    ANGLE_TAGS = {
        "正面": "front view, straight-on perspective",
        "横から": "side view, profile",
        "斜め前": "three-quarter front view",
        "斜め後ろ": "three-quarter rear view",
        "上から": "high angle, viewed from above",
        "下から": "low angle, viewed from below",
        "後ろから": "back view, viewed from behind",
        "ダッチアングル": "dutch angle, tilted composition",
        "逆さま": "upside-down composition, inverted orientation",
        "真上": "top-down view, bird's-eye view",
        "真下": "worm's-eye view, directly from below"
    }
    CHARACTER_CATEGORIES = {
        "identity", "face", "hair", "body", "upper", "waist", "lower",
        "legs", "hands", "accessories", "expression", "pose", "other"
    }

    def parse_character_file(self, preset_name):
        """Read only the v2 JSON saved by Anima Character Extractor."""
        if not preset_name or preset_name == "None":
            return []
        known = self.get_character_presets()
        if preset_name not in known:
            raise ValueError(f"キャラクターJSONが見つかりません: {preset_name}。charactersフォルダ内のJSONを確認してください。")
        char_dir = os.path.join(os.path.dirname(__file__), "characters")
        filenames = []
        for filename in os.listdir(char_dir):
            if not filename.lower().endswith(".json"):
                continue
            base = filename[:-5]
            display = base[6:] if base.lower().startswith("anima_") else base
            if display == preset_name:
                filenames.append(filename)
        if not filenames:
            raise ValueError(f"キャラクタープリセットがありません: {preset_name}")
        filenames.sort(key=lambda f: (not f.lower().startswith("anima_"), f.casefold()))
        path = os.path.join(char_dir, filenames[0])
        with open(path, "r", encoding="utf-8") as handle:
            data = json.load(handle)
        if data.get("format") != "anima_character_v2" or not isinstance(data.get("tags"), list):
            raise ValueError("Character Extractor v2 のJSON形式ではありません")
        result = []
        for record in data["tags"]:
            if not isinstance(record, dict):
                continue
            tag = record.get("text", "")
            category = str(record.get("category", "other")).lower()
            if not isinstance(tag, str) or not tag.strip():
                continue
            if category not in self.CHARACTER_CATEGORIES:
                category = "other"
            result.append({"text": tag.strip(), "category": category})
        return result

    @staticmethod
    def character_tag_key(index, text):
        return f"{index}:{text}"

    DUO_POSITIONS = {
        "左 (Left)": ("on the left", "positioned on the left side of the frame"),
        "右 (Right)": ("on the right", "positioned on the right side of the frame"),
        "上 (Top)": ("at the top, upper frame", "positioned in the upper part of the frame"),
        "下 (Bottom)": ("at the bottom, lower frame", "positioned in the lower part of the frame"),
        "手前・左 (Foreground Left)": ("in the foreground on the left, closer to camera", "in the foreground on the left side, closer to the viewer"),
        "手前・右 (Foreground Right)": ("in the foreground on the right, closer to camera", "in the foreground on the right side, closer to the viewer"),
        "奥・左 (Background Left)": ("in the background on the left, further away", "in the background on the left side, further from the viewer"),
        "奥・右 (Background Right)": ("in the background on the right, further away", "in the background on the right side, further from the viewer"),
    }

    @staticmethod
    def disabled_character_keys(preset, selection_json, bucket="presets"):
        if not preset or preset == "None" or not selection_json:
            return set()
        try:
            data = json.loads(selection_json)
            if not isinstance(data, dict) or data.get("version") != 1:
                raise ValueError("キャラクタータグ選択のバージョンが不正です")
            presets = data.get(bucket)
            if presets is None and bucket != "presets":
                return set()
            if not isinstance(presets, dict):
                raise ValueError("キャラクタータグ選択の保存形式が不正です")
            values = presets.get(preset, [])
            if not isinstance(values, list):
                raise ValueError("キャラクタータグ選択の内容が不正です")
            return {key for key in values[:3000] if isinstance(key, str)}
        except (ValueError, TypeError) as exc:
            raise ValueError(f"キャラクタータグ選択データを確認してください: {exc}") from exc

    def select_character_tags(self, records, preset, selection_json, bucket="presets"):
        disabled = self.disabled_character_keys(preset, selection_json, bucket=bucket)
        selected = []
        seen = set()
        for index, record in enumerate(records):
            tag = record["text"].strip()
            if not tag or self.character_tag_key(index, tag) in disabled:
                continue
            normalized = tag.casefold()
            if normalized not in seen:
                seen.add(normalized)
                selected.append(tag)
        return selected

    EXPRESSION_EXCLUDE_FACE_WORDS = (
        "eye", "eyes", "iris", "pupil", "pupils", "eyelash", "eyelashes",
        "eyebrow", "eyebrows", "mouth", "lip", "lips", "teeth", "fang", "tongue",
        "smile", "grin", "smirk", "frown", "stoic", "calm", "neutral", "expressionless"
    )
    HAND_ACTION_HINTS = (
        "hand", "hands", "arm", "arms", "clutching", "waving", "facepalm",
        "pointing", "clasping", "raised", "gesture"
    )
    HELD_ITEM_WORDS = (
        "holding", "wand", "staff", "stick", "sword", "weapon", "book", "cup"
    )

    EYE_COLOR_PATTERN = re.compile(
        r"\b((?:(?:light|dark|pale|deep|bright|vivid|reddish|bluish|greenish|golden|grayish|greyish|yellowish|brownish|icy|sky|emerald|ruby|wine|amber|navy|rose|steel|silver)[ -]+)*(?:red|blue|green|brown|black|white|gray|grey|purple|violet|pink|orange|yellow|gold|golden|amber|hazel|cyan|teal|turquoise|silver|crimson|scarlet|magenta|aqua|lavender|indigo|maroon|emerald|ruby))\s+(eyes?|irises|iris)\b", re.I
    )
    EYE_COLOR_REPLACEMENT = re.compile(
        r"\b(?:no (?:irises|iris|eyes)|(?:blank white|blank|empty|solid white|spiral|swirly|swirling|dot|cross|star-shaped|heart-shaped|button) eyes|(?:eyes|irises) (?:without|with no) (?:irises|pupils)|heterochromia)\b", re.I
    )

    @classmethod
    def eye_color_tags(cls, text):
        normalized = text.replace("_", " ")
        return [f"{m.group(1)} eyes" for m in cls.EYE_COLOR_PATTERN.finditer(normalized)]

    @classmethod
    def replaces_eye_color(cls, text):
        return bool(cls.eye_color_tags(text) or cls.EYE_COLOR_REPLACEMENT.search(text.replace("_", " ")))

    def filter_tags_for_expression_override(self, records, selected_tags, override_text):
        if not override_text or not selected_tags:
            return selected_tags

        override_lower = override_text.lower()
        needs_free_hands = any(re.search(r'\b' + re.escape(w) + r'\b', override_lower) for w in self.HAND_ACTION_HINTS)

        cat_map = {r["text"].strip().casefold(): r.get("category", "other").lower() for r in records if r.get("text")}

        filtered = []
        preserve_eye_color = not self.replaces_eye_color(override_text)
        for tag in selected_tags:
            t_lower = tag.casefold()
            cat = cat_map.get(t_lower, "other")
            colors = self.eye_color_tags(tag)
            if colors:
                if preserve_eye_color:
                    for color in colors:
                        value = tag if re.fullmatch(r"\(?" + re.escape(color.casefold()) + r"(?:\s*:\s*[0-9.]+)?\)?", tag.strip().casefold().replace("_", " ")) else color
                        if value.casefold() not in {item.casefold() for item in filtered}:
                            filtered.append(value)
                continue

            if cat in ("expression", "pose"):
                continue

            if cat == "face" or any(re.search(r'\b' + re.escape(w) + r'\b', t_lower) for w in self.EXPRESSION_EXCLUDE_FACE_WORDS):
                if any(re.search(r'\b' + re.escape(w) + r'\b', t_lower) for w in self.EXPRESSION_EXCLUDE_FACE_WORDS):
                    print(f"[AnimaPromptDirector] [Gag Override] Removed face/eye tag: '{tag}'")
                    continue

            if needs_free_hands and cat in ("accessories", "hands", "other"):
                if any(re.search(r'\b' + re.escape(w) + r'\b', t_lower) for w in self.HELD_ITEM_WORDS):
                    print(f"[AnimaPromptDirector] [Gag Override] Freed hands by removing: '{tag}'")
                    continue

            filtered.append(tag)

        return filtered

    def call_llm(self, provider, api_key, model_name, user_text, convert_all=False, creative_mode="オフ", json_mode=False):
        if provider == "None (Raw Tag)" or not user_text.strip():
            return user_text

        if convert_all:
            system_instruction = (
                "You are an expert anime prompt rewriter. "
                "Your task is to transform Danbooru-style comma-separated tags into fluent, highly descriptive, natural English sentences under each section.\n\n"
                "RULES:\n"
                "1. Keep every header (like '# --- UPPER BODY ---') EXACTLY as provided.\n"
                "2. Do NOT leave tags as a comma-separated list. Turn them into natural sentences.\n"
                "3. Do NOT add new unmentioned items. Only describe the given tags naturally.\n"
                "4. Output ONLY the headers and the rephrased sentences.\n\n"
                "EXAMPLE:\n"
                "Input:\n"
                "# --- UPPER BODY ---\n"
                "black tank top, bare shoulders, cybernetic arm, mechanical wires\n\n"
                "Output:\n"
                "# --- UPPER BODY ---\n"
                "She wears a fitted black ribbed tank top exposing her bare left shoulder, while her right arm is replaced with an intricate cybernetic prosthesis featuring exposed delicate wires."
            )
        else:
            if creative_mode == "リッチ (小物・情景追加)":
                flavor_rule = (
                    "Act as a master anime scene director. Translate the Japanese description into English tags/phrases, "
                    "and ACTIVELY ENHANCE THE SCENE by adding fitting thematic props, background furniture, atmospheric lighting, "
                    "and contextual environment elements that complement the scene (e.g., celestial globes, telescopes, scattered books, ancient charts for an academy). "
                    "DO NOT modify character design or outfits."
                )
            elif creative_mode == "控えめ (光・空気感)":
                flavor_rule = (
                    "Translate the Japanese description into English tags/phrases. Subtly enhance the atmosphere "
                    "by adding light, time of day, and environmental ambiance (e.g., warm golden hour, gentle lens flare, floating dust particles). "
                    "DO NOT add large physical objects and DO NOT modify character design."
                )
            else:
                flavor_rule = (
                    "Translate the Japanese description into highly effective English Danbooru/Anime tags strictly. "
                    "Translate actions, poses, and backgrounds accurately without inventing unmentioned objects."
                )

            system_instruction = (
                f"{flavor_rule}\n"
                "Use standard illustration tags (e.g., 'arms up', 'stretching arms'). "
                "Output ONLY comma-separated tags or short phrases without any explanation."
            )

        def invoke(instruction, source, attempt):
            if provider == "Gemini (Cloud)":
                try:
                    from google import genai
                    from google.genai import types
                except ImportError as exc:
                    raise RuntimeError("Geminiには google-genai が必要です。ComfyUIのPython環境で python -m pip install -U google-genai を実行してください。") from exc
                key = (api_key or os.getenv("GEMINI_API_KEY") or os.getenv("GOOGLE_API_KEY") or "").strip().strip('"').strip("'")
                if not key:
                    raise ValueError("GeminiのAPIキーが設定されていません。")
                target_model = (model_name or "").strip().removeprefix("models/") or "gemini-3.8-flash"
                try:
                    cfg = types.GenerateContentConfig(response_mime_type="application/json") if json_mode else None
                    with genai.Client(api_key=key, http_options=types.HttpOptions(timeout=180000)) as client:
                        result = client.models.generate_content(
                            model=target_model,
                            contents=f"{instruction}\n\nUser Input: {source}",
                            config=cfg,
                        )
                    output = (result.text or "").strip()
                    if not output:
                        raise RuntimeError("Geminiが空の応答を返しました。")
                    return output
                except Exception as exc:
                    raise RuntimeError(f"Gemini APIエラー（モデル: {target_model}）: {exc}") from exc
            if provider == "ChatGPT (OpenAI)":
                key = (api_key or os.getenv("OPENAI_API_KEY") or "").strip().strip('"').strip("'")
                if not key:
                    raise ValueError("OpenAIのAPIキーが設定されていません。")
                target_model = (model_name or "").strip() or "gpt-4o-mini"
                params = {
                    "model": target_model,
                    "messages": [
                        {"role": "system", "content": instruction},
                        {"role": "user", "content": source},
                    ],
                }
                if json_mode:
                    params["response_format"] = {"type": "json_object"}
                if not re.match(r"^(?:o[1-9](?:-|$)|gpt-[56](?:\.|-|$))", target_model, re.I):
                    params["temperature"] = 0.2 if attempt > 1 else (0.7 if creative_mode != "オフ" else 0.3)
                try:
                    client = OpenAI(api_key=key, timeout=180.0, max_retries=2)
                    result = client.chat.completions.create(**params)
                    output = (result.choices[0].message.content or "").strip()
                    if not output:
                        raise RuntimeError("OpenAIが空の応答を返しました。")
                    return output
                except Exception as exc:
                    raise RuntimeError(f"OpenAI APIエラー（モデル: {target_model}）: {exc}") from exc
            if provider == "Ollama (Local)":
                target_model = model_name.strip() or "qwen3.5:9b"
                payload = {
                    "model": target_model,
                    "messages": [
                        {"role": "system", "content": instruction},
                        {"role": "user", "content": source},
                    ],
                    "think": False,
                    "stream": False,
                    "keep_alive": "10m",
                    "options": {"temperature": 0.15 if attempt > 1 else 0.3, "num_predict": 2048},
                }
                if json_mode:
                    payload["format"] = "json"
                print(f"[AnimaPromptDirector] Ollama /api/chat request: model={target_model}, attempt={attempt}, think=false, json_mode={json_mode}")
                response = requests.post("http://localhost:11434/api/chat", json=payload, timeout=180)
                response.raise_for_status()
                data = response.json()
                message = data.get("message") or {}
                content = (message.get("content") or "").strip()
                return re.sub(r"<think>[\s\S]*?</think>", "", content, flags=re.I).strip()
            raise ValueError(f"サポートされていないLLMプロバイダー: {provider}")

        needs_translation = bool(re.search(r"[\u3040-\u30ff\u3400-\u9fff]", user_text))
        for attempt in (1, 2):
            instruction = system_instruction
            source = user_text
            if attempt == 2:
                instruction += (
                    "\n\nCRITICAL OUTPUT VALIDATION: Respond entirely in English. "
                    "Do not repeat Japanese or Chinese characters from the input. "
                    "Do not echo the original input. Keep all described actions, poses, "
                    "expressions and scene elements. Output English image-generation tags only "
                    "unless the earlier section-format rule requires headings."
                )
            try:
                answer = invoke(instruction, source, attempt).strip()
            except Exception as exc:
                print(f"[AnimaPromptDirector] LLM request failed: provider={provider}, attempt={attempt}, error={exc}")
                raise RuntimeError(f"LLMとの通信に失敗しました（{provider}）: {exc}") from exc
            has_japanese = bool(re.search(r"[\u3040-\u30ff\u3400-\u9fff]", answer))
            print(f"[AnimaPromptDirector] LLM response: attempt={attempt}, characters={len(answer)}, has_Japanese={has_japanese}")
            if answer and not has_japanese and (not needs_translation or answer.strip() != user_text.strip()):
                return answer
            if attempt == 1:
                print("[AnimaPromptDirector] LLM returned an empty or untranslated response; retrying with strict English instructions.")
        raise ValueError("LLMの応答が空、または日本語が未変換でした。モデルの英語変換結果を確認してください。")

    def translate_duo_scene_and_actions(self, provider, api_key, model_name, pos_a, pos_b, action_a, action_b, scene_text, creative_mode="オフ"):
        if provider == "None (Raw Tag)":
            return {"action_a": action_a, "action_b": action_b, "scene": scene_text}
        if not (action_a.strip() or action_b.strip() or scene_text.strip()):
            return {"action_a": "", "action_b": "", "scene": ""}

        if creative_mode == "リッチ (小物・情景追加)":
            creative_rule = (
                "For 'scene', actively enhance the environment with fitting thematic props, lighting, "
                "and atmospheric background elements without altering either character's outfit or body."
            )
        elif creative_mode == "控えめ (光・空気感)":
            creative_rule = (
                "For 'scene', subtly enhance the atmosphere with cinematic lighting, time of day, and light effects "
                "without adding large physical objects."
            )
        else:
            creative_rule = (
                "Translate strictly and faithfully without inventing unmentioned props, locations, or actions."
            )

        sys_prompt = (
            "You are an expert anime prompt engineer for two-character illustrations.\n"
            "Translate the Japanese descriptions for Character A's action, Character B's action, and the shared Situation/Background into English Danbooru-style tags and concise descriptive phrases.\n"
            f"{creative_rule}\n"
            "CRITICAL RULES:\n"
            "1. Keep Character A and Character B strictly separated! Do NOT merge their actions.\n"
            f"2. Spatial layout context: Character A is {pos_a}; Character B is {pos_b}. Reflect directional gaze/interaction accurately (e.g., 'looking at the other girl', 'facing right/left') if described.\n"
            "3. If an input field is empty, return an empty string for that key.\n"
            "4. Output ONLY a valid JSON object with exact keys: \"action_a\", \"action_b\", \"scene\". No markdown fences, no commentary, all values strictly in English."
        )
        user_payload = json.dumps({
            "pos_a": pos_a,
            "pos_b": pos_b,
            "action_a": action_a,
            "action_b": action_b,
            "scene": scene_text,
        }, ensure_ascii=False)

        raw = self.call_llm(
            provider, api_key, model_name,
            f"{sys_prompt}\n\nInput JSON:\n{user_payload}",
            convert_all=False, creative_mode="オフ", json_mode=True
        )
        cleaned = re.sub(r"<think>[\s\S]*?</think>", "", raw.strip(), flags=re.I).strip()
        cleaned = re.sub(r"^```(?:json)?\s*|\s*```$", "", cleaned, flags=re.I).strip()
        parsed = None
        try:
            parsed = json.loads(cleaned)
        except Exception:
            m = re.search(r"\{[\s\S]*\}", cleaned)
            if m:
                try:
                    parsed = json.loads(m.group(0))
                except Exception:
                    parsed = None
        if not isinstance(parsed, dict):
            extracted = {}
            for k in ("action_a", "action_b", "scene"):
                km = re.search(rf'"{k}"\s*:\s*"((?:[^"\\]|\\.)*)"', cleaned)
                if km:
                    extracted[k] = bytes(km.group(1), "utf-8").decode("unicode_escape", errors="ignore")
            if extracted:
                parsed = extracted
            else:
                print(f"[AnimaPromptDirector] Unparseable duo translation response: {cleaned[:500]}")
                raise ValueError("2人用シーンのLLM翻訳結果からJSONを読み取れませんでした。")
        return {
            "action_a": str(parsed.get("action_a", "") or "").strip(" ,"),
            "action_b": str(parsed.get("action_b", "") or "").strip(" ,"),
            "scene": str(parsed.get("scene", "") or "").strip(" ,"),
        }

    def unload_ollama(self, model_name):
        try:
            url = "http://localhost:11434/api/generate"
            payload = {
                "model": model_name.strip() or "llama3",
                "keep_alive": 0
            }
            requests.post(url, json=payload, timeout=5)
            print(f"[AnimaPromptDirector] Ollama model '{model_name}' unloaded from VRAM.")
        except Exception:
            pass

    def clean_for_clip(self, text):
        cleaned = re.sub(r'#.*', '', text)
        cleaned = cleaned.replace('\n', ' ')
        cleaned = re.sub(r',\s*,+', ',', cleaned)
        cleaned = re.sub(r'\s+', ' ', cleaned).strip(' ,')
        return cleaned

    def encode_text(self, clip, text):
        if not text or not text.strip():
            text = " "
        return nodes.CLIPTextEncode().encode(clip, text)[0]

    def direct_and_encode(self, model, clip, enable_director, character_preset,
                          part_head, part_upper, part_waist, part_lower, part_legs, full_back_view,
                          quality_prompt, scene_prompt, llm_provider, llm_api_key, llm_model, creative_mode, convert_all_to_natural,
                          enable_negative, negative_preset, negative_prompt, lock_final_prompt, final_positive_prompt, shot_choice="上半身", angle_choice="正面", preview_generation=False, character_tag_selection="",
                          scene_translation_source="", scene_translation_text="", manual_prompt_override=False, live_preview=False, background_only=False, expression_override="",
                          person_mode="1人用", duo_count_tag="2girls", character_preset_a="None", character_preset_b="None",
                          pos_a="左 (Left)", pos_b="右 (Right)", shot_choice_a="指定なし", shot_choice_b="指定なし",
                          action_a="", action_b="", common_tags="",
                          override_target="キャラB", duo_translation_source="", duo_translation_json="{}",
                          free_tags_en=""):

        self._is_live_preview = bool(live_preview)
        enable_director = True
        enable_negative = True
        is_duo = (person_mode == "2人用" and llm_provider != "None (Raw Tag)")
        background_only = bool(not is_duo and background_only and character_preset == "None" and llm_provider != "None (Raw Tag)")
        resolved_override = self.resolve_wildcards((expression_override or "").strip()).strip(" ,")
        has_expression_override = bool(resolved_override) and not background_only

        translated_scene = (scene_translation_text or "").strip()
        scene_source = (scene_prompt or "").strip()
        scene_valid = not scene_source or (
            scene_translation_source == scene_source and bool(translated_scene)
        )

        if pos_a == pos_b:
            for cand in self.DUO_POSITIONS:
                if cand != pos_a:
                    pos_b = cand
                    break
        duo_source_obj = {
            "pos_a": pos_a,
            "pos_b": pos_b,
            "action_a": (action_a or "").strip(),
            "action_b": (action_b or "").strip(),
            "scene": scene_source,
        }
        duo_source_str = json.dumps(duo_source_obj, ensure_ascii=False, sort_keys=True)
        has_duo_text = bool(duo_source_obj["action_a"] or duo_source_obj["action_b"] or duo_source_obj["scene"])
        try:
            duo_translated = json.loads(duo_translation_json or "{}")
            if not isinstance(duo_translated, dict):
                duo_translated = {}
        except Exception:
            duo_translated = {}
        duo_valid = not has_duo_text or (
            duo_translation_source == duo_source_str and any(str(duo_translated.get(k, "")).strip() for k in ("action_a", "action_b", "scene"))
        )

        if is_duo:
            if not preview_generation and not duo_valid:
                raise ValueError("2人用の行動・シチュエーションが未変換、または変更されています。［プロンプト生成］で変換してください。")
            if preview_generation and not live_preview:
                if has_duo_text:
                    duo_translated = self.translate_duo_scene_and_actions(
                        llm_provider, llm_api_key, llm_model,
                        pos_a, pos_b,
                        self.resolve_wildcards(duo_source_obj["action_a"]),
                        self.resolve_wildcards(duo_source_obj["action_b"]),
                        self.resolve_wildcards(duo_source_obj["scene"]),
                        creative_mode=creative_mode,
                    )
                else:
                    duo_translated = {"action_a": "", "action_b": "", "scene": ""}
                duo_translation_source = duo_source_str
                duo_translation_json = json.dumps(duo_translated, ensure_ascii=False)
                duo_valid = True
        else:
            if llm_provider != "None (Raw Tag)" and not preview_generation and not scene_valid:
                raise ValueError("日本語のシーンが未変換、または変更されています。［プロンプト生成］でシーンを変換してください。")

            if preview_generation and not live_preview and llm_provider != "None (Raw Tag)":
                translated_scene = self.call_llm(
                    llm_provider, llm_api_key, llm_model,
                    self.resolve_wildcards(scene_source),
                    convert_all=False, creative_mode=creative_mode,
                ) if scene_source else ""
                scene_translation_source = scene_source
                scene_translation_text = translated_scene
                scene_valid = True

        self._scene_translation_source = scene_translation_source
        self._scene_translation_text = scene_translation_text
        self._scene_needs_translation = (not duo_valid) if is_duo else (not scene_valid)
        self._duo_translation_source = duo_translation_source
        self._duo_translation_json = duo_translation_json

        if lock_final_prompt and llm_provider == "Ollama (Local)" and not preview_generation:
            self.unload_ollama(llm_model)

        if llm_provider == "None (Raw Tag)":
            negative_preset = "None"
            full_back_view = False

        is_back_view = (angle_choice in ("後ろから", "斜め後ろ") or full_back_view) and not background_only
        if enable_negative:
            neg_parts = []
            if negative_preset != "None":
                search_dirs = [
                    os.path.join(os.path.dirname(__file__), "negatives")
                ]
                candidates = [
                    f"Anima_{negative_preset}.txt",
                    f"anima_{negative_preset}.txt",
                    f"{negative_preset}_Anima.txt",
                    f"{negative_preset}_anima.txt",
                    f"{negative_preset}.txt"
                ]
                target_neg = None
                for d in search_dirs:
                    if not os.path.exists(d): continue
                    for cand in candidates:
                        p = os.path.join(d, cand)
                        if os.path.exists(p):
                            target_neg = p
                            break
                    if target_neg: break
                        
                if target_neg:
                    with open(target_neg, "r", encoding="utf-8") as f:
                        content = f.read().strip()
                        if content:
                            neg_parts.append(content)
                            if not live_preview:
                                print(f"[AnimaPromptDirector] Loaded Negative Preset: {target_neg}")

            if negative_prompt.strip():
                resolved_neg = self.resolve_wildcards(negative_prompt.strip())
                neg_parts.append(resolved_neg)

            if is_back_view:
                neg_parts.append("looking at viewer, facing front, front view, face, turning around, profile, side view")

            if background_only:
                neg_parts.append(BACKGROUND_ONLY_NEGATIVE)
            if has_expression_override:
                neg_parts.append("pretty, calm, neutral face, expressionless, stoic, chibi, 4-panel")
                if self.EYE_COLOR_REPLACEMENT.search(resolved_override.replace("_", " ")) and not self.eye_color_tags(resolved_override):
                    neg_parts.append("detailed eyes, iris, pupils")
            full_neg_text = ", ".join(neg_parts)
            clean_neg = self.clean_for_clip(full_neg_text)
            neg_conditioning = self.encode_text(clip, clean_neg)
        else:
            full_neg_text = ""
            neg_conditioning = self.encode_text(clip, "")

        if llm_provider == "None (Raw Tag)" or (manual_prompt_override and final_positive_prompt.strip()):
            base_positive = self.resolve_wildcards(final_positive_prompt.strip())
            if has_expression_override:
                boosted = resolved_override if resolved_override.startswith("(") else f"({resolved_override}:1.25)"
                structured_positive = f"# --- EXPRESSION OVERRIDE ---\n{boosted},\n\n{base_positive}"
            else:
                structured_positive = base_positive
        elif is_duo:
            sections_list = []
            if quality_prompt.strip():
                rq = self.resolve_wildcards(quality_prompt.strip())
                rq = self.filter_front_elements(rq, is_back_view=is_back_view)
                if has_expression_override:
                    rq = re.sub(r'\bvery aesthetic\b\s*,?\s*', '', rq, flags=re.I)
                clean_q = rq.rstrip(" ,")
                if clean_q:
                    sections_list.append(("# --- QUALITY & BASE ---", clean_q))

            angle = self.ANGLE_TAGS.get(angle_choice, self.ANGLE_TAGS["正面"])
            pos_a_tag, pos_a_desc = self.DUO_POSITIONS.get(pos_a, ("on the left", "positioned on the left side"))
            pos_b_tag, pos_b_desc = self.DUO_POSITIONS.get(pos_b, ("on the right", "positioned on the right side"))
            layout_items = [duo_count_tag.strip(), angle, f"character A {pos_a_tag}", f"character B {pos_b_tag}"]
            if common_tags.strip():
                rc = self.resolve_wildcards(common_tags.strip())
                rc = self.filter_front_elements(rc, is_back_view=is_back_view).rstrip(" ,")
                if rc:
                    layout_items.append(rc)
            sections_list.append(("# --- COMPOSITION & COMMON ---", ", ".join(x for x in layout_items if x)))

            parsed_a = self.parse_character_file(character_preset_a)
            tags_a = self.select_character_tags(parsed_a, character_preset_a, character_tag_selection, bucket="presets_a")
            override_a = has_expression_override and override_target in ("キャラA", "両方")
            override_b = has_expression_override and override_target in ("キャラB", "両方")
            if override_a:
                tags_a = self.filter_tags_for_expression_override(parsed_a, tags_a, resolved_override)
            act_a_en = str(duo_translated.get("action_a", "") or "").strip(" ,") if duo_valid else ("[Action A changed: press プロンプト生成]" if duo_source_obj["action_a"] else "")
            shot_a_tag = self.SHOT_TAGS.get(shot_choice_a, "")
            block_a = [f"Character A ({pos_a_desc})"]
            if shot_a_tag:
                block_a.append(shot_a_tag)
            if override_a:
                boosted = resolved_override if resolved_override.startswith("(") else f"({resolved_override}:1.25)"
                block_a.append(boosted)
            if tags_a:
                block_a.append(", ".join(tags_a))
            if act_a_en:
                block_a.append(act_a_en)
            sections_list.append(("# --- CHARACTER A ---", ", ".join(block_a)))

            parsed_b = self.parse_character_file(character_preset_b)
            tags_b = self.select_character_tags(parsed_b, character_preset_b, character_tag_selection, bucket="presets_b")
            if override_b:
                tags_b = self.filter_tags_for_expression_override(parsed_b, tags_b, resolved_override)
            act_b_en = str(duo_translated.get("action_b", "") or "").strip(" ,") if duo_valid else ("[Action B changed: press プロンプト生成]" if duo_source_obj["action_b"] else "")
            shot_b_tag = self.SHOT_TAGS.get(shot_choice_b, "")
            block_b = [f"Character B ({pos_b_desc})"]
            if shot_b_tag:
                block_b.append(shot_b_tag)
            if override_b:
                boosted = resolved_override if resolved_override.startswith("(") else f"({resolved_override}:1.25)"
                block_b.append(boosted)
            if tags_b:
                block_b.append(", ".join(tags_b))
            if act_b_en:
                block_b.append(act_b_en)
            sections_list.append(("# --- CHARACTER B ---", ", ".join(block_b)))

            scene_en = str(duo_translated.get("scene", "") or "").strip(" ,") if duo_valid else ("[Scene changed: press プロンプト生成]" if duo_source_obj["scene"] else "")
            if scene_en:
                sections_list.append(("# --- SITUATION & BACKGROUND ---", scene_en))

            if is_back_view:
                sections_list.append(("# --- POSE ENFORCEMENT ---", "completely from behind, back of head, unseen face, facing away"))

            if convert_all_to_natural and preview_generation and not live_preview:
                quality_section = [val for hdr, val in sections_list if hdr == "# --- QUALITY & BASE ---"]
                target_sections = [(hdr, val) for hdr, val in sections_list if hdr != "# --- QUALITY & BASE ---"]
                raw_combined = "\n\n".join([f"{hdr}\n{val}" for hdr, val in target_sections if val])
                natural_result = self.call_llm(
                    llm_provider, llm_api_key, llm_model, raw_combined,
                    convert_all=True, creative_mode="オフ"
                )
                final_parts = []
                if quality_section and quality_section[0]:
                    final_parts.append(f"# --- QUALITY & BASE ---\n{quality_section[0]}")
                if natural_result and natural_result.strip():
                    if full_back_view:
                        natural_result = self.filter_front_elements(natural_result, is_back_view=True)
                    final_parts.append(natural_result.strip())
                else:
                    final_parts.append("\n\n".join([f"{hdr}\n{val}," for hdr, val in target_sections if val]))
                structured_positive = "\n\n".join(final_parts)
            else:
                formatted_blocks = [f"{hdr}\n{val}," for hdr, val in sections_list if val]
                structured_positive = "\n\n".join(formatted_blocks)
        else:
            parsed = self.parse_character_file(character_preset)
            sections_list = []

            framing = "" if (not shot_choice or shot_choice == "指定なし") else self.SHOT_TAGS.get(shot_choice, "")
            angle = "" if (not angle_choice or angle_choice == "指定なし") else self.ANGLE_TAGS.get(angle_choice, "")
            framing_angle_parts = [p for p in (framing, angle) if p]
            if not background_only and framing_angle_parts:
                sections_list.append(("# --- FRAMING & ANGLE ---", ", ".join(framing_angle_parts)))
            if quality_prompt.strip():
                resolved_q = self.resolve_wildcards(quality_prompt.strip())
                resolved_q = self.filter_front_elements(resolved_q, is_back_view=is_back_view)
                if has_expression_override:
                    resolved_q = re.sub(r'\bvery aesthetic\b\s*,?\s*', '', resolved_q, flags=re.I)
                clean_q = resolved_q.rstrip(" ,")
                if clean_q:
                    sections_list.append(("# --- QUALITY & BASE ---", clean_q))

            if has_expression_override:
                boosted = resolved_override if resolved_override.startswith("(") else f"({resolved_override}:1.25)"
                sections_list.append(("# --- EXPRESSION OVERRIDE ---", boosted))

            free_tags_clean = self.resolve_wildcards((free_tags_en or "").strip()).strip(" ,")
            if free_tags_clean:
                sections_list.append(("# --- FREE TAGS (RAW) ---", free_tags_clean))

            processed_scene = translated_scene if scene_valid else "[Scene changed: press プロンプト生成 to translate]"
            if processed_scene:
                clean_s = processed_scene.rstrip(" ,")
                sections_list.append(("# --- SHOT & SCENE ---", clean_s))

            if is_back_view:
                back_enforce = "completely from behind, back of head, unseen face, facing away"
                sections_list.append(("# --- POSE ENFORCEMENT ---", back_enforce))

            selected_tags = [] if background_only else self.select_character_tags(parsed, character_preset, character_tag_selection)
            if has_expression_override:
                selected_tags = self.filter_tags_for_expression_override(parsed, selected_tags, resolved_override)
            if selected_tags:
                sections_list.append(("# --- CHARACTER DESIGN (JSON PRESET) ---", ", ".join(selected_tags)))

            if convert_all_to_natural and llm_provider != "None (Raw Tag)" and preview_generation and not live_preview:
                quality_section = [val for hdr, val in sections_list if hdr == "# --- QUALITY & BASE ---"]
                target_sections = [(hdr, val) for hdr, val in sections_list if hdr != "# --- QUALITY & BASE ---"]

                raw_combined = "\n\n".join([f"{hdr}\n{val}" for hdr, val in target_sections if val])
                natural_result = self.call_llm(
                    llm_provider, llm_api_key, llm_model, raw_combined, 
                    convert_all=True, creative_mode="オフ"
                )
                
                final_parts = []
                if quality_section and quality_section[0]:
                    final_parts.append(f"# --- QUALITY & BASE ---\n{quality_section[0]}")
                
                if natural_result and natural_result.strip():
                    if full_back_view:
                        natural_result = self.filter_front_elements(natural_result, is_back_view=True)
                    final_parts.append(natural_result.strip())
                else:
                    fallback_blocks = [f"{hdr}\n{val}," for hdr, val in target_sections if val]
                    final_parts.append("\n\n".join(fallback_blocks))
                
                structured_positive = "\n\n".join(final_parts)
            else:
                formatted_blocks = [f"{hdr}\n{val}," for hdr, val in sections_list if val]
                structured_positive = "\n\n".join(formatted_blocks)

        if background_only and BACKGROUND_ONLY_POSITIVE not in structured_positive:
            structured_positive = structured_positive.rstrip() + "\n\n# --- BACKGROUND ONLY ---\n" + BACKGROUND_ONLY_POSITIVE

        if not structured_positive.strip():
            structured_positive = " "

        clip_pos_clean = self.clean_for_clip(structured_positive)
        pos_conditioning = self.encode_text(clip, clip_pos_clean)

        return {
            "ui": {
                "final_text": [structured_positive],
                "positive_used": [clip_pos_clean],
                "negative_used": [clean_neg],
            },
            "result": (model, clip, pos_conditioning, neg_conditioning)
        }

_ANIMA_PRESET_FILES = {"models": "llm_models.json"}

def _anima_preset_path(kind):
    if kind not in _ANIMA_PRESET_FILES:
        raise ValueError("不明なプリセット種別です")
    return os.path.join(os.path.dirname(__file__), "presets", _ANIMA_PRESET_FILES[kind])

def _anima_read_presets(kind):
    try:
        with open(_anima_preset_path(kind), encoding="utf-8") as f:
            data = json.load(f)
    except FileNotFoundError:
        return {}
    if not isinstance(data, dict):
        raise ValueError("プリセットファイルの形式が不正です")
    return data

@PromptServer.instance.routes.get("/anima/director/presets/{kind}")
async def anima_get_presets(request):
    try:
        return web.json_response(_anima_read_presets(request.match_info["kind"]), headers={"Cache-Control": "no-store"})
    except Exception as exc:
        return web.json_response({"error": str(exc)}, status=400)

@PromptServer.instance.routes.post("/anima/director/presets/{kind}")
async def anima_change_presets(request):
    try:
        kind = request.match_info["kind"]
        body = await request.json()
        name = body["name"].strip()
        group = body["provider"].strip() if kind == "models" else "styles"
        if not name or not group:
            raise ValueError("名前を入力してください")
        data = _anima_read_presets(kind)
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
        path = _anima_preset_path(kind)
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


@PromptServer.instance.routes.get("/anima/director/character_tags")
async def anima_director_character_tags(request):
    try:
        preset = str(request.query.get("preset", "None"))
        if len(preset) > 200:
            return web.json_response({"error": "プリセット名が長すぎます"}, status=400)
        director = AnimaPromptDirector()
        records = director.parse_character_file(preset)
        tags = [
            {
                "key": director.character_tag_key(index, item["text"]),
                "text": item["text"],
                "category": item["category"]
            }
            for index, item in enumerate(records)
        ]
        return web.json_response({"preset": preset, "tags": tags}, headers={"Cache-Control": "no-store"})
    except (ValueError, OSError, TypeError, json.JSONDecodeError) as exc:
        return web.json_response({"error": str(exc)}, status=400)

@PromptServer.instance.routes.post("/anima/director/generate_prompt")
async def anima_generate_prompt(request):
    import asyncio
    try:
        payload = await request.json()
        if not isinstance(payload, dict):
            return web.json_response({"error": "Invalid request"}, status=400)
        request_id = re.sub(r"[^a-zA-Z0-9_-]", "", str(payload.get("request_id", "")))[:48] or "no-id"
        definitions = AnimaPromptDirector.INPUT_TYPES()["required"]
        values = {}
        for name, spec in definitions.items():
            if name in ("model", "clip"):
                continue
            kind = spec[0]
            options = spec[1] if len(spec) > 1 and isinstance(spec[1], dict) else {}
            default = options.get("default", kind[0] if isinstance(kind, list) else "")
            value = payload.get(name, default)
            if isinstance(kind, list):
                value = value if value in kind else default
            elif kind == "BOOLEAN":
                value = value is True
            elif kind == "STRING":
                value = str(value)[:200000 if name == "character_tag_selection" else 30000]
            values[name] = value
        if payload.get("shot_choice") == "指定なし":
            values["shot_choice"] = "指定なし"
        if payload.get("angle_choice") == "指定なし":
            values["angle_choice"] = "指定なし"
        values["enable_director"] = True
        values["enable_negative"] = True
        values["lock_final_prompt"] = False
        values["final_positive_prompt"] = ""
        values["manual_prompt_override"] = False
        live_preview = payload.get("live_preview") is True
        if values["llm_provider"] == "None (Raw Tag)":
            values["convert_all_to_natural"] = False
        class Preview(AnimaPromptDirector):
            def encode_text(self, clip, text):
                return text
        def generate():
            director = Preview()
            result = director.direct_and_encode(model=None, clip=None, preview_generation=True, live_preview=live_preview, **values)
            return (result["ui"]["final_text"][0], result["ui"]["negative_used"][0],
                    director._scene_translation_source, director._scene_translation_text,
                    director._scene_needs_translation,
                    director._duo_translation_source, director._duo_translation_json)
        positive, negative, source, translated, stale, duo_src, duo_json = await asyncio.to_thread(generate)
        return web.json_response({"positive": positive, "negative": negative, "request_id": request_id,
                                  "scene_translation_source": source, "scene_translation_text": translated,
                                  "scene_needs_translation": stale,
                                  "duo_translation_source": duo_src, "duo_translation_json": duo_json})
    except Exception as exc:
        print(f"[AnimaPromptDirector] Preview failed: {exc}")
        return web.json_response({"error": str(exc)}, status=500)