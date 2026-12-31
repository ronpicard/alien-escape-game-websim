// Copies the exact three.js and font files the game uses out of node_modules.
// Run it only when upgrading; the copies are committed so the site needs no build step.
import { copyFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const copy = (from, to) => {
  mkdirSync(dirname(join(root, to)), { recursive: true });
  copyFileSync(join(root, 'node_modules', from), join(root, to));
};

copy('three/build/three.module.min.js', 'vendor/three/three.module.min.js');
copy('three/build/three.core.min.js', 'vendor/three/three.core.min.js');
copy('three/LICENSE', 'vendor/three/LICENSE');
for (const file of [
  'postprocessing/EffectComposer.js',
  'postprocessing/MaskPass.js',
  'postprocessing/OutputPass.js',
  'postprocessing/Pass.js',
  'postprocessing/RenderPass.js',
  'postprocessing/ShaderPass.js',
  'postprocessing/UnrealBloomPass.js',
  'shaders/CopyShader.js',
  'shaders/LuminosityHighPassShader.js',
  'shaders/OutputShader.js',
  'utils/BufferGeometryUtils.js',
]) {
  copy(`three/examples/jsm/${file}`, `vendor/three/addons/${file}`);
}
copy('@fontsource-variable/oxanium/files/oxanium-latin-wght-normal.woff2', 'fonts/oxanium-latin.woff2');
copy('@fontsource-variable/oxanium/LICENSE', 'fonts/LICENSE');
