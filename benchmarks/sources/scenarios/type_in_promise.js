
Promise.resolve().then(() => {
  const obj = null;
  return obj.missing;
});
