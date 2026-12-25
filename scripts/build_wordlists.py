"""Build the fill word lists used by the filler (pf3.c).

Downloads the Crossword Nexus collaborative word list (MIT licensed):
  https://github.com/Crossword-Nexus/collaborative-word-list
and writes:
  wordlists/xw4.txt  - entries scored 50+ (cleaner fill)
  wordlists/xw5.txt  - entries scored 40+ (denser fill, more junk)
Theme words are removed so they are never reused as filler.
"""
import re, subprocess, os, sys
SRC = "wordlists/collaborative-word-list"
if not os.path.isdir(SRC):
    subprocess.run(["git", "clone", "--depth", "1",
                    "https://github.com/Crossword-Nexus/collaborative-word-list.git", SRC], check=True)
BAD_SUBSTR = ("fuck", "shit", "cunt", "nigg", "rape", "porn", "slut", "whore", "nazi")
TWO = ("to of in is it on be as at he by my or we an so me if up do no us go am oh hi ex ad ah ha "
       "ma pa yo ox ax ow lo ok tv uh um eh aw ye id un re mr dr pm").split()
theme = set(open("archive/theme/theme_words.txt").read().split()) if os.path.exists("archive/theme/theme_words.txt") else set()
for name, cutoff, two in (("xw4.txt", 50, True), ("xw5.txt", 40, True), ("xw6.txt", 50, False)):
    ws = set(TWO) if two else set()
    for line in open(os.path.join(SRC, "xwordlist.dict"), encoding="utf-8", errors="ignore"):
        p = line.strip().split(";")
        if len(p) != 2:
            continue
        w = p[0].lower()
        try:
            s = int(p[1])
        except ValueError:
            continue
        if s >= cutoff and re.fullmatch(r"[a-z]{3,21}", w) and not any(b in w for b in BAD_SUBSTR):
            ws.add(w)
    ws -= theme
    open(os.path.join("wordlists", name), "w").write("\n".join(sorted(ws)) + "\n")
    print(name, len(ws))
