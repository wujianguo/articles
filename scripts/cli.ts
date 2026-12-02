import { run } from './translate';
import { InputError } from './errors';

try {
  await run();
} catch (error: unknown) {
  console.error(
    error instanceof InputError
      ? error.message
      : 'Article processing failed. Check the input format, network availability and provider configuration. Raw responses are intentionally not logged.',
  );
  process.exitCode = 1;
}
