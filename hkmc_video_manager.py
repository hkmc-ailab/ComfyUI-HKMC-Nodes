import json
import os
import re
import shutil
import subprocess
import tempfile
import time
import uuid
import cv2
import folder_paths
import numpy as np
import scipy.io.wavfile as wavfile
import torch
from aiohttp import web
from server import PromptServer
from .h3_latent_manager import _path as _latent_path

_CONTAINER_OPTIONS = ["Auto", "MP4", "WebM", "MKV"]
_CODEC_OPTIONS = ["Auto", "H.264", "H.265 (HEVC)", "VP9", "AV1"]
_BIT_DEPTH_OPTIONS = ["Auto", "8-bit", "10-bit"]
_AUDIO_CODEC_OPTIONS = ["Auto", "AAC", "Opus", "MP3"]
_AUDIO_BITRATE_OPTIONS = ["64k", "96k", "128k", "160k", "192k", "256k", "320k"]

_CONTAINER_EXT = {
    "MP4": ".mp4",
    "WebM": ".webm",
    "MKV": ".mkv",
}

_VIDEO_ENCODER_MAP = {
    "H.264": "libx264",
    "H.265 (HEVC)": "libx265",
    "VP9": "libvpx-vp9",
    "AV1": "libsvtav1",
}

_AUDIO_ENCODER_MAP = {
    "AAC": "aac",
    "Opus": "libopus",
    "MP3": "libmp3lame",
}

_TEMP_SUBFOLDER = "h3_video_manager_cache"


def _video_output_root():
    return folder_paths.get_output_directory()


def _temp_cache_dir():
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


def _media_dir():
    d = os.path.join(_video_output_root(), "video", "h3_manager_imports")
    os.makedirs(d, exist_ok=True)
    return d


def _index_path():
    d = os.path.join(_video_output_root(), "h3_video_manager")
    os.makedirs(d, exist_ok=True)
    return os.path.join(d, "index.json")


def _load_index():
    p = _index_path()
    if not os.path.isfile(p):
        return []
    try:
        with open(p, "r", encoding="utf-8") as f:
            data = json.load(f)
        if not isinstance(data, list):
            return []
        valid = []
        temp_root = folder_paths.get_temp_directory()
        out_root = folder_paths.get_output_directory()
        for it in data:
            ftype = it.get("folder_type", "output")
            base = temp_root if ftype == "temp" else out_root
            fp = os.path.join(base, it.get("subfolder", ""), it.get("filename", ""))
            if os.path.isfile(fp):
                valid.append(it)
        return valid
    except Exception:
        return []


def _save_index(items):
    with open(_index_path(), "w", encoding="utf-8") as f:
        json.dump(items[:100], f, ensure_ascii=False, indent=2)


def _register_video_manager_item(item):
    items = [it for it in _load_index() if it.get("id") != item.get("id")]
    items.insert(0, item)
    items = items[:100]
    _save_index(items)
    return items


def _resolve_prefix_path(filename_prefix, save_video):
    if not save_video:
        return _temp_cache_dir(), _TEMP_SUBFOLDER, "preview"
    raw = str(filename_prefix or "video/ComfyUI").strip().replace("\\", "/").strip("/")
    if not raw:
        raw = "video/ComfyUI"
    if not raw.startswith("video/"):
        raw = f"video/{raw}"
    full_prefix = os.path.join(_video_output_root(), raw)
    out_dir = os.path.dirname(full_prefix)
    base_name = os.path.basename(full_prefix) or "ComfyUI"
    os.makedirs(out_dir, exist_ok=True)
    subfolder = os.path.relpath(out_dir, _video_output_root()).replace("\\", "/")
    if subfolder == ".":
        subfolder = ""
    return out_dir, subfolder, base_name


def _find_tool(names):
    for name in names:
        for p in os.environ.get("PATH", "").split(os.pathsep):
            cand = os.path.join(p, name)
            if os.path.isfile(cand):
                return cand
    return None


def _find_ffmpeg():
    try:
        import imageio_ffmpeg
        exe = imageio_ffmpeg.get_ffmpeg_exe()
        if exe and os.path.isfile(exe):
            return exe
    except Exception:
        pass
    return _find_tool(("ffmpeg", "ffmpeg.exe"))


def _find_ffprobe():
    ffprobe = _find_tool(("ffprobe", "ffprobe.exe"))
    if ffprobe:
        return ffprobe
    ffmpeg = _find_ffmpeg()
    if ffmpeg:
        cand = os.path.join(os.path.dirname(ffmpeg), "ffprobe.exe" if os.name == "nt" else "ffprobe")
        if os.path.isfile(cand):
            return cand
    return None


