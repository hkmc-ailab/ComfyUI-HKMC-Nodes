import os
import re
import io
import hashlib
import json
import time
import uuid
import random
import shutil
import threading
import numpy as np
from PIL import Image, PngImagePlugin
import torch
import folder_paths
from server import PromptServer
from aiohttp import web

_CACHE_LOCK = threading.Lock()
_ITEM_CACHE = {}
_ORDERED_IDS = []
_ACTIVE_UPSCALE_CTX = {}

_TEMP_SUBFOLDER = "hkmc_img_mgr_cache"


def _get_temp_cache_dir():
    d = os.path.join(folder_paths.get_temp_directory(), _TEMP_SUBFOLDER)
    os.makedirs(d, exist_ok=True)
    return d


def _cleanup_temp_dir_on_start():
    try:
        d = os.path.join(folder_paths.get_temp_directory(), _TEMP_SUBFOLDER)
        if os.path.isdir(d):
            shutil.rmtree(d, ignore_errors=True)
        os.makedirs(d, exist_ok=True)
    except Exception:
        pass


_cleanup_temp_dir_on_start()


def _clone_latent(latent_dict):
    if not isinstance(latent_dict, dict) or "samples" not in latent_dict:
        return None
    cloned = {}
    for k, v in latent_dict.items():
        if isinstance(v, torch.Tensor):
            cloned[k] = v.detach().cpu().clone()
        else:
            cloned[k] = v
    return cloned


def _load_cached_image_tensor(entry):
    if not entry:
        return None
    filename = entry.get("filename", "")
    subfolder = entry.get("subfolder", "")
    folder_type = entry.get("folder_type", "temp")
    base_dir = folder_paths.get_output_directory() if folder_type == "output" else folder_paths.get_temp_directory()
    target_path = os.path.join(base_dir, subfolder, filename) if subfolder else os.path.join(base_dir, filename)
    if not os.path.isfile(target_path):
        return None
    pil_img = Image.open(target_path).convert("RGB")
    arr = np.array(pil_img).astype(np.float32) / 255.0
    return torch.from_numpy(arr)[None, ...]


def _evict_if_needed(max_items):
    max_items = max(1, min(100, int(max_items)))
    with _CACHE_LOCK:
        while len(_ORDERED_IDS) > max_items:
            old_id = _ORDERED_IDS.pop()
            entry = _ITEM_CACHE.pop(old_id, None)
            if entry and entry.get("folder_type") == "temp":
                try:
                    fp = os.path.join(_get_temp_cache_dir(), entry.get("filename", ""))
                    if os.path.isfile(fp):
                        os.remove(fp)
                except Exception:
                    pass


def _serialize_item_meta(entry):
    return {
        "id": entry["id"],
        "img_hash": entry.get("img_hash", ""),
        "seed": entry["seed"],
        "width": entry["width"],
        "height": entry["height"],
        "is_upscaled": bool(entry.get("is_upscaled", False)),
        "stage_key": entry.get("stage_key", "base"),
        "stage_label": entry.get("stage_label", "Base"),
        "saved": bool(entry.get("saved", False)),
        "filename": entry["filename"],
        "subfolder": entry.get("subfolder", ""),
        "folder_type": entry.get("folder_type", "temp"),
        "format": entry.get("format", "png"),
        "has_latent": entry.get("latent") is not None,
        "created_at": entry.get("created_at", 0),
    }


def _broadcast_cache_update(latest_seed=None):
    with _CACHE_LOCK:
        all_items = [_serialize_item_meta(_ITEM_CACHE[i]) for i in _ORDERED_IDS if i in _ITEM_CACHE]
    payload = {"items": all_items}
    if latest_seed is not None:
        payload["latest_seed"] = int(latest_seed)
    try:
        PromptServer.instance.send_sync("hkmc_im_updated", payload)
    except Exception:
        pass


