def compute(total, count):
    return total / count  # BUG: count can be zero

print(compute(10, 0))
