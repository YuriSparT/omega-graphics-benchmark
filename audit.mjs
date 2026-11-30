const allowed = new Set([".github/workflows/ci.yml", ".gitignore", "AUDIT.md", "CHANGELOG.md", "CONTRIBUTING.md", "LICENSE", "README.md", "SECURITY.md", "THIRD_PARTY_NOTICES.md", "audit.mjs", "index.html", "package.json", "src/analysis.js", "src/app.js", "src/metrics.js", "src/renderers.js", "src/report.js", "src/runner.js", "src/scene.js", "src/scheduling.js", "src/shaders.js", "src/storage.js", "src/workloads.js", "style.css", "test/metrics.test.js", "test/scene.test.js", "test/v020.test.js", "test/v021.test.js"]);

import { readdirSync,readFileSync } from "node:fs";
import { join } from "node:path";

const findings=[];
const directories=new Set(["src","test",".github",".github/workflows"]);

const patterns=[
  /-----BEGIN [A-Z ]+PRIVATE KEY-----/,
  /\bsk-[A-Za-z0-9_-]{24,}/,
  /\bAKIA[A-Z0-9]{16}/,
  /\bgh[pousr]_[A-Za-z0-9_]{20,}/,
  /[A-Z]:[\\/]Users[\\/]/i,
  /\/(?:home|Users)\/[^/\s]+/i
];

const seen=new Set();

function inspect(directory=".",prefix="") {
  for(const entry of readdirSync(directory,{withFileTypes:true})) {
    const relative=prefix+entry.name;
    const path=join(directory,entry.name);

    if(entry.isSymbolicLink()) {
      findings.push("Unexpected symbolic link: "+relative);
      continue;
    }

    if(relative===".git") {
      console.log("Existing Git metadata requires separate owner review.");
      continue;
    }

    if(entry.isDirectory()) {
      if(!directories.has(relative)) {
        findings.push("Unexpected directory: "+relative);
      } else {
        inspect(path,relative+"/");
      }
      continue;
    }

    if(!allowed.has(relative)) {
      findings.push("Unexpected file: "+relative);
      continue;
    }

    seen.add(relative);

    const source=readFileSync(path,"utf8");

    if(patterns.some(p=>p.test(source))) {
      findings.push("Potential secret or private path: "+relative);
    }
  }
}

inspect();

for(const file of allowed) {
  if(!seen.has(file)) findings.push("Missing file: "+file);
}

const manifest=JSON.parse(readFileSync("package.json","utf8"));

if(
  manifest.name!=="omega-graphics-benchmark" ||
  manifest.version!=="0.2.1" ||
  manifest.private!==true ||
  manifest.license!=="MIT"
) findings.push("Unexpected project manifest");

for(const type of [
  "dependencies","devDependencies","optionalDependencies",
  "peerDependencies"
]) {
  if(Object.keys(manifest[type]||{}).length) {
    findings.push("Dependency review required: "+type);
  }
}

if(findings.length) {
  console.error(findings.join("\n"));
  process.exitCode=1;
} else {
  console.log("Static audit passed for the checks performed.");
  console.log("No declared package dependencies.");
  console.log("Manual security and IP review is still required.");
}
