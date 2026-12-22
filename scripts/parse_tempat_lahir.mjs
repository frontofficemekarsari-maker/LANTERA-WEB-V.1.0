import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');

const inputCsvPath = path.resolve(
  rootDir,
  process.argv[2] ||
    'public/assets/aistudio/master_tempat_lahir_514_kab_kota-v4_4ca1256c.csv'
);
const outputJsonPath = path.resolve(rootDir, 'src/constants/tempatLahirData.json');

const raw = fs.readFileSync(inputCsvPath, 'utf-8');
const lines = raw.split(/\r?\n/).filter((line) => line.trim().length > 0);

// Skip header row ("Kode,Tempat Lahir")
const seen = new Set();
const uniquePlaces = [];

for (let i = 1; i < lines.length; i += 1) {
  const line = lines[i];
  const commaIdx = line.indexOf(',');
  if (commaIdx < 0) continue;
  const place = line
    .slice(commaIdx + 1)
    .trim()
    .replace(/^"|"$/g, '')
    .trim();
  if (!place) continue;
  const normalizedKey = place.toLowerCase();
  if (seen.has(normalizedKey)) continue;
  seen.add(normalizedKey);
  uniquePlaces.push(place);
}

fs.mkdirSync(path.dirname(outputJsonPath), { recursive: true });
fs.writeFileSync(outputJsonPath, JSON.stringify(uniquePlaces, null, 2) + '\n', 'utf-8');

console.log(
  `Parsed ${lines.length - 1} rows -> ${uniquePlaces.length} unique tempat lahir saved to ${path.relative(rootDir, outputJsonPath)}`
);