def _save_tensor_image(image_tensor, auto_save, file_format, filename_prefix, metadata_dict=None):
    """Save single image [H, W, C] float32 tensor to output (if auto_save) or temp (if preview)."""
    arr = np.clip(image_tensor.detach().cpu().numpy() * 255.0, 0, 255).astype(np.uint8)
    pil_img = Image.fromarray(arr)
    height, width = arr.shape[0], arr.shape[1]

    fmt = str(file_format or "png").lower().strip(".")
    if fmt not in ("png", "webp", "jpg", "jpeg"):
        fmt = "png"
    ext = "jpg" if fmt in ("jpg", "jpeg") else fmt

    prefix = str(filename_prefix or "ComfyUI").strip() or "ComfyUI"

    if auto_save:
        output_dir = folder_paths.get_output_directory()
        full_output_folder, filename, counter, subfolder, _ = folder_paths.get_save_image_path(
            prefix, output_dir, width, height
        )
        out_name = f"{filename}_{counter:05d}_.{ext}"
        file_path = os.path.join(full_output_folder, out_name)
        folder_type = "output"
    else:
        full_output_folder = _get_temp_cache_dir()
        subfolder = _TEMP_SUBFOLDER
        out_name = f"preview_{int(time.time() * 1000)}_{uuid.uuid4().hex[:6]}.{ext}"
        file_path = os.path.join(full_output_folder, out_name)
        folder_type = "temp"

    if ext == "png":
        if metadata_dict:
            pnginfo = PngImagePlugin.PngInfo()
            for k, v in metadata_dict.items():
                try:
                    pnginfo.add_text(str(k), json.dumps(v, ensure_ascii=False) if not isinstance(v, str) else v)
                except Exception:
                    pass
            pil_img.save(file_path, format="PNG", pnginfo=pnginfo, compress_level=4)
        else:
            pil_img.save(file_path, format="PNG", compress_level=4)
    elif ext == "webp":
        pil_img.save(file_path, format="WEBP", quality=92, method=4)
    else:
        pil_img.convert("RGB").save(file_path, format="JPEG", quality=95, subsampling=0)

    return {
        "filename": out_name,
        "subfolder": subfolder,
        "folder_type": folder_type,
        "width": width,
        "height": height,
        "format": ext,
    }


def _extract_hkmc_info_from_pil(pil_img):
    """
    Extract (has_metadata, seed, stage_key, stage_label, is_upscaled) from PNG text chunks.
    Returns has_metadata=False if the image has no embedded generation metadata.
    """
    info = getattr(pil_img, "info", {}) or {}
    has_metadata = False
    seed = None
    stage_key = "base"
    stage_label = "Base"
    is_upscaled = False

    raw_hkmc = info.get("hkmc_meta")
    if raw_hkmc:
        try:
            parsed = json.loads(raw_hkmc) if isinstance(raw_hkmc, str) else raw_hkmc
            if isinstance(parsed, dict):
                has_metadata = True
                if "seed" in parsed and parsed["seed"] is not None:
                    seed = int(parsed["seed"])
                if parsed.get("stage_key") in ("base", "hires1", "hires2", "detailer", "transp"):
                    stage_key = parsed["stage_key"]
                if parsed.get("stage_label"):
                    stage_label = str(parsed["stage_label"])
                is_upscaled = bool(parsed.get("is_upscaled", stage_key != "base"))
        except Exception:
            pass

    if "prompt" in info:
        try:
            p_obj = json.loads(info["prompt"]) if isinstance(info["prompt"], str) else info["prompt"]
            if isinstance(p_obj, dict) and p_obj:
                has_metadata = True
                if seed is None:
                    for pnode in p_obj.values():
                        if not isinstance(pnode, dict):
                            continue
                        ctype = pnode.get("class_type", "")
                        inputs = pnode.get("inputs", {})
                        if ctype == "HKMCImageManager" and isinstance(inputs.get("seed"), (int, float)):
                            seed = int(inputs["seed"])
                            break
                        if ctype in ("OmniLatentRelay", "SharkSampler_Beta", "KSampler", "KSamplerAdvanced") and isinstance(inputs.get("seed"), (int, float)):
                            seed = int(inputs["seed"])
                        elif ctype == "RandomNoise" and isinstance(inputs.get("noise_seed"), (int, float)):
                            seed = int(inputs["noise_seed"])
        except Exception:
            pass

    if "workflow" in info and info["workflow"]:
        has_metadata = True

    if not has_metadata:
        return False, -1, "base", "Base", False

    if seed is None or seed < 0:
        seed = random.randint(1, 1125899906842624)

    return True, seed, stage_key, stage_label, is_upscaled


