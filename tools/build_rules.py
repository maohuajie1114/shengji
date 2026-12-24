"""Compile the checked-in Chinese rulebook for offline, file-based replay."""
from html import escape
import json
from pathlib import Path
import re

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "RULES.zh-CN.md"
OUTPUT = ROOT / "web" / "locales" / "rules.zh-CN.js"


def inline(text):
    """Render bold text and the short card examples, never raw input HTML."""
    if re.fullmatch(r"[♦♥][0-9]+(?: [♦♥][0-9]+)*", text):
        cards = "".join(f"<b>{card}</b>" for card in text.split())
        return f'<span class="rbCards">{cards}</span>'
    return re.sub(r"\*\*(.+?)\*\*", r"<strong>\1</strong>", escape(text))


def blocks(body):
    for block in re.split(r"\n\n+", body):
        if block.startswith("### "):
            yield "<h4>" + inline(block[4:]) + "</h4>"
        elif block.startswith("|"):
            yield "<table>"
            for i, row in enumerate(block.splitlines()):
                if i == 1:
                    continue
                tag = "th" if i == 0 else "td"
                cells = (inline(cell.strip()) for cell in row.strip("|").split("|"))
                yield "<tr>" + "".join(f"<{tag}>{cell}</{tag}>" for cell in cells) + "</tr>"
            yield "</table>"
        elif re.match(r"(-|\d+\.) ", block):
            tag = "ul" if block.startswith("- ") else "ol"
            yield f"<{tag}>"
            for line in block.splitlines():
                yield "<li>" + inline(line.split(" ", 1)[1]) + "</li>"
            yield f"</{tag}>"
        else:
            yield "<p>" + inline(block) + "</p>"


def generate():
    text = SOURCE.read_text(encoding="utf-8")
    # The page provides its own title and chapter menu.
    title, switch, body = text.strip().split("\n\n", 2)
    if not title.startswith("# ") or "(RULES.md)" not in switch:
        raise ValueError("Expected the rules title and language links")
    intro, *chapters = body.split("\n\n## ")
    content = {"intro": list(blocks(intro)), "chapters": []}
    for chapter in chapters:
        title, body = chapter.split("\n\n", 1)
        content["chapters"].append({
            "title": title,
            "label": title[2:],
            "lines": list(blocks(body)),
        })
    return "const RuleText = " + json.dumps(content, ensure_ascii=False, indent=2) + ";\n"


if __name__ == "__main__":
    OUTPUT.write_text(generate(), encoding="utf-8", newline="\n")
