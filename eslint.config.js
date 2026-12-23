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
        'error',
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
  // 架构分层边界：lib 为共享基础层；background / content / offscreen / popup / options / welcome 入口层互不反向依赖
  {
    files: ['lib/**/*.js'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['**/background/*', '**/content/*', '**/popup/*', '**/options/*', '**/welcome/*', '**/offscreen/*'],
              message: 'lib 不能反向依赖 background/content/popup/options/welcome/offscreen',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['popup/**/*.js'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['**/background/*', '**/content/*', '**/offscreen/*', '**/options/*', '**/welcome/*'],
              message: 'popup 不能直接 import background/content/offscreen 或其他 UI 页面，共享逻辑放 lib/',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['options/**/*.js'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['**/background/*', '**/content/*', '**/offscreen/*', '**/popup/*', '**/welcome/*'],
              message: 'options 不能直接 import background/content/offscreen 或其他 UI 页面，共享逻辑放 lib/',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['welcome/**/*.js'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['**/background/*', '**/content/*', '**/offscreen/*', '**/popup/*', '**/options/*'],
              message: 'welcome 不能直接 import background/content/offscreen 或其他 UI 页面，共享逻辑放 lib/',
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
              group: ['**/background/*', '**/offscreen/*', '**/popup/*', '**/options/*', '**/welcome/*'],
              message: 'content 不能直接 import background/offscreen 或 UI 页面',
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
              group: ['**/content/*', '**/offscreen/*', '**/popup/*', '**/options/*', '**/welcome/*'],
              message: 'background 不能直接 import content/offscreen 或 UI 页面',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['offscreen/**/*.js'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['**/background/*', '**/content/*', '**/popup/*', '**/options/*', '**/welcome/*'],
              message: 'offscreen 只能依赖 lib/，不能反向依赖其他入口层',
            },
          ],
        },
      ],
    },
  },
];
