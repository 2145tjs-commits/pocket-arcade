'use strict';
// Material IDs written to the G-buffer (must match shaders.js)
const MAT = { GENERIC: 1, LEAVES: 2, PLANT: 3, TORCH: 4, GLASS: 5, ENTITY: 6, GRASS: 7, FLOWER: 8, HAND: 9, WATER: 10 };

const B = {
  AIR: 0, GRASS: 1, DIRT: 2, STONE: 3, SAND: 4, WATER: 5, LOG: 6, LEAVES: 7, PLANKS: 8, COAL_ORE: 9,
  IRON_ORE: 10, GLASS: 11, TORCH: 12, COBBLE: 13, BEDROCK: 14, SNOW: 15, GRAVEL: 16, TABLE: 17,
  TALL_GRASS: 18, FLOWER: 19, FURNACE: 20, SANDSTONE: 21, BIRCH_LOG: 22, BIRCH_LEAVES: 23, CLAY: 24, BRICKS: 25,
  DIAMOND_ORE: 26, STONE_BRICKS: 27, MOSSY_COBBLE: 28, IRON_BLOCK: 29, DIAMOND_BLOCK: 30, COAL_BLOCK: 31, BOOKSHELF: 32,
  WOOL: 33, RED_WOOL: 34, BLACK_WOOL: 35, TNT: 36, GLOWSTONE: 37, BIRCH_PLANKS: 38, PUMPKIN: 39, JACK_O_LANTERN: 40, CACTUS: 41,
};
// Item ids for non-block items start at 256
const I = {
  WOOD_PICK: 256, STONE_PICK: 257, IRON_PICK: 258, WOOD_SWORD: 259, STONE_SWORD: 260, IRON_SWORD: 261,
  WOOD_AXE: 262, STONE_AXE: 263, IRON_AXE: 264, WOOD_SHOVEL: 265, STONE_SHOVEL: 266, IRON_SHOVEL: 267,
  STICK: 270, COAL: 271, IRON_INGOT: 272, APPLE: 273, RAW_PORK: 274, COOKED_PORK: 275, ROTTEN_FLESH: 276, BRICK: 277,
  DIAMOND: 280, GUNPOWDER: 281, BONE: 282, STRING: 283, ARROW: 284, BOW: 285, FLINT: 286, FLINT_AND_STEEL: 287,
  DIAMOND_PICK: 288, DIAMOND_SWORD: 289, DIAMOND_AXE: 290, DIAMOND_SHOVEL: 291, SPIDER_EYE: 292,
};

// tile names → layer index in the texture array (filled by textures.js)
const TILE = {};

