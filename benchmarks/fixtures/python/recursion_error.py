import sys

def countdown(n):
    if n <= 0:
        return 0
    return countdown(n - 1)  # BUG: start value too deep for the limit

sys.setrecursionlimit(80)
print(countdown(10**9))
