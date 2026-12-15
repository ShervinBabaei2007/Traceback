
def inner():
    raise ValueError("first failure")

def outer():
    try:
        inner()
    except ValueError as exc:
        raise TypeError("second failure") from exc

outer()
