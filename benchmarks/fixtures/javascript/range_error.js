function countdown(n) {
  return countdown(n - 1); // BUG: no base case
}

countdown(10);
