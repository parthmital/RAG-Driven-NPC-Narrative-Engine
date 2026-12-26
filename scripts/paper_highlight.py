"""Mark in blue what changed in a paper source since the submitted version.

A sentence that does not occur in the submitted manuscript or supplement is
blue. A table, figure or displayed equation is blue as a whole when its source
changed. Cross-reference and citation links keep their own colours.
scripts/paper_submission.py uses this for the highlighted copies that the
journal asks for with a revision.
"""

from __future__ import annotations

import re
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
# The commit whose paper sources were submitted to the journal.
SUBMITTED_COMMIT = "8e0e239b"
SOURCES = ("main.tex", "supplementary.tex")
FLOAT = re.compile(r"\\begin\{(table\*?|figure\*?|algorithm)\}(\[[^\]]*\])?")
DISPLAY = re.compile(r"\\begin\{(equation|verbatim|abstract|IEEEkeywords|quote)\}")
HEADING = re.compile(r"\\((?:sub)*section\*?)\{(.*?)\}(\\label\{[^}]*\})?\s*$")
SENTENCE = re.compile(r"(?<=[.?!:]) (?=[A-Z\\$`])")


def submitted_text() -> str:
    return "\n".join(
        subprocess.run(
            ["git", "show", f"{SUBMITTED_COMMIT}:docs/paper/{name}"],
            cwd=ROOT,
            capture_output=True,
            check=True,
        ).stdout.decode("utf-8")
        for name in SOURCES
    )


def balanced(text: str) -> bool:
    bare = re.sub(r"\\[{}$]", "", text)
    return bare.count("{") == bare.count("}") and bare.count("$") % 2 == 0


def mark_prose(line: str, old: str) -> str:
    prefix = re.match(
        r"\s*(?:\\item(?:\[[^\]]*\])?\s*|\\noindent\s*|\\IEEEPARstart\{\w\}\{\w+\}\s*)?",
        line,
    ).group(0)
    parts, out = SENTENCE.split(line[len(prefix) :]), []
    while parts:
        part = parts.pop(0)
        while parts and not balanced(part):
            part += " " + parts.pop(0)
        out.append(part if part.strip() in old else "{\\color{revised}" + part + "}")
    # A group at the start of a paragraph must not hide the paragraph break.
    return prefix + "\\leavevmode " * (not prefix.strip()) + " ".join(out)


def highlight(text: str, old: str) -> str:
    head, body = text.split("\\begin{document}", 1)
    head += "\\definecolor{revised}{RGB}{0,60,200}\n"
    out, lines, i = [], body.split("\n"), 0
    while i < len(lines):
        line = lines[i]
        opened = FLOAT.match(line.strip()) or DISPLAY.match(line.strip())
        if opened:
            env, j = opened.group(1), i
            while f"\\end{{{env}}}" not in lines[j]:
                j += 1
            block = lines[i : j + 1]
            changed = "\n".join(block[1:-1]).strip() not in old
            if env == "verbatim":
                block = ["{\\color{revised}", *block, "}"] if changed else block
            elif env in ("abstract", "quote", "IEEEkeywords"):
                block[1:-1] = [mark_prose(x, old) if x else x for x in block[1:-1]]
            elif env == "equation":
                if changed:
                    block = ["\\begingroup\\color{revised}", *block, "\\endgroup"]
            elif changed:
                block[0] += "\\color{revised}"
            out += block
            i = j + 1
            continue
        heading = HEADING.match(line)
        if heading and heading.group(2) not in old:
            kind, title, label = heading.groups()
            plain = re.sub(r"\\texorpdfstring\{.*?\}\{(.*?)\}", r"\1", title)
            if "texorpdfstring" not in title:
                line = (
                    f"\\{kind}{{\\texorpdfstring{{\\textcolor{{revised}}{{{title}}}}}"
                    f"{{{plain}}}}}{label or ''}"
                )
            out.append(line)
        elif re.match(r"\s*(?:\\item|\\noindent|\\emph|\\textbf|\\IEEEPARstart|\\Cref|\\cref|[A-Z\"`$a-z(])", line):  # fmt: skip
            out.append(mark_prose(line, old))
        elif line.startswith("\\title{"):
            out.append(
                line.replace("\\title{", "\\title{\\color{revised}", 1)
                if "\\\\" not in line
                else line
            )
        else:
            out.append(line)
        i += 1
    return head + "\\begin{document}" + "\n".join(out)