def _record_stage_batch(
    img_batch,
    stage_key,
    stage_label,
    is_upscaled,
    resolved_seed,
    auto_save,
    file_format,
    save_metadata,
    filename_prefix,
    max_items,
    latent_to_store=None,
    prompt=None,
    extra_pnginfo=None,
    allow_duplicate=False,
):
    base_meta_dict = None
    if bool(save_metadata):
        base_meta_dict = {}
        if prompt is not None:
            base_meta_dict["prompt"] = prompt
        if isinstance(extra_pnginfo, dict):
            for k, v in extra_pnginfo.items():
                base_meta_dict[k] = v

    meta_dict = None
    if base_meta_dict is not None:
        meta_dict = {
            **base_meta_dict,
            "hkmc_meta": {
                "seed": resolved_seed,
                "stage_key": stage_key,
                "stage_label": stage_label,
                "is_upscaled": bool(is_upscaled),
            },
        }

    batch_size = img_batch.shape[0]
    added_any = False
    for b in range(batch_size):
        single_img = img_batch[b]
        arr_u8 = np.clip(single_img.detach().cpu().numpy() * 255.0, 0, 255).astype(np.uint8)
        img_hash = hashlib.sha256(arr_u8.tobytes()).hexdigest()

        if not bool(allow_duplicate):
            is_dup = False
            with _CACHE_LOCK:
                for eid in _ORDERED_IDS:
                    existing = _ITEM_CACHE.get(eid)
                    if existing and existing.get("img_hash") == img_hash and existing.get("stage_key") == stage_key:
                        is_dup = True
                        break
            if is_dup:
                continue

        added_any = True
        saved_info = _save_tensor_image(
            single_img,
            auto_save=bool(auto_save),
            file_format=file_format,
            filename_prefix=filename_prefix,
            metadata_dict=meta_dict,
        )

        item_latent = None
        if latent_to_store is not None and "samples" in latent_to_store:
            samples = latent_to_store["samples"]
            if samples.shape[0] > b:
                item_latent = {**latent_to_store, "samples": samples[b : b + 1].clone()}
            else:
                item_latent = _clone_latent(latent_to_store)

        item_id = f"img_{int(time.time() * 1000)}_{uuid.uuid4().hex[:8]}"
        entry = {
            "id": item_id,
            "img_hash": img_hash,
            "seed": resolved_seed,
            "width": saved_info["width"],
            "height": saved_info["height"],
            "is_upscaled": bool(is_upscaled),
            "stage_key": stage_key,
            "stage_label": stage_label,
            "saved": bool(auto_save),
            "filename": saved_info["filename"],
            "subfolder": saved_info["subfolder"],
            "folder_type": saved_info["folder_type"],
            "format": saved_info["format"],
            "latent": item_latent,
            "created_at": time.time(),
        }
        with _CACHE_LOCK:
            _ITEM_CACHE[item_id] = entry
            _ORDERED_IDS.insert(0, item_id)

    if added_any:
        _evict_if_needed(max_items)
        _broadcast_cache_update(latest_seed=resolved_seed)


class OmniLatentRelay:
    """
    ベース生成の前に配置する軽量中継ノード。
    通常時は入力された空LatentとSeedをそのまま通し、
    HKMC-ImageManagerからアップスケール実行された時だけキャッシュ済みのベースLatentと固定Seedを出力する。
    """

    @classmethod
    def INPUT_TYPES(cls):
        return {
            "required": {
                "latent": ("LATENT",),
                "seed": ("INT", {"default": -1, "min": -1, "max": 1125899906842624}),
            },
            "optional": {
                "upscale_item_id": ("STRING", {"default": ""}),
            },
        }

    RETURN_TYPES = ("LATENT", "INT")
    RETURN_NAMES = ("latent", "seed")
    FUNCTION = "relay"
    CATEGORY = "Omni"

    def relay(self, latent, seed, upscale_item_id=""):
        item_id = str(upscale_item_id or "").strip()
        if item_id:
            with _CACHE_LOCK:
                entry = _ITEM_CACHE.get(item_id)
            if entry and entry.get("latent") is not None:
                cached_seed = int(entry.get("seed", seed))
                cached_latent = _clone_latent(entry["latent"])
                if cached_latent is not None:
                    return (cached_latent, cached_seed)

        resolved_seed = int(seed)
        if resolved_seed < 0:
            resolved_seed = random.randint(1, 1125899906842624)
        return (latent, resolved_seed)


