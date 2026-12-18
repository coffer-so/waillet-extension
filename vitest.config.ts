import { defineConfig } from 'vitest/config'
import { WxtVitest } from 'wxt/testing/vitest-plugin'

const nodeTests = [
  'src/shared/lib/**/*.test.ts',
  'src/shared/chains/**/*.test.ts',
  'src/entrypoints/background/**/*.test.ts',
]

export default defineConfig({
  test: {
    globals: true,
    projects: [
      {
        extends: true,
        plugins: [WxtVitest()],
        test: {
          name: 'node',
          environment: 'node',
          include: nodeTests,
          setupFiles: ['src/test-utils/setup.node.ts'],
        },
      },
      {
        extends: true,
        plugins: [WxtVitest()],
        test: {
          name: 'dom',
          environment: 'jsdom',
          include: ['src/**/*.test.{ts,tsx}'],
          exclude: nodeTests,
          setupFiles: ['src/test-utils/setup.dom.ts'],
        },
      },
    ],
  },
})
