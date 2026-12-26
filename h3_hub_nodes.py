import os
import random
import folder_paths
import torch


def _safe_int(value, default=-1):
    if value is None or value == "":
        return default
    try:
        return int(value)
    except (TypeError, ValueError):
        return default


class H3SeedHub:
    @classmethod
    def INPUT_TYPES(cls):
        return {"required": {"clip_control": ("H3_CLIP_CONTROL",)}}

    RETURN_TYPES = tuple(["INT"] * 64)
    RETURN_NAMES = tuple([f"seed_{i}" for i in range(1, 65)])
    FUNCTION = "dispatch"
    CATEGORY = "MiniMax_H3/Utilities"

    def dispatch(self, clip_control):
        settings = clip_control.get("cache_settings", {}) if isinstance(clip_control, dict) else {}
        out = []
        for i in range(1, 65):
            c_info = settings.get(str(i)) or settings.get(i) or {}
            seed_val = _safe_int(c_info.get("seed"), -1)
            if seed_val == -1:
                seed_val = random.randint(1, 1125899906842624)
            out.append(int(seed_val))
        return tuple(out)


class H3LatentCacher:
    @classmethod
    def INPUT_TYPES(cls):
        return {
            "required": {
                "seed": ("INT", {"forceInput": True}),
                "clip_index": ("INT", {"default": 1, "min": 1, "max": 64}),
                "save_latent": ("BOOLEAN", {"default": True}),
            },
            "optional": {
                "latent": ("LATENT", {"lazy": True}),
            },
        }

    RETURN_TYPES = ("LATENT",)
    FUNCTION = "process"
    CATEGORY = "MiniMax_H3/Utilities"

    @classmethod
    def IS_CHANGED(cls, seed, clip_index, save_latent=True, latent=None):
        seed_val = _safe_int(seed, -1)
        clip_val = _safe_int(clip_index, 1)
        cache_dir = os.path.join(folder_paths.get_output_directory(), "h3_latents")
        file_path = os.path.join(cache_dir, f"clip{clip_val}_seed{seed_val}.pt")
        if bool(save_latent) and seed_val >= 0 and os.path.exists(file_path):
            return f"hit:{clip_val}:{seed_val}"
        return f"miss:{clip_val}:{seed_val}"

    def check_lazy_status(self, seed, clip_index, save_latent=True, latent=None):
        seed_val = _safe_int(seed, -1)
        clip_val = _safe_int(clip_index, 1)
        cache_dir = os.path.join(folder_paths.get_output_directory(), "h3_latents")
        file_path = os.path.join(cache_dir, f"clip{clip_val}_seed{seed_val}.pt")
        if bool(save_latent) and seed_val >= 0 and os.path.exists(file_path):
            return []
        return ["latent"]

    def process(self, seed, clip_index, save_latent=True, latent=None):
        seed_val = _safe_int(seed, -1)
        clip_val = _safe_int(clip_index, 1)
        cache_dir = os.path.join(folder_paths.get_output_directory(), "h3_latents")
        os.makedirs(cache_dir, exist_ok=True)
        file_path = os.path.join(cache_dir, f"clip{clip_val}_seed{seed_val}.pt")

        if bool(save_latent) and seed_val >= 0 and os.path.exists(file_path):
            print(f"[H3 Latent Cacher] 🟢 Cache HIT for Clip {clip_val} (Seed: {seed_val})")
            loaded_latent = torch.load(file_path, weights_only=False)
            return (loaded_latent,)

        if latent is not None:
            if bool(save_latent) and seed_val >= 0:
                torch.save(latent, file_path)
                print(f"[H3 Latent Cacher] 💾 Saved cache for Clip {clip_val} (Seed: {seed_val})")
            return (latent,)

        return ({"samples": torch.zeros((1, 4, 8, 8))},)
        
    from aiohttp import web
    from server import PromptServer


    @PromptServer.instance.routes.get("/h3/latent_cache/check")
    async def h3_latent_cache_check(request):
        clip_index = _safe_int(request.query.get("clip_index"), 1)
        seed_val = _safe_int(request.query.get("seed"), -1)
        cache_dir = os.path.join(folder_paths.get_output_directory(), "h3_latents")
        file_path = os.path.join(cache_dir, f"clip{clip_index}_seed{seed_val}.pt")
        exists = seed_val >= 0 and os.path.exists(file_path)
        return web.json_response({"exists": exists, "path": file_path})

class H3LatentLoader:
    @classmethod
    def INPUT_TYPES(cls):
        return {"required": {"seed": ("INT", {"forceInput": True}), "clip_index": ("INT", {"default": 1})}}
    RETURN_TYPES = ("LATENT",)
    FUNCTION = "process"
    CATEGORY = "MiniMax_H3/Utilities"
    def process(self, seed, clip_index):
        return ({"samples": torch.zeros((1, 4, 8, 8))}, )

NODE_CLASS_MAPPINGS = {
    "H3SeedHub": H3SeedHub,
    "H3LatentCacher": H3LatentCacher,
    "H3LatentLoader": H3LatentLoader,
}
NODE_DISPLAY_NAME_MAPPINGS = {
    "H3SeedHub": "H3 Seed Hub (Seed一括分配)",
    "H3LatentCacher": "H3 Latent Cacher (自動キャッシュ＆スキップ)",
    "H3LatentLoader": "H3 Latent Loader (不要)",
}