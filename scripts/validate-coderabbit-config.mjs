// Checks .coderabbit.yaml against CodeRabbit's published V2 schema.
//
// Why this exists: a broken .coderabbit.yaml does not fail a review. CodeRabbit
// falls back to its default settings and only mentions it in the review
// summary, so a typo could switch off every rule in this repository without
// anyone noticing. CI runs this script to make that a hard failure instead.
//
//   node scripts/validate-coderabbit-config.mjs            validate .coderabbit.yaml
//   node scripts/validate-coderabbit-config.mjs <file>     validate another file
//   node scripts/validate-coderabbit-config.mjs --update   refresh the vendored schema, then validate
//
// The schema is vendored (scripts/schema/coderabbit.v2.json) so the check is
// repeatable and works offline. Refreshing it is a maintenance-loop job.

import { readFile, writeFile } from 'node:fs/promises';
import { dirname, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import Ajv2020 from 'ajv/dist/2020.js';
import { parseDocument } from 'yaml';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const fileArgument = process.argv.slice(2).find((argument) => !argument.startsWith('--'));
const configPath = resolve(root, fileArgument ?? '.coderabbit.yaml');
/** The file's name as shown in messages. */
const label = relative(root, configPath) || configPath;
const schemaPath = resolve(root, 'scripts/schema/coderabbit.v2.json');
const schemaUrl = 'https://docs.coderabbit.ai/schema/schema.v2.json';

async function updateSchema() {
  const response = await fetch(schemaUrl);
  if (!response.ok) {
    throw new Error(`Could not download ${schemaUrl}: HTTP ${response.status}`);
  }
  const text = await response.text();
  JSON.parse(text); // Refuse to save something that is not JSON.
  await writeFile(schemaPath, text);
  console.log(`Updated ${schemaPath} from ${schemaUrl}`);
}

/** Line and column of a YAML node, for error messages. */
function locate(document, lineCounter, path) {
  const node = document.getIn(path, true);
  const offset = node?.range?.[0];
  if (offset === undefined) return '';
  const { line, col } = lineCounter(offset);
  return `:${line}:${col}`;
}

function makeLineCounter(text) {
  const starts = [0];
  for (let i = 0; i < text.length; i++) {
    if (text[i] === '\n') starts.push(i + 1);
  }
  return (offset) => {
    let line = 0;
    while (line + 1 < starts.length && starts[line + 1] <= offset) line++;
    return { line: line + 1, col: offset - starts[line] + 1 };
  };
}

/** Turns a JSON pointer such as /reviews/tools/eslint into YAML path segments. */
function pointerToPath(pointer) {
  return pointer
    .split('/')
    .slice(1)
    .map((part) => part.replace(/~1/g, '/').replace(/~0/g, '~'))
    .map((part) => (/^\d+$/.test(part) ? Number(part) : part));
}

async function validate() {
  const text = await readFile(configPath, 'utf8');
  const lineCounter = makeLineCounter(text);
  const problems = [];

  if (!text.startsWith(`# yaml-language-server: $schema=`)) {
    problems.push(
      `${label}:1:1 first line must be the "# yaml-language-server: $schema=..." comment`,
    );
  }

  // Duplicate keys are errors: the later one would silently win.
  const document = parseDocument(text, { uniqueKeys: true, prettyErrors: true });
  for (const error of document.errors) {
    const where = error.linePos?.[0];
    const position = where ? `:${where.line}:${where.col}` : '';
    problems.push(`${label}${position} ${error.message.split('\n')[0]}`);
  }
  if (problems.length === 0) {
    const config = document.toJS();
    if (config === null || typeof config !== 'object' || Array.isArray(config)) {
      problems.push(`${label}:1:1 the file must contain a mapping of settings`);
    } else {
      if ('version' in config) {
        problems.push(
          `${label}${locate(document, lineCounter, ['version'])} remove "version": a V2 file has no version key`,
        );
      }
      const schema = JSON.parse(await readFile(schemaPath, 'utf8'));
      const ajv = new Ajv2020({ allErrors: true, strict: false });
      const check = ajv.compile(schema);
      if (!check(config)) {
        for (const error of check.errors ?? []) {
          const path = pointerToPath(error.instancePath);
          const extra =
            error.keyword === 'additionalProperties'
              ? ` ("${error.params.additionalProperty}")`
              : error.keyword === 'enum'
                ? ` (${error.params.allowedValues.join(', ')})`
                : '';
          const name = error.instancePath === '' ? '(top level)' : path.join('.');
          problems.push(
            `${label}${locate(document, lineCounter, path)} ${name}: ${error.message}${extra}`,
          );
        }
      }
    }
  }

  if (problems.length > 0) {
    console.error(`${label} is not valid (${problems.length} problem(s)):`);
    for (const problem of problems) console.error(`  ${problem}`);
    process.exitCode = 1;
    return;
  }
  console.log(`${label} is valid against the CodeRabbit V2 schema.`);
}

if (process.argv.includes('--update')) {
  await updateSchema();
}
await validate();
