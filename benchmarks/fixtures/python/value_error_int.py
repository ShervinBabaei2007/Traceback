def parse_age(raw):
    return int(raw)  # BUG: raw is not a valid number

print(parse_age("abc"))
