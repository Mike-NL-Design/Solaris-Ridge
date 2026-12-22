import test from 'node:test';
import assert from 'node:assert/strict';
import { computeSpeedFxParams, SpeedFxShader } from './speedFx';

test('computeSpeedFxParams is zero at rest and suppressed outside playing mode', () => {
  const slow = computeSpeedFxParams(30, false, 1.0, 'playing');
  assert.equal(slow.motionBlur, 0);
  assert.equal(slow.chromaticAberration, 0);
  assert.equal(slow.rush, 0);

  const launchBoost = computeSpeedFxParams(35, true, 1.0, 'playing');
  assert.equal(launchBoost.motionBlur, 0);
  assert.equal(launchBoost.chromaticAberration, 0);

  for (const mode of ['title', 'paused', 'photo', 'builder', 'scores', 'gameover'] as const) {
    const blocked = computeSpeedFxParams(180, true, 5.0, mode);
    assert.equal(blocked.motionBlur, 0, `${mode} should keep frame crisp`);
    assert.equal(blocked.chromaticAberration, 0, `${mode} should disable aberration`);
  }
});

test('computeSpeedFxParams scales smoothly with speed, boost, and high-G drops', () => {
  const cruise = computeSpeedFxParams(95, false, 1.2, 'playing');
  const fast = computeSpeedFxParams(155, false, 1.5, 'playing');
  const boosted = computeSpeedFxParams(155, true, 4.5, 'playing');

  assert.ok(cruise.motionBlur > 0, 'cruising speed triggers subtle radial blur');
  assert.ok(fast.motionBlur > cruise.motionBlur, 'faster speed increases blur');
  assert.ok(
    fast.chromaticAberration > cruise.chromaticAberration,
    'faster speed increases RGB chromatic aberration'
  );
  assert.ok(boosted.motionBlur > fast.motionBlur, 'boost + high G boosts blur further');
  assert.ok(boosted.motionBlur <= 0.9, 'motion blur stays bounded');
  assert.ok(boosted.chromaticAberration <= 0.011, 'chromatic aberration stays bounded');
});

test('SpeedFxShader exposes required GLSL uniforms and fragment math', () => {
  assert.ok('tDiffuse' in SpeedFxShader.uniforms);
  assert.ok('uBlurAmount' in SpeedFxShader.uniforms);
  assert.ok('uChromaticAmount' in SpeedFxShader.uniforms);
  assert.ok(SpeedFxShader.fragmentShader.includes('uChromaticAmount'));
  assert.ok(SpeedFxShader.fragmentShader.includes('uBlurAmount'));
});
