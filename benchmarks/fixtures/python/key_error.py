def city(config):
    return config["city"]  # BUG: the key may be missing

print(city({"name": "traceback"}))
