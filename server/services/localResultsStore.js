import { mkdir, readFile, writeFile } from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DATA_DIR = path.resolve(__dirname, '..', 'data');
const RESULTS_FILE = path.join(DATA_DIR, 'interview-results.json');

export async function saveInterviewResult(result) {
  await mkdir(DATA_DIR, { recursive: true });
  const results = await readResults();
  const nextResults = [result, ...results].slice(0, 250);
  await writeFile(RESULTS_FILE, JSON.stringify(nextResults, null, 2), 'utf8');
  return result;
}

export async function readResults() {
  try {
    const content = await readFile(RESULTS_FILE, 'utf8');
    const parsed = JSON.parse(content);
    return Array.isArray(parsed) ? parsed : [];
  } catch (error) {
    if (error.code === 'ENOENT') return [];
    throw error;
  }
}
