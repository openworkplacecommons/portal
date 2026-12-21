// Prints a password hash for the admin password file. The password is read
// from standard input so it never appears in shell history or process lists:
//   docker compose run --rm -T gate node src/hash-password.ts < /dev/tty
import { createInterface } from 'node:readline';
import { hashPassword } from './password.ts';

const rl = createInterface({ input: process.stdin, output: process.stderr, terminal: false });
process.stderr.write('Admin password (min 12 characters): ');
rl.once('line', async (line) => {
  rl.close();
  try {
    process.stdout.write(`${await hashPassword(line)}\n`);
  } catch (err) {
    console.error(`\n${(err as Error).message}`);
    process.exit(1);
  }
});
