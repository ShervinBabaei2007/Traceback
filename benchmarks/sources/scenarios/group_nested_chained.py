
def leaf():
    raise KeyError("missing")

def mid():
    try:
        leaf()
    except KeyError as exc:
        raise ValueError("converted") from exc

try:
    mid()
except ValueError as exc:
    raise RuntimeError("outer") from exc
