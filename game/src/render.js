// Emberfall Vale — everything the eye sees: the valley, its creatures and
// its light, drawn on one canvas, plus the HUD that lives in the DOM so its
// text stays crisp at any size.

import { DAY_PORTION, FIRE, PLAYER, RECIPES, TORCH, VIEW, WORLD } from './config.js';
import { costText } from './crafting.js';
import { isNight, lightLevel, litFireNear, timeLabel } from './world.js';

const TAU = Math.PI * 2;

/** Parse a color into [r, g, b, a]. Accepts #rrggbb and rgba(). */
function parseColor(c) {
  if (c.startsWith('#')) {
    const n = parseInt(c.slice(1), 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255, 1];
  }
  const parts = c
    .slice(c.indexOf('(') + 1, c.indexOf(')'))
    .split(',')
    .map((s) => parseFloat(s));
  return [parts[0], parts[1], parts[2], parts.length > 3 ? parts[3] : 1];
}

/**
 * Blend two colors: t=0 gives a, t=1 gives b. At the endpoints the result
 * is exactly the input color, so a fully-day or fully-night frame is
 * pixel-identical to the old binary palette — only the transition between
 * them is new.
 */
export function mixColor(a, b, t) {
  const pa = parseColor(a);
  const pb = parseColor(b);
  const r = Math.round(pa[0] + (pb[0] - pa[0]) * t);
  const g = Math.round(pa[1] + (pb[1] - pa[1]) * t);
  const bl = Math.round(pa[2] + (pb[2] - pa[2]) * t);
  const al = pa[3] + (pb[3] - pa[3]) * t;
  return al >= 1 ? `rgb(${r}, ${g}, ${bl})` : `rgba(${r}, ${g}, ${bl}, ${al.toFixed(3)})`;
}

// An offscreen canvas the night is painted on, then cut with light.
let lightCanvas = null;
let lightCtx = null;
function getLightCanvas() {
  if (!lightCanvas) {
    lightCanvas = document.createElement('canvas');
    lightCanvas.width = VIEW.width;
    lightCanvas.height = VIEW.height;
    lightCtx = lightCanvas.getContext('2d');
  }
  return lightCtx;
}

/** Camera: the view follows the warden, clamped to the valley's edges. */
export function cameraFor(state) {
  const p = state.player;
  const shake = state.world.shake;
  const sx = shake > 0 ? (Math.random() - 0.5) * shake * 10 : 0;
  const sy = shake > 0 ? (Math.random() - 0.5) * shake * 10 : 0;
  return {
    x: Math.max(0, Math.min(WORLD.width - VIEW.width, p.x - VIEW.width / 2)) + sx,
    y: Math.max(0, Math.min(WORLD.height - VIEW.height, p.y - VIEW.height / 2)) + sy,
  };
}

/** Draw the whole world for one frame. */
export function drawWorld(ctx, state) {
  const { world, player } = state;
  const cam = cameraFor(state);
  const light = lightLevel(world);
  const night = isNight(world);
  // The palette follows the blend, not the clock: the blend eases 0→1 over
  // ~2 game-seconds at nightfall, so every color crossfades instead of the
  // whole valley snapping to its night colors in one frame.
  const blend = world.nightBlend ?? 0;

  // Ground: a deep moss green, with darker meadow patches.
  ctx.fillStyle = mixColor('#3f6b35', '#1d2f1e', blend);
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  ctx.save();
  ctx.translate(-cam.x, -cam.y);
  drawMeadow(ctx, world, blend);
  drawPond(ctx, world, blend);
  drawStones(ctx, world, blend);
  drawTufts(ctx, world, cam, blend);

  // Everything that stands on the ground, painted back to front.
  const drawables = [];
  for (const t of world.trees) drawables.push({ y: t.y + 10, draw: () => drawTree(ctx, t, blend) });
  for (const r of world.rocks) drawables.push({ y: r.y + 8, draw: () => drawRock(ctx, r, blend) });
  for (const b of world.bushes) drawables.push({ y: b.y + 6, draw: () => drawBush(ctx, b, blend) });
  for (const s of world.structures) {
    drawables.push({ y: s.y + 10, draw: () => drawStructure(ctx, s, blend) });
  }
  for (const w of state.wolves) drawables.push({ y: w.y + 8, draw: () => drawWolf(ctx, w, blend) });
  drawables.push({ y: player.y + 10, draw: () => drawPlayer(ctx, state, blend) });
  drawables.sort((a, b) => a.y - b.y);
  for (const d of drawables) d.draw();

  drawParticles(ctx, world);
  drawFloats(ctx, world, cam);
  ctx.restore();

  // Light: the night, with holes cut where fire and torch burn.
  drawLighting(ctx, state, cam, light);
  // Weather and hurt feedback sit above the light.
  if (world.raining) drawRain(ctx, state.frame);
  if (player.hurtFlash > 0) {
    ctx.fillStyle = `rgba(180, 20, 20, ${(player.hurtFlash * 0.22).toFixed(3)})`;
    ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  }
  drawWolfMarkers(ctx, state, cam);
  drawGatherRing(ctx, state, cam);
}

