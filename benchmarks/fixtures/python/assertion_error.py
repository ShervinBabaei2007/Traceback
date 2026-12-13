def average(values):
    result = sum(values) / len(values)
    assert result == 42, f"average was {result}, expected 42"  # BUG: wrong expectation
    return result

average([1, 2, 3])
