// ESLint flat config for the backend (Node/CommonJS) and the static frontend
// (browser scripts sharing globals through window). The rule set is aimed at
// real bugs (undefined names, duplicate keys, unreachable code) rather than style.
const js = require('@eslint/js');
const globals = require('globals');

const bugRules = {
  ...js.configs.recommended.rules,
  'no-unused-vars': ['warn', { args: 'none', caughtErrors: 'none', ignoreRestSiblings: true }],
  'no-empty': ['warn', { allowEmptyCatch: true }],
  'no-useless-escape': 'off',
  'no-prototype-builtins': 'off',
  'no-control-regex': 'off',
  'no-cond-assign': ['error', 'except-parens'],
  'no-dupe-keys': 'error',
  'no-unreachable': 'error',
  'no-undef': 'error',
  'no-useless-assignment': 'warn',
  'no-redeclare': ['error', { builtinGlobals: false }]
};

module.exports = [
  {
    ignores: [
      '**/node_modules/**', 'backend/uploads/**', 'backend/uploads-test/**', 'backend/coverage/**',
      // Unfinished work that index.html does not load yet (see README "Unfinished features").
      'frontend/js/bet-hub.js', 'frontend/js/chess-hub.js', 'frontend/js/chess-live-board.js',
      'frontend/js/controller.js', 'frontend/js/api-client.js',
      // Separate prototype API, not deployed
      'zbs-api/**'
    ]
  },
  {
    files: ['backend/**/*.js', 'eslint.config.js'],
    languageOptions: {
      ecmaVersion: 2023,
      sourceType: 'commonjs',
      globals: { ...globals.node }
    },
    rules: bugRules
  },
  {
    files: ['backend/tests/**/*.js'],
    languageOptions: { globals: { ...globals.node, ...globals.jest } }
  },
  {
    files: ['frontend/js/**/*.js'],
    languageOptions: {
      ecmaVersion: 2023,
      sourceType: 'script',
      globals: {
        ...globals.browser,
        // Shared between the page's scripts (set on window by api.js, app.js, …)
        API: 'readonly',
        ZBS_API: 'readonly',
        WalletController: 'readonly',
        JSZip: 'readonly',
        ZXing: 'readonly',
        Tesseract: 'readonly'
      }
    },
    rules: bugRules
  }
];
