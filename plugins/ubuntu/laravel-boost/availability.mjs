import { constants } from 'node:fs';
import { access, stat } from 'node:fs/promises';
import { delimiter, resolve } from 'node:path';

async function isFile(path, mode) {
  try {
    if (!(await stat(path)).isFile()) return false;
    await access(path, mode);
    return true;
  } catch {
    return false;
  }
}

export async function canRunBoost(directory, path) {
  const required = ['artisan', 'vendor/autoload.php', 'vendor/laravel/boost/composer.json'];
  const files = await Promise.all(required.map((file) => isFile(resolve(directory, file), constants.R_OK)));
  if (!files.every(Boolean) || path === undefined) return false;

  for (const entry of path.split(delimiter)) {
    if (await isFile(resolve(directory, entry, 'php'), constants.X_OK)) return true;
  }
  return false;
}
