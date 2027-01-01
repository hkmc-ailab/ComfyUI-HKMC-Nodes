import os
import re
import uuid
from pathlib import Path

import folder_paths
import torch
from comfy.nested_tensor import NestedTensor

_EMPTY = '(no saved latents)'
_ID = re.compile(r'[0-9a-f]{32}')


def _directory():
    path = Path(folder_paths.get_output_directory()) / 'h3_latent_assets'
    path.mkdir(parents=True, exist_ok=True)
    return path


def _path(latent_id):
    if not isinstance(latent_id, str) or not _ID.fullmatch(latent_id):
        raise ValueError('[H3 Latent Loader] Invalid latent ID. Select a saved latent.')
    path = _directory() / (latent_id + '.pt')
    if path.is_symlink():
        raise ValueError('[H3 Latent Loader] Symbolic links are not supported.')
    return path


def _validate(latent):
    if not isinstance(latent, dict) or 'samples' not in latent:
        raise ValueError('[H3 Latent Manager] Expected a LATENT dictionary with samples.')


class H3LatentSaver:
    @classmethod
    def INPUT_TYPES(cls):
        return {'required': {'latent': ('LATENT',), 'save_latent': ('BOOLEAN', {'default': True})}}

    RETURN_TYPES = ('LATENT', 'STRING')
    RETURN_NAMES = ('latent', 'latent_id')
    FUNCTION = 'save'
    CATEGORY = 'MiniMax_H3/Utilities'
    OUTPUT_NODE = True

    @classmethod
    def IS_CHANGED(cls, **kwargs):
        return float('nan')

    def save(self, latent, save_latent=True):
        _validate(latent)
        if not save_latent:
            return (latent, '')
        latent_id = uuid.uuid4().hex
        path = _path(latent_id)
        temporary = path.with_suffix('.tmp')
        try:
            # Keep the entire object, including nested tensors and H3 metadata.
            torch.save({'format': 'HKMC_H3_LATENT', 'version': 1, 'latent': latent}, temporary)
            os.replace(temporary, path)
        finally:
            temporary.unlink(missing_ok=True)
        print(f'[H3 Latent Saver] Saved: {latent_id} ({path.stat().st_size / 1048576:.2f} MiB) -> {path}')
        return (latent, latent_id)


class H3LatentLoader:
    @classmethod
    def INPUT_TYPES(cls):
        files = sorted((p for p in _directory().glob('*.pt') if _ID.fullmatch(p.stem) and p.is_file() and not p.is_symlink()), key=lambda p: p.stat().st_mtime_ns, reverse=True)
        return {'required': {'latent_id': ([p.stem for p in files] or [_EMPTY],)}}

    RETURN_TYPES = ('LATENT', 'STRING')
    RETURN_NAMES = ('latent', 'latent_id')
    FUNCTION = 'load'
    CATEGORY = 'MiniMax_H3/Utilities'

    @classmethod
    def IS_CHANGED(cls, latent_id):
        try:
            stat = _path(latent_id).stat()
            return f'{latent_id}:{stat.st_mtime_ns}:{stat.st_size}'
        except (OSError, ValueError):
            return float('nan')

    def load(self, latent_id):
        path = _path(latent_id)
        if not path.is_file():
            raise FileNotFoundError(f'[H3 Latent Loader] Missing latent: {path}')
        try:
            with torch.serialization.safe_globals([NestedTensor]):
                payload = torch.load(
                    path,
                    map_location='cpu',
                    weights_only=True
                )
        except Exception as exc:
            raise RuntimeError(f'[H3 Latent Loader] Safe restoration failed: {path}: {exc}') from exc
        if not isinstance(payload, dict) or payload.get('format') != 'HKMC_H3_LATENT' or payload.get('version') != 1:
            raise ValueError('[H3 Latent Loader] Unsupported asset format.')
        latent = payload.get('latent')
        _validate(latent)
        print(f'[H3 Latent Loader] Loaded: {latent_id} from {path}')
        return (latent, latent_id)


NODE_CLASS_MAPPINGS = {'H3LatentSaver': H3LatentSaver, 'H3LatentLoader': H3LatentLoader}
NODE_DISPLAY_NAME_MAPPINGS = {'H3LatentSaver': 'H3 Latent Saver', 'H3LatentLoader': 'H3 Latent Loader'}
