// Launcher helper: exit 0 if port 3000 is free, 1 if something is already using it.
import net from "node:net";
const s = net.createServer().once("error", () => process.exit(1)).once("listening", () => s.close(() => process.exit(0)));
s.listen(Number(process.argv[2] || 3000), "127.0.0.1");