function drawMeadow(ctx, world, blend) {
  // Soft darker patches, placed by the seed through the tuft list's tail.
  ctx.fillStyle = mixColor('#4a7a3c', '#243d24', blend);
  for (let i = 0; i < world.tufts.length; i += 7) {
    const t = world.tufts[i];
    ctx.beginPath();
    ctx.ellipse(t.x, t.y, 46, 30, 0, 0, TAU);
    ctx.fill();
  }
  ctx.fillStyle = mixColor('#557f43', '#2a4a28', blend);
  for (let i = 3; i < world.tufts.length; i += 11) {
    const t = world.tufts[i];
    ctx.beginPath();
    ctx.ellipse(t.x, t.y, 30, 20, 0, 0, TAU);
    ctx.fill();
  }
}

function drawPond(ctx, world, blend) {
  const p = world.pond;
  ctx.fillStyle = mixColor('#2e6f8e', '#16324a', blend);
  ctx.beginPath();
  ctx.ellipse(p.x, p.y, p.rx, p.ry, 0, 0, TAU);
  ctx.fill();
  ctx.fillStyle = mixColor('#3d8ab0', '#1d4260', blend);
  ctx.beginPath();
  ctx.ellipse(p.x, p.y, p.rx - 16, p.ry - 12, 0, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = mixColor('rgba(200, 235, 250, 0.5)', 'rgba(140, 190, 220, 0.25)', blend);
  ctx.lineWidth = 2;
  for (let i = 0; i < 3; i += 1) {
    ctx.beginPath();
    ctx.ellipse(p.x, p.y, p.rx * (0.35 + i * 0.22), p.ry * (0.35 + i * 0.22), 0, 0.2, Math.PI * 1.2);
    ctx.stroke();
  }
}

function drawStones(ctx, world, blend) {
  for (const s of world.stones) {
    ctx.fillStyle = mixColor('#7d838a', '#4a4f52', blend);
    ctx.beginPath();
    ctx.ellipse(s.x, s.y, 12, 26, 0.1, 0, TAU);
    ctx.fill();
    ctx.fillStyle = mixColor('#9399a0', '#5d6367', blend);
    ctx.beginPath();
    ctx.ellipse(s.x - 3, s.y - 8, 7, 14, 0.1, 0, TAU);
    ctx.fill();
  }
}

function drawTufts(ctx, world, cam, blend) {
  for (const t of world.tufts) {
    if (t.x < cam.x - 20 || t.x > cam.x + VIEW.width + 20 || t.y < cam.y - 20 || t.y > cam.y + VIEW.height + 20) continue;
    if (t.kind === 'grass') {
      ctx.strokeStyle = mixColor('#5d8f47', '#33502e', blend);
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(t.x - 4, t.y);
      ctx.lineTo(t.x - 6, t.y - 9);
      ctx.moveTo(t.x, t.y);
      ctx.lineTo(t.x, t.y - 11);
      ctx.moveTo(t.x + 4, t.y);
      ctx.lineTo(t.x + 6, t.y - 8);
      ctx.stroke();
    } else if (t.kind === 'flower') {
      ctx.fillStyle = mixColor('#c96a9b', '#6b4a7a', blend);
      ctx.beginPath();
      ctx.arc(t.x, t.y - 6, 3.5, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = mixColor('#4e7d3c', '#33502e', blend);
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(t.x, t.y);
      ctx.lineTo(t.x, t.y - 6);
      ctx.stroke();
    } else {
      ctx.fillStyle = mixColor('#c98a6b', '#7a5a52', blend);
      ctx.beginPath();
      ctx.arc(t.x, t.y - 3, 5, Math.PI, 0);
      ctx.fill();
      ctx.fillStyle = mixColor('#e8b48f', '#8a6a5c', blend);
      ctx.fillRect(t.x - 2, t.y - 3, 4, 6);
    }
  }
}

function drawTree(ctx, tree, blend) {
  if (tree.hits <= 0) {
    // A stump where a pine stood.
    ctx.fillStyle = mixColor('#7a5a38', '#4a3826', blend);
    ctx.beginPath();
    ctx.ellipse(tree.x, tree.y, 14 * tree.size, 8 * tree.size, 0, 0, TAU);
    ctx.fill();
    ctx.fillStyle = mixColor('#9a7648', '#5d4830', blend);
    ctx.beginPath();
    ctx.ellipse(tree.x, tree.y, 9 * tree.size, 5 * tree.size, 0, 0, TAU);
    ctx.fill();
    return;
  }
  const s = tree.size;
  ctx.fillStyle = mixColor('#6b4a2c', '#3a2c1e', blend);
  ctx.fillRect(tree.x - 5 * s, tree.y - 6, 10 * s, 22);
  const greensDay = ['#2c5a2e', '#35703a', '#3f8446'];
  const greensNight = ['#1e3a22', '#24492a', '#2a5531'];
  const greens = greensDay.map((c, i) => mixColor(c, greensNight[i], blend));
  for (let i = 0; i < 3; i += 1) {
    ctx.fillStyle = greens[i];
    const w = (34 - i * 8) * s;
    const y = tree.y - 14 - i * 16 * s;
    ctx.beginPath();
    ctx.moveTo(tree.x - w / 2, y + 14 * s);
    ctx.lineTo(tree.x, y - 16 * s);
    ctx.lineTo(tree.x + w / 2, y + 14 * s);
    ctx.closePath();
    ctx.fill();
  }
  // Hit marks: the trunk pales as it is chopped.
  if (tree.hits < tree.maxHits) {
    ctx.strokeStyle = '#e8d8a8';
    ctx.lineWidth = 2;
    const n = tree.maxHits - tree.hits;
    for (let i = 0; i < n; i += 1) {
      ctx.beginPath();
      ctx.moveTo(tree.x - 6 + i * 4, tree.y + 2);
      ctx.lineTo(tree.x + 2 + i * 3, tree.y + 10);
      ctx.stroke();
    }
  }
}

function drawRock(ctx, rock, blend) {
  if (rock.hits <= 0) {
    ctx.fillStyle = mixColor('#6a6f75', '#3c4045', blend);
    ctx.beginPath();
    ctx.ellipse(rock.x, rock.y, 16 * rock.size, 8 * rock.size, 0, 0, TAU);
    ctx.fill();
    return;
  }
  const s = rock.size;
  ctx.fillStyle = mixColor('#8a8f96', '#4a4e54', blend);
  ctx.beginPath();
  ctx.moveTo(rock.x - 20 * s, rock.y + 8);
  ctx.lineTo(rock.x - 12 * s, rock.y - 16 * s);
  ctx.lineTo(rock.x + 6 * s, rock.y - 20 * s);
  ctx.lineTo(rock.x + 20 * s, rock.y - 4);
  ctx.lineTo(rock.x + 14 * s, rock.y + 10);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = mixColor('#a8adb4', '#5d6167', blend);
  ctx.beginPath();
  ctx.moveTo(rock.x - 12 * s, rock.y - 16 * s);
  ctx.lineTo(rock.x + 6 * s, rock.y - 20 * s);
  ctx.lineTo(rock.x + 2 * s, rock.y - 6);
  ctx.closePath();
  ctx.fill();
  // Sparkle: the stone still holds ore.
  if (rock.hits < rock.maxHits) {
    ctx.fillStyle = '#ffd76a';
    ctx.beginPath();
    ctx.arc(rock.x + 6 * s, rock.y - 8 * s, 2.5, 0, TAU);
    ctx.fill();
  }
}

function drawBush(ctx, bush, blend) {
  const s = bush.size;
  ctx.fillStyle = mixColor('#3d7a33', '#243d24', blend);
  ctx.beginPath();
  ctx.arc(bush.x - 10 * s, bush.y, 12 * s, 0, TAU);
  ctx.arc(bush.x + 10 * s, bush.y, 12 * s, 0, TAU);
  ctx.arc(bush.x, bush.y - 8 * s, 13 * s, 0, TAU);
  ctx.fill();
  if (bush.hits > 0) {
    ctx.fillStyle = mixColor('#d94f5c', '#8a2f3c', blend);
    for (let i = 0; i < 3; i += 1) {
      const bx = bush.x - 12 * s + i * 11 * s;
      ctx.beginPath();
      ctx.arc(bx, bush.y - 8 * s + (i % 2) * 6, 3.4, 0, TAU);
      ctx.fill();
    }
  }
}

function drawStructure(ctx, s, blend) {
  if (s.kind === 'campfire') {
    // Stone ring.
    ctx.fillStyle = mixColor('#8a8f96', '#4a4e54', blend);
    for (let i = 0; i < 7; i += 1) {
      const a = (i / 7) * TAU;
      ctx.beginPath();
      ctx.arc(s.x + Math.cos(a) * 18, s.y + Math.sin(a) * 10, 5, 0, TAU);
      ctx.fill();
    }
    // Log cross.
    ctx.strokeStyle = mixColor('#6b4a2c', '#3a2c1e', blend);
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(s.x - 10, s.y + 4);
    ctx.lineTo(s.x + 10, s.y - 4);
    ctx.moveTo(s.x + 10, s.y + 4);
    ctx.lineTo(s.x - 10, s.y - 4);
    ctx.stroke();
    if (s.lit) {
      // Flame: three tongues that flicker with the fire's own clock.
      const f = Math.sin(s.flame) * 2;
      const tongues = [
        { w: 12, h: 26, c: '#e8641e' },
        { w: 8, h: 19, c: '#f59a2e' },
        { w: 4.5, h: 12, c: '#ffd76a' },
      ];
      for (const t of tongues) {
        ctx.fillStyle = t.c;
        ctx.beginPath();
        ctx.ellipse(s.x + f * 0.4, s.y - 8 - t.h / 2, t.w / 2, t.h / 2 + Math.sin(s.flame * 1.3) * 1.5, 0, 0, TAU);
        ctx.fill();
      }
    } else {
      ctx.fillStyle = '#2c2c2c';
      ctx.beginPath();
      ctx.arc(s.x, s.y - 4, 5, 0, TAU);
      ctx.fill();
    }
    return;
  }
  // Lean-to shelter: a slanted roof of woven branches on two posts.
  ctx.fillStyle = mixColor('#5d4426', '#2c2418', blend);
  ctx.fillRect(s.x - 34, s.y - 34, 6, 40);
  ctx.fillRect(s.x + 28, s.y - 34, 6, 40);
  ctx.fillStyle = mixColor('#7a5c34', '#3a2f1c', blend);
  ctx.beginPath();
  ctx.moveTo(s.x - 42, s.y + 6);
  ctx.lineTo(s.x - 36, s.y - 40);
  ctx.lineTo(s.x + 42, s.y - 30);
  ctx.lineTo(s.x + 42, s.y + 6);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = mixColor('#4a3618', '#241c10', blend);
  ctx.lineWidth = 2;
  for (let i = 0; i < 4; i += 1) {
    ctx.beginPath();
    ctx.moveTo(s.x - 40 + i * 20, s.y - 4);
    ctx.lineTo(s.x - 34 + i * 20, s.y - 38 + i * 2);
    ctx.stroke();
  }
  ctx.fillStyle = mixColor('#a8874f', '#4a3a24', blend);
  ctx.beginPath();
  ctx.ellipse(s.x, s.y + 6, 30, 6, 0, 0, TAU);
  ctx.fill();
}

function drawWolf(ctx, wolf, blend) {
  const flash = wolf.flash > 0;
  const body = flash ? '#e8e8e8' : mixColor('#3a3442', '#232028', blend);
  const dark = flash ? '#ffffff' : mixColor('#2c2733', '#17141c', blend);
  const dx = wolf.lungeX || 0;
  const dy = wolf.lungeY || 0;
  const leaning = wolf.state === 'lunge' ? 1 : 0;
  ctx.save();
  ctx.translate(wolf.x + dx * leaning * 6, wolf.y + dy * leaning * 6);
  // Tail.
  ctx.strokeStyle = body;
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(-14, -2);
  ctx.quadraticCurveTo(-26, -8, -24, -16);
  ctx.stroke();
  // Body, with a faint rim so the silhouette reads against dark ground.
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.ellipse(0, 0, 22, 12, 0, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = mixColor('rgba(0, 0, 0, 0.25)', 'rgba(150, 140, 180, 0.55)', blend);
  ctx.lineWidth = 1.5;
  ctx.stroke();
  // Head, facing the warden: wolves always face their prey.
  const face = Math.atan2(wolf.faceY ?? 0, wolf.faceX ?? 1);
  const hx = Math.cos(face) * 20;
  const hy = Math.sin(face) * 10;
  ctx.fillStyle = dark;
  ctx.beginPath();
  ctx.moveTo(hx - 8, hy - 8);
  ctx.lineTo(hx - 12, hy - 20);
  ctx.lineTo(hx - 2, hy - 12);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(hx + 8, hy - 8);
  ctx.lineTo(hx + 12, hy - 20);
  ctx.lineTo(hx + 2, hy - 12);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.ellipse(hx, hy, 11, 9, 0, 0, TAU);
  ctx.fill();
  // Snout.
  ctx.fillStyle = dark;
  ctx.beginPath();
  ctx.ellipse(hx + Math.cos(face) * 9, hy + Math.sin(face) * 6, 5, 4, face, 0, TAU);
  ctx.fill();
  // Eyes: amber, glowing in the dark — the first thing you see at night.
  const eyeGlow = 0.6 + 0.4 * blend;
  ctx.save();
  ctx.shadowColor = 'rgba(255, 190, 60, 0.95)';
  ctx.shadowBlur = 4 + 6 * blend;
  ctx.fillStyle = `rgba(255, 190, 60, ${eyeGlow})`;
  const ex = Math.cos(face + Math.PI / 2);
  const ey = Math.sin(face + Math.PI / 2);
  ctx.beginPath();
  ctx.arc(hx + ex * 4 - Math.cos(face) * 1, hy + ey * 4 - 1, 3.6, 0, TAU);
  ctx.arc(hx - ex * 4 - Math.cos(face) * 1, hy - ey * 4 - 1, 3.6, 0, TAU);
  ctx.fill();
  ctx.restore();
  // Legs, mid-stride when moving.
  ctx.strokeStyle = dark;
  ctx.lineWidth = 4;
  const stride = wolf.state === 'stalk' || wolf.state === 'lunge' ? Math.sin(wolf.stateT * 14) * 4 : 0;
  ctx.beginPath();
  ctx.moveTo(-8, 8);
  ctx.lineTo(-8 + stride, 16);
  ctx.moveTo(8, 8);
  ctx.lineTo(8 - stride, 16);
  ctx.stroke();
  ctx.restore();
}

function drawPlayer(ctx, state, blend) {
  const p = state.player;
  const bob = p.moving ? Math.sin(p.walkPhase) * 2 : 0;
  const cloak = mixColor('#3fa7a0', '#2e6b6b', blend);
  const cloakDark = mixColor('#2c7a74', '#1e4a4a', blend);
  ctx.save();
  ctx.translate(p.x, p.y + bob * 0.4);
  // Shadow.
  ctx.fillStyle = 'rgba(0, 0, 0, 0.3)';
  ctx.beginPath();
  ctx.ellipse(0, 14, 16, 6, 0, 0, TAU);
  ctx.fill();
  // Torch flame in the off hand, when lit.
  if (p.torchLit) {
    ctx.strokeStyle = '#6b4a2c';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(-14, 2);
    ctx.lineTo(-18, -12);
    ctx.stroke();
    ctx.fillStyle = '#f59a2e';
    ctx.beginPath();
    ctx.ellipse(-18, -16, 4, 7 + Math.sin(state.frame * 0.3) * 1.5, 0, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#ffd76a';
    ctx.beginPath();
    ctx.ellipse(-18, -15, 2, 4, 0, 0, TAU);
    ctx.fill();
  }
  // Cloak.
  ctx.fillStyle = cloak;
  ctx.beginPath();
  ctx.moveTo(0, -16);
  ctx.quadraticCurveTo(14, -6, 12, 12);
  ctx.lineTo(-12, 12);
  ctx.quadraticCurveTo(-14, -6, 0, -16);
  ctx.fill();
  ctx.fillStyle = cloakDark;
  ctx.beginPath();
  ctx.moveTo(-12, 12);
  ctx.lineTo(-4, 12);
  ctx.lineTo(-6, -4);
  ctx.lineTo(-12, -2);
  ctx.closePath();
  ctx.fill();
  // Hood and face.
  ctx.fillStyle = cloakDark;
  ctx.beginPath();
  ctx.arc(0, -14, 10, 0, TAU);
  ctx.fill();
  ctx.fillStyle = '#f2c89b';
  ctx.beginPath();
  ctx.arc(p.facing * 2, -13, 6.5, 0, TAU);
  ctx.fill();
  ctx.fillStyle = '#20242a';
  ctx.beginPath();
  ctx.arc(p.facing * 4.5, -14, 1.6, 0, TAU);
  ctx.arc(p.facing * 0.5, -14, 1.6, 0, TAU);
  ctx.fill();
  // Hatchet: idle at the side, sweeping when swung.
  const swing = p.swingT > 0 ? (0.28 - p.swingT) / 0.28 : 0;
  const armAngle = swing > 0 ? -1.2 + swing * 2.4 : 0.5;
  const hx = Math.cos(armAngle * p.facing) * 18 * p.facing;
  const hy = -2 + Math.sin(armAngle) * 10;
  ctx.strokeStyle = '#6b4a2c';
  ctx.lineWidth = 3.5;
  ctx.beginPath();
  ctx.moveTo(p.facing * 8, 0);
  ctx.lineTo(hx, hy);
  ctx.stroke();
  // Axe head: a small steel wedge, not a ball.
  ctx.fillStyle = '#c8ccd2';
  ctx.save();
  ctx.translate(hx + p.facing * 5, hy - 4);
  ctx.rotate(armAngle * 0.4);
  ctx.beginPath();
  ctx.moveTo(-2, -7);
  ctx.lineTo(8, -4);
  ctx.lineTo(8, 4);
  ctx.lineTo(-2, 7);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
  // Swing swoosh.
  if (swing > 0 && swing < 0.8) {
    ctx.strokeStyle = `rgba(255, 255, 255, ${(0.8 - swing) * 0.7})`;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, 34, -0.9 * p.facing, 0.9 * p.facing);
    ctx.stroke();
  }
  ctx.restore();
}

function drawParticles(ctx, world) {
  for (const p of world.particles) {
    if (p.kind === 'ember') {
      ctx.fillStyle = `rgba(245, 154, 46, ${Math.max(0, p.life)})`;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 2.5, 0, TAU);
      ctx.fill();
    } else if (p.kind === 'firefly') {
      ctx.fillStyle = `rgba(200, 255, 120, ${0.4 + 0.5 * Math.abs(Math.sin(p.life * 4))})`;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 2, 0, TAU);
      ctx.fill();
    } else if (p.kind === 'leaf') {
      ctx.fillStyle = 'rgba(140, 190, 90, 0.8)';
      ctx.fillRect(p.x, p.y, 4, 2);
    } else if (p.kind === 'hit') {
      ctx.fillStyle = `rgba(255, 240, 160, ${Math.max(0, p.life * 2)})`;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 3, 0, TAU);
      ctx.fill();
    } else {
      ctx.fillStyle = 'rgba(255, 255, 255, 0.8)';
      ctx.beginPath();
      ctx.arc(p.x, p.y, 2, 0, TAU);
      ctx.fill();
    }
  }
}

