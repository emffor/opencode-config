import test from 'node:test';
import assert from 'node:assert/strict';
import { chmod, mkdtemp, mkdir, writeFile, readFile, symlink, lstat, realpath, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { applyMcps, parseJsonc } from './apply-mcps.mjs';
import { canRunBoost } from './plugins/ubuntu/laravel-boost/availability.mjs';

test('JSONC preserva strings, URLs e vírgulas dentro de strings', () => {
  assert.deepEqual(parseJsonc('{/* comentário */"url":"https://example.com", "text":",}", // comentário\n}'), {
    url: 'https://example.com', text: ',}',
  });
});

test('Bitbucket Ubuntu e Mac usam o mesmo launcher VPN e configuração privada só no Ubuntu', async () => {
  const ubuntu = parseJsonc(await readFile(new URL('./configs/ubuntu.jsonc', import.meta.url), 'utf8'));
  const macos = parseJsonc(await readFile(new URL('./configs/macos.jsonc', import.meta.url), 'utf8'));
  const launcher = '/home/administrador/xxx/mcp-suite/packages/network-gateway/dist/launcher.js';
  const privateConfig = '/home/administrador/.config/mcp-suite/launchers/bitbucket.json';
  for (const entry of [ubuntu.mcp.servers['bitbucket-review'], macos.mcp.servers['bitbucket-review'], macos.mcp.servers['bitbucket-review-emfforserver']]) {
    assert.deepEqual(entry.command.slice(-2), [launcher, privateConfig]);
    assert.ok(!entry.command.some(value => value.includes('--env-file') || value.endsWith('/bitbucket-mcp/dist/index.js')));
  }
  assert.deepEqual(macos.mcp.servers['bitbucket-review'].command.slice(0, 3), ['ssh', '-T', 'emfforserver-local']);
});

test('REA Ubuntu e Mac usam npx com versão fixa', async () => {
  const ubuntu = parseJsonc(await readFile(new URL('./configs/ubuntu.jsonc', import.meta.url), 'utf8'));
  const macos = parseJsonc(await readFile(new URL('./configs/macos.jsonc', import.meta.url), 'utf8'));
  assert.deepEqual(ubuntu.mcp.servers.rea.command, [
    '/home/administrador/.config/opencode/node-with-nvm.sh',
    'npx',
    '-y',
    'rea-agents@6.7.0',
    'mcp',
  ]);
  assert.deepEqual(macos.mcp.servers['rea-emfforserver'].command, [
    'ssh',
    '-T',
    'emfforserver-local',
    '/home/administrador/.config/opencode/node-with-nvm.sh',
    'npx',
    '-y',
    'rea-agents@6.7.0',
    'mcp',
  ]);
  assert.deepEqual(macos.mcp.servers['rea-emfforserver'].timeout, {
    startup: 60000,
    catalog: 60000,
  });
});

async function fixture(t, switches) {
  const root = await mkdtemp(join(tmpdir(), 'opencode-mcps-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  await mkdir(join(root, 'configs'));
  await writeFile(join(root, 'configs/macos.jsonc'), '{"model":"example/model","mcp":{"servers":{"rea":{"command":["npx","rea"],"disabled":false}}}}');
  await writeFile(join(root, 'configs/mcps-macos.jsonc'), JSON.stringify(switches));
  return root;
}

test('geração é idempotente e mantém a ativação condicional do Boost apenas no Ubuntu', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'opencode-mcps-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  await mkdir(join(root, 'configs'));
  for (const platform of ['macos', 'ubuntu']) {
    for (const filename of [`${platform}.jsonc`, `mcps-${platform}.jsonc`]) {
      await writeFile(join(root, 'configs', filename), await readFile(new URL(`./configs/${filename}`, import.meta.url), 'utf8'));
    }
    const profile = parseJsonc(await readFile(join(root, 'configs', `${platform}.jsonc`), 'utf8'));
    await applyMcps(root, platform);
    const first = await readFile(join(root, 'opencode.jsonc'), 'utf8');
    await applyMcps(root, platform);
    const second = await readFile(join(root, 'opencode.jsonc'), 'utf8');
    assert.equal(second, first);
    const active = parseJsonc(second);
    assert.deepEqual(active.plugins, platform === 'ubuntu' ? ['./plugins/ubuntu/laravel-boost'] : undefined);
    assert.equal(active.model, profile.model);
    assert.deepEqual(Object.keys(active.mcp.servers), Object.keys(profile.mcp.servers));
    const boost = active.mcp.servers['laravel-boost'];
    assert.equal(boost.type, 'local');
    assert.equal(boost.cwd, '.');
    assert.equal(boost.disabled, false);
    assert.deepEqual(boost.command.slice(0, 2), ['sh', '-c']);
    assert.match(boost.command[2], /exec php artisan boost:mcp$/);
    assert.deepEqual(boost.environment, { XDEBUG_MODE: 'off' });
  }
});

test('Laravel Boost no Ubuntu só é elegível com artisan, pacote instalado e PHP executável', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'opencode-boost-check-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const bin = join(root, 'bin');
  const php = join(bin, 'php');
  const boost = join(root, 'vendor', 'laravel', 'boost');
  await mkdir(boost, { recursive: true });
  await mkdir(bin);
  await writeFile(php, '', { mode: 0o700 });
  assert.equal(await canRunBoost(root, bin), false);
  await writeFile(join(root, 'artisan'), '');
  await writeFile(join(root, 'vendor', 'autoload.php'), '');
  assert.equal(await canRunBoost(root, bin), false);
  await writeFile(join(boost, 'composer.json'), '{}');
  assert.equal(await canRunBoost(root, bin), true);
  assert.equal(await canRunBoost(root, undefined), false);
  await chmod(php, 0o600);
  assert.equal(await canRunBoost(root, bin), false);
});

test('Laravel Boost no Ubuntu usa o artisan local e só define APP_ENV sem .env e sem variável herdada', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'opencode-boost-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const profile = parseJsonc(await readFile(new URL('./configs/ubuntu.jsonc', import.meta.url), 'utf8'));
  const boost = profile.mcp.servers['laravel-boost'];
  await writeFile(join(root, 'php'), '#!/bin/sh\nprintf "%s\\n" "$PWD" "$@" "${APP_ENV-<ausente>}" "$XDEBUG_MODE"\n', { mode: 0o700 });
  const [command, ...args] = boost.command;
  const run = (env = {}) => spawnSync(command, args, {
    cwd: join(root, boost.cwd),
    env: { PATH: `${root}:${process.env.PATH}`, XDEBUG_MODE: 'debug', ...env, ...boost.environment },
    encoding: 'utf8',
  });

  const withoutArtisan = run();
  assert.equal(withoutArtisan.status, 1);
  assert.equal(withoutArtisan.stdout, '');
  assert.match(withoutArtisan.stderr, /raiz de um projeto Laravel/);

  await writeFile(join(root, 'artisan'), '');
  const cwd = await realpath(root);
  function assertAppEnv(env, expected) {
    const result = run(env);
    assert.equal(result.status, 0, result.stderr);
    assert.equal(result.stdout, `${cwd}\nartisan\nboost:mcp\n${expected}\noff\n`);
  }
  assertAppEnv({}, 'local');
  assertAppEnv({ APP_ENV: 'staging' }, 'staging');
  assertAppEnv({ APP_ENV: '' }, '');

  const dotenv = join(root, '.env');
  await writeFile(dotenv, 'APP_ENV=testing\n');
  assertAppEnv({}, '<ausente>');
  assertAppEnv({ APP_ENV: 'staging' }, 'staging');
  assert.equal(await readFile(dotenv, 'utf8'), 'APP_ENV=testing\n');
});