class OmniLatentSwitch:
    """
    ImpactSwitchの代替となるアプデ耐性の高い3択LATENTスイッチ。
    Hires.Fix 2 の 1:全体 / 2:キャラのみ / 3:背景のみ の切替に使用する。
    """

    @classmethod
    def INPUT_TYPES(cls):
        return {
            "required": {
                "select": ("INT", {"default": 1, "min": 1, "max": 3, "step": 1}),
                "latent_1": ("LATENT",),
            },
            "optional": {
                "latent_2": ("LATENT",),
                "latent_3": ("LATENT",),
            },
        }

    RETURN_TYPES = ("LATENT",)
    RETURN_NAMES = ("latent",)
    FUNCTION = "switch"
    CATEGORY = "Omni"

    def switch(self, select, latent_1, latent_2=None, latent_3=None):
        idx = int(select)
        if idx == 2 and latent_2 is not None:
            return (latent_2,)
        if idx == 3 and latent_3 is not None:
            return (latent_3,)
        return (latent_1,)


class HKMCStageReporter:
    """
    工程完了直後に呼び出して即座にImageManagerキャッシュへ登録・通知する軽量ノード。
    """

    @classmethod
    def INPUT_TYPES(cls):
        return {
            "required": {
                "image": ("IMAGE",),
                "stage_key": (["base", "hires1", "hires2", "detailer", "transp"], {"default": "hires1"}),
                "stage_label": ("STRING", {"default": "Hires.Fix 1"}),
                "is_upscaled": ("BOOLEAN", {"default": True}),
                "seed": ("INT", {"default": -1, "min": -1, "max": 1125899906842624}),
                "auto_save": ("BOOLEAN", {"default": False}),
                "file_format": (["png", "webp", "jpg"], {"default": "png"}),
                "save_metadata": ("BOOLEAN", {"default": True}),
                "filename_prefix": ("STRING", {"default": "ComfyUI"}),
                "max_items": ("INT", {"default": 30, "min": 1, "max": 100, "step": 1}),
            },
            "hidden": {
                "prompt": "PROMPT",
                "extra_pnginfo": "EXTRA_PNGINFO",
            },
        }

    RETURN_TYPES = ("IMAGE",)
    RETURN_NAMES = ("image",)
    OUTPUT_NODE = True
    FUNCTION = "report_stage"
    CATEGORY = "Omni"

    def report_stage(
        self,
        image,
        stage_key="hires1",
        stage_label="Hires.Fix 1",
        is_upscaled=True,
        seed=-1,
        auto_save=False,
        file_format="png",
        save_metadata=True,
        filename_prefix="ComfyUI",
        max_items=30,
        prompt=None,
        extra_pnginfo=None,
    ):
        if image is not None and isinstance(image, torch.Tensor) and image.numel() > 0:
            resolved_seed = int(seed) if int(seed) >= 0 else random.randint(1, 1125899906842624)
            _record_stage_batch(
                img_batch=image,
                stage_key=stage_key,
                stage_label=stage_label,
                is_upscaled=bool(is_upscaled),
                resolved_seed=resolved_seed,
                auto_save=auto_save,
                file_format=file_format,
                save_metadata=save_metadata,
                filename_prefix=filename_prefix,
                max_items=max_items,
                prompt=prompt,
                extra_pnginfo=extra_pnginfo,
            )
        with _CACHE_LOCK:
            all_items = [_serialize_item_meta(_ITEM_CACHE[i]) for i in _ORDERED_IDS if i in _ITEM_CACHE]
        return {
            "ui": {"manager_items": all_items},
            "result": (image,),
        }


