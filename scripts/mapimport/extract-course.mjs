#!/usr/bin/env node
// Development-only extractor for local UDK course metadata. Usage: node scripts/mapimport/extract-course.mjs <input.udk> [--out course.json] [--verbose]. Never reads mesh or texture payloads.

import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Package } from './lib/ue3-package.mjs';
import { extractCheckpoints, extractSpawnPoints } from './lib/course-extract.mjs';

const MAX_OUTPUT_BYTES = 2 * 1024 * 1024; // 2MB — generous headroom above the expected low-KB output;
// tripping this is a signal something is badly wrong (e.g. a future edit accidentally serializing raw
// bytes), not a limit real course data should ever approach.

function parseArgs(argv) {
  const args = { input: null, out: null, verbose: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--verbose' || a === '-v') args.verbose = true;
    else if (a === '--out' || a === '-o') args.out = argv[++i];
    else if (!a.startsWith('-') && args.input === null) args.input = a;
    else throw new Error(`unrecognized argument: ${a}`);
  }
  if (!args.input) {
    throw new Error('usage: node extract-course.mjs <input.udk> [--out course.json] [--verbose]');
  }
  return args;
}

// Design invariant #1 (see header): reject anything that looks like a remote reference before doing
// any I/O at all. A bare Windows drive-letter path ("C:\...") also parses as a URL by the WHATWG URL
// grammar (scheme "c:"), so this only rejects *known network schemes*, not local absolute paths.
function assertLocalPathOnly(input) {
  try {
    const url = new URL(input);
    if (['http:', 'https:', 'ftp:', 'file:'].includes(url.protocol)) {
      throw new Error(`refusing to treat "${input}" as a network/URL reference — this tool only reads local files you already have`);
    }
  } catch (err) {
    if (err instanceof Error && err.message.startsWith('refusing to treat')) throw err;
    // not parseable as a URL at all -> definitely a plain local path, nothing to reject
  }
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  assertLocalPathOnly(args.input);
  const inputPath = resolve(args.input);

  const fileBytes = readFileSync(inputPath); // local disk read only — no fetch/http anywhere in this tool
  const fileSizeBytes = fileBytes.length;
  if (args.verbose) console.error(`[extract-course] read ${inputPath} (${fileSizeBytes.toLocaleString()} bytes)`);

  const pkg = new Package(fileBytes);
  if (args.verbose) {
    console.error(
      `[extract-course] parsed: ${pkg.names.length} names, ${pkg.imports.length} imports, ${pkg.exports.length} exports`,
    );
  }

  const actors = pkg.levelActors();
  if (args.verbose) console.error(`[extract-course] ${actors.length} level actors`);

  const spawnPoints = extractSpawnPoints(pkg, actors);
  const checkpointResult = extractCheckpoints(pkg, actors);

  const confidence = computeConfidence(checkpointResult);

  const report = {
    sourceFile: inputPath,
    extractedAt: new Date().toISOString(),
    fileSizeBytes,
    confidence,
    conventionDetected: checkpointResult.conventionDetected,
    spawnPoints,
    checkpoints: checkpointResult.checkpoints,
    orderValidation: checkpointResult.orderValidation,
    unresolvedCheckpointCandidates: checkpointResult.unresolvedCheckpointCandidates,
    namedVariableHints: checkpointResult.namedVariableHints,
    warnings: checkpointResult.warnings,
  };

  const json = JSON.stringify(report, null, 2);

  // Design invariant #3 (see header): a course-layout-only extractor's output has no structural reason
  // to ever approach megabyte scale (a few dozen checkpoints/spawn points is, at most, a few KB of
  // JSON). If it did, that would mean something (e.g. an accidental raw-buffer dump) violated
  // invariant #2 above — fail loudly rather than silently writing a huge file.
  const outputBytes = Buffer.byteLength(json, 'utf8');
  if (outputBytes > MAX_OUTPUT_BYTES) {
    throw new Error(
      `output is ${outputBytes.toLocaleString()} bytes, exceeding the ${MAX_OUTPUT_BYTES.toLocaleString()}-byte ` +
        'sanity cap for a course-layout-only extractor — this strongly suggests mesh/texture/material data ' +
        'leaked into the output; refusing to write it',
    );
  }

  if (args.out) {
    writeFileSync(args.out, json);
    console.error(`[extract-course] wrote ${args.out} (${outputBytes.toLocaleString()} bytes)`);
  } else {
    process.stdout.write(json + '\n');
  }

  console.error(
    `[extract-course] confidence=${confidence} convention=${checkpointResult.conventionDetected ?? 'none'} ` +
      `checkpoints=${checkpointResult.checkpoints.length} spawnPoints=${spawnPoints.length} ` +
      `unresolvedCandidates=${checkpointResult.unresolvedCheckpointCandidates.length} warnings=${checkpointResult.warnings.length}`,
  );
}

function computeConfidence(result) {
  if (!result.conventionDetected) {
    return result.unresolvedCheckpointCandidates.length > 0 ? 'low' : 'unresolved';
  }
  const fullyResolved = result.unresolvedFlagCount === 0 && result.checkpoints.length === result.flagsFound;
  const spatialOk = result.orderValidation?.applicable && result.orderValidation.corroborates;
  if (fullyResolved && spatialOk) return 'high';
  return 'partial';
}

try {
  main();
} catch (err) {
  console.error(`[extract-course] error: ${err.message}`);
  process.exitCode = 1;
}
