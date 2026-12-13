def label(count):
    return "Items: " + count  # BUG: count is an int, not a string

print(label(3))