// kind: 'cube' | 'cutout' (alpha-tested cube) | 'plant' (cross) | 'torch' | 'water'
// tiles: [top, side, bottom] (or one name)
const BLOCKS = [];
function defBlock(id, o) {
  const t = o.tiles ? (Array.isArray(o.tiles) ? o.tiles : [o.tiles, o.tiles, o.tiles]) : null;
  BLOCKS[id] = Object.assign({
    id, name: 'Block', kind: 'cube', solid: true, opaque: true, hardness: 1, tool: null, tier: 0,
    drop: id, light: 0, mat: MAT.GENERIC, tiles: t, stack: 64, sound: 'stone',
  }, o, { tiles: t });
}
defBlock(B.AIR, { name: 'Air', kind: 'none', solid: false, opaque: false, drop: null });
defBlock(B.GRASS, { name: 'Grass Block', tiles: ['grass_top', 'grass_side', 'dirt'], hardness: 0.9, tool: 'shovel', drop: B.DIRT, sound: 'grass' });
defBlock(B.DIRT, { name: 'Dirt', tiles: 'dirt', hardness: 0.75, tool: 'shovel', sound: 'gravel' });
defBlock(B.STONE, { name: 'Stone', tiles: 'stone', hardness: 7.5, tool: 'pick', tier: 1, drop: B.COBBLE });
defBlock(B.SAND, { name: 'Sand', tiles: 'sand', hardness: 0.75, tool: 'shovel', sound: 'sand' });
defBlock(B.WATER, { name: 'Water', kind: 'water', solid: false, opaque: false, hardness: Infinity, drop: null, mat: MAT.WATER });
defBlock(B.LOG, { name: 'Oak Log', tiles: ['log_top', 'log_side', 'log_top'], hardness: 3, tool: 'axe', sound: 'wood' });
defBlock(B.LEAVES, { name: 'Oak Leaves', kind: 'cutout', opaque: false, tiles: 'leaves', hardness: 0.3, drop: null, mat: MAT.LEAVES, sound: 'grass' });
defBlock(B.PLANKS, { name: 'Oak Planks', tiles: 'planks', hardness: 3, tool: 'axe', sound: 'wood' });
defBlock(B.COAL_ORE, { name: 'Coal Ore', tiles: 'coal_ore', hardness: 15, tool: 'pick', tier: 1, drop: I.COAL });
defBlock(B.IRON_ORE, { name: 'Iron Ore', tiles: 'iron_ore', hardness: 15, tool: 'pick', tier: 2 });
defBlock(B.GLASS, { name: 'Glass', kind: 'cutout', opaque: false, tiles: 'glass', hardness: 0.45, drop: null, mat: MAT.GLASS, sound: 'glass' });
defBlock(B.TORCH, { name: 'Torch', kind: 'torch', solid: false, opaque: false, tiles: 'torch', hardness: 0.05, light: 14, mat: MAT.TORCH, sound: 'wood' });
defBlock(B.COBBLE, { name: 'Cobblestone', tiles: 'cobble', hardness: 10, tool: 'pick', tier: 1 });
defBlock(B.BEDROCK, { name: 'Bedrock', tiles: 'bedrock', hardness: Infinity, drop: null });
defBlock(B.SNOW, { name: 'Snowy Grass', tiles: ['snow', 'snow_side', 'dirt'], hardness: 0.9, tool: 'shovel', drop: B.DIRT, sound: 'snow' });
defBlock(B.GRAVEL, { name: 'Gravel', tiles: 'gravel', hardness: 0.9, tool: 'shovel', sound: 'gravel' });
defBlock(B.TABLE, { name: 'Crafting Table', tiles: ['table_top', 'table_side', 'planks'], hardness: 3.75, tool: 'axe', sound: 'wood' });
defBlock(B.TALL_GRASS, { name: 'Tall Grass', kind: 'plant', solid: false, opaque: false, tiles: 'tall_grass', hardness: 0, drop: null, mat: MAT.PLANT, sound: 'grass' });
defBlock(B.FLOWER, { name: 'Poppy', kind: 'plant', solid: false, opaque: false, tiles: 'flower', hardness: 0, mat: MAT.FLOWER, sound: 'grass' });
defBlock(B.FURNACE, { name: 'Furnace', tiles: ['furnace_top', 'furnace_front', 'furnace_top'], hardness: 17.5, tool: 'pick', tier: 1 });
defBlock(B.SANDSTONE, { name: 'Sandstone', tiles: ['sandstone_top', 'sandstone', 'sandstone_top'], hardness: 4, tool: 'pick', tier: 1 });
defBlock(B.BIRCH_LOG, { name: 'Birch Log', tiles: ['birch_top', 'birch_side', 'birch_top'], hardness: 3, tool: 'axe', sound: 'wood', drop: B.BIRCH_LOG });
defBlock(B.BIRCH_LEAVES, { name: 'Birch Leaves', kind: 'cutout', opaque: false, tiles: 'birch_leaves', hardness: 0.3, drop: null, mat: MAT.LEAVES, sound: 'grass' });
defBlock(B.CLAY, { name: 'Clay', tiles: 'clay', hardness: 0.9, tool: 'shovel', sound: 'gravel' });
defBlock(B.BRICKS, { name: 'Bricks', tiles: 'bricks', hardness: 10, tool: 'pick', tier: 1 });
defBlock(B.DIAMOND_ORE, { name: 'Diamond Ore', tiles: 'diamond_ore', hardness: 15, tool: 'pick', tier: 3, drop: I.DIAMOND });
defBlock(B.STONE_BRICKS, { name: 'Stone Bricks', tiles: 'stone_bricks', hardness: 7.5, tool: 'pick', tier: 1 });
defBlock(B.MOSSY_COBBLE, { name: 'Mossy Cobblestone', tiles: 'mossy_cobble', hardness: 10, tool: 'pick', tier: 1 });
defBlock(B.IRON_BLOCK, { name: 'Block of Iron', tiles: 'iron_block', hardness: 25, tool: 'pick', tier: 2 });
defBlock(B.DIAMOND_BLOCK, { name: 'Block of Diamond', tiles: 'diamond_block', hardness: 25, tool: 'pick', tier: 3 });
defBlock(B.COAL_BLOCK, { name: 'Block of Coal', tiles: 'coal_block', hardness: 25, tool: 'pick', tier: 1 });
defBlock(B.BOOKSHELF, { name: 'Bookshelf', tiles: ['planks', 'bookshelf', 'planks'], hardness: 2.25, tool: 'axe', sound: 'wood' });
defBlock(B.WOOL, { name: 'White Wool', tiles: 'wool', hardness: 1.2, sound: 'cloth' });
defBlock(B.RED_WOOL, { name: 'Red Wool', tiles: 'red_wool', hardness: 1.2, sound: 'cloth' });
defBlock(B.BLACK_WOOL, { name: 'Black Wool', tiles: 'black_wool', hardness: 1.2, sound: 'cloth' });
defBlock(B.TNT, { name: 'TNT', tiles: ['tnt_top', 'tnt_side', 'tnt_bottom'], hardness: 0.05, sound: 'grass' });
defBlock(B.GLOWSTONE, { name: 'Glowstone', tiles: 'glowstone', hardness: 0.45, light: 15, mat: MAT.TORCH, sound: 'glass' });
defBlock(B.BIRCH_PLANKS, { name: 'Birch Planks', tiles: 'birch_planks', hardness: 3, tool: 'axe', sound: 'wood' });
defBlock(B.PUMPKIN, { name: 'Pumpkin', tiles: ['pumpkin_top', 'pumpkin_side', 'pumpkin_top'], hardness: 1.5, tool: 'axe', sound: 'wood' });
defBlock(B.JACK_O_LANTERN, { name: "Jack o'Lantern", tiles: ['pumpkin_top', 'jack_side', 'pumpkin_top'], hardness: 1.5, tool: 'axe', light: 15, sound: 'wood' });
defBlock(B.CACTUS, { name: 'Cactus', tiles: ['cactus_top', 'cactus_side', 'cactus_top'], hardness: 0.6, sound: 'cloth' });

