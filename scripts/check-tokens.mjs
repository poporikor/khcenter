import fs from "node:fs";
import path from "node:path";

const banned = /\b(?:text|bg|border|ring|from|to|via)-(?:gray|slate|zinc|stone|neutral)-\d{2,3}\b/;
const failures = [];

function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full);
    else if (/\.(tsx|ts|css)$/.test(entry.name)) {
      const lines = fs.readFileSync(full, "utf8").split("\n");
      lines.forEach((line, index) => {
        if (banned.test(line)) failures.push(`${full}:${index + 1}: ${line.trim()}`);
      });
    }
  }
}

walk("src");

if (failures.length > 0) {
  console.error("Sage Ivory token check failed: use ink/ivory/sage tokens, not default grays.");
  for (const failure of failures) console.error(failure);
  process.exit(1);
}

console.log("Sage Ivory token check passed");