def _resolve_container_and_codec(container, codec):
    c_mode = container if container in _CONTAINER_EXT else "Auto"
    v_mode = codec if codec in _VIDEO_ENCODER_MAP else "Auto"

    if c_mode == "Auto":
        c_mode = "WebM" if v_mode == "VP9" else "MP4"
    if v_mode == "Auto":
        v_mode = "VP9" if c_mode == "WebM" else "H.264"

    return c_mode, v_mode, _CONTAINER_EXT[c_mode], _VIDEO_ENCODER_MAP[v_mode]


def _resolve_audio_encoder(container, audio_codec):
    mode = audio_codec if audio_codec in _AUDIO_ENCODER_MAP else "Auto"
    if mode == "Auto":
        return "libopus" if container == "WebM" else "aac"
    return _AUDIO_ENCODER_MAP[mode]


def _detect_bit_depth(images, bit_depth):
    if bit_depth == "8-bit":
        return 8
    if bit_depth == "10-bit":
        return 10
    if not torch.is_floating_point(images) and images.element_size() >= 2:
        return 10
    return 8


def _save_frames_mp4_opencv(images, fps, out_path):
    arr = images.detach().cpu().numpy()
    if arr.ndim == 3:
        arr = arr[None, ...]
    frames, h, w, _ = arr.shape
    writer = None
    for code in ("mp4v", "avc1", "H264"):
        fourcc = cv2.VideoWriter_fourcc(*code)
        w_try = cv2.VideoWriter(out_path, fourcc, float(fps or 24.0), (w, h))
        if w_try.isOpened():
            writer = w_try
            break
        w_try.release()
    if writer is None:
        raise RuntimeError("OpenCV VideoWriter を初期化できませんでした。")
    try:
        for i in range(frames):
            rgb = np.clip(arr[i] * 255.0, 0, 255).astype(np.uint8)
            writer.write(cv2.cvtColor(rgb, cv2.COLOR_RGB2BGR))
    finally:
        writer.release()


