// @ts-check
import js from '@eslint/js';
import { defineConfig } from 'eslint/config';
import globals from 'globals';
import tseslint from 'typescript-eslint';

/**
 * Lint rules double as architecture rules. The important one: src/sim is a
 * deterministic, DOM-free simulation. See AGENTS.md ("Architecture rules").
 *
 * Kept non-type-aware on purpose so the same config runs unchanged inside
 * CodeRabbit's review sandbox (which does not do type-aware linting).
 */
export default defineConfig(
  {
    ignores: ['dist/**', 'coverage/**', 'playwright-report/**', 'test-results/**'],
  },
  js.configs.recommended,
  tseslint.configs.strict,
  tseslint.configs.stylistic,
  {
    languageOptions: {
      globals: { ...globals.browser },
    },
    rules: {
      eqeqeq: ['error', 'always'],
      'no-console': ['warn', { allow: ['warn', 'error'] }],
      '@typescript-eslint/consistent-type-imports': 'error',
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],
    },
  },
  {
    // Determinism and layering rules for the simulation.
    files: ['src/sim/**/*.ts'],
    rules: {
      'no-restricted-globals': [
        'error',
        ...[
          'window',
          'document',
          'navigator',
          'performance',
          'requestAnimationFrame',
          'localStorage',
          'sessionStorage',
          'setTimeout',
          'setInterval',
          'fetch',
        ].map((name) => ({
          name,
          message: 'src/sim must stay deterministic and DOM-free. Pass data in through step().',
        })),
      ],
      'no-restricted-properties': [
        'error',
        {
          object: 'Math',
          property: 'random',
          message: 'Use the seeded RNG in src/sim/rng.ts so runs are reproducible.',
        },
        {
          object: 'Date',
          property: 'now',
          message: 'The simulation has no wall clock. Use world.tick and DT.',
        },
      ],
      'no-restricted-syntax': [
        'error',
        {
          selector: "NewExpression[callee.name='Date']",
          message: 'The simulation has no wall clock. Use world.tick and DT.',
        },
      ],
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['**/render/**', '**/ui/**', '**/input/**', '**/game/**'],
              message: 'src/sim must not import presentation or platform code.',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['*.config.{js,ts}', 'scripts/**/*.{js,mjs,ts}', 'e2e/**/*.ts'],
    languageOptions: {
      globals: { ...globals.node },
    },
    rules: {
      'no-console': 'off',
    },
  },
);
