def shout(text):
    return text.upper()  # BUG: text can be None

print(shout(None))
