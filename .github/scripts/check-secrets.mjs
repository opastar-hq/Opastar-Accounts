import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();

const SKIP_DIRS = new Set([
  '.git',
  '.aistudio',
  'node_modules',
  'dist',
  'build',
  'coverage',
  '.vite',
]);

const TEXT_EXTENSIONS = new Set([
  '.ts',
  '.tsx',
  '.js',
  '.jsx',
  '.mjs',
  '.cjs',
  '.json',
  '.yml',
  '.yaml',
  '.md',
  '.html',
  '.css',
  '.txt',
  '.example',
]);

const FORBIDDEN_FILENAMES = new Set([
  '.env',
  '.env.local',
  '.env.development',
  '.env.staging',
  '.env.production',
  'service-account.json',
  'firebase-adminsdk.json',
  'credentials.json',
]);

const FORBIDDEN_EXTENSIONS = new Set(['.pem', '.key', '.p12', '.pfx']);

const REQUIRED_GITIGNORE_ENTRIES = [
  '.env',
  '.env.*',
  '!.env.example',
  'credentials/',
  'secrets/',
  '*.pem',
  '*.key',
  '*.p12',
  '*.pfx',
  'node_modules/',
  'dist/',
  'build/',
  'coverage/',
  '.DS_Store',
  'Thumbs.db',
  '*.log',
];

// Build regex patterns dynamically so this audit script does not trigger itself.
const SECRET_RULES = [
  {
    name: 'Google / Firebase API Key',
    regex: new RegExp(['AIza', '[0-9A-Za-z_-]{35}'].join(''), 'g'),
  },
  {
    name: 'GitHub Personal Access Token',
    regex: new RegExp(['gh[pousr]_', '[0-9A-Za-z]{36,}'].join(''), 'g'),
  },
  {
    name: 'GitHub Fine-Grained PAT',
    regex: new RegExp(['github_pat_', '[0-9A-Za-z_]{22,}'].join(''), 'g'),
  },
  {
    name: 'AWS Access Key ID',
    regex: new RegExp(['AKIA', '[0-9A-Z]{16}'].join(''), 'g'),
  },
  {
    name: 'Stripe / Provider Secret Key',
    regex: new RegExp(['(?:sk_live_|sk_test_|rk_live_|sk-proj-)', '[0-9A-Za-z_-]{16,}'].join(''), 'g'),
  },
  {
    name: 'Slack Token',
    regex: new RegExp(['xox[baprs]-', '[0-9A-Za-z-]{10,}'].join(''), 'g'),
  },
  {
    name: 'Private Key Block',
    regex: new RegExp(['-----BEGIN ', '(?:RSA |EC |DSA |OPENSSH |PGP )?PRIVATE KEY-----'].join(''), 'g'),
  },
  {
    name: 'Database Connection String with Password',
    regex: new RegExp(
      ['(?:postgres(?:ql)?|mongodb(?:\\+srv)?|mysql|redis)://', '[^\\s:/@]+:[^\\s@]+@[^\\s/]+'].join(''),
      'gi'
    ),
  },
];

const SENSITIVE_FRONTEND_VAR_REGEX = new RegExp(
  [
    '\\b(?:VITE_|NEXT_PUBLIC_)',
    '[A-Z0-9_]*',
    '(?:SECRET|PRIVATE|PASSWORD|PASS|ADMIN|SERVICE_ACCOUNT|JWT|SIGNING|SMTP|DATABASE_URL|CONNECTION_STRING|CLIENT_SECRET|PRIVATE_KEY|API_TOKEN|AUTH_TOKEN)',
    '[A-Z0-9_]*\\b',
  ].join(''),
  'g'
);

const errors = [];

function walk(dir, results = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (SKIP_DIRS.has(entry.name)) continue;
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walk(fullPath, results);
    } else if (entry.isFile()) {
      results.push(fullPath);
    }
  }
  return results;
}