def _save_video_encoded(
    images,
    audio,
    fps,
    out_path,
    container="Auto",
    codec="Auto",
    bit_depth="Auto",
    quality=20,
    audio_codec="Auto",
    audio_bitrate="192k",
    crop_to_audio=False,
    save_metadata=True,
    prompt=None,
    extra_pnginfo=None,
):
    ffmpeg = _find_ffmpeg()
    fps_val = float(fps or 24.0)
    c_mode, _, _, v_enc = _resolve_container_and_codec(container, codec)
    depth = _detect_bit_depth(images, bit_depth)
    a_enc = _resolve_audio_encoder(c_mode, audio_codec)
    q_val = max(0, min(51, int(quality)))

    if not ffmpeg:
        _save_frames_mp4_opencv(images, fps_val, out_path)
        return False

    tmp_dir = tempfile.mkdtemp(prefix="h3_vm_")
    raw_mp4 = os.path.join(tmp_dir, "raw_video.mp4")
    wav_path = None
    metadata_path = None

    try:
        _save_frames_mp4_opencv(images, fps_val, raw_mp4)

        has_audio = False
        if isinstance(audio, dict) and torch.is_tensor(audio.get("waveform")):
            sr = int(audio.get("sample_rate") or 44100)
            wf = audio["waveform"].detach().cpu().numpy()
            if wf.ndim == 3:
                wf = wf[0]
            if wf.ndim == 2:
                wf = np.transpose(wf, (1, 0))
            if wf.size > 0 and sr > 0:
                pcm = np.clip(wf * 32767.0, -32768, 32767).astype(np.int16)
                wav_path = os.path.join(tmp_dir, "audio.wav")
                wavfile.write(wav_path, sr, pcm)
                has_audio = True

        meta_payload = {}
        if save_metadata:
            if prompt is not None:
                meta_payload["prompt"] = prompt
            if isinstance(extra_pnginfo, dict):
                meta_payload.update(extra_pnginfo)

        if meta_payload:
            metadata_path = os.path.join(tmp_dir, "workflow_metadata.txt")

            def _escape_ffmetadata(value):
                value = str(value)
                value = value.replace("\\", "\\\\")
                value = value.replace(";", "\\;")
                value = value.replace("#", "\\#")
                value = value.replace("=", "\\=")
                value = value.replace("\r", "")
                value = value.replace("\n", "\\\n")
                return value

            with open(metadata_path, "w", encoding="utf-8", newline="\n") as f:
                f.write(";FFMETADATA1\n")
                for key in ("prompt", "workflow"):
                    if key in meta_payload:
                        value = json.dumps(meta_payload[key], ensure_ascii=False, separators=(",", ":"))
                        f.write(f"{key}={_escape_ffmetadata(value)}\n")
                for key, value in meta_payload.items():
                    if key in ("prompt", "workflow"):
                        continue
                    encoded = json.dumps(value, ensure_ascii=False, separators=(",", ":"))
                    f.write(f"{key}={_escape_ffmetadata(encoded)}\n")

        pix_fmt = "yuv420p10le" if depth == 10 else "yuv420p"
        cmd = [ffmpeg, "-y"]
        if metadata_path:
            cmd += ["-f", "ffmetadata", "-i", metadata_path]

        video_input_index = 1 if metadata_path else 0
        cmd += ["-i", raw_mp4]
        audio_input_index = video_input_index + 1
        if has_audio and wav_path:
            cmd += ["-i", wav_path]

        cmd += ["-map", f"{video_input_index}:v:0"]
        if has_audio and wav_path:
            cmd += ["-map", f"{audio_input_index}:a:0"]
        else:
            cmd += ["-an"]
        if metadata_path:
            cmd += ["-map_metadata", "0"]

        cmd += ["-c:v", v_enc, "-pix_fmt", pix_fmt]
        if v_enc in ("libx264", "libx265"):
            cmd += ["-crf", str(q_val)]
        elif v_enc == "libvpx-vp9":
            cmd += ["-crf", str(q_val), "-b:v", "0"]
        elif v_enc == "libsvtav1":
            cmd += ["-crf", str(min(63, q_val + 10))]

        if has_audio and wav_path:
            cmd += ["-c:a", a_enc, "-b:a", str(audio_bitrate or "192k")]
            if crop_to_audio:
                cmd += ["-shortest"]

        if c_mode == "MP4":
            cmd += ["-movflags", "+faststart+use_metadata_tags"]

        cmd += ["-r", str(fps_val), out_path]
        proc = subprocess.run(cmd, capture_output=True, text=True, timeout=240)
        if proc.returncode != 0 or not os.path.isfile(out_path) or os.path.getsize(out_path) == 0:
            print(f"[HKMC-VideoManager] ⚠️ ffmpeg encode error: {proc.stderr[-1000:]}")
            fallback_cmd = [ffmpeg, "-y", "-i", raw_mp4]
            if has_audio and wav_path:
                fallback_cmd += ["-i", wav_path, "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", str(q_val), "-c:a", "aac", "-b:a", str(audio_bitrate or "192k")]
                if crop_to_audio:
                    fallback_cmd += ["-shortest"]
            else:
                fallback_cmd += ["-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", str(q_val), "-an"]
            fallback_cmd += ["-movflags", "+faststart", out_path]
            fb = subprocess.run(fallback_cmd, capture_output=True, text=True, timeout=240)
            if fb.returncode != 0:
                print(f"[HKMC-VideoManager] ℹ️ ffmpeg fallback error: {fb.stderr[-300:]}")
                _save_frames_mp4_opencv(images, fps_val, out_path)
            return False

        _, has_workflow = _extract_embedded_workflow(out_path)
        return bool(has_workflow)
    finally:
        shutil.rmtree(tmp_dir, ignore_errors=True)


def _load_video_frames(video_path):
    cap = cv2.VideoCapture(video_path)
    frames = []
    while cap.isOpened():
        ok, frame = cap.read()
        if not ok:
            break
        rgb = cv2.cvtColor(frame, cv2.COLOR_BGR2RGB).astype(np.float32) / 255.0
        frames.append(torch.from_numpy(rgb))
    cap.release()
    if not frames:
        return None
    return torch.stack(frames, dim=0)
    
def _load_video_audio(video_path):
    ffmpeg = _find_ffmpeg()

    if not ffmpeg:
        raise RuntimeError(
            "HKMC-VideoLoader: FFmpegが見つかりません。"
        )

    with tempfile.TemporaryDirectory(prefix="hkmc_audio_") as tmp_dir:
        wav_path = os.path.join(tmp_dir, "audio.wav")

        cmd = [
            ffmpeg,
            "-y",
            "-i", video_path,
            "-map", "0:a:0",
            "-vn",
            "-c:a", "pcm_f32le",
            wav_path,
        ]

        proc = subprocess.run(
            cmd,
            capture_output=True,
            timeout=120,
        )

        if proc.returncode != 0 or not os.path.isfile(wav_path):
            print(
                "[HKMC-VideoLoader] 音声抽出不可:",
                proc.stderr.decode(errors="replace")[-500:]
            )
            return None

        sample_rate, samples = wavfile.read(wav_path)

        samples = samples.astype(np.float32)

        if samples.ndim == 1:
            samples = samples[:, None]

        waveform = torch.from_numpy(
            samples.T.copy()
        ).unsqueeze(0)

        print(
            f"[HKMC-VideoLoader] Audio extracted: "
            f"{sample_rate} Hz, "
            f"{waveform.shape[1]} channels"
        )

        return {
            "waveform": waveform,
            "sample_rate": int(sample_rate),
        }


