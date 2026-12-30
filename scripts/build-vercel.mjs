import { cp, mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const configuredUrl = process.env.STORE_SUPABASE_URL;
if (!configuredUrl || !/^https:\/\/[a-z0-9]+\.supabase\.co$/.test(configuredUrl)) {
  throw new Error('Configure STORE_SUPABASE_URL com a URL pública do projeto Supabase, sem barra final.');
}
const originalUrl = 'https://ccuzmxllrhbudhabtdow.supabase.co';
const output = 'dist';
const files = [
  'admin.html', 'categoria.html', 'index.html', 'todos.html', 'produtos/index.html',
  'admin.css', 'styles.css', 'admin.js', 'app.js', 'categoria.js', 'data.js', 'db.js',
  'home.js', 'images.js', 'routes.js', 'store-client.js', 'todos.js', 'favicon.png'
];

await mkdir(join(output, 'produtos'), { recursive: true });
for (const path of files) {
  if (path === 'favicon.png') {
    await cp(path, join(output, path));
  } else {
    const source = await readFile(path, 'utf8');
    await writeFile(join(output, path), source.replaceAll(originalUrl, configuredUrl));
  }
}
await cp('assets', join(output, 'assets'), { recursive: true });

const categoryLayout = (await readFile('_layouts/category.html', 'utf8'))
  .replaceAll(originalUrl, configuredUrl);
const categories = await readdir('categorias', { withFileTypes: true });
for (const path of ['', ...categories.filter(entry => entry.isDirectory()).map(entry => entry.name)]) {
  const target = join(output, 'categorias', path);
  await mkdir(target, { recursive: true });
  await writeFile(join(target, 'index.html'), categoryLayout);
}
