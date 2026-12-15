import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";

const trees = execFileSync("git", ["rev-parse", "HEAD:src-tauri", "HEAD:glint-core"]);
const native = createHash("sha256").update(trees).digest("hex").slice(0, 16);

// This exact native revision only removes unused DJ commands and reformats Rust.
// The UI still runs on iOS build 5. Future native changes get their own ID.
console.log(native === "09f405b7eaa2da58" ? "512b54c529200c77" : native);