def _decode_json_metadata(raw):
    if raw is None:
        return None
    value = raw
    for _ in range(2):
        if not isinstance(value, str):
            break
        try:
            value = json.loads(value)
        except Exception:
            return None
    return value


def _extract_embedded_metadata(path):
    ffprobe = _find_ffprobe()
    try:
        if ffprobe:
            proc = subprocess.run(
                [ffprobe, "-v", "quiet", "-print_format", "json", "-show_format", path],
                capture_output=True,
                text=True,
                timeout=15,
            )
            if proc.returncode != 0 or not proc.stdout:
                raise RuntimeError("ffprobe could not read media metadata")
            data = json.loads(proc.stdout)
            raw_tags = (data.get("format") or {}).get("tags") or {}
        else:
            import av
            with av.open(path) as container:
                raw_tags = dict(container.metadata or {})
        tags = {str(k).lower(): v for k, v in raw_tags.items()}
        payload = {}
        for key in ("workflow", "prompt"):
            if key in tags:
                decoded = _decode_json_metadata(tags[key])
                if decoded is not None:
                    payload[key] = decoded

        if "comment" in tags:
            comment = _decode_json_metadata(tags["comment"])
            if isinstance(comment, dict):
                for key in ("workflow", "prompt"):
                    if key not in payload and key in comment:
                        decoded = _decode_json_metadata(comment[key])
                        if decoded is not None:
                            payload[key] = decoded

        has_workflow = isinstance(payload.get("workflow"), dict) and bool(payload["workflow"].get("nodes"))
        return payload, has_workflow
    except Exception as exc:
        print(f"[HKMC-VideoManager] metadata read warning: {exc}")
        return {}, False


def _extract_embedded_workflow(path):
    payload, has_workflow = _extract_embedded_metadata(path)
    workflow = payload.get("workflow") if has_workflow else None
    return workflow, has_workflow


def _extract_seed_entries(prompt_obj):
    if not isinstance(prompt_obj, dict):
        return []
    seeds = []
    for node_id, node in prompt_obj.items():
        if not isinstance(node, dict):
            continue
        inputs = node.get("inputs")
        if not isinstance(inputs, dict):
            continue
        for input_name, value in inputs.items():
            if str(input_name).lower() not in ("seed", "noise_seed"):
                continue
            if isinstance(value, bool) or not isinstance(value, (int, float, str)):
                continue
            try:
                seed_value = int(value)
            except (TypeError, ValueError):
                continue
            seeds.append({
                "node_id": str(node_id),
                "node_type": str(node.get("class_type") or "Unknown"),
                "input": str(input_name),
                "seed": seed_value,
            })
    return seeds


def _probe_media_info(path):
    stat = os.stat(path)
    metadata_payload, has_workflow = _extract_embedded_metadata(path)
    workflow_obj = metadata_payload.get("workflow") if has_workflow else None
    prompt_obj = metadata_payload.get("prompt")
    seed_entries = _extract_seed_entries(prompt_obj)
    info = {
        "path": path,
        "size_bytes": stat.st_size,
        "modified_at": stat.st_mtime,
        "resolution": "不明",
        "duration_sec": None,
        "fps": None,
        "video_codec": "なし",
        "video_bitrate": "不明",
        "audio_codec": "なし",
        "audio_bitrate": "なし",
        "sample_rate": None,
        "total_bitrate": "不明",
        "has_workflow": has_workflow,
        "has_metadata": bool(metadata_payload),
        "workflow": workflow_obj,
        "seeds": seed_entries,
    }
    ffprobe = _find_ffprobe()
    if ffprobe:
        try:
            proc = subprocess.run(
                [ffprobe, "-v", "quiet", "-print_format", "json", "-show_format", "-show_streams", path],
                capture_output=True,
                text=True,
                timeout=15,
            )
            if proc.returncode == 0 and proc.stdout:
                data = json.loads(proc.stdout)
                fmt = data.get("format") or {}
                if fmt.get("duration"):
                    info["duration_sec"] = float(fmt["duration"])
                if fmt.get("bit_rate"):
                    info["total_bitrate"] = f"{int(fmt['bit_rate']) // 1000} kbps"
                for st in data.get("streams") or []:
                    ctype = st.get("codec_type")
                    if ctype == "video" and info["video_codec"] == "なし":
                        w, h = st.get("width"), st.get("height")
                        if w and h:
                            info["resolution"] = f"{w}×{h}"
                        info["video_codec"] = st.get("codec_name") or "不明"
                        if st.get("bit_rate"):
                            info["video_bitrate"] = f"{int(st['bit_rate']) // 1000} kbps"
                        r_fps = st.get("r_frame_rate") or ""
                        if "/" in r_fps:
                            num, den = r_fps.split("/", 1)
                            if float(den or 0) > 0:
                                info["fps"] = round(float(num) / float(den), 2)
                    elif ctype == "audio" and info["audio_codec"] == "なし":
                        info["audio_codec"] = st.get("codec_name") or "不明"
                        if st.get("bit_rate"):
                            info["audio_bitrate"] = f"{int(st['bit_rate']) // 1000} kbps"
                        if st.get("sample_rate"):
                            info["sample_rate"] = f"{st['sample_rate']} Hz"
                return info
        except Exception:
            pass

    cap = cv2.VideoCapture(path)
    if cap.isOpened():
        w = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH) or 0)
        h = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT) or 0)
        fps = float(cap.get(cv2.CAP_PROP_FPS) or 0)
        cnt = float(cap.get(cv2.CAP_PROP_FRAME_COUNT) or 0)
        if w and h:
            info["resolution"] = f"{w}×{h}"
        if fps > 0:
            info["fps"] = round(fps, 2)
            if cnt > 0:
                info["duration_sec"] = round(cnt / fps, 2)
        info["video_codec"] = "不明（ffprobe未検出）"
    cap.release()
    return info


