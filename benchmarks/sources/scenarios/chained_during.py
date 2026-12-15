
try:
    int("abc")
except ValueError:
    raise RuntimeError("cleanup failed")
