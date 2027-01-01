from .h3_latent_manager import H3LatentSaver

class HKMCH3LatentSourceSwitch:
    @classmethod
    def INPUT_TYPES(cls):
        return {"required": {"fresh": ("LATENT", {"lazy": True}), "stored": ("LATENT", {"lazy": True}), "use_stored": ("BOOLEAN", {"default": False})}}
    RETURN_TYPES = ("LATENT",)
    RETURN_NAMES = ("latent",)
    FUNCTION = "select"
    CATEGORY = "MiniMax_H3/Utilities"
    def check_lazy_status(self, fresh, stored, use_stored):
        return ["stored"] if use_stored and stored is None else ["fresh"] if not use_stored and fresh is None else []
    def select(self, fresh, stored, use_stored):
        value = stored if use_stored else fresh
        if value is None:
            raise ValueError("Selected H3 latent source is missing")
        return (value,)

class HKMCH3LatentAssetSave(H3LatentSaver):
    # Save only when a downstream consumer requests the latent.
    OUTPUT_NODE = False
