#!/usr/bin/env node
import { extname, resolve } from "node:path";
import { readFile, rename, rm, writeFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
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
  const output = stampFigureSource(bytes, format, script);
  const temporary = `${path}.${randomUUID()}.tmp`;
  try {
    await writeFile(temporary, output, { flag: "wx" });
    await rename(temporary, path);
  } finally {
    await rm(temporary, { force: true });
  }
}