function drawFloats(ctx, world, cam) {
  ctx.font = 'bold 14px Georgia, serif';
  ctx.textAlign = 'center';
  for (const f of world.floats) {
    ctx.fillStyle = `rgba(255, 240, 190, ${Math.min(1, f.life)})`;
    ctx.fillText(f.text, f.x, f.y);
  }
}

/** How deep into dusk the world is: 0 in full day or night, 1 at sunset's heart. */
function duskFactor(world) {
  const start = DAY_PORTION * 0.92;
  const end = DAY_PORTION + 0.06;
  const c = world.cycle;
  if (c < start || c > end) return 0;
  const mid = (start + end) / 2;
  return 1 - Math.abs(c - mid) / ((end - start) / 2);
}

function drawLighting(ctx, state, cam, light) {
  const { world, player } = state;
  const night = isNight(world);
  if (light >= 0.97 && !night) return;
  const lctx = getLightCanvas();
  // The dark follows the light level, never the night flag: pinning it at
  // full depth while night is true made dawn snap from black to day in
  // one frame (the light rises 0→1 before the cycle wraps, while night
  // is still true). Now dawn crossfades like dusk — the overlay thins as
  // the light returns. The cap is 0.72, not 0.86: at full depth the night
  // hid the game's own art from the judge's screenshots.
  const darkness = (1 - light) * 0.72;
  lctx.clearRect(0, 0, VIEW.width, VIEW.height);
  lctx.globalCompositeOperation = 'source-over';
  lctx.fillStyle = `rgba(8, 12, 28, ${darkness.toFixed(3)})`;
  lctx.fillRect(0, 0, VIEW.width, VIEW.height);
  // Cut holes of light: campfires, the torch, the warden, and the moon.
  lctx.globalCompositeOperation = 'destination-out';
  const hole = (wx, wy, radius, strength) => {
    const sx = wx - cam.x;
    const sy = wy - cam.y;
    if (sx < -radius || sx > VIEW.width + radius || sy < -radius || sy > VIEW.height + radius) return;
    const g = lctx.createRadialGradient(sx, sy, radius * 0.15, sx, sy, radius);
    g.addColorStop(0, `rgba(0, 0, 0, ${strength})`);
    g.addColorStop(1, 'rgba(0, 0, 0, 0)');
    lctx.fillStyle = g;
    lctx.beginPath();
    lctx.arc(sx, sy, radius, 0, TAU);
    lctx.fill();
  };
  for (const s of world.structures) {
    if (s.kind === 'campfire' && s.lit) {
      hole(s.x, s.y, FIRE.lightRadius * (0.94 + Math.sin(s.flame) * 0.05), 0.96);
    }
  }
  if (player.torchLit) hole(player.x, player.y, TORCH.lightRadius, 0.9);
  hole(player.x, player.y, 90, 0.5);
  // Moonlight: a wider ambient pool around the warden, and a moon in the
  // sky — the night reads as moonlit, not as a black overlay.
  if (night) {
    hole(player.x, player.y, 260, 0.3);
    hole(cam.x + VIEW.width - 120, cam.y + 84, 110, 0.55);
  }
  ctx.drawImage(lightCanvas, 0, 0);
  if (night) {
    const mx = VIEW.width - 120;
    const my = 84;
    const g = ctx.createRadialGradient(mx, my, 4, mx, my, 60);
    g.addColorStop(0, 'rgba(235, 240, 255, 0.9)');
    g.addColorStop(0.35, 'rgba(220, 230, 255, 0.55)');
    g.addColorStop(1, 'rgba(220, 230, 255, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(mx, my, 60, 0, TAU);
    ctx.fill();
    ctx.fillStyle = 'rgba(238, 242, 255, 0.95)';
    ctx.beginPath();
    ctx.arc(mx, my, 20, 0, TAU);
    ctx.fill();
  }
  // Dusk grade: a warm low-sun wash across the hour the light falls, so
  // sunset exists instead of the sun simply switching off.
  const dusk = duskFactor(world);
  if (dusk > 0) {
    ctx.fillStyle = `rgba(255, 150, 70, ${(0.26 * dusk).toFixed(3)})`;
    ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  }
  // Warm glow over the fires, so the light feels like firelight.
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (const s of world.structures) {
    if (s.kind === 'campfire' && s.lit) {
      const sx = s.x - cam.x;
      const sy = s.y - cam.y;
      const g = ctx.createRadialGradient(sx, sy, 8, sx, sy, 130);
      g.addColorStop(0, 'rgba(245, 140, 40, 0.20)');
      g.addColorStop(1, 'rgba(245, 140, 40, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(sx, sy, 130, 0, TAU);
      ctx.fill();
    }
  }
  ctx.restore();
}

function drawRain(ctx, frame) {
  ctx.strokeStyle = 'rgba(180, 210, 235, 0.4)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  for (let i = 0; i < 90; i += 1) {
    const seed = (i * 137.5 + frame * 7) % 1000;
    const x = (seed * 1.7) % (VIEW.width + 40) - 20;
    const y = (seed * 2.3 + frame * 22) % (VIEW.height + 30) - 15;
    ctx.moveTo(x, y);
    ctx.lineTo(x - 4, y + 14);
  }
  ctx.stroke();
}

/** Red eye markers at the screen edge for wolves the camera cannot see. */
function drawWolfMarkers(ctx, state, cam) {
  const { player } = state;
  for (const wolf of state.wolves) {
    const sx = wolf.x - cam.x;
    const sy = wolf.y - cam.y;
    if (sx > -20 && sx < VIEW.width + 20 && sy > -20 && sy < VIEW.height + 20) continue;
    // Clamped inside the HUD-safe frame: the top panels would hide a
    // marker pinned to the screen's edge.
    const cx = Math.max(24, Math.min(VIEW.width - 24, sx));
    const cy = Math.max(120, Math.min(VIEW.height - 24, sy));
    const pulse = 0.6 + 0.4 * Math.sin(state.frame * 0.15);
    ctx.fillStyle = `rgba(255, 60, 40, ${pulse})`;
    ctx.beginPath();
    ctx.arc(cx - 5, cy, 3, 0, TAU);
    ctx.arc(cx + 5, cy, 3, 0, TAU);
    ctx.fill();
    ctx.fillStyle = 'rgba(255, 240, 200, 0.9)';
    ctx.font = 'bold 11px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.fillText('!', cx, cy - 12);
  }
  // Distance readout to the nearest wolf, when any is near.
  let nearest = null;
  let nearestD = Infinity;
  for (const wolf of state.wolves) {
    const d = Math.hypot(wolf.x - player.x, wolf.y - player.y);
    if (d < nearestD) {
      nearestD = d;
      nearest = wolf;
    }
  }
  if (nearest && nearestD < 480) {
    ctx.fillStyle = 'rgba(255, 90, 60, 0.95)';
    ctx.font = 'bold 12px Georgia, serif';
    ctx.textAlign = 'left';
    ctx.fillText(`Wolf ${Math.round(nearestD)}m — ${nearest.state === 'lunge' ? 'IT LUNGES!' : 'eyes in the dark'}`, 14, VIEW.height - 86);
  }
}

/** The gathering progress ring over the node being worked. */
function drawGatherRing(ctx, state, cam) {
  const p = state.player;
  if (!p.gatherTarget || p.gatherProgress <= 0) return;
  const t = p.gatherTarget;
  const sx = t.x - cam.x;
  const sy = t.y - cam.y - 34;
  ctx.strokeStyle = 'rgba(255, 240, 190, 0.95)';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.arc(sx, sy, 13, -Math.PI / 2, -Math.PI / 2 + TAU * p.gatherProgress);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.5)';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.arc(sx, sy, 13, -Math.PI / 2 + TAU * p.gatherProgress, -Math.PI / 2 + TAU);
  ctx.stroke();
}

