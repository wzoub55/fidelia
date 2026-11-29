import babelParser from '@babel/eslint-parser'
import next from '@next/eslint-plugin-next'
import { defineConfig, globalIgnores } from 'eslint/config'

function typescript(isTSX) {
  return {
    parser: babelParser,
    parserOptions: {
      requireConfigFile: false,
      babelOptions: {
        plugins: ['@babel/plugin-syntax-typescript'],
        parserOpts: { plugins: isTSX ? ['jsx'] : [] },
      },
    },
  }
}

export default defineConfig([
  globalIgnores(['.next/**', 'output/**', 'playwright-report/**', 'test-results/**', 'next-env.d.ts']),
  { files: ['**/*.ts'], languageOptions: typescript(false) },
  { files: ['**/*.tsx'], languageOptions: typescript(true) },
  {
    plugins: { '@next/next': next },
    rules: {
      ...next.configs.recommended.rules,
      ...next.configs['core-web-vitals'].rules,
      'no-debugger': 'error',
      'no-dupe-keys': 'error',
      'no-unreachable': 'error',
    },
  },
])
