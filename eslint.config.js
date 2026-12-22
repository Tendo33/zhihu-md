import js from '@eslint/js';
import globals from 'globals';
import eslintComments from '@eslint-community/eslint-plugin-eslint-comments';

const NODE_FILES = [
  'scripts/**/*.js',
  'scripts/**/*.mjs',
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
  // 架构分层边界：lib 为共享基础层；background / content / popup / options / welcome 入口层互不反向依赖
  {
    files: ['lib/**/*.js'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['../background/*', '../content/*', '../popup/*', '../options/*', '../welcome/*', '../offscreen/*'],
              message: 'lib 不能反向依赖 background/content/popup/options/welcome/offscreen',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['popup/**/*.js', 'options/**/*.js', 'welcome/**/*.js'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['../background/*', '../content/*'],
              message: 'UI 页面不能直接 import background 或 content，共享逻辑放 lib/',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['content/**/*.js'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['../background/*', '../../background/*', '../popup/*', '../../popup/*', '../options/*', '../../options/*', '../welcome/*', '../../welcome/*'],
              message: 'content 不能直接 import background 或 UI 页面',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['background/**/*.js'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['../content/*', '../popup/*', '../options/*', '../welcome/*'],
              message: 'background 不能直接 import content 或 UI 页面',
            },
          ],
        },
      ],
    },
  },
];
