def read_config():
    with open("settings.yaml") as f:  # BUG: this file does not exist
        return f.read()

read_config()
