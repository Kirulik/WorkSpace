"""Собирает автономный help/ из Markdown разделов UniServer-Script-Docs.

Открытие: help/index.html (file://). Поиск — клиентский, индекс в js/search-data.js.

Запуск из корня репозитория:
    python _build_help.py
"""
from __future__ import annotations

import json
import re
import shutil
from html.parser import HTMLParser
from pathlib import Path

import markdown


ROOT = Path(__file__).resolve().parent
DOCS = ROOT / "UniServer-Script-Docs"
HELP_OUT = ROOT / "help"
ASSETS = ROOT / "_help_assets"

# Порядок разделов в HTML-справке (slug = имя .md без расширения)
SECTIONS = [
    ("01-osnovnye-funktsii", "Основные функции"),
    ("02-json-obekty", "JSON-объекты"),
    ("03-stroki-i-formatirovanie", "Строки и форматирование"),
    ("04-format-veschestvennyh-chisel", "Формат вещественных чисел"),
    ("05-data-i-vremya", "Дата и время"),
    ("06-predstavlenie-hex", "Представление HEX чисел"),
    ("07-kontrolnye-summy-crc", "Контрольные суммы CRC8 и CRC16"),
    ("08-fayly", "Файлы"),
    ("10-server-parametry-nastroek", "Сервер. Параметры настроек"),
    ("11-server-otpravka-soobscheniy", "Сервер. Отправка сообщений"),
    ("12-server-zhurnaly", "Сервер. Универсальные журналы/справочники"),
    ("13-konstruktor-sreda", "Конструктор. Переменные среды"),
    ("09-funktsii-globalnyh-peremennyh", "Конструктор. Функции глобальных переменных"),
]


class _TextExtractor(HTMLParser):
    def __init__(self) -> None:
        super().__init__()
        self.parts: list[str] = []

    def handle_data(self, data: str) -> None:
        t = data.strip()
        if t:
            self.parts.append(t)

    def text(self) -> str:
        return " ".join(self.parts)


def html_to_text(html: str) -> str:
    p = _TextExtractor()
    try:
        p.feed(html)
    except Exception:
        return re.sub(r"<[^>]+>", " ", html)
    return p.text()


def md_to_html(md: str) -> str:
    return markdown.markdown(
        md,
        extensions=["fenced_code", "tables", "nl2br", "sane_lists"],
        output_format="html5",
    )


def extract_entries(html: str, section_id: str) -> list[dict]:
    """Карточки функций/свойств по якорям <a id="..."> и заголовкам."""
    entries: list[dict] = []
    parts = re.split(r'(<a id="([^"]+)"></a>)', html)
    i = 0
    while i < len(parts):
        if i + 2 < len(parts) and parts[i + 1].startswith("<a id="):
            anchor = parts[i + 2]
            chunk = parts[i + 3] if i + 3 < len(parts) else ""
            title_m = re.search(r"<h[1-3][^>]*>\s*(.*?)\s*</h[1-3]>", chunk, re.I | re.S)
            title = html_to_text(title_m.group(1)) if title_m else anchor
            title = title.replace("`", "").strip()
            text = html_to_text(chunk)
            entries.append({
                "id": anchor,
                "sectionId": section_id,
                "title": title,
                "text": text[:2000],
            })
            i += 3
        else:
            i += 1
    return entries


def build_data() -> dict:
    sections = []
    all_entries = []
    for slug, title in SECTIONS:
        path = DOCS / f"{slug}.md"
        if not path.exists():
            raise FileNotFoundError(path)
        md = path.read_text(encoding="utf-8")
        html = md_to_html(md)
        plain = html_to_text(html)
        intro = ""
        m = re.search(r"<h1[^>]*>.*?</h1>\s*<p>(.*?)</p>", html, re.I | re.S)
        if m:
            intro = html_to_text(m.group(1)).strip()
        entries = extract_entries(html, slug)
        all_entries.extend(entries)
        sections.append({
            "id": slug,
            "title": title,
            "intro": intro,
            "html": html,
            "text": plain[:5000],
            "entryCount": len(entries),
        })
    return {
        "title": "UniServer Script API",
        "sections": sections,
        "entries": all_entries,
    }


def write_search_data(data: dict, dest: Path) -> None:
    payload = json.dumps(data, ensure_ascii=False, separators=(",", ":"))
    dest.write_text(
        "window.HELP_DATA = " + payload + ";\n",
        encoding="utf-8",
        newline="\n",
    )


def copy_assets(out: Path) -> None:
    (out / "css").mkdir(parents=True, exist_ok=True)
    (out / "js").mkdir(parents=True, exist_ok=True)
    shutil.copy2(ASSETS / "index.html", out / "index.html")
    shutil.copy2(ASSETS / "style.css", out / "css" / "style.css")
    shutil.copy2(ASSETS / "app.js", out / "js" / "app.js")


def main() -> None:
    if not ASSETS.exists():
        raise SystemExit(f"Нет ассетов: {ASSETS}")
    if not DOCS.exists():
        raise SystemExit(f"Нет папки с Markdown: {DOCS}")
    data = build_data()
    if HELP_OUT.exists():
        shutil.rmtree(HELP_OUT)
    HELP_OUT.mkdir(parents=True)
    copy_assets(HELP_OUT)
    write_search_data(data, HELP_OUT / "js" / "search-data.js")
    print(
        f"Собрано: {HELP_OUT} "
        f"({len(data['sections'])} разделов, {len(data['entries'])} карточек)"
    )


if __name__ == "__main__":
    main()
