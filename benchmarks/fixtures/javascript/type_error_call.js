function run() {
  let helper; // BUG: never assigned a function
  helper();
}

run();
