function greet() {
  return message; // BUG: message is never defined
}

console.log(greet());
