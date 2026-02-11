module.exports = {
  preset: 'ts-jest',
  testEnvironment: 'node',
  roots: ['<rootDir>/tests'],
  testMatch: ['**/*.test.ts'],
  moduleNameMapper: {
    '^@agents/(.*)$': '<rootDir>/src/agents/$1',
    '^@core/(.*)$': '<rootDir>/src/core/$1',
    '^@integrations/(.*)$': '<rootDir>/src/integrations/$1',
    '^@risk/(.*)$': '<rootDir>/src/risk/$1',
    '^@utils/(.*)$': '<rootDir>/src/utils/$1',
  },
};
