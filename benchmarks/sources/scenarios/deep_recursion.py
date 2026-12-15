
import sys
sys.setrecursionlimit(60)

def deep(n):
    return deep(n + 1)

deep(0)
