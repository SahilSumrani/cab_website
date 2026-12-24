import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
const json = (path) => JSON.parse(readFileSync(path, 'utf8'));
test('Next workspace build tools are explicit, locked and resolvable from each app', () => {
  const lock = json('package-lock.json');
  for (const role of ['rider', 'driver', 'admin']) {
    const path = `apps/${role}-web`,
      pkg = json(path + '/package.json');
    for (const name of [
      '@tailwindcss/postcss',
      'typescript',
      '@types/node',
      '@types/react',
      '@types/react-dom',
      '@types/google.maps',
    ]) {
      assert.ok(pkg.devDependencies?.[name], `${path} must own ${name}`);
      assert.equal(lock.packages[path].devDependencies[name], pkg.devDependencies[name]);
      const require = createRequire(resolve(path, 'package.json'));
      assert.ok(require.resolve(name.startsWith('@types/') ? name + '/package.json' : name));
    }
    assert.equal(pkg.dependencies['@mileway/ui'], '*');
  }
});
test('shared stylesheet owns its Tailwind import and existing lock entry is production-reachable', () => {
  const pkg = json('packages/ui/package.json'),
    lock = json('package-lock.json');
  assert.ok(pkg.dependencies.tailwindcss);
  assert.equal(
    lock.packages['packages/ui'].dependencies.tailwindcss,
    pkg.dependencies.tailwindcss,
  );
  assert.notEqual(lock.packages['node_modules/tailwindcss'].dev, true);
  assert.ok(createRequire(resolve('packages/ui/package.json')).resolve('tailwindcss'));
});
