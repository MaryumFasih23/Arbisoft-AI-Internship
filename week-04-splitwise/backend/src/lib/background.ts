import { logger } from './logger';

const tasks = new Set<Promise<void>>();

// Runs work the client does not wait for, such as sending email.
export function runInBackground(name: string, work: () => Promise<unknown>) {
  const task = work()
    .then(() => undefined)
    .catch((error: unknown) => {
      // Mail errors can quote the message, so only the code is logged.
      const code = error instanceof Error && 'code' in error ? error.code : undefined;
      logger.error({ task: name, code }, 'Background task failed');
    })
    .finally(() => tasks.delete(task));
  tasks.add(task);
}

export async function finishBackgroundTasks() {
  while (tasks.size > 0) await Promise.all(tasks);
}