// ---------- items ----------
const ITEMS = {};
function defItem(id, o) { ITEMS[id] = Object.assign({ id, name: 'Item', stack: 64, icon: null }, o); }
for (const b of BLOCKS) if (b && b.id !== B.AIR && b.id !== B.WATER) defItem(b.id, { name: b.name, block: b.id });
const TOOL_TIERS = { wood: { tier: 1, speed: 2, dur: 60 }, stone: { tier: 2, speed: 4, dur: 132 }, iron: { tier: 3, speed: 6, dur: 251 }, diamond: { tier: 4, speed: 8, dur: 1562 } };
function defTool(id, name, type, mat, dmg) {
  const t = TOOL_TIERS[mat];
  defItem(id, { name, stack: 1, tool: type, tier: t.tier, speed: t.speed, dur: t.dur, damage: dmg, icon: `${mat}_${type}` });
}
defTool(I.WOOD_PICK, 'Wooden Pickaxe', 'pick', 'wood', 2);
defTool(I.STONE_PICK, 'Stone Pickaxe', 'pick', 'stone', 3);
defTool(I.IRON_PICK, 'Iron Pickaxe', 'pick', 'iron', 4);
defTool(I.WOOD_SWORD, 'Wooden Sword', 'sword', 'wood', 4);
defTool(I.STONE_SWORD, 'Stone Sword', 'sword', 'stone', 5);
defTool(I.IRON_SWORD, 'Iron Sword', 'sword', 'iron', 6);
defTool(I.WOOD_AXE, 'Wooden Axe', 'axe', 'wood', 3);
defTool(I.STONE_AXE, 'Stone Axe', 'axe', 'stone', 4);
defTool(I.IRON_AXE, 'Iron Axe', 'axe', 'iron', 5);
defTool(I.WOOD_SHOVEL, 'Wooden Shovel', 'shovel', 'wood', 1.5);
defTool(I.STONE_SHOVEL, 'Stone Shovel', 'shovel', 'stone', 2.5);
defTool(I.IRON_SHOVEL, 'Iron Shovel', 'shovel', 'iron', 3.5);
defTool(I.DIAMOND_PICK, 'Diamond Pickaxe', 'pick', 'diamond', 5);
defTool(I.DIAMOND_SWORD, 'Diamond Sword', 'sword', 'diamond', 7);
defTool(I.DIAMOND_AXE, 'Diamond Axe', 'axe', 'diamond', 6);
defTool(I.DIAMOND_SHOVEL, 'Diamond Shovel', 'shovel', 'diamond', 4.5);
defItem(I.STICK, { name: 'Stick', icon: 'stick' });
defItem(I.COAL, { name: 'Coal', icon: 'coal' });
defItem(I.IRON_INGOT, { name: 'Iron Ingot', icon: 'iron_ingot' });
defItem(I.BRICK, { name: 'Brick', icon: 'brick' });
defItem(I.APPLE, { name: 'Apple', icon: 'apple', food: 4, sat: 2.4 });
defItem(I.RAW_PORK, { name: 'Raw Porkchop', icon: 'raw_pork', food: 3, sat: 1.8 });
defItem(I.COOKED_PORK, { name: 'Cooked Porkchop', icon: 'cooked_pork', food: 8, sat: 12.8 });
defItem(I.ROTTEN_FLESH, { name: 'Rotten Flesh', icon: 'rotten_flesh', food: 4, sat: 0.8, poison: true });
defItem(I.DIAMOND, { name: 'Diamond', icon: 'diamond' });
defItem(I.GUNPOWDER, { name: 'Gunpowder', icon: 'gunpowder' });
defItem(I.BONE, { name: 'Bone', icon: 'bone' });
defItem(I.STRING, { name: 'String', icon: 'string' });
defItem(I.FLINT, { name: 'Flint', icon: 'flint' });
defItem(I.SPIDER_EYE, { name: 'Spider Eye', icon: 'spider_eye', food: 2, sat: 3.2, poison: true });
defItem(I.ARROW, { name: 'Arrow', icon: 'arrow' });
defItem(I.BOW, { name: 'Bow', icon: 'bow', stack: 1, dur: 384, ranged: true, damage: 1 });
defItem(I.FLINT_AND_STEEL, { name: 'Flint and Steel', icon: 'flint_and_steel', stack: 1, dur: 64 });

