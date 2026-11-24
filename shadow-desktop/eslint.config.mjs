import js from '@eslint/js';
import tseslint from '@typescript-eslint/eslint-plugin';
import tsparser from '@typescript-eslint/parser';
import i18next from 'eslint-plugin-i18next';
import react from 'eslint-plugin-react';
import reactHooks from 'eslint-plugin-react-hooks';
import globals from 'globals';

/**
 * ESLint configuration for shadow-desktop
 * Includes i18n linting rules for i18next
 */
export default [
  // 1. Base JavaScript rules
  js.configs.recommended,

  // 2. TypeScript files
  {
    files: ['**/*.ts', '**/*.tsx'],
    languageOptions: {
      parser: tsparser,
      parserOptions: {
        ecmaVersion: 'latest',
        sourceType: 'module',
        ecmaFeatures: { jsx: true },
      },
      globals: {
        ...globals.browser,
        ...globals.es2021,
        React: 'readonly',
      },
    },
    plugins: {
      '@typescript-eslint': tseslint,
      react,
      'react-hooks': reactHooks,
      i18next,
    },
    rules: {
      // React rules
      'react/react-in-jsx-scope': 'off',
      'react/jsx-uses-react': 'off',
      'react-hooks/rules-of-hooks': 'error',
      'react-hooks/exhaustive-deps': 'warn',

      // Disable base rules that conflict with TypeScript
      'no-unused-vars': 'off',
      'no-undef': 'off', // TypeScript's own type system handles undefined refs

      // TypeScript rules
      '@typescript-eslint/no-unused-vars': 'off',
      '@typescript-eslint/no-explicit-any': 'warn',

      // i18n linting rules - PREVENT HARD-CODED TEXT
      'i18next/no-literal-string': [
        'error',
        {
          // Exclude certain contexts where literal strings are acceptable
          excludeFiles: ['**/*.json', '**/*.md', '**/*.test.*', '**/*.spec.*', 'src/config/**', 'src/i18n/**', 'tests/**/*'],
          excludeLiterals: [
            // Allow console.log, URLs, file paths
            { pattern: /^console\.(log|warn|error)/ },
            { pattern: /^(https?:\/\/|mailto:|tel:)/ },
            { pattern: /^[\./].*/ },
          ],
          // Allow specific components that handle their own i18n
          ignoreAttributes: ['aria-label', 'aria-placeholder', 'alt'],
          ignoreComponent: ['CodeBlock', 'MarkdownRenderer'],
        },
      ],
    },
  },

  // 3. Test files - allow Node globals (process, global, etc.) and
  // disable i18next rule (tests use hardcoded strings for fixtures)
  {
    files: ['**/__tests__/**', '**/*.test.*', '**/*.spec.*', 'tests/**'],
    languageOptions: {
      globals: {
        ...globals.node,
        // ⚠️ **vitest 的全局**（`globals: true` 那一档）：`describe`／`it`／
        //   `test`／`expect`／`vi`／`beforeEach`… 是**vitest 注入**的，不是
        //   import 的 ⇒ ⇒ 不声明出来 ⇒ ⇒ 每处都报「未定义」（eslint 10 的
        //   组合里实测 4 条）⇒ ⇒ 与 tsconfig 的 `types: ["vitest/globals"]`
        //   **同一件事的两个面**（一个是类型面、一个是 lint 面）⇒ ⇒ 两边都得有。
        describe: 'readonly',
        it: 'readonly',
        test: 'readonly',
        expect: 'readonly',
        expectTypeOf: 'readonly',
        assertType: 'readonly',
        suite: 'readonly',
        beforeAll: 'readonly',
        afterAll: 'readonly',
        beforeEach: 'readonly',
        afterEach: 'readonly',
        vi: 'readonly',
      },
    },
    rules: {
      'i18next/no-literal-string': 'off',
    },
  },

  // 4. Node scripts (validate-i18n, etc.) - allow Node globals
  {
    files: ['scripts/**/*.mjs', 'scripts/**/*.js'],
    languageOptions: {
      sourceType: 'module',
      globals: {
        ...globals.node,
      },
    },
    rules: {
      'i18next/no-literal-string': 'off',
    },
  },

  // 4b. **e2e 规格**（WDIO + Mocha）—— Node 全局 ＋ Mocha 的那几个全局。
  //
  // ⚠️ **为什么以前它们在报错**（2026-11-22 实测：lint 的红里 **38 条**
  //   `no-undef` 落在这儿）：`js.configs.recommended` **不带 files** ⇒ 基础
  //   规则对**所有**文件生效，而 `no-undef` 只认**声明过的**全局 ⇒ ⇒
  //   `describe`／`test`／`expect`／`browser` 这些 **Mocha／WDIO 注入的全局**
  //   不在任何 `globals.*` 里 ⇒ ⇒ 每一处都报「未定义」。
  //   ⇒ ⇒ 解法不是逐条 suppress，而是**把那一族全局声明出来**
  //   （与「尺子量错了对象」同族：**尺子缺了量表**，不是代码错了）。
  {
    files: ['e2e-tests/**/*.js', 'e2e-tests/**/*.mjs'],
    languageOptions: {
      sourceType: 'module',
      globals: {
        ...globals.node,
        ...globals.mocha,
        // WDIO 的 `browser` / `driver` 是**注入的全局**（不是 import）。
        browser: 'readonly',
        driver: 'readonly',
        $: 'readonly',
        $$: 'readonly',
        // ⚠️ **`expect` 是 Playwright 自己的**（`@playwright/test` 注入），
        //   **不是** vitest 的那个 ⇒ ⇒ 两个测试族各有各的 `expect`
        //   ⇒ ⇒ 这里显式声明它（否则每个 `expect(...)` 都报「未定义」）。
        expect: 'readonly',
      },
    },
    rules: {
      'i18next/no-literal-string': 'off',
    },
  },

  // 5. Service Worker - allow SW-specific globals
  {
    files: ['src/sw.ts'],
    languageOptions: {
      globals: {
        ...globals.serviceworker,
      },
    },
  },

  // 5. Ignore patterns
  {
    ignores: [
      'node_modules/**',
      'dist/**',
      'dist-web/**',
      // ⚠️ **`.local/` 是本机 scratch 目录**（探针产物：`dist-web-probe/`
      //   等，19 MB 的**压缩后的 web 构建产物**）⇒ ⇒ 它**不是源码**⇒ ⇒
      //   不许被 lint 量（2026-11-22 实测：lint 的 2265 个红里 **1880+ 个
      //   来自这里**——压缩后的 bundle ⇒ ⇒ 量的是**构建产物**，不是我们的代码
      //   ⇒ ⇒ 「尺子量错了对象」那一族）。
      '.local/**',
      'src-tauri/**',
      '.opencode/**',
      '**/*.config.js',
      '**/*.conf.js',
      '**/*.config.ts',
      '**/*.config.mjs',
    ],
  },
];