def _delete_video_manager_item(item_id):
    items = _load_index()
    target = next((it for it in items if it.get("id") == item_id), None)
    remaining = [it for it in items if it.get("id") != item_id]
    _save_index(remaining)
    if target:
        base = folder_paths.get_temp_directory() if target.get("folder_type") == "temp" else _video_output_root()
        p = os.path.join(base, target.get("subfolder", ""), target.get("filename", ""))
        if os.path.isfile(p):
            try:
                os.remove(p)
            except OSError:
                pass
    return remaining

import threading

_CONFIG_LOCK = threading.Lock()
_SHARED_MANAGER_CONFIG = {
    "filename_prefix": "video/ComfyUI",
    "container": "Auto",
    "codec": "Auto",
    "bit_depth": "Auto",
    "quality": 20,
    "audio_codec": "Auto",
    "audio_bitrate": "192k",
    "save_metadata": True,
    "crop_to_audio": False,
    "save_video": False,
    "fps": 24.0,
    "selected_item_id": "",
}


def _update_shared_config(patch: dict):
    with _CONFIG_LOCK:
        for k, v in (patch or {}).items():
            if k in _SHARED_MANAGER_CONFIG and v is not None:
                _SHARED_MANAGER_CONFIG[k] = v
        return dict(_SHARED_MANAGER_CONFIG)


def _get_shared_config():
    with _CONFIG_LOCK:
        return dict(_SHARED_MANAGER_CONFIG)


@PromptServer.instance.routes.post("/h3/video_manager/sync_config")
async def h3_video_manager_sync_config(request):
    try:
        body = await request.json()
    except Exception:
        body = {}
    cfg = _update_shared_config(body if isinstance(body, dict) else {})
    return web.json_response({"success": True, "config": cfg})

