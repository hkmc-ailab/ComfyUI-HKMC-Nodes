import random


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


NODE_CLASS_MAPPINGS = {
    "H3SeedHub": H3SeedHub,
}

NODE_DISPLAY_NAME_MAPPINGS = {
    "H3SeedHub": "H3 Seed Hub (Seed一括分配)",
}