class HKMCImageManager:
    """
    画像プレビュー・自動保存・Seed管理・Latentキャッシュ・アップスケール制御を統合する管理ノード。
    """

    @classmethod
    def INPUT_TYPES(cls):
        return {
            "required": {
                "auto_save": ("BOOLEAN", {"default": False, "label_on": "ON (自動保存)", "label_off": "OFF (プレビューのみ)"}),
                "file_format": (["png", "webp", "jpg"], {"default": "png"}),
                "save_metadata": ("BOOLEAN", {"default": True, "label_on": "ON (メタ情報保存)", "label_off": "OFF (メタ情報なし)"}),
                "filename_prefix": ("STRING", {"default": "ComfyUI"}),
                "max_items": ("INT", {"default": 30, "min": 1, "max": 100, "step": 1}),
                "seed": ("INT", {"default": -1, "min": -1, "max": 1125899906842624}),
                "last_seed": ("INT", {"default": -1, "min": -1, "max": 1125899906842624}),
                "selected_item_id": ("STRING", {"default": ""}),
                "upscale_mode": ("BOOLEAN", {"default": False}),
                "upscale_options_json": ("STRING", {"default": '{"hires1":true,"hires2":false,"hires2_target":1,"face":true,"eyes":false,"hand":false}'}),
            },
            "optional": {
                "base_image": ("IMAGE",),
                "base_latent": ("LATENT",),
                "hires1_image": ("IMAGE",),
                "hires2_image": ("IMAGE",),
                "face_image": ("IMAGE",),
                "eyes_image": ("IMAGE",),
                "hand_image": ("IMAGE",),
                "transp_image": ("IMAGE",),
            },
            "hidden": {
                "prompt": "PROMPT",
                "extra_pnginfo": "EXTRA_PNGINFO",
                "unique_id": "UNIQUE_ID",
            },
        }

    RETURN_TYPES = ("IMAGE", "INT")
    RETURN_NAMES = ("image", "seed")
    OUTPUT_NODE = True
    FUNCTION = "process_images"
    CATEGORY = "Omni"

    def process_images(
        self,
        auto_save=False,
        file_format="png",
        save_metadata=True,
        filename_prefix="ComfyUI",
        max_items=30,
        seed=-1,
        last_seed=-1,
        selected_item_id="",
        upscale_mode=False,
        upscale_options_json="{}",
        base_image=None,
        base_latent=None,
        hires1_image=None,
        hires2_image=None,
        face_image=None,
        eyes_image=None,
        hand_image=None,
        transp_image=None,
        prompt=None,
        extra_pnginfo=None,
        unique_id=None,
    ):
        opts = {}
        try:
            parsed = json.loads(str(upscale_options_json or "{}"))
            if isinstance(parsed, dict):
                opts = parsed
        except Exception:
            opts = {}

        is_upscaled = bool(upscale_mode)

        stages_to_record = []
        if not is_upscaled:
            if base_image is not None and isinstance(base_image, torch.Tensor) and base_image.numel() > 0:
                stages_to_record.append(("base", "Base", base_image))
            else:
                for fallback in (hires1_image, hires2_image, face_image, eyes_image, hand_image, transp_image):
                    if fallback is not None and isinstance(fallback, torch.Tensor) and fallback.numel() > 0:
                        stages_to_record.append(("base", "Base", fallback))
                        break
        else:
            ordered_checks = [
                ("hires1", "hires1", "Hires.Fix 1", hires1_image),
                ("hires2", "hires2", "Hires.Fix 2", hires2_image),
                ("face", "detailer", "FaceDetailer", face_image),
                ("eyes", "detailer", "EyesDetailer", eyes_image),
                ("hand", "detailer", "HandDetailer", hand_image),
                ("transp", "transp", "透過処理", transp_image),
            ]
            for opt_key, s_key, s_label, img_tensor in ordered_checks:
                if opts.get(opt_key) and img_tensor is not None and isinstance(img_tensor, torch.Tensor) and img_tensor.numel() > 0:
                    stages_to_record.append((s_key, s_label, img_tensor))

            if not stages_to_record and base_image is not None and isinstance(base_image, torch.Tensor) and base_image.numel() > 0:
                stages_to_record.append(("base", "Base", base_image))

        if not stages_to_record:
            stages_to_record.append(("base", "Base", torch.zeros((1, 64, 64, 3), dtype=torch.float32)))

        source_entry = None
        sel_id = str(selected_item_id or "").strip()
        if sel_id:
            with _CACHE_LOCK:
                source_entry = _ITEM_CACHE.get(sel_id)

        if is_upscaled and source_entry is not None:
            resolved_seed = int(source_entry.get("seed", seed if seed >= 0 else 0))
            latent_to_store = _clone_latent(base_latent) if base_latent is not None else _clone_latent(source_entry.get("latent"))
        else:
            resolved_seed = int(seed)
            if resolved_seed < 0:
                resolved_seed = random.randint(1, 1125899906842624)
            latent_to_store = _clone_latent(base_latent)

        final_images = stages_to_record[-1][2]

        for s_key, s_label, img_batch in stages_to_record:
            stage_is_up = is_upscaled or (s_key != "base")
            _record_stage_batch(
                img_batch=img_batch,
                stage_key=s_key,
                stage_label=s_label,
                is_upscaled=stage_is_up,
                resolved_seed=resolved_seed,
                auto_save=auto_save,
                file_format=file_format,
                save_metadata=save_metadata,
                filename_prefix=filename_prefix,
                max_items=max_items,
                latent_to_store=latent_to_store,
                prompt=prompt,
                extra_pnginfo=extra_pnginfo,
                allow_duplicate=bool(opts.get("allow_duplicate", False)),
            )

        with _CACHE_LOCK:
            all_items = [_serialize_item_meta(_ITEM_CACHE[i]) for i in _ORDERED_IDS if i in _ITEM_CACHE]

        return {
            "ui": {
                "manager_items": all_items,
                "latest_seed": [resolved_seed],
                "was_upscale": [is_upscaled],
            },
            "result": (final_images, resolved_seed),
        }


