#!/usr/bin/env python3
"""書籍紹介ページの目次データを、本の「目次と一行紹介.md」から作り直す。
使い方: python3 scripts/update-book-toc.py
出力: src/data/book-toc.json（手で直さない。直すのは KunisakiBooks 側の md）
"""
import json, re
from pathlib import Path

SITE = Path(__file__).resolve().parent.parent
BOOKS = SITE.parent.parent / 'KunisakiBooks'
SRC = {  # books.ts の slug → 目次の元
    'shoshi': '文庫/1_国東小史/日本語版',
    'soshi': '文庫/2_国東草子/日本語版',
    'hachiman-1': '選書/1_伝承の八幡神・第一集',
    'hachiman-2': '選書/2_伝承の八幡神・第二集',
    'hachiman-3': '選書/3_伝承の八幡神・第三集',
}
FIELDS = {'副題': 'sub', '時代': 'era', '紹介': 'intro'}

def parse(path):
    items = []
    for line in path.read_text(encoding='utf-8').splitlines():
        m = re.match(r'##\s+(\S+?)　(.+)', line)
        if m:
            items.append({'no': m[1], 'title': m[2].strip()})
            continue
        m = re.match(r'(読み|副題|時代|紹介)：(.*)', line)
        if m and items and m[2].strip():
            v = m[2].strip()
            if m[1] == '読み':
                items[-1]['title'] += f'（{v}）'
            else:
                items[-1][FIELDS[m[1]]] = v
    return items

out = {}
for slug, d in SRC.items():
    out[slug] = parse(BOOKS / d / '目次と一行紹介.md')
    assert out[slug], slug
    print(slug, len(out[slug]))
(SITE / 'src/data/book-toc.json').write_text(
    json.dumps(out, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
