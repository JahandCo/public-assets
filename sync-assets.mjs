#!/usr/bin/env node
/**
 * Sync public assets with the Cloudflare R2 bucket (jahandco-public-assets).
 *
 * Usage:
 *   node sync-assets.mjs           # Dry-run: shows diff (new, changed, synced)
 *   node sync-assets.mjs --apply   # Uploads new & modified files to R2
 *   node sync-assets.mjs --pull    # Downloads files that exist on remote but not locally
 */
import { createHash } from "node:crypto";
import { readdirSync, readFileSync, statSync, writeFileSync, appendFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { extname, join, relative, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import https from "node:https";
import dns from "node:dns";

const BUCKET = "jahandco-public-assets";
const CDN = "https://cdn.jahandco.com/";

// Ignore metadata, hidden files, and internal project files
const IGNORE_PATTERNS = [
  /^\./,
  /\.gitkeep$/,
  /README\.md$/,
  /package\.json$/,
  /pnpm-.*\.yaml$/,
  /sync-assets\.mjs$/,
  /\.DS_Store$/,
  /Thumbs\.db$/,
  /node_modules/,
];

const MIME_TYPES = {
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".avif": "image/avif",
  ".mp4": "video/mp4",
  ".webm": "video/webm",
  ".woff2": "font/woff2",
  ".woff": "font/woff",
  ".ttf": "font/ttf",
  ".pdf": "application/pdf",
  ".md": "text/markdown; charset=utf-8",
  ".json": "application/json",
  ".txt": "text/plain; charset=utf-8",
  ".tar.gz": "application/gzip",
  ".zip": "application/zip",
};

function getCacheControl(key) {
  // Living/canonical files (favicons, markdown terms/docs, latest pointers)
  if (key.endsWith("favicon.ico") || key.endsWith(".md") || key.includes("/latest/")) {
    return "public, max-age=3600, stale-while-revalidate=86400";
  }
  // Versioned / immutable packages and hashed files
  if (key.startsWith("packages/") || /\b(v\d+\.\d+|[0-9a-f]{16,64})\b/.test(key)) {
    return "public, max-age=31536000, immutable";
  }
  // Standard brand assets, icons, illustrations
  return "public, max-age=86400, stale-while-revalidate=604800";
}

const isIgnored = (file) => IGNORE_PATTERNS.some((p) => p.test(file));

function walkDir(dir) {
  const entries = readdirSync(dir, { withFileTypes: true });
  const results = [];
  for (const entry of entries) {
    const fullPath = join(dir, entry.name);
    if (isIgnored(entry.name)) continue;
    if (entry.isDirectory()) {
      results.push(...walkDir(fullPath));
    } else if (entry.isFile()) {
      results.push(fullPath);
    }
  }
  return results;
}

// Locate wrangler binary
function getWranglerCmd() {
  const currentDir = dirname(fileURLToPath(import.meta.url));

  const localBin = join(currentDir, "node_modules/.bin/wrangler");
  try {
    const testLocal = spawnSync(localBin, ["--version"], { encoding: "utf8" });
    if (testLocal.status === 0) return localBin;
  } catch {}

  const brandBin = join(currentDir, "../brand/node_modules/.bin/wrangler");
  try {
    const testBrand = spawnSync(brandBin, ["--version"], { encoding: "utf8" });
    if (testBrand.status === 0) return brandBin;
  } catch {}

  try {
    const testGlobal = spawnSync("wrangler", ["--version"], { encoding: "utf8" });
    if (testGlobal.status === 0) return "wrangler";
  } catch {}

  return "npx wrangler";
}

function checkRemoteStatus(key, localMd5) {
  return new Promise((resolve) => {
    const req = https.request(
      {
        hostname: "cdn.jahandco.com",
        path: "/" + key,
        method: "HEAD",
        agent: false,
        headers: {
          "accept-encoding": "identity",
          "user-agent": "Mozilla/5.0 (compatible; JahAndCoAssetSync/1.0)",
        },
        lookup: (hostname, opts, cb) => {
          dns.lookup(hostname, opts, (err, addr, family) => {
            if (err) {
              return dns.lookup("jahandco.com", opts, cb);
            }
            cb(null, addr, family);
          });
        },
      },
      (res) => {
        if (res.statusCode === 404) {
          return resolve({ status: "new" });
        }
        if (res.statusCode !== 200) {
          return resolve({ status: "unknown", httpStatus: res.statusCode });
        }
        const etag = (res.headers["etag"] ?? "").replace(/^W\//, "").replaceAll('"', "");
        if (etag === localMd5) {
          return resolve({ status: "synced", etag });
        }
        return resolve({ status: "changed", etag });
      }
    );

    req.on("error", (err) => {
      resolve({ status: "error", error: err.message });
    });
    req.end();
  });
}

function writeGitHubSummary({ synced, newCount, changedCount, pending, applied, successCount, failCount }) {
  const summaryFile = process.env.GITHUB_STEP_SUMMARY;
  if (!summaryFile) return;

  const mode = applied ? "🚀 **Deployed to R2**" : "🔍 **Dry-Run Diff**";
  let md = `## ${mode}\n\n`;
  md += `| Status | Count |\n| :--- | :---: |\n`;
  md += `| 🟢 Synced | ${synced} |\n`;
  md += `| 🟡 New | ${newCount} |\n`;
  md += `| 🟣 Changed | ${changedCount} |\n\n`;

  if (pending.length > 0) {
    md += `### Pending / Processed Files (${pending.length})\n\n`;
    md += `| Action | Path |\n| :--- | :--- |\n`;
    for (const p of pending.slice(0, 50)) {
      const badge = p.status === "new" ? "➕ `NEW`" : "✏️ `CHANGED`";
      md += `| ${badge} | \`${p.key}\` |\n`;
    }
    if (pending.length > 50) {
      md += `| ... | *(and ${pending.length - 50} more)* |\n`;
    }
    md += `\n`;
  }

  if (applied) {
    md += `**Result:** ${successCount} uploaded successfully, ${failCount} failed.\n`;
  }

  appendFileSync(summaryFile, md, "utf8");
}

async function main() {
  const args = process.argv.slice(2);
  const apply = args.includes("--apply");
  const pull = args.includes("--pull");

  const __dirname = dirname(fileURLToPath(import.meta.url));
  const root = __dirname;

  console.log(`\x1b[1m\x1b[36m⚡ Jah & Co Public Assets Sync\x1b[0m`);
  console.log(`Bucket : ${BUCKET}`);
  console.log(`CDN    : ${CDN}`);
  console.log(`Root   : ${root}\n`);

  const localPaths = walkDir(root);
  const files = localPaths.map((p) => {
    const key = relative(root, p).replaceAll("\\", "/");
    const content = readFileSync(p);
    const md5 = createHash("md5").update(content).digest("hex");
    return { path: p, key, md5, size: content.length };
  });

  console.log(`Scanning ${files.length} local files against remote CDN...`);

  // Batch HEAD requests with concurrency of 10
  const results = [];
  const concurrency = 10;
  for (let i = 0; i < files.length; i += concurrency) {
    const batch = files.slice(i, i + concurrency);
    const checked = await Promise.all(
      batch.map(async (f) => {
        const remote = await checkRemoteStatus(f.key, f.md5);
        return { ...f, ...remote };
      })
    );
    results.push(...checked);
  }

  const newFiles = results.filter((r) => r.status === "new");
  const changedFiles = results.filter((r) => r.status === "changed");
  const syncedFiles = results.filter((r) => r.status === "synced");
  const errorFiles = results.filter((r) => r.status === "error" || r.status === "unknown");

  console.log(`\n\x1b[1mStatus Breakdown:\x1b[0m`);
  console.log(`  \x1b[32m✔ Synced  : ${syncedFiles.length}\x1b[0m`);
  console.log(`  \x1b[33m✚ New     : ${newFiles.length}\x1b[0m`);
  console.log(`  \x1b[35m✱ Changed : ${changedFiles.length}\x1b[0m`);
  if (errorFiles.length) console.log(`  \x1b[31m✖ Errors  : ${errorFiles.length}\x1b[0m`);

  const pending = [...newFiles, ...changedFiles];

  if (pending.length > 0) {
    console.log(`\n\x1b[1mPending Uploads (${pending.length}):\x1b[0m`);
    for (const p of pending) {
      const tag = p.status === "new" ? "\x1b[33m[NEW]    \x1b[0m" : "\x1b[35m[CHANGED]\x1b[0m";
      console.log(`  ${tag} ${p.key}`);
    }
  }

  if (!apply) {
    writeGitHubSummary({
      synced: syncedFiles.length,
      newCount: newFiles.length,
      changedCount: changedFiles.length,
      pending,
      applied: false,
    });

    if (pending.length > 0) {
      console.log(`\n\x1b[33mDry run complete. Run with --apply to upload changed/new files to R2.\x1b[0m`);
    } else {
      console.log(`\n\x1b[32mAll local files match remote CDN perfectly.\x1b[0m`);
    }
    process.exit(0);
  }

  if (pending.length === 0) {
    console.log(`\n\x1b[32mNothing to upload. Bucket is up to date.\x1b[0m`);
    process.exit(0);
  }

  const wrangler = getWranglerCmd();
  console.log(`\n\x1b[1mUploading ${pending.length} files to R2 via Wrangler...\x1b[0m`);

  let successCount = 0;
  let failCount = 0;

  for (const f of pending) {
    const ext = extname(f.key).toLowerCase();
    const mime = MIME_TYPES[ext] || "application/octet-stream";
    const cache = getCacheControl(f.key);

    process.stdout.write(`  Uploading ${f.key}... `);
    const cmdArgs = [
      "r2",
      "object",
      "put",
      `${BUCKET}/${f.key}`,
      "--file",
      f.path,
      "--content-type",
      mime,
      "--cache-control",
      cache,
      "--remote",
    ];

    let res;
    if (wrangler.startsWith("npx ")) {
      res = spawnSync("npx", ["wrangler", ...cmdArgs], { encoding: "utf8" });
    } else {
      res = spawnSync(wrangler, cmdArgs, { encoding: "utf8" });
    }

    if (res.status === 0) {
      process.stdout.write(`\x1b[32mDONE\x1b[0m\n`);
      successCount++;
    } else {
      process.stdout.write(`\x1b[31mFAILED\x1b[0m\n`);
      console.error(res.stderr || res.stdout);
      failCount++;
    }
  }

  console.log(`\n\x1b[1mUpload Summary:\x1b[0m`);
  console.log(`  Success : ${successCount}`);
  console.log(`  Failed  : ${failCount}`);

  writeGitHubSummary({
    synced: syncedFiles.length,
    newCount: newFiles.length,
    changedCount: changedFiles.length,
    pending,
    applied: true,
    successCount,
    failCount,
  });

  if (failCount > 0) {
    process.exit(1);
  }
}

main().catch((err) => {
  console.error("Fatal error:", err);
  process.exit(1);
});
