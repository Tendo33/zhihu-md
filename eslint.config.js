import js from '@eslint/js';
import globals from 'globals';
import eslintComments from '@eslint-community/eslint-plugin-eslint-comments';

const NODE_FILES = [
  'scripts/**/*.js',
  'scripts/**/*.mjs',
  'mcp/**/*.js',
  'tools/**/*.mjs',
];

export default [
  {
    ignores: [
      'dist/**',
      'dist-firefox/**',
      'build/**',
      'node_modules/**',
      'lib/vendor/**',
      '**/*.min.js',
    ],
  },
  js.configs.recommended,
  {
    languageOptions: {
      ecmaVersion: 'latest',
      sourceType: 'module',
    },
    plugins: {
      '@eslint-community/eslint-comments': eslintComments,
    },
    rules: {
      'no-unused-vars': [
        'warn',
        {
          args: 'none',
          caughtErrors: 'none',
        },
      ],
      'no-warning-comments': [
        'error',
        {
          terms: [
            'fixme',
            'hack',
            'xxx',
            'workaround',
            '临时方案',
            '权宜',
          ],
          location: 'start',
        },
      ],
      '@eslint-community/eslint-comments/no-unlimited-disable': 'error',
      '@eslint-community/eslint-comments/require-description': [
        'error',
        {
          ignore: [
            'eslint-enable',
            'eslint-env',
            'exported',
            'global',
            'globals',
          ],
        },
      ],
    },
  },
  {
    ignores: NODE_FILES,
    languageOptions: {
      globals: {
        ...globals.browser,
        ...globals.webextensions,
        chrome: 'readonly',
        __ZHIHU_MD_CONTENT_CSS__: 'readonly',
      },
    },
  },
  {
    files: NODE_FILES,
    languageOptions: {
      globals: {
        ...globals.node,
      },
    },
  },
  {
    files: ['scripts/e2e-*.js', 'scripts/e2e-*.mjs'],
    languageOptions: {
      globals: {
        ...globals.node,
        ...globals.browser,
        chrome: 'readonly',
      },
    },
  },
];
