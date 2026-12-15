
const fs = require("fs");
async function run() {
  await fs.promises.readFile("/definitely/missing/file.txt");
}
run();