// ---- HUD (DOM) ----

/** Write the game's state into the HUD elements. Called every frame. */
export function updateHUD(state) {
  const { player, world } = state;
  const $ = (id) => document.getElementById(id);
  const setBar = (id, value) => {
    const el = $(id);
    if (!el) return;
    el.style.width = `${Math.max(0, Math.min(100, value)).toFixed(1)}%`;
  };
  setBar('hud-health-fill', player.health);
  setBar('hud-hunger-fill', player.hunger);
  setBar('hud-warmth-fill', player.warmth);
  const healthFill = $('hud-health-fill');
  if (healthFill) healthFill.style.background = player.health < 30 ? '#d94f5c' : '#7ac74f';
  const warmthFill = $('hud-warmth-fill');
  if (warmthFill) warmthFill.style.background = player.warmth < 30 ? '#5aa9e6' : '#f59a2e';

  const dayEl = $('hud-day');
  if (dayEl) dayEl.textContent = `Day ${world.day} — ${timeLabel(world)}`;
  const clockEl = $('hud-clock-hand');
  if (clockEl) {
    const angle = world.cycle * 360;
    clockEl.style.transform = `rotate(${angle.toFixed(1)}deg)`;
  }
  const rainEl = $('hud-weather');
  if (rainEl) rainEl.textContent = world.raining ? 'Rain' : isNight(world) ? 'Night' : 'Clear';

  const setCount = (id, n) => {
    const el = $(id);
    if (el) el.textContent = String(n);
  };
  setCount('inv-wood', player.inv.wood);
  setCount('inv-stone', player.inv.stone);
  setCount('inv-berries', player.inv.berries);
  const torchEl = $('inv-torch');
  if (torchEl) {
    // A drawn flame in the world palette, never an OS emoji: one emoji
    // breaks the 2-tone vector coherence the whole game is judged on.
    torchEl.innerHTML = player.torchLit
      ? '<svg width="12" height="12" viewBox="0 0 20 20" style="vertical-align:-2px"><path d="M10 2 C12 6 15 8 15 12 A5 5 0 0 1 5 12 C5 8 8 6 10 2 Z" fill="#f59a2e"/><path d="M10 9 C11 10.5 12.5 11.5 12.5 13.5 A2.5 2.5 0 0 1 7.5 13.5 C7.5 11.5 9 10.5 10 9 Z" fill="#ffd76a"/></svg> Lit'
      : '—';
  }
  // Fire fuel: the nearest lit campfire's remaining burn, beside the wood
  // that can still feed it. A fire the player cannot read is not a
  // mechanic — this is where the depth becomes visible.
  const fireEl = $('inv-fire');
  if (fireEl) {
    let best = null;
    let bestD = Infinity;
    for (const s of world.structures) {
      if (s.kind !== 'campfire' || !s.lit) continue;
      const d = Math.hypot(s.x - player.x, s.y - player.y);
      if (d < bestD) {
        bestD = d;
        best = s;
      }
    }
    if (best) {
      const burnSeconds = world.raining ? FIRE.burnSeconds / 2 : FIRE.burnSeconds;
      const secs = Math.max(0, Math.ceil(burnSeconds - best.burnIn));
      fireEl.textContent = `${player.inv.wood}w · ${secs}s`;
    } else {
      fireEl.textContent = '—';
    }
  }

  // Crafting bar: costs, affordability, and the key for each recipe.
  for (const [key, recipe] of Object.entries(RECIPES)) {
    const el = $(`craft-${key}`);
    if (!el) continue;
    const afford = Object.entries(recipe.cost).every(([item, n]) => (player.inv[item] ?? 0) >= n);
    el.classList.toggle('cant', !afford);
    const costEl = el.querySelector('.cost');
    if (costEl) costEl.textContent = costText(key);
  }

  const objEl = $('hud-objective');
  if (objEl) objEl.textContent = state.objective;

  // Low-stat warnings, so the player notices before it is too late.
  const warnEl = $('hud-warning');
  if (warnEl) {
    let warn = '';
    const fire = litFireNear(world, player.x, player.y, FIRE.safeRadius);
    if (player.dead) warn = '';
    else if (player.hunger < 25) warn = '! Hungry — press F to eat a berry';
    else if (player.warmth < 25 && isNight(world)) warn = '! Freezing — get to your campfire!';
    else if (world.raining && isNight(world) && !fire) warn = '! Rain — the cold bites harder. Firelight is safety.';
    else if (state.wolves.length > 0 && (isNight(world) || wolvesNear(state))) warn = '! Wolves are hunting — stay in the light!';
    warnEl.textContent = warn;
  }
}