// ---------- recipes ----------
// station: null (hand), 'table' or 'furnace' — the station must be within 4 blocks
const RECIPES = [
  { out: B.PLANKS, n: 4, in: [[B.LOG, 1]] },
  { out: B.BIRCH_PLANKS, n: 4, in: [[B.BIRCH_LOG, 1]] },
  { out: I.STICK, n: 4, in: [[B.BIRCH_PLANKS, 2]], label: 'Sticks from birch' },
  { out: B.TABLE, n: 1, in: [[B.BIRCH_PLANKS, 4]], label: 'Crafting Table (birch)' },
  { out: I.STICK, n: 4, in: [[B.PLANKS, 2]] },
  { out: B.TABLE, n: 1, in: [[B.PLANKS, 4]] },
  { out: B.TORCH, n: 4, in: [[I.COAL, 1], [I.STICK, 1]] },
  { out: I.WOOD_PICK, n: 1, in: [[B.PLANKS, 3], [I.STICK, 2]], station: 'table' },
  { out: I.WOOD_AXE, n: 1, in: [[B.PLANKS, 3], [I.STICK, 2]], station: 'table' },
  { out: I.WOOD_SHOVEL, n: 1, in: [[B.PLANKS, 1], [I.STICK, 2]], station: 'table' },
  { out: I.WOOD_SWORD, n: 1, in: [[B.PLANKS, 2], [I.STICK, 1]], station: 'table' },
  { out: I.STONE_PICK, n: 1, in: [[B.COBBLE, 3], [I.STICK, 2]], station: 'table' },
  { out: I.STONE_AXE, n: 1, in: [[B.COBBLE, 3], [I.STICK, 2]], station: 'table' },
  { out: I.STONE_SHOVEL, n: 1, in: [[B.COBBLE, 1], [I.STICK, 2]], station: 'table' },
  { out: I.STONE_SWORD, n: 1, in: [[B.COBBLE, 2], [I.STICK, 1]], station: 'table' },
  { out: B.FURNACE, n: 1, in: [[B.COBBLE, 8]], station: 'table' },
  { out: I.IRON_PICK, n: 1, in: [[I.IRON_INGOT, 3], [I.STICK, 2]], station: 'table' },
  { out: I.IRON_AXE, n: 1, in: [[I.IRON_INGOT, 3], [I.STICK, 2]], station: 'table' },
  { out: I.IRON_SHOVEL, n: 1, in: [[I.IRON_INGOT, 1], [I.STICK, 2]], station: 'table' },
  { out: I.IRON_SWORD, n: 1, in: [[I.IRON_INGOT, 2], [I.STICK, 1]], station: 'table' },
  { out: I.DIAMOND_PICK, n: 1, in: [[I.DIAMOND, 3], [I.STICK, 2]], station: 'table' },
  { out: I.DIAMOND_AXE, n: 1, in: [[I.DIAMOND, 3], [I.STICK, 2]], station: 'table' },
  { out: I.DIAMOND_SHOVEL, n: 1, in: [[I.DIAMOND, 1], [I.STICK, 2]], station: 'table' },
  { out: I.DIAMOND_SWORD, n: 1, in: [[I.DIAMOND, 2], [I.STICK, 1]], station: 'table' },
  { out: I.BOW, n: 1, in: [[I.STICK, 3], [I.STRING, 3]], station: 'table' },
  { out: I.ARROW, n: 4, in: [[I.FLINT, 1], [I.STICK, 1]], station: 'table' },
  { out: I.FLINT_AND_STEEL, n: 1, in: [[I.IRON_INGOT, 1], [I.FLINT, 1]] },
  { out: B.TNT, n: 1, in: [[I.GUNPOWDER, 5], [B.SAND, 4]], station: 'table' },
  { out: B.STONE_BRICKS, n: 4, in: [[B.STONE, 4]], station: 'table' },
  { out: B.MOSSY_COBBLE, n: 1, in: [[B.COBBLE, 1], [B.LEAVES, 1]] },
  { out: B.IRON_BLOCK, n: 1, in: [[I.IRON_INGOT, 9]], station: 'table' },
  { out: I.IRON_INGOT, n: 9, in: [[B.IRON_BLOCK, 1]], label: 'Iron from block' },
  { out: B.DIAMOND_BLOCK, n: 1, in: [[I.DIAMOND, 9]], station: 'table' },
  { out: I.DIAMOND, n: 9, in: [[B.DIAMOND_BLOCK, 1]], label: 'Diamonds from block' },
  { out: B.COAL_BLOCK, n: 1, in: [[I.COAL, 9]], station: 'table' },
  { out: B.BOOKSHELF, n: 1, in: [[B.PLANKS, 6], [I.STICK, 3]], station: 'table' },
  { out: B.WOOL, n: 1, in: [[I.STRING, 4]] },
  { out: B.RED_WOOL, n: 1, in: [[B.WOOL, 1], [B.FLOWER, 1]] },
  { out: B.BLACK_WOOL, n: 1, in: [[B.WOOL, 1], [I.COAL, 1]] },
  { out: B.GLOWSTONE, n: 1, in: [[B.GLASS, 1], [B.TORCH, 4]], station: 'table' },
  { out: B.JACK_O_LANTERN, n: 1, in: [[B.PUMPKIN, 1], [B.TORCH, 1]] },
  { out: B.SANDSTONE, n: 1, in: [[B.SAND, 4]], station: 'table' },
  { out: B.BRICKS, n: 1, in: [[I.BRICK, 4]], station: 'table' },
  { out: I.IRON_INGOT, n: 1, in: [[B.IRON_ORE, 1], [I.COAL, 1]], station: 'furnace', label: 'Smelt Iron' },
  { out: B.GLASS, n: 2, in: [[B.SAND, 2], [I.COAL, 1]], station: 'furnace', label: 'Smelt Glass' },
  { out: I.COOKED_PORK, n: 2, in: [[I.RAW_PORK, 2], [I.COAL, 1]], station: 'furnace', label: 'Cook Porkchops' },
  { out: B.STONE, n: 2, in: [[B.COBBLE, 2], [I.COAL, 1]], station: 'furnace', label: 'Smelt Stone' },
  { out: I.BRICK, n: 4, in: [[B.CLAY, 1], [I.COAL, 1]], station: 'furnace', label: 'Fire Bricks' },
  { out: I.COAL, n: 1, in: [[B.LOG, 2]], station: 'furnace', label: 'Charcoal' },
];