// 1. Verify .gitignore protections
const gitignorePath = path.join(ROOT, '.gitignore');
if (!fs.existsSync(gitignorePath)) {
  errors.push('.gitignore file is missing.');
} else {
  const gitignoreLines = new Set(
    fs
      .readFileSync(gitignorePath, 'utf8')
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line && !line.startsWith('#'))
  );
  for (const required of REQUIRED_GITIGNORE_ENTRIES) {
    if (!gitignoreLines.has(required)) {
      errors.push(`.gitignore is missing required protection rule: ${required}`);
    }
  }
}

// 2. Scan workspace files
const files = walk(ROOT);
for (const fullPath of files) {
  const relPath = path.relative(ROOT, fullPath).replace(/\\/g, '/');
  const baseName = path.basename(fullPath);
  const ext = path.extname(fullPath).toLowerCase();

  if (FORBIDDEN_FILENAMES.has(baseName) || FORBIDDEN_EXTENSIONS.has(ext)) {
    errors.push(`Forbidden credential or environment file detected in workspace: ${relPath}`);
    continue;
  }

  if (baseName.startsWith('.env.') && baseName !== '.env.example') {
    errors.push(`Forbidden non-example environment file detected in workspace: ${relPath}`);
    continue;
  }

  if (!TEXT_EXTENSIONS.has(ext) && baseName !== '.gitignore' && baseName !== '.env.example') {
    continue;
  }

  // Skip scanning the audit script itself, generated serverless bundle, and gitignored AI Studio Firebase applet config
  if (
    relPath === '.github/scripts/check-secrets.mjs' ||
    relPath === 'api/_app.cjs' ||
    relPath === 'firebase-applet-config.json'
  ) {
    continue;
  }

  const content = fs.readFileSync(fullPath, 'utf8');
  const lines = content.split(/\r?\n/);

  lines.forEach((line, index) => {
    const lineNum = index + 1;

    for (const rule of SECRET_RULES) {
      rule.regex.lastIndex = 0;
      if (rule.regex.test(line)) {
        errors.push(`Potential secret detected (${rule.name}) at ${relPath}:${lineNum}`);
      }
    }

    if (
      relPath.startsWith('src/') ||
      relPath === 'index.html' ||
      relPath === '.env.example' ||
      relPath === 'vite.config.ts'
    ) {
      SENSITIVE_FRONTEND_VAR_REGEX.lastIndex = 0;
      const match = line.match(SENSITIVE_FRONTEND_VAR_REGEX);
      if (match && !line.trim().startsWith('#') && !line.trim().startsWith('//')) {
        errors.push(
          `Forbidden public-prefixed sensitive variable (${match[0]}) at ${relPath}:${lineNum}`
        );
      }
    }

    if (relPath.startsWith('src/') && /\bprocess\.env\b/.test(line)) {
      errors.push(`Server-only process.env reference inside client src/ at ${relPath}:${lineNum}`);
    }
  });

  if (ext === '.json' && /"type"\s*:\s*"service_account"/.test(content) && /"private_key"\s*:/.test(content)) {
    errors.push(`Firebase/GCP service account JSON detected at ${relPath}`);
  }
}

// 3. Verify .env.example contains no populated secrets
const envExamplePath = path.join(ROOT, '.env.example');
if (fs.existsSync(envExamplePath)) {
  const envLines = fs.readFileSync(envExamplePath, 'utf8').split(/\r?\n/);
  envLines.forEach((line, index) => {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) return;
    const eqIndex = trimmed.indexOf('=');
    if (eqIndex === -1) return;
    const key = trimmed.slice(0, eqIndex).trim();
    const rawVal = trimmed.slice(eqIndex + 1).trim().replace(/^["']|["']$/g, '');
    const isSecretKey = /(KEY|SECRET|TOKEN|PASSWORD|PASS|PRIVATE)/i.test(key);
    const isSafePlaceholder =
      !rawVal || rawVal.startsWith('MY_') || rawVal.startsWith('YOUR_') || rawVal.startsWith('<');
    if (isSecretKey && !isSafePlaceholder) {
      errors.push(`.env.example contains a non-placeholder value for ${key} at line ${index + 1}`);
    }
  });
}

if (errors.length > 0) {
  console.error('Opastar security check failed:');
  for (const err of errors) {
    console.error(` - ${err}`);
  }
  process.exit(1);
}

console.log(`Opastar security check passed (${files.length} workspace files verified).`);