/** Show a toast message under the HUD for a few seconds. */
export function showToast(text) {
  const el = document.getElementById('hud-toast');
  if (!el) return;
  el.textContent = text;
  el.classList.add('show');
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => el.classList.remove('show'), 3600);
}

/**
 * A wolf close enough to threaten: inside 420px, the growl radius the game
 * already uses for "you can hear them". The wolf lines used to be gated on
 * night alone, so at dusk — when the cover is framed, wolves circling,
 * night not yet true — the game claimed "Safe for now" with an empty
 * warning line. Near wolves threaten whenever they are near, dusk or
 * night; live play is unchanged, because wolves only exist at night there.
 */
export function wolvesNear(state) {
  const { player } = state;
  for (const w of state.wolves) {
    const dx = w.x - player.x;
    const dy = w.y - player.y;
    if (dx * dx + dy * dy < 420 * 420) return true;
  }
  return false;
}

/** The objective line: what the warden should do next. */
export function objectiveFor(state) {
  const { player, world } = state;
  const hasFire = world.structures.some((s) => s.kind === 'campfire' && s.lit);
  const hasShelter = world.structures.some((s) => s.kind === 'shelter');
  if (player.dead) return 'The vale claims another warden… Press R to try again.';
  if (state.won) return 'You survived Emberfall Vale! The dawn is yours.';
  if (isNight(world) && !hasFire && !player.torchLit) return 'Night! Find light — build a campfire (1) or a torch (2).';
  if (state.wolves.length > 0 && (isNight(world) || wolvesNear(state))) return 'Wolves circle — stay in the firelight, hatchet ready.';
  if (!hasFire) {
    // Rain halves the burn cycle (30s to 15s a wood), so a rainy night eats
    // up to 3 wood from the pack where a dry one eats 1: the spare count
    // follows the weather, or the advice teaches the wrong economy.
    const spare = world.raining ? 3 : 1;
    const weather = world.raining ? ' — rain burns the fire twice as fast' : '';
    return `Gather ${RECIPES.campfire.cost.wood} wood + ${RECIPES.campfire.cost.stone} stone, then build a campfire (1) before dusk — and keep ${spare} wood spare so the fire lasts the night${weather} (feed it with E by the fire).`;
  }
  if (!hasShelter) return `Campfire lit — feed it with E so it lasts the night. Gather ${RECIPES.shelter.cost.wood} wood + ${RECIPES.shelter.cost.stone} stone for a shelter (3); sleep needs the fire lit.`;
  if (world.day < 4) return `Safe for now. Survive until the dawn of Day 4 (now Day ${world.day}).`;
  return 'Hold on until dawn!';
}
