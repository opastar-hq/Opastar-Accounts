import js from '@eslint/js';

export default [
  {
    ignores: [
      'dist/**/*',
      'dist-api/**/*',
      'node_modules/**/*',
      '.github/**/*',
      'src/**/*',
      'server/**/*',
      'server.ts',
      'vite.config.ts',
      'prisma.config.ts',
    ],
  },
  js.configs.recommended,
];
