function describe(user) {
  return user.name; // BUG: user is null
}

console.log(describe(null));