class HKMCVideoManager:
    @classmethod
    def INPUT_TYPES(cls):
        return {
            "required": {
                "filename_prefix": ("STRING", {"default": "video/ComfyUI", "display_name": "プレフィックス"}),
                "container": (_CONTAINER_OPTIONS, {"default": "Auto", "display_name": "フォーマット"}),
                "codec": (_CODEC_OPTIONS, {"default": "Auto", "display_name": "ビデオコーデック"}),
                "bit_depth": (_BIT_DEPTH_OPTIONS, {"default": "Auto", "display_name": "ビット深度"}),
                "quality": ("INT", {"default": 20, "min": 0, "max": 51, "step": 1, "display_name": "クオリティ"}),
                "audio_codec": (_AUDIO_CODEC_OPTIONS, {"default": "Auto", "display_name": "オーディオコーデック"}),
                "audio_bitrate": (_AUDIO_BITRATE_OPTIONS, {"default": "192k", "display_name": "オーディオビットレート"}),
                "save_metadata": ("BOOLEAN", {"default": True, "display_name": "meta情報"}),
                "crop_to_audio": ("BOOLEAN", {"default": False}),
                "fps": ("FLOAT", {"default": 24.0, "min": 1.0, "max": 120.0, "step": 1.0, "forceInput": True}),
                "save_video": ("BOOLEAN", {"default": True}),
                "clip_label": ("STRING", {"default": "base"}),
            },
            "optional": {
                "images": ("IMAGE",),
                "audio": ("AUDIO",),
                "video_path": ("STRING", {"default": ""}),
                "selected_item_id": ("STRING", {"default": ""}),
                "latent_id": ("STRING", {"forceInput": True}),
                "source_item_id": ("STRING", {"default": ""}),
            },
            "hidden": {
                "prompt": "PROMPT",
                "extra_pnginfo": "EXTRA_PNGINFO",
            },
        }

    RETURN_TYPES = ("IMAGE", "STRING")
    RETURN_NAMES = ("images", "video_path")
    FUNCTION = "execute"
    CATEGORY = "MiniMax_H3/Manager"
    OUTPUT_NODE = True

    def execute(
        self,
        filename_prefix,
        container,
        codec,
        bit_depth,
        quality,
        audio_codec,
        audio_bitrate,
        save_metadata,
        crop_to_audio,
        fps,
        save_video,
        clip_label,
        images=None,
        audio=None,
        video_path="",
        selected_item_id="",
        prompt=None,
        extra_pnginfo=None,
        latent_id="",
        source_item_id="",
    ):
        if latent_id and not _latent_path(latent_id).is_file():
            raise RuntimeError("Latent asset missing: " + latent_id)
        raw_label = str(clip_label or "base").strip()
        clip_m = re.fullmatch(r"c(?:lip)?[_-]?([1-6])", raw_label, re.I)
        stage_label = f"C{clip_m.group(1)}" if clip_m else "Base"
        stage_key = f"clip{clip_m.group(1)}" if clip_m else "base"

        fps_val = float(fps) if fps is not None else 24.0
        if fps_val <= 0:
            fps_val = 24.0

        resolved_video = ""
        out_images = images
        item_id = uuid.uuid4().hex[:12]
        is_persistent = bool(save_video)

        if images is not None:
            out_dir, subfolder, base_name = _resolve_prefix_path(filename_prefix, is_persistent)
            _, _, ext, _ = _resolve_container_and_codec(container, codec)
            safe_base = re.sub(r"[^A-Za-z0-9._-]+", "_", f"{base_name}_{raw_label}") or "ComfyUI"
            fname = f"{safe_base}_{item_id}{ext}"
            out_path = os.path.join(out_dir, fname)
            try:
                meta_embedded = _save_video_encoded(
                    images=images,
                    audio=audio,
                    fps=fps_val,
                    out_path=out_path,
                    container=container,
                    codec=codec,
                    bit_depth=bit_depth,
                    quality=quality,
                    audio_codec=audio_codec,
                    audio_bitrate=audio_bitrate,
                    crop_to_audio=crop_to_audio,
                    save_metadata=bool(save_metadata),
                    prompt=prompt,
                    extra_pnginfo=extra_pnginfo,
                )
                resolved_video = out_path
                _, has_wf = _extract_embedded_workflow(out_path)
                items = _register_video_manager_item({
                    "id": item_id,
                    "filename": fname,
                    "subfolder": subfolder,
                    "folder_type": "output" if is_persistent else "temp",
                    "saved": is_persistent,
                    "has_workflow": bool(has_wf),
                    "clip_index": raw_label,
                    "stage_label": stage_label,
                    "stage_key": stage_key,
                    "latent_id": latent_id,
                    "parent_id": source_item_id,
                    "created_at": time.time(),
                })
                PromptServer.instance.send_sync("hkmc_video_manager_updated", {
                    "items": items,
                    "selected_id": item_id,
                })
                mode_tag = "output" if is_persistent else "temp"
                print(f"[HKMC-VideoManager] ✅ Saved ({mode_tag}): {subfolder}/{fname}")
            except Exception as exc:
                print(f"[HKMC-VideoManager] ⚠️ Video save error: {exc}")

        if out_images is None:
            candidate_path = ""
            if video_path and os.path.isfile(video_path):
                candidate_path = video_path
            elif selected_item_id:
                for it in _load_index():
                    base = folder_paths.get_temp_directory() if it.get("folder_type") == "temp" else _video_output_root()
                    p = os.path.join(base, it.get("subfolder", ""), it.get("filename", ""))
                    if os.path.isfile(p):
                        candidate_path = p
                        resolved_video = p
                        break
            if candidate_path:
                loaded_frames = _load_video_frames(candidate_path)
                if loaded_frames is not None:
                    out_images = loaded_frames

        result = (out_images, resolved_video)
        if images is not None and resolved_video and os.path.isfile(resolved_video):
            folder_type = "output" if is_persistent else "temp"
            return {
                "ui": {
                    "videos": [{
                        "filename": os.path.basename(resolved_video),
                        "subfolder": subfolder,
                        "type": folder_type,
                    }]
                },
                "result": result,
            }
        return result


