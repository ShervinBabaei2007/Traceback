
const net = require("net");
const sock = net.createConnection({ host: "127.0.0.1", port: 9 }, () => {});
sock.on("error", () => { throw new Error("should not happen"); });
// connect to a port nothing listens on; error is emitted asynchronously:
const s2 = net.createConnection({ host: "127.0.0.1", port: 9 });
s2.on("error", (err) => { console.error("GOT", err.code); process.exit(0); });
setTimeout(() => {}, 2000);
