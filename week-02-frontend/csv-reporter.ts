import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import type { Reporter, TestModule } from 'vitest/node'

const FILE = 'test-results/results.csv'

// Wraps a value in quotes so commas and quotes stay inside one CSV cell.
function cell(value: string | number) {
  return `"${String(value).replaceAll('"', '""')}"`
}

// Writes each test's file, name, status and duration to a CSV file.
export default class CsvReporter implements Reporter {
  onTestRunEnd(modules: ReadonlyArray<TestModule>) {
    const rows = [['File', 'Test', 'Status', 'Duration (ms)'].map(cell).join(',')]

    for (const module of modules) {
      for (const test of module.children.allTests()) {
        const duration = Math.round(test.diagnostic()?.duration ?? 0)
        rows.push(
          [module.relativeModuleId, test.fullName, test.result().state, duration]
            .map(cell)
            .join(','),
        )
      }
    }

    mkdirSync(dirname(FILE), { recursive: true })
    writeFileSync(FILE, rows.join('\n') + '\n')
  }
}
