import assert from 'node:assert/strict';
import { WorldV2 } from '../src/v2/world.ts';
import { EntityManagerV2 } from '../src/v2/entities.ts';
import { InventoryManager } from '../src/v2/inventory.ts';
import { WorldSystemsV2 } from '../src/v2/systems.ts';
import { BLOCK_DEFS } from '../src/v2/blocks.ts';

console.log('1) Verifying spawn safety across 30 random seeds...');
for (let i = 0; i < 30; i++) {
  const world = new WorldV2(`seed-test-${i}`, false);
  world.ensureChunksAround(18, 12, 2);
  const em = new EntityManagerV2(world);
  const spawn = em.validateAndResolveSpawn(world, 18, 12, 16);
  const tx = Math.floor(spawn.x);
  const ty = Math.floor(spawn.y);
  const cell = world.getTerrainCell(tx, ty);
  assert.ok(cell, `Cell missing for seed ${i}`);
  assert.equal(cell.waterLevel, 0, `Spawned in water for seed ${i}`);
  assert.ok(em.detector.isWalkable(spawn.x, spawn.y), `Spawn not walkable for seed ${i}`);
}
console.log('   OK: 30/30 seeds spawned safely!');

console.log('2) Verifying walled-off spawn relocation...');
{
  const world = new WorldV2('walled-spawn-test', true);
  world.ensureChunksAround(18, 12, 2);
  const baseZ = world.blockMap.getColumnTopZ(18, 12) + 1;
  // Box in (18, 12) on all 4 sides with stone walls
  world.placeBlock('stone_wall', 17, 12, baseZ, 'player');
  world.placeBlock('stone_wall', 19, 12, baseZ, 'player');
  world.placeBlock('stone_wall', 18, 11, baseZ, 'player');
  world.placeBlock('stone_wall', 18, 13, baseZ, 'player');
  const em = new EntityManagerV2(world);
  const res = em.validateAndResolveSpawn(world, 18, 12, 16);
  assert.equal(res.relocated, true, 'Player should have been relocated out of walled 1x1 box');
  assert.ok(Math.floor(res.x) !== 18 || Math.floor(res.y) !== 12, 'Must not remain inside walled box');
}
console.log('   OK: Walled-off spawn properly relocated!');

console.log('3) Verifying standable fences & diagonal corner clipping prevention...');
{
  assert.equal(BLOCK_DEFS.fence.walkableTop, true, 'Fence top must be walkable');
  assert.equal(BLOCK_DEFS.fence.requireJumpToEnter, true, 'Fence must require jump from ground');
  const world = new WorldV2('fence-test', true);
  world.ensureChunksAround(18, 12, 2);
  const gz = world.blockMap.getColumnTopZ(18, 12) + 1;
  world.placeBlock('fence', 18, 12, gz, 'player');
  world.placeBlock('fence', 19, 12, gz, 'player');
  const fromGround = world.canTraverse(17, 12, 18, 12);
  assert.equal(fromGround.reason, 'step_up', 'Walking from ground to fence should require step_up/jump');
  const alongFences = world.canTraverse(18, 12, 19, 12);
  assert.equal(alongFences.reason, 'flat', 'Walking along connected fences should be flat');
  // Diagonal corner clip test
  world.placeBlock('fence', 10, 11, gz, 'player');
  world.placeBlock('fence', 11, 10, gz, 'player');
  const diag = world.canTraverse(10, 10, 11, 11);
  assert.equal(diag.walkable, false, 'Diagonal clip between two fences must be blocked');
}
console.log('   OK: Standable fences and diagonal clipping verified!');

console.log('4) Verifying NPC hit crash fix (no undefined as any)...');
{
  const world = new WorldV2('npc-hit-test', true);
  world.ensureChunksAround(18, 12, 2);
  const em = new EntityManagerV2(world);
  em.spawnAnimalsInVisibleChunks(world, 18.5, 12.5);
  // Hit directly at player location with world passed explicitly
  assert.doesNotThrow(() => {
    em.damageNearbyEnemies(em.player.x, em.player.y, 10, em.player.x, em.player.y, 'local', true, world);
    em.damageNearbyEnemies(em.player.x, em.player.y, 10, em.player.x, em.player.y, 'local', true);
  });
}
console.log('   OK: NPC hit does not crash!');

console.log('5) Verifying inventory, chests, quests, crops, tree felling & removedProps...');
{
  const inv = new InventoryManager();
  const startWood = inv.countItem('wood');
  inv.addItem('wood', 5);
  assert.equal(inv.countItem('wood'), startWood + 5);
  inv.transferBagToChest(0, '1,2,3');
  assert.ok(inv.getOrCreateChest('1,2,3')[0] !== null);
  inv.transferChestToBag('1,2,3', 0);
  const q = inv.advanceQuest('q_chop_tree', 1);
  assert.equal(q.completed, true);

  const sys = new WorldSystemsV2();
  sys.plantCrop(5, 5, 2, 'wheat');
  for (let i = 0; i < 120; i++) {
    sys.waterCrop(5, 5);
    sys.updateCrops(1.0, false);
  }
  const h = sys.harvestCrop(5, 5);
  assert.ok(h && h.stage === 5, 'Watered crop should mature to stage 5 and harvest');

  const hit1 = sys.hitTree('tree_1', 3);
  const hit2 = sys.hitTree('tree_1', 3);
  const hit3 = sys.hitTree('tree_1', 3);
  assert.equal(hit1.felled, false);
  assert.equal(hit2.felled, false);
  assert.equal(hit3.felled, true);

  const world = new WorldV2('removed-prop-test', false);
  world.ensureChunksAround(18, 12, 1);
  const anyProp = Array.from(world.props.values())[0];
  if (anyProp) {
    world.removeProp(anyProp.id, true);
    assert.ok(world.removedProps.has(anyProp.id), 'Removed prop ID must be recorded');
  }
}
console.log('   OK: All survival systems passed!');
console.log('\nALL HEADLESS VERIFICATION CHECKS PASSED!');
