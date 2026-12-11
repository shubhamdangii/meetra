import assert from 'node:assert/strict';
import test from 'node:test';
import { carouselFit, carouselCardVisible } from '../src/components/vendor/reactbits/carousel-viewport.mjs';

test('mobile keeps a readable centered card instead of squeezing all 12–15 cards', () => {
  for (const width of [280, 320, 350, 390, 430]) {
    for (const spanX of [720, 920, 1150]) {
      const scaled = carouselFit(width * .94, 300 * .92, spanX, 260, 190, 160) * 190;
      assert.ok(scaled >= Math.min(160, width * .94 * .56) - .001);
      assert.ok(scaled <= 190);
    }
  }
});
test('desktop ring fits its container and height stays bounded', () => {
  assert.equal(carouselFit(900, 380, 1060, 370, 280, 0), 900/1060);
  assert.equal(carouselFit(340, 190, 900, 260, 190, 160), 190/260);
});
test('front window limits 12–15 cards and every card can rotate into view', () => {
  for (const n of [12, 13, 14, 15]) {
    const step = 360/n;
    for (let active=0; active<n; active++) {
      const angles=Array.from({length:n},(_,i)=>((((i-active)*step+180)%360+360)%360)-180);
      assert.ok(angles.filter(a=>carouselCardVisible(a,step,7)).length<=7);
      assert.ok(carouselCardVisible(angles[active],step,7));
      assert.ok(!carouselCardVisible(180,step,7));
    }
  }
});