@PromptServer.instance.routes.get("/h3/video_manager/items")
async def h3_video_manager_items(request):
    items = _load_index()
    selected_id = items[0]["id"] if items else ""
    return web.json_response({"success": True, "items": items, "selected_id": selected_id})


@PromptServer.instance.routes.get("/h3/video_manager/info")
async def h3_video_manager_info(request):
    item_id = request.rel_url.query.get("id", "")
    items = _load_index()
    target = next((it for it in items if it.get("id") == item_id), None)
    if not target:
        return web.json_response({"success": False, "error": "Not found"}, status=404)
    base = folder_paths.get_temp_directory() if target.get("folder_type") == "temp" else _video_output_root()
    full_path = os.path.join(base, target.get("subfolder", ""), target.get("filename", ""))
    if not os.path.isfile(full_path):
        return web.json_response({"success": False, "error": "File missing"}, status=404)
    info = _probe_media_info(full_path)
    return web.json_response({"success": True, "item": target, "info": info})


@PromptServer.instance.routes.post("/h3/video_manager/import")
async def h3_video_manager_import(request):
    reader = await request.multipart()
    saved_id = ""
    items = _load_index()
    while True:
        part = await reader.next()
        if part is None:
            break
        if part.name != "files":
            continue
        raw_name = os.path.basename(part.filename or "imported.mp4")
        safe_name = re.sub(r"[^A-Za-z0-9._-]+", "_", raw_name) or "imported.mp4"
        item_id = uuid.uuid4().hex[:12]
        fname = f"import_{item_id}_{safe_name}"
        out_path = os.path.join(_media_dir(), fname)
        with open(out_path, "wb") as f:
            while True:
                chunk = await part.read_chunk()
                if not chunk:
                    break
                f.write(chunk)
        subfolder = os.path.relpath(_media_dir(), _video_output_root()).replace("\\", "/")
        _, has_wf = _extract_embedded_workflow(out_path)
        item = {
            "id": item_id,
            "filename": fname,
            "subfolder": subfolder,
            "folder_type": "output",
            "saved": True,
            "has_workflow": has_wf,
            "clip_index": "base",
            "stage_label": "Base",
            "stage_key": "base",
            "created_at": time.time(),
        }
        items = _register_video_manager_item(item)
        saved_id = item_id
    return web.json_response({"success": True, "items": items, "selected_id": saved_id})


@PromptServer.instance.routes.post("/h3/video_manager/delete")
async def h3_video_manager_delete(request):
    body = await request.json()
    item_id = str(body.get("id") or "")
    items = _delete_video_manager_item(item_id)
    return web.json_response({"success": True, "items": items})
    
class HKMCVideoReporter:
    @classmethod
    def INPUT_TYPES(cls):
        return {
            "required": {
                "images": ("IMAGE",),
                "stage_key": (["post", "rtx", "color", "base"], {"default": "post"}),
                "stage_label": ("STRING", {"default": "Post"}),
            },
            "optional": {
                "audio": ("AUDIO",),
                "fps": ("FLOAT", {"default": 24.0, "min": 1.0, "max": 120.0, "step": 1.0, "forceInput": True}),
                "source_item_id": ("STRING", {"default": ""}),
                "enabled": ("BOOLEAN", {"default": True}),
            },
            "hidden": {
                "prompt": "PROMPT",
                "extra_pnginfo": "EXTRA_PNGINFO",
            },
        }

    RETURN_TYPES = ("IMAGE",)
    RETURN_NAMES = ("images",)
    FUNCTION = "report"
    CATEGORY = "MiniMax_H3/Manager"
    OUTPUT_NODE = True

    def report(
        self,
        images,
        stage_key="post",
        stage_label="Post",
        audio=None,
        fps=None,
        source_item_id="",
        enabled=True,
        prompt=None,
        extra_pnginfo=None,
    ):
        if not enabled or images is None:
            return {"ui": {"items": _load_index()}, "result": (images,)}

        cfg = _get_shared_config()
        fps_val = float(fps) if (fps is not None and float(fps) > 0) else float(cfg.get("fps") or 24.0)
        is_persistent = bool(cfg.get("save_video", False))
        item_id = uuid.uuid4().hex[:12]

        out_dir, subfolder, base_name = _resolve_prefix_path(cfg.get("filename_prefix"), is_persistent)
        _, _, ext, _ = _resolve_container_and_codec(cfg.get("container", "Auto"), cfg.get("codec", "Auto"))
        safe_tag = re.sub(r"[^A-Za-z0-9._-]+", "_", str(stage_label or stage_key or "post")) or "post"
        safe_base = re.sub(r"[^A-Za-z0-9._-]+", "_", f"{base_name}_{safe_tag}") or "ComfyUI"
        fname = f"{safe_base}_{item_id}{ext}"
        out_path = os.path.join(out_dir, fname)

        try:
            _save_video_encoded(
                images=images,
                audio=audio,
                fps=fps_val,
                out_path=out_path,
                container=cfg.get("container", "Auto"),
                codec=cfg.get("codec", "Auto"),
                bit_depth=cfg.get("bit_depth", "Auto"),
                quality=cfg.get("quality", 20),
                audio_codec=cfg.get("audio_codec", "Auto"),
                audio_bitrate=cfg.get("audio_bitrate", "192k"),
                crop_to_audio=bool(cfg.get("crop_to_audio", False)),
                save_metadata=bool(cfg.get("save_metadata", True)),
                prompt=prompt,
                extra_pnginfo=extra_pnginfo,
            )
            _, has_wf = _extract_embedded_workflow(out_path)
            parent_id = str(source_item_id or cfg.get("selected_item_id") or "")
            items = _register_video_manager_item({
                "id": item_id,
                "filename": fname,
                "subfolder": subfolder,
                "folder_type": "output" if is_persistent else "temp",
                "saved": is_persistent,
                "has_workflow": bool(has_wf),
                "clip_index": safe_tag,
                "stage_label": str(stage_label or "Post"),
                "stage_key": str(stage_key or "post"),
                "parent_id": parent_id,
                "created_at": time.time(),
            })
            PromptServer.instance.send_sync("hkmc_video_manager_updated", {
                "items": items,
                "selected_id": item_id,
                "source": "reporter",
            })
        except Exception as exc:
            print(f"[HKMC-VideoReporter] ⚠️ Report error: {exc}")
            items = _load_index()

        return {
            "ui": {
                "videos": [{
                    "filename": fname,
                    "subfolder": subfolder,
                    "type": "output" if is_persistent else "temp",
                }]
            },
            "result": (images,),
        }
        
