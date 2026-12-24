"""Read the same data-only locale files used by offline browser scripts."""
import json
from pathlib import Path


def locale(name):
    source = Path(__file__).resolve().parents[1] / 'web' / 'locales' / f'{name}.zh-CN.js'
    assignment = source.read_text(encoding='utf8').strip()
    return json.loads(assignment.split('=', 1)[1].removesuffix(';'))


SITE = locale('site')
MATCH = locale('matches')
RECORD = locale('record')
RULES = locale('rules')
