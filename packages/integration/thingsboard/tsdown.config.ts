import { defineConfig } from 'tsdown'

export default defineConfig({
  entry: [
    'lib/types/index.js',
    'lib/types/eiot-target.js',
    'lib/types/target-context.js',
    'lib/types/tool-equipment.js',
  ],
  outDir: 'lib',
  format: ['esm'],
  platform: 'node',
  target: 'es2024',
  fixedExtension: false,
  dts: false,
  clean: false,
})
