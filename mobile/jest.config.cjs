module.exports = {
  preset: 'jest-expo',
  testTimeout: 90000,
  testMatch: ['**/__tests__/**/*.test.js'],
  collectCoverageFrom: ['App.js', 'session-data.js', 'components/**/*.js'],
  coverageReporters: ['text', 'json-summary', 'html'],
};
