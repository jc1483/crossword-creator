# Archive

Material kept for the record. Nothing in the app or the tests depends on files here except where noted.

- `theme/groups.txt`: the 22 theme families of the personal gift puzzle (the app's default families come from the
  same list). `theme/theme_words.txt`: the retired 27-group theme. `scripts/build_wordlists.py` reads it to keep theme
  words out of the native filler's word lists.
- `exports/user_run_*.json`: run exports from the web app, 22–24 December 2026 (named by date and time). The project
  history in `CLAUDE.md` analyses each one; the analysis scripts in `bench/fit_v3/` and `bench/analyze_export.py` read
  them, and some Node tests in `web/test/` use them as real-world input.
