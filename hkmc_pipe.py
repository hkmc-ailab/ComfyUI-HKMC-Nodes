class ToHKMCPipe:
    """
    Pack image-generation inputs into an HKMC_PIPE.
    """

    @classmethod
    def INPUT_TYPES(cls):
        return {
            "required": {
                "model": ("MODEL",),
                "clip": ("CLIP",),
                "vae": ("VAE",),
                "positive": ("CONDITIONING",),
                "negative": ("CONDITIONING",),
                "width": ("INT", {
                    "default": 1024,
                    "min": 64,
                    "max": 4096,
                    "step": 8,
                }),
                "height": ("INT", {
                    "default": 1024,
                    "min": 64,
                    "max": 4096,
                    "step": 8,
                }),
            }
        }

    RETURN_TYPES = ("HKMC_PIPE",)
    RETURN_NAMES = ("pipe",)
    FUNCTION = "pack_pipe"
    CATEGORY = "HKMC/Pipe"

    def pack_pipe(self, model, clip, vae, positive, negative, width, height):
        pipe = (model, clip, vae, positive, negative, width, height)
        return (pipe,)


class FromHKMCPipe:
    """
    Unpack an HKMC_PIPE into its individual image-generation inputs.
    """

    @classmethod
    def INPUT_TYPES(cls):
        return {
            "required": {
                "pipe": ("HKMC_PIPE",),
            }
        }

    RETURN_TYPES = (
        "HKMC_PIPE",
        "MODEL",
        "CLIP",
        "VAE",
        "CONDITIONING",
        "CONDITIONING",
        "INT",
        "INT",
    )
    RETURN_NAMES = (
        "pipe",
        "model",
        "clip",
        "vae",
        "positive",
        "negative",
        "width",
        "height",
    )
    FUNCTION = "unpack_pipe"
    CATEGORY = "HKMC/Pipe"

    def unpack_pipe(self, pipe):
        model, clip, vae, positive, negative, width, height = pipe
        return (
            pipe,
            model,
            clip,
            vae,
            positive,
            negative,
            width,
            height,
        )


NODE_CLASS_MAPPINGS = {
    "ToHKMCPipe": ToHKMCPipe,
    "FromHKMCPipe": FromHKMCPipe,
}

NODE_DISPLAY_NAME_MAPPINGS = {
    "ToHKMCPipe": "To HKMC Pipe",
    "FromHKMCPipe": "From HKMC Pipe",
}