test('aplica true e false, preserva perfil e substitui link sem alterá-lo', async (t) => {
  const root = await fixture(t, { rea: false });
  const profile = await readFile(join(root, 'configs/macos.jsonc'), 'utf8');
  await symlink('configs/macos.jsonc', join(root, 'opencode.jsonc'));
  await applyMcps(root, 'macos');
  assert.equal((await lstat(join(root, 'opencode.jsonc'))).isSymbolicLink(), false);
  let active = parseJsonc(await readFile(join(root, 'opencode.jsonc'), 'utf8'));
  assert.equal(active.mcp.servers.rea.disabled, true);
  assert.equal(active.model, 'example/model');
  assert.deepEqual(active.mcp.servers.rea.command, ['npx', 'rea']);
  assert.equal(await readFile(join(root, 'configs/macos.jsonc'), 'utf8'), profile);
  await writeFile(join(root, 'configs/mcps-macos.jsonc'), '{"rea":true}');
  await applyMcps(root, 'macos');
  active = parseJsonc(await readFile(join(root, 'opencode.jsonc'), 'utf8'));
  assert.equal(active.mcp.servers.rea.disabled, false);
});

test('aceita observações em comentários no arquivo de controles', async (t) => {
  const root = await fixture(t, { rea: false });
  await writeFile(join(root, 'configs/mcps-macos.jsonc'), '// Depois de salvar: node apply-mcps.mjs macos\n{"rea":false}');
  await applyMcps(root, 'macos');
  const active = parseJsonc(await readFile(join(root, 'opencode.jsonc'), 'utf8'));
  assert.equal(active.mcp.servers.rea.disabled, true);
});

test('rejeita controles incorretos sem alterar configuração ativa', async (t) => {
  const root = await fixture(t, {});
  const output = join(root, 'opencode.jsonc');
  await writeFile(output, 'configuração anterior');
  for (const switches of [{}, { rea: 'false' }, { rea: true, desconhecido: false }]) {
    await writeFile(join(root, 'configs/mcps-macos.jsonc'), JSON.stringify(switches));
    await assert.rejects(applyMcps(root, 'macos'));
    assert.equal(await readFile(output, 'utf8'), 'configuração anterior');
  }
  await assert.rejects(applyMcps(root, '../outro'));
});
