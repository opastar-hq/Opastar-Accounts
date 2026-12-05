import js from '@eslint/js';

export default [
  {
    ignores: [
      'dist/**/*',
      'api/_app.cjs',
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
