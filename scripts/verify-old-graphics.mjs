// Automatic light mode on old graphics chips (owner, 19 November 2026: the office's PC, «Intel(R) HD Graphics» device
// 0x0152, slowed down with the effects on): Intel's first HD Graphics and before are weak; later chips are not.
import assert from 'node:assert/strict';
import { oldGraphics } from '../lib/appearance.ts';

for (const r of ['ANGLE (Intel, Intel(R) HD Graphics Direct3D11 vs_5_0 ps_5_0, D3D11-10.18.10.5161)', 'ANGLE (Intel, Intel(R) HD Graphics 4000 Direct3D11 vs_5_0 ps_5_0)',
  'ANGLE (Intel, Intel(R) HD Graphics Family Direct3D11 vs_5_0 ps_5_0)', 'ANGLE (Intel, Intel(R) HD Graphics 2500 Direct3D11)', 'Mobile Intel(R) 4 Series Express Chipset Family (GMA 4500)'])
  assert.ok(oldGraphics(r), r);
for (const r of ['ANGLE (Intel, Intel(R) HD Graphics 620 Direct3D11 vs_5_0 ps_5_0)', 'ANGLE (Intel, Intel(R) UHD Graphics 630 (0x00003E92) Direct3D11)',
  'ANGLE (Intel, Intel(R) HD Graphics P530 Direct3D11)', 'ANGLE (Intel, Intel(R) Iris(R) Xe Graphics Direct3D11)', 'ANGLE (NVIDIA, NVIDIA GeForce GTX 1650 Direct3D11)', 'Apple M1'])
  assert.ok(!oldGraphics(r), r);
console.log('Old graphics chips start in light mode; later ones do not.');
