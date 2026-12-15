
try:
    int("abc")
except ValueError as exc:
    exc.add_note("while parsing user config")
    raise