class HKMCVideoLoader:
    @classmethod
    def INPUT_TYPES(cls):
        return {
            "required": {},
            "optional": {
                "selected_item_id": ("STRING", {"default": ""}),
            },
        }

    RETURN_TYPES = ("IMAGE", "FLOAT", "STRING", "AUDIO")
    RETURN_NAMES = ("images", "fps", "video_path", "audio")
    FUNCTION = "load"
    CATEGORY = "MiniMax_H3/Manager"

    @classmethod
    def IS_CHANGED(cls, selected_item_id=""):
        cfg = _get_shared_config()
        return str(selected_item_id or cfg.get("selected_item_id") or "")

    def load(self, selected_item_id=""):
        cfg = _get_shared_config()
        target_id = str(selected_item_id or cfg.get("selected_item_id") or "").strip()
        items = _load_index()

        target = None
        if target_id:
            target = next((it for it in items if it.get("id") == target_id), None)
        if not target and items and not target_id:
            target = items[0]
        if not target:
            raise RuntimeError("HKMC-VideoLoader: 読み込める動画が一覧にありません。")

        base = (
            folder_paths.get_temp_directory()
            if target.get("folder_type") == "temp"
            else _video_output_root()
        )
        full_path = os.path.join(base, target.get("subfolder", ""), target.get("filename", ""))
        if not os.path.isfile(full_path):
            raise RuntimeError(f"HKMC-VideoLoader: 動画ファイルが見つかりません: {full_path}")

        frames = _load_video_frames(full_path)
        if frames is None:
            raise RuntimeError(f"HKMC-VideoLoader: 動画のフレームを読み込めませんでした: {full_path}")

        fps_val = float(cfg.get("fps") or 24.0)
        cap = cv2.VideoCapture(full_path)
        if cap.isOpened():
            v_fps = float(cap.get(cv2.CAP_PROP_FPS) or 0)
            if v_fps > 0:
                fps_val = round(v_fps, 2)
        cap.release()

        audio = _load_video_audio(full_path)

        print(
            f"[HKMC-VideoLoader] ✅ Loaded: "
            f"{target.get('filename')} ({fps_val} fps) "
            f"Audio: {'Yes' if audio is not None else 'No'}"
        )

        return (frames, fps_val, full_path, audio)

NODE_CLASS_MAPPINGS = {
    "HKMCVideoManager": HKMCVideoManager,
    "HKMCVideoReporter": HKMCVideoReporter,
    "HKMCVideoLoader": HKMCVideoLoader,
}
NODE_DISPLAY_NAME_MAPPINGS = {
    "HKMCVideoManager": "HKMC-VideoManager",
    "HKMCVideoReporter": "HKMC-VideoReporter",
    "HKMCVideoLoader": "HKMC-VideoLoader",
}
