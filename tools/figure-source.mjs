#!/usr/bin/env node
import { extname, resolve } from "node:path";
import { readFile } from "node:fs/promises";
import { replaceFile } from "../lib/atomic-write.js";
import { readFigureSource, stampFigureSource } from "../lib/figure-source.js";

const [figure, script, ...extra] = process.argv.slice(2);
const format = figure && extname(figure).slice(1).toLowerCase();
if ((format !== "png" && format !== "svg") || extra.length) {
  console.error("Usage: dsh-figure-source FIGURE.png|FIGURE.svg [workspace/relative/plot.py|plot.R]");
  process.exit(2);
}
const path = resolve(figure);
const bytes = await readFile(path);
if (script === undefined) {
  const origin = readFigureSource(bytes, format);
  if (origin) console.log(origin);
  else process.exitCode = 1;
} else {
  await replaceFile(path, stampFigureSource(bytes, format, script), 0o666);
}
