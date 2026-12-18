import js from '@eslint/js'
import prettier from 'eslint-config-prettier'
import importX from 'eslint-plugin-import-x'
import reactPlugin from 'eslint-plugin-react'
import reactHooks from 'eslint-plugin-react-hooks'
import reactRefresh from 'eslint-plugin-react-refresh'
import globals from 'globals'
import tseslint from 'typescript-eslint'

const vitestGlobals = {
  describe: 'readonly',
  it: 'readonly',
  test: 'readonly',
  expect: 'readonly',
  vi: 'readonly',
  beforeAll: 'readonly',
  beforeEach: 'readonly',
  afterAll: 'readonly',
  afterEach: 'readonly',
}

const solanaLibs = {
  group: ['@solana/web3.js', '@coffer_so/sdk', '@coffer_so/sdk/*'],
  message: 'Solana libraries are imported only in src/shared/chains/solana.',
}

const evmLib = {
  group: ['viem', 'viem/*'],
  allowTypeImports: true,
  message: 'viem is imported only in src/shared/chains/avalanche.',
}

const reactLibs = {
  group: [
    'react',
    'react-dom',
    'react-dom/*',
    'react/*',
    '@tanstack/react-query',
    'react-router',
    'react-hook-form',
  ],
  message: 'React stays out of this zone.',
}

const chainsLayer = {
  group: ['@/shared/chains', '@/shared/chains/**'],
  message: 'Chain code stays out of this zone.',
}

const uiLayer = {
  group: ['@/shared/ui', '@/shared/ui/**'],
  message: 'UI stays out of this zone.',
}

const backgroundShared = {
  regex: '^@/shared/(?!lib/messaging(/|$)|types(/|$))',
  message: 'The background imports only shared/lib/messaging and shared/types.',
}

const pageScriptLibs = {
  group: [
    '@solana/web3.js',
    '@coffer_so/sdk',
    '@coffer_so/sdk/*',
    'viem',
    'viem/*',
  ],
  message: 'Injected and content scripts carry no chain libraries.',
}

const restrict = (...patterns) => ({
  'no-restricted-imports': ['error', { patterns }],
})

export default tseslint.config(
  {
    ignores: [
      '.output',
      '.wxt',
      'coverage',
      'node_modules',
      'playwright-report',
      'test-results',
    ],
  },

  js.configs.recommended,
  ...tseslint.configs.recommended,

  {
    files: ['src/**/*.{ts,tsx}'],
    plugins: {
      react: reactPlugin,
      'react-hooks': reactHooks,
      'react-refresh': reactRefresh,
    },
    languageOptions: {
      ecmaVersion: 'latest',
      sourceType: 'module',
      globals: { ...globals.browser },
      parserOptions: {
        ecmaFeatures: { jsx: true },
      },
    },
    settings: {
      react: { version: '19.3' },
    },
    rules: {
      ...reactPlugin.configs.flat.recommended.rules,
      ...reactPlugin.configs.flat['jsx-runtime'].rules,
      ...reactHooks.configs.flat.recommended.rules,

      'react-refresh/only-export-components': [
        'warn',
        { allowConstantExport: true },
      ],
      'react/jsx-sort-props': ['warn', { reservedFirst: true }],
      'react/prop-types': 'off',
      'react/function-component-definition': [
        'error',
        {
          namedComponents: 'arrow-function',
          unnamedComponents: 'arrow-function',
        },
      ],
      'func-style': ['error', 'expression'],

      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],
      '@typescript-eslint/consistent-type-imports': 'error',
    },
  },

  {
    files: ['src/**/*.{ts,tsx}'],
    extends: [importX.flatConfigs.recommended, importX.flatConfigs.typescript],
    settings: {
      'import-x/resolver': {
        typescript: {
          alwaysTryTypes: true,
          project: './tsconfig.json',
        },
        node: {
          extensions: ['.js', '.jsx', '.ts', '.tsx'],
        },
      },
    },
    rules: {
      'import-x/no-named-as-default': 'off',
      'import-x/no-named-as-default-member': 'off',
      'import-x/no-unresolved': 'off',
      'import-x/order': [
        'error',
        {
          groups: [
            'builtin',
            'external',
            'internal',
            'parent',
            'sibling',
            'index',
          ],
          pathGroups: [
            { pattern: 'react', group: 'external', position: 'before' },
            { pattern: '@/**', group: 'internal' },
          ],
          pathGroupsExcludedImportTypes: ['react'],
          alphabetize: { order: 'asc', caseInsensitive: true },
          'newlines-between': 'always',
        },
      ],
    },
  },

  {
    files: ['src/**/*.{ts,tsx}'],
    ignores: [
      'src/shared/chains/solana/**',
      'src/shared/chains/avalanche/**',
      'src/shared/lib/keyring/**',
      'src/shared/types/**',
    ],
    rules: restrict(solanaLibs, evmLib),
  },

  {
    files: [
      'src/shared/lib/keyring/**/*.{ts,tsx}',
      'src/shared/types/**/*.{ts,tsx}',
    ],
    rules: restrict(solanaLibs, {
      regex: '^viem(?!/accounts$)(/.*)?$',
      allowTypeImports: true,
      message: 'Only viem/accounts is allowed here.',
    }),
  },

  {
    files: ['src/shared/chains/solana/**/*.{ts,tsx}'],
    rules: restrict(evmLib, reactLibs),
  },

  {
    files: ['src/shared/chains/avalanche/**/*.{ts,tsx}'],
    rules: restrict(solanaLibs, reactLibs),
  },

  {
    files: ['src/shared/{lib,types,api}/**/*.{ts,tsx}'],
    ignores: [
      'src/shared/api/queries/*/hooks.ts',
      'src/shared/lib/keyring/**',
      'src/shared/types/**',
    ],
    rules: restrict(solanaLibs, evmLib, reactLibs),
  },

  {
    files: ['src/entrypoints/background/**/*.{ts,tsx}'],
    rules: restrict(
      solanaLibs,
      evmLib,
      reactLibs,
      chainsLayer,
      uiLayer,
      backgroundShared
    ),
  },

  {
    files: ['src/entrypoints/{injected,content}/**/*.{ts,tsx}'],
    rules: restrict(pageScriptLibs, reactLibs, chainsLayer, uiLayer),
  },

  {
    files: [
      'src/**/*.test.{ts,tsx}',
      'src/test-utils/**/*.{ts,tsx}',
      'e2e/**/*.ts',
    ],
    languageOptions: {
      globals: { ...globals.browser, ...globals.node, ...vitestGlobals },
    },
    rules: {
      'react-refresh/only-export-components': 'off',
      'no-restricted-imports': 'off',
    },
  },

  {
    files: ['*.{js,cjs,mjs,ts}', 'e2e/**/*.ts'],
    languageOptions: {
      globals: { ...globals.node },
    },
  },

  prettier
)
