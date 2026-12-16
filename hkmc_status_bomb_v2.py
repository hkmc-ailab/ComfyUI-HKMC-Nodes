class AnyType(str):
    def __eq__(self, other):
        return True

    def __ne__(self, other):
        return False

    def __hash__(self):
        return hash("*")


ANY = AnyType("*")


class HKMCMasterBombSwitchV2:
    @classmethod
    def INPUT_TYPES(cls):
        return {
            "required": {
                "enabled": ("BOOLEAN", {"default": True, "description": "マスターON/OFF"}),
                "value": ("INT", {"default": 1, "min": 0, "max": 64, "step": 1, "description": "クリップ数 / ビット値"}),
            },
            "hidden": {
                "unique_id": "UNIQUE_ID",
            },
        }

    RETURN_TYPES = tuple(["HKMC_BOMB_SIG_V2"] * 64)
    RETURN_NAMES = tuple([f"signal_out_{i+1}" if i > 0 else "signal_out" for i in range(64)])
    FUNCTION = "execute"
    CATEGORY = "HKMC/bomb"
    OUTPUT_NODE = False

    @classmethod
    def VALIDATE_INPUTS(cls, **kwargs):
        return True

    def execute(self, enabled, value, unique_id=None, **kwargs):
        signal = int(value) if enabled else 0
        return tuple([signal] * 64)


class HKMCChildBombGateV2:
    @classmethod
    def INPUT_TYPES(cls):
        return {
            "required": {
                "signal": ("HKMC_BOMB_SIG_V2", {"description": "マスターからの制御シグナル"}),
                "clip_index": ("INT", {"default": 1, "min": 1, "max": 64, "step": 1, "description": "クリップ番号(1〜64) または ビット値(1,2,4,8,16)"}),
                "action": (["mute", "bypass"], {"default": "mute", "description": "作動時の状態"}),
                "invert": ("BOOLEAN", {"default": False, "description": "Trueにすると作動時に解除(通常実行)し、非作動時にバイパス/ミュート"}),
            },
            "optional": {
                "match_mode": (["range", "bitmask"], {"default": "range", "description": "range: 1〜signalまで作動 / bitmask: ビット一致で作動"}),
            },
            "hidden": {
                "unique_id": "UNIQUE_ID",
            },
        }

    RETURN_TYPES = ()
    FUNCTION = "execute"
    CATEGORY = "HKMC/bomb"
    OUTPUT_NODE = False

    @classmethod
    def VALIDATE_INPUTS(cls, **kwargs):
        return True

    def validate_inputs(self, *args, **kwargs):
        return True

    def execute(self, signal, clip_index, action, invert=False, match_mode="range", unique_id=None, **kwargs):
        return ()


NODE_CLASS_MAPPINGS = {
    "HKMCMasterBombSwitchV2": HKMCMasterBombSwitchV2,
    "HKMCChildBombGateV2": HKMCChildBombGateV2,
}

NODE_DISPLAY_NAME_MAPPINGS = {
    "HKMCMasterBombSwitchV2": "HKMC Master Switch v2",
    "HKMCChildBombGateV2": "HKMC Child Bomb v2",
}