@PromptServer.instance.routes.get("/hkmc/image_manager/items")
async def hkmc_im_get_items(request):
    with _CACHE_LOCK:
        items = [_serialize_item_meta(_ITEM_CACHE[i]) for i in _ORDERED_IDS if i in _ITEM_CACHE]
    return web.json_response({"success": True, "items": items}, headers={"Cache-Control": "no-store"})


@PromptServer.instance.routes.post("/hkmc/image_manager/import")
async def hkmc_im_import_image(request):
    try:
        reader = await request.multipart()
        added_ids = []
        while True:
            part = await reader.next()
            if part is None:
                break
            if part.name != "files":
                continue
            orig_name = part.filename or "imported.png"
            raw_bytes = await part.read()
            if not raw_bytes:
                continue

            pil_img = Image.open(io.BytesIO(raw_bytes))
            has_meta, seed, stage_key, stage_label, is_upscaled = _extract_hkmc_info_from_pil(pil_img)
            if not has_meta:
                continue

            rgb_img = pil_img.convert("RGB")
            width, height = rgb_img.size

            ext = os.path.splitext(orig_name)[1].lower().lstrip(".")
            if ext not in ("png", "webp", "jpg", "jpeg"):
                ext = "png"
            if ext == "jpeg":
                ext = "jpg"

            temp_dir = _get_temp_cache_dir()
            out_name = f"import_{int(time.time() * 1000)}_{uuid.uuid4().hex[:6]}.{ext}"
            out_path = os.path.join(temp_dir, out_name)

            if ext == "png":
                rgb_img.save(out_path, format="PNG", compress_level=4)
            elif ext == "webp":
                rgb_img.save(out_path, format="WEBP", quality=92, method=4)
            else:
                rgb_img.save(out_path, format="JPEG", quality=95, subsampling=0)

            item_id = f"img_{int(time.time() * 1000)}_{uuid.uuid4().hex[:8]}"
            entry = {
                "id": item_id,
                "seed": seed,
                "width": width,
                "height": height,
                "is_upscaled": is_upscaled,
                "stage_key": stage_key,
                "stage_label": stage_label,
                "saved": False,
                "filename": out_name,
                "subfolder": _TEMP_SUBFOLDER,
                "folder_type": "temp",
                "format": ext,
                "latent": None,
                "created_at": time.time(),
            }
            with _CACHE_LOCK:
                _ITEM_CACHE[item_id] = entry
                _ORDERED_IDS.insert(0, item_id)
                added_ids.append(item_id)

        with _CACHE_LOCK:
            items = [_serialize_item_meta(_ITEM_CACHE[i]) for i in _ORDERED_IDS if i in _ITEM_CACHE]
        return web.json_response({"success": True, "items": items, "selected_id": added_ids[0] if added_ids else ""})
    except Exception as exc:
        return web.json_response({"success": False, "error": str(exc)}, status=400)


