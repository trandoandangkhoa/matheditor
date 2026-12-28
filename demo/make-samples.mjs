// Writes the sample Word files the trial site offers. Run before the build: npm run demo.
import { mkdirSync, writeFileSync } from "node:fs";
import { sampleFile, wordSamples } from "../lib/word-samples.ts";

const folder = new URL("./public/mau/", import.meta.url);
mkdirSync(folder, { recursive: true });
const samples = await wordSamples();
for (const sample of samples) writeFileSync(new URL(sample.file, folder), await sampleFile(sample));
// GitHub Pages hides folders that start with "_" (Next.js has one) unless this file is there.
writeFileSync(new URL("./public/.nojekyll", import.meta.url), "");
console.log(`${samples.length} sample files`);
