import math
import re

RATIOS = ['16:9 (Widescreen)', '9:16 (Portrait)', '4:3', '3:4', '1:1 (Square)', '21:9', '3:2', '2:3']
LEVELS = [0.1, 0.2, 0.3, 0.5, 0.75, 1.0, 1.5, 2.0, 3.0, 4.0, 5.0]

def dimensions(ratio, mp, multiple=32):
    a, b = map(int, ratio.split()[0].split(':'))
    def align(x):
        return max(multiple, round(x / multiple) * multiple)
    return align(math.sqrt(mp * 1048576 * a / b)), align(math.sqrt(mp * 1048576 * b / a))

def label(ratio, mp, multiple=32):
    w, h = dimensions(ratio, mp, multiple)
    return f'{mp:g} MP ({w} × {h})'

class HKMCH3ResolutionSelector:
    @classmethod
    def INPUT_TYPES(cls):
        return {'required': {'aspect_ratio': (RATIOS,), 'resolution': ([label(RATIOS[0], m) for m in LEVELS], {'default': label(RATIOS[0], 0.2)}), 'multiple': ('INT', {'default': 32, 'min': 8, 'max': 256, 'step': 8})}}
    RETURN_TYPES = ('INT', 'INT')
    RETURN_NAMES = ('width', 'height')
    FUNCTION = 'select'
    CATEGORY = 'HKMC/H3'

    @classmethod
    def VALIDATE_INPUTS(cls, aspect_ratio, resolution, multiple=32):
        try:
            cls._mp(resolution)
            if not isinstance(multiple, int) or not 8 <= multiple <= 256 or multiple % 8:
                return "multiple must be a multiple of 8 between 8 and 256"
            return True if aspect_ratio in RATIOS else 'Unsupported aspect ratio'
        except ValueError as e:
            return str(e)

    @staticmethod
    def _mp(resolution):
        match = re.fullmatch(r'(\d+(?:\.\d+)?) MP \(\d+ × \d+\)', resolution)
        if not match or float(match[1]) not in LEVELS:
            raise ValueError('Invalid resolution preset')
        return float(match[1])

    def select(self, aspect_ratio, resolution, multiple=32):
        return dimensions(aspect_ratio, self._mp(resolution), multiple)
