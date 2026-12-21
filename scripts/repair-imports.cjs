const fs = require('fs');
const path = require('path');

const root = path.resolve(
  process.argv[2] || 'Frontend/registerFrontEnd'
);

const apply = process.argv.includes('--apply');

const excluded = new Set([
  'node_modules',
  'dist',
  'build',
  '.git',
  'coverage'
]);

const extensions = [
  '', '.js', '.jsx', '.ts', '.tsx',
  '.mjs', '.cjs', '.json', '.css',
  '.scss', '.svg', '.png', '.webp'
];

const files = [];

function walk(dir) {
  for (const entry of fs.readdirSync(dir, {
    withFileTypes: true
  })) {
    const full = path.join(dir, entry.name);

    if (entry.isDirectory()) {
      if (!excluded.has(entry.name)) walk(full);
    } else if (entry.isFile()) {
      files.push(full);
    }
  }
}

walk(root);

const fileSet = new Set(files);

const index = new Map();

for (const file of files) {
  const name = path.basename(file).toLowerCase();

  if (!index.has(name)) index.set(name, []);

  index.get(name).push(file);
}

function resolves(target) {
  return extensions.some(ext =>
    fileSet.has(target + ext)
  ) || extensions.some(ext =>
    fileSet.has(path.join(target, 'index' + ext))
  );
}

let repaired = 0;
let unresolved = 0;
let ambiguous = 0;
let modified = 0;

function repair(file, specifier) {
  if (!specifier.startsWith('.')) return specifier;

  const target = path.resolve(
    path.dirname(file),
    specifier
  );

  if (resolves(target)) return specifier;

  const name = path.basename(specifier);

  const names = path.extname(name)
    ? [name]
    : ['', '.js', '.jsx', '.ts', '.tsx', '.mjs', '.cjs']
        .map(ext => name + ext);

  const matches = [...new Set(
    names.flatMap(name =>
      index.get(name.toLowerCase()) || []
    )
  )];

  const display = path.relative(root, file);

  if (matches.length === 0) {
    console.log(`[MISSING] ${display}: ${specifier}`);
    unresolved++;
    return specifier;
  }

  if (matches.length > 1) {
    console.log(`[AMBIGUOUS] ${display}: ${specifier}`);

    for (const match of matches) {
      console.log('  - ' + path.relative(root, match));
    }

    ambiguous++;
    return specifier;
  }

  let relative = path.relative(
    path.dirname(file),
    matches[0]
  ).split(path.sep).join('/');

  if (!relative.startsWith('.')) {
    relative = './' + relative;
  }

  if (!path.extname(specifier)) {
    relative = relative.replace(
      /\.(jsx?|tsx?|mjs|cjs)$/,
      ''
    );
  }

  console.log(`[REPAIR] ${display}`);
  console.log(`  OLD: ${specifier}`);
  console.log(`  NEW: ${relative}`);

  repaired++;

  return relative;
}

for (const file of files) {
  if (!/\.(jsx?|tsx?|mjs|cjs|css|scss)$/.test(file)) {
    continue;
  }

  const original = fs.readFileSync(file, 'utf8');

  let updated = original;

  const pattern = /(\bfrom\s*|\bimport\s*\(\s*|\bimport\s+|\brequire\s*\(\s*|@import\s+)(['"])(\.[^'"\r\n]+)\2/g;

  updated = updated.replace(
    pattern,
    (full, prefix, quote, specifier) => {
      const fixed = repair(file, specifier);
      return prefix + quote + fixed + quote;
    }
  );

  if (updated !== original) {
    modified++;

    if (apply) {
      fs.writeFileSync(file, updated);
    }
  }
}

console.log('\n========== SUMMARY ==========');
console.log(`Mode: ${apply ? 'APPLY' : 'PREVIEW'}`);
console.log(`Files indexed: ${files.length}`);
console.log(`Imports repaired: ${repaired}`);
console.log(`Files affected: ${modified}`);
console.log(`Missing imports: ${unresolved}`);
console.log(`Ambiguous imports: ${ambiguous}`);

if (!apply) {
  console.log('\nPreview only. No files modified.');
}

if (unresolved || ambiguous) {
  process.exitCode = 1;
}
