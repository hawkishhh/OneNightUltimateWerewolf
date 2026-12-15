// What goes into docs/vendor/three.min.js: Three.js r187 plus the three helpers the game uses.
// To rebuild it: npm install three@0.187 esbuild
// npx esbuild tools/three-entry.js --bundle --minify --format=esm --outfile=docs/vendor/three.min.js
export * from 'three';
export { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
export { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
export { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