@PromptServer.instance.routes.post("/hkmc/image_manager/clear")
async def hkmc_im_clear_items(request):
    with _CACHE_LOCK:
        for entry in _ITEM_CACHE.values():
            if entry.get("folder_type") == "temp":
                try:
                    fp = os.path.join(_get_temp_cache_dir(), entry.get("filename", ""))
                    if os.path.isfile(fp):
                        os.remove(fp)
                except Exception:
                    pass
        _ITEM_CACHE.clear()
        _ORDERED_IDS.clear()
    return web.json_response({"success": True, "items": []})


@PromptServer.instance.routes.post("/hkmc/image_manager/delete")
async def hkmc_im_delete_item(request):
    try:
        body = await request.json()
        item_id = str(body.get("id", "")).strip()
        with _CACHE_LOCK:
            entry = _ITEM_CACHE.pop(item_id, None)
            if item_id in _ORDERED_IDS:
                _ORDERED_IDS.remove(item_id)
            if entry and entry.get("folder_type") == "temp":
                try:
                    fp = os.path.join(_get_temp_cache_dir(), entry.get("filename", ""))
                    if os.path.isfile(fp):
                        os.remove(fp)
                except Exception:
                    pass
            items = [_serialize_item_meta(_ITEM_CACHE[i]) for i in _ORDERED_IDS if i in _ITEM_CACHE]
        return web.json_response({"success": True, "items": items})
    except Exception as exc:
        return web.json_response({"success": False, "error": str(exc)}, status=400)


@PromptServer.instance.routes.get("/hkmc/image_manager/download")
async def hkmc_im_download_item(request):
    item_id = str(request.query.get("id", "")).strip()
    with _CACHE_LOCK:
        entry = _ITEM_CACHE.get(item_id)
    if not entry:
        return web.json_response({"error": "キャッシュが見つかりません"}, status=404)

    filename = entry["filename"]
    subfolder = entry.get("subfolder", "")
    folder_type = entry.get("folder_type", "temp")

    if folder_type == "output":
        base_dir = folder_paths.get_output_directory()
    else:
        base_dir = folder_paths.get_temp_directory()

    target_path = os.path.join(base_dir, subfolder, filename) if subfolder else os.path.join(base_dir, filename)
    if not os.path.isfile(target_path):
        return web.json_response({"error": "画像ファイルが見つかりません"}, status=404)

    return web.FileResponse(
        target_path,
        headers={
            "Content-Disposition": f'attachment; filename="{filename}"',
            "Cache-Control": "no-store",
        },
    )


NODE_CLASS_MAPPINGS = {
    "HKMCImageManager": HKMCImageManager,
    "OmniLatentRelay": OmniLatentRelay,
    "OmniLatentSwitch": OmniLatentSwitch,
    "HKMCStageReporter": HKMCStageReporter,
}

NODE_DISPLAY_NAME_MAPPINGS = {
    "HKMCImageManager": "HKMC-ImageManager",
    "OmniLatentRelay": "Omni Latent Relay",
    "OmniLatentSwitch": "Omni Latent Switch",
    "HKMCStageReporter": "HKMC Stage Reporter",
}