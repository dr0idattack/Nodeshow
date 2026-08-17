import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import tseslint from '@typescript-eslint/eslint-plugin';
import tsParser from '@typescript-eslint/parser';
import eslintPluginPrettier from 'eslint-plugin-prettier';
import eslintConfigPrettier from 'eslint-config-prettier';
import globals from 'globals';

const tsconfigRootDir = dirname(fileURLToPath(import.meta.url));
const tsEslintRecommended = tseslint.configs['flat/recommended'][1]?.rules ?? {};
const tsTypescriptRecommended = tseslint.configs['flat/recommended'][2]?.rules ?? {};

export default [
  {
    ignores: [
      'dist/**',
      'node_modules/**',
      '.trash/**',
      'fire_fullscreen.js',
      'fire_visualization_new.js',
    ],
  },
  {
    files: ['src/**/*.ts', 'src/**/*.tsx'],
    languageOptions: {
      parser: tsParser,
      parserOptions: {
        project: ['./tsconfig.json'],
        tsconfigRootDir,
        ecmaVersion: 'latest',
        sourceType: 'module',
      },
      globals: {
        ...globals.node,
      },
    },
    plugins: {
      '@typescript-eslint': tseslint,
      prettier: eslintPluginPrettier,
    },
    rules: {
      ...tsEslintRecommended,
      ...tsTypescriptRecommended,
      ...eslintConfigPrettier.rules,
      '@typescript-eslint/ban-ts-comment': 'warn',
      '@typescript-eslint/consistent-type-imports': 'warn',
      '@typescript-eslint/no-explicit-any': 'warn',
      '@typescript-eslint/no-unused-vars': ['warn', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
      'prettier/prettier': ['error', { singleQuote: true, printWidth: 120, tabWidth: 4 }],
    },
  },
  {
    files: ['renderer/**/*.js', 'preload.js'],
    languageOptions: {
      ecmaVersion: 'latest',
      sourceType: 'script',
      globals: {
        ...globals.browser,
        ...globals.node,
      },
    },
    rules: {
      'no-console': 'off',
    },
  },
];
