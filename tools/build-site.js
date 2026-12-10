import {cp, mkdir, readFile, rm, writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import path from 'node:path';

const root = fileURLToPath(new URL('../', import.meta.url));
const output = path.join(root, '_site');
await rm(output, {recursive: true, force: true});
await mkdir(output, {recursive: true});
const files = ['levels.html', 'levels.css', 'levels.js', 'telegram.js', 'forest.css',
  'forest-game.js', 'game-hud.js', 'game-focus.js', 'results.js', 'result-action-guard.js', 'victory-fireworks.js', 'results-ring.js', 'ring-angular.js', 'results.css', 'game-hud.css', 'audio.js', 'rhythm.js', 'scoring.js', 'charts-duck-tales.json', 'charts-mammoth.json', 'charts-zoo.json', 'charts-save-the-day.json', 'tracks.json', 'tracks.js',
  'ui-kit.html', 'ui-kit.css', 'ui-kit.js'];
for (const file of files) await cp(path.join(root, file), path.join(output, file));
await cp(path.join(root, 'design'), path.join(output, 'design'), {recursive: true});
for (const directory of ['levels', 'winter', 'ui']) {
  await cp(path.join(root, 'assets', directory), path.join(output, 'assets', directory), {
    recursive: true, filter: source => !source.endsWith('.png') && !source.includes('/ui/gingerbread') && (!source.includes('/ui/toy-notes/') || source.endsWith('/provided') || source.includes('/ui/toy-notes/provided/'))
  });
}
await mkdir(path.join(output, 'assets/clouds/storyboard-v2'), {recursive: true});
for (const name of ['cloud-05', 'cloud-12', 'bank-round', 'bank-wide']) {
  await cp(path.join(root, `assets/clouds/storyboard-v2/${name}.webp`), path.join(output, `assets/clouds/storyboard-v2/${name}.webp`));
}
await cp(path.join(root, 'assets/game-hud'), path.join(output, 'assets/game-hud'), {recursive:true});
await mkdir(path.join(output,'assets/results'),{recursive:true});
for(const file of ['button.webp','character-win.webp','character-retry.webp','map-icon.svg','star.webp','star-idle.webp']) {
  await cp(path.join(root,'assets/results',file),path.join(output,'assets/results',file));
}
await mkdir(path.join(output, 'Music'), {recursive: true});
for(const track of JSON.parse(await readFile(path.join(root,'tracks.json'),'utf8')))await cp(path.join(root,track.audio),path.join(output,track.audio));
await cp(path.join(root, 'index.html'), path.join(output, 'game.html'));
let map = (await readFile(path.join(root, 'locations-preview.html'), 'utf8'))
  .replace('data-src="index.html?from=map', 'data-src="game.html?from=map');
// Ship the map and all its artwork in one response, including the lock.
const images = {};
for (const name of ['map-details', 'map-bottom', 'play-button-lime', 'character', 'snowman', 'point-current', 'point-future', 'point-done', 'star', 'star-idle', 'lock']) {
  const extension = name === 'lock' ? 'svg' : 'webp';
  const mime = name === 'lock' ? 'image/svg+xml' : 'image/webp';
  const artwork = name === 'map-details' ? 'ice-map' : name === 'map-bottom' ? 'village-clean-dec10' : name;
  const data = await readFile(path.join(root, `assets/levels/${artwork}.${extension}`));
  images[name] = `data:${mime};base64,${data.toString('base64')}`;
  map = map.replaceAll(`src="assets/levels/${name}.${extension}"`, `data-map-asset="${name}"`);
}
for (const file of ['design/tokens.css', 'levels.css', 'locations-preview.css']) {
  const css = await readFile(path.join(root, file), 'utf8');
  const link = new RegExp(`<link rel="stylesheet" href="${file.replaceAll('.', '\\.')}[^"]*">`);
  map = map.replace(link, () => `<style>${css}</style>`);
}
const telegramCode = (await readFile(path.join(root, 'telegram.js'), 'utf8')).replaceAll('export ', '');
const mapCode = (await readFile(path.join(root, 'levels.js'), 'utf8'))
  .replace(/^import[^\n]+\n/, '');
const layoutCode = await readFile(path.join(root, 'map-level-layout.js'), 'utf8');
const configCode = (await readFile(path.join(root, 'locations-preview.js'), 'utf8'))
  .replace("'game2.locations-preview.v1.28'", "'game2.level-map.v1'")
  .replace("'assets/levels/ice-map.webp'", "window.WinterMapAssets['map-details']")
  .replace("'assets/levels/village-clean-dec10.webp'", "window.WinterMapAssets['map-bottom']");
map = map.replace(/<script src="map-level-layout.js[^"]*"><\/script>/, () =>
  `<script>window.WinterMapAssets=${JSON.stringify(images)};\n${layoutCode}\n${configCode}</script>`);
map = map.replace(/<script src="locations-preview.js[^"]*"><\/script>/, '');
// Navigation installs layout hooks before the level engine starts.
const navigationCode = (await readFile(path.join(root, 'locations-navigation.js'), 'utf8'))
  .replace(/await import\('\.\/levels.js[^']*'\);/, () => `{${mapCode}\n}`);
const script = `${telegramCode}\n${navigationCode}`;
// Keep script contents literal: replacement strings interpret dollar sequences.
map = map.replace(/<script type="module" src="locations-navigation.js[^"]*"><\/script>/,
  () => `<script type="module">${script.replaceAll('</script', '<\\/script')}</script>`);
map = map.replace('<title>Две локации · Локальный пример</title>', '<title>Карта уровней · Game Kids</title>')
  .replace('assets/levels/village-cafe-dj-forest.png', 'assets/levels/village-clean-dec10.webp');
// All map image sources resolve from the embedded artwork, avoiding duplicate downloads.
map = map.replace(/src="assets\/levels\/[^"]+"/g, '');
await writeFile(path.join(output, 'index.html'), map);
await writeFile(path.join(output, 'levels.html'), map);
await writeFile(path.join(output, '.nojekyll'), '');
console.log('Built _site: map at /, gameplay at /game.html.');
