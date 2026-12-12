class_name Maze
extends RefCounted
## The endless maze of each level, worked out cell by cell from a seed (ported from the browser version's game.js).
## Cell (i, j) covers x in [i*cs, (i+1)*cs), z in [j*cs, (j+1)*cs).
## Walls live on cell edges: kind 0 = the east side of (i, j), kind 1 = the north (+z) side.

const LEVELS := [
	{ "name": "LEVEL 0", "sub": "The Yellow Rooms", "tip": "Follow the red arrows.", "cs": 3.6, "wh": 2.85,
	  "fog": Color("cdbd78"), "fog_d": 0.026, "light": Color("fff1c8"), "amb": 0.05, "I": 3.05, "r0": 1.63, "R": 8.65,
	  "bake_col": Color(1, 0.904, 0.68), "dark_t": 0.63, "wall": "wallpaper", "floor": "carpet", "ceil": "ceiling",
	  "ts": 2.45, "fts": 1.6, "cts": 2.4, "exit_dist": 20, "spawn": 55.0, "speed": 3.7, "notes": [0, 1, 2],
	  "surface": "carpet", "hum": 1.0, "water": 0.012, "battery": 0.004, "trim": Color("6b5330"), "t": 0.11, "monster": "tall" },
	{ "name": "LEVEL 1", "sub": "The Underlot", "tip": "Keep quiet. It hears you.", "cs": 5.0, "wh": 4.2,
	  "fog": Color("3a414a"), "fog_d": 0.034, "light": Color("dfe8ff"), "amb": 0.008, "I": 2.4, "r0": 2.6, "R": 15.0,
	  "bake_col": Color(0.86, 0.93, 1), "dark_t": 0.58, "wall": "concrete", "floor": "floorConcrete", "ceil": "concrete",
	  "ts": 4.0, "fts": 4.0, "cts": 4.0, "exit_dist": 15, "spawn": 40.0, "speed": 4.1, "notes": [3, 4],
	  "surface": "concrete", "hum": 0.6, "water": 0.01, "battery": 0.016, "trim": Color("3a3c40"), "t": 0.11, "monster": "skin" },
	{ "name": "LEVEL 2", "sub": "Pipeworks", "tip": "Find the ladder under a lit hatch.", "cs": 2.5, "wh": 1.6,
	  "fog": Color("4a3322"), "fog_d": 0.042, "light": Color("ff9a4a"), "amb": 0.004, "I": 1.8, "r0": 1.5, "R": 9.0,
	  "bake_col": Color(1, 0.62, 0.32), "dark_t": 0.54, "wall": "metal", "floor": "grate", "ceil": "metal",
	  "ts": 2.0, "fts": 1.0, "cts": 2.0, "exit_dist": 22, "spawn": 28.0, "speed": 4.3, "notes": [5, 6],
	  "surface": "metal", "hum": 0.25, "water": 0.012, "battery": 0.02, "trim": Color("2a1c12"), "t": 0.16, "monster": "hood" },
	{ "name": "LEVEL 3", "sub": "The Poolrooms", "tip": "Stay on the walkways.", "cs": 4.0, "wh": 3.4,
	  "fog": Color("d8f0f4"), "fog_d": 0.022, "light": Color("f2fbff"), "amb": 0.04, "I": 0.42, "r0": 3.0, "R": 9.0,
	  "bake_col": Color(0.9, 1, 1), "dark_t": 0.8, "wall": "tile", "floor": "tile", "ceil": "tile",
	  "ts": 1.6, "fts": 1.6, "cts": 1.6, "exit_dist": 16, "spawn": 1e9, "speed": 0.0, "notes": [7],
	  "surface": "tile", "hum": 0.0, "water": 0.0, "battery": 0.0, "trim": Color("d0dde0"), "t": 0.11, "monster": "" },
	{ "name": "LEVEL 94", "sub": "Motion", "tip": "Reach the castle before dark.", "cs": 6.0, "wh": 3.0,
	  "fog": Color("cfe6ff"), "fog_d": 0.0062, "light": Color("fff4d6"), "amb": 0.42, "I": 0.0, "r0": 1.0, "R": 1.0,
	  "bake_col": Color(1, 0.97, 0.92), "dark_t": 9.0, "wall": "clay", "floor": "grass", "ceil": "clay",
	  "ts": 1.4, "fts": 1.4, "cts": 1.4, "exit_dist": 15, "spawn": 105.0, "speed": 4.6, "notes": [],
	  "surface": "grass", "hum": 0.0, "water": 0.012, "battery": 0.008, "trim": Color("8a5a36"), "t": 0.11, "monster": "spider", "outdoor": true },
]

const NOTES := [
	"Day... I stopped counting. The lights never turn off. I walked four thousand steps in one direction and the hum never changed pitch. Someone painted red arrows on the walls. I'm going to trust them.",
	"The bottles of almond water are the only thing here that tastes real. Drink one when your thoughts start to slide. You'll know what I mean when it happens.",
	"There is something tall that walks where the lights flicker. It doesn't run unless it sees you. Break its line of sight. Never stare at it for long. The rooms that won't stay solid lead down.",
	"Below the yellow there's a garage with no cars, and puddles that never dry. I found batteries in the old crates. Save your light for when you really need it.",
	"Look for the green sign. I've seen it twice. Both times I was too scared to walk through.",
	"The pipes knock when it's close. Some say turn your light off and stay still. Some say run. I still don't know which is right.",
	"Every level, the way out is UP or THROUGH. There's a ladder somewhere in this maze. Follow the old arrows, they haven't lied yet.",
	"The pools here are warm and shallow. Stay on the walkways. The door home is in the light on the far side of the open water. Don't look down for long.",
]

const WORDS := {
	0: ["FOLLOW THE RED ARROWS", "ARROWS -> LEVEL 1", "THE EXIT FLICKERS", "WALK INTO THE STATIC", "LOOK FOR \"OUT\""],
	1: ["FIND THE GREEN SIGN", "BLACK DOOR = WAY DOWN", "FOLLOW THE ARROWS"],
	2: ["CLIMB THE LIT LADDER", "THE WAY OUT IS UP", "ARROWS -> LADDER"],
	3: ["THE DOOR IS IN THE LIGHT"],
	4: ["THE CASTLE IS HOME"],
	"f": ["WHO KEEPS PAINTING THESE", "I WAS HERE", "DON'T LOOK BACK", "IT HEARS YOU", "DAY 41"],
}

const BLK := 6

var lv := 0
var L: Dictionary = LEVELS[0]
var seed := 1
var cs := 3.6
var wh := 2.85
var exit_cell := Vector2i(20, 0)
var hole_w := 0.95
var hole_h := 1.0

var _edge_cache := {}
var _block_cache := {}
var _exit_field: PackedInt32Array
var _ef_i0 := 0
var _ef_j0 := 0
var _ef_w := 0
var _ef_h := 0


func setup(level: int, new_seed: int, rng: RandomNumberGenerator) -> void:
	lv = level
	L = LEVELS[level]
	seed = new_seed
	cs = L.cs
	wh = L.wh
	hole_w = 1.3 if L.get("outdoor", false) else 0.95
	hole_h = 2.25 if L.get("outdoor", false) else 1.0
	_edge_cache.clear()
	_block_cache.clear()
	var a := rng.randf() * TAU
	var d: int = L.exit_dist + rng.randi_range(0, 4)
	exit_cell = Vector2i(roundi(cos(a) * d), roundi(sin(a) * d))
	if lv == 3:
		exit_cell = Vector2i(roundi(exit_cell.x / 4.0) * 4 + 1, roundi(exit_cell.y / 4.0) * 4 + 1)
	_build_exit_field()


# ---------------------------------------------------------------- hashing and noise

static func ihash(x: int, y: int, s: int) -> float:
	var h := (x * 374761393 + y * 668265263 + s * 1274126177) & 0xffffffff
	h = ((h ^ (h >> 13)) * 1103515245) & 0xffffffff
	h = ((h ^ (h >> 16)) * 2246822519) & 0xffffffff
	h ^= h >> 15
	return float(h & 0xffffff) / 16777216.0


func chash(k: int, i: int, j: int) -> float:
	return ihash(i * 7 + k * 101, j * 13 - k * 57, seed * 31 + lv * 977 + k)


static func _vn(x: float, y: float, s: int) -> float:
	var xi := floori(x)
	var yi := floori(y)
	var fx := x - xi
	var fy := y - yi
	fx = fx * fx * (3.0 - 2.0 * fx)
	fy = fy * fy * (3.0 - 2.0 * fy)
	var a := ihash(xi, yi, s)
	var b := ihash(xi + 1, yi, s)
	var c := ihash(xi, yi + 1, s)
	var d := ihash(xi + 1, yi + 1, s)
	return lerpf(lerpf(a, b, fx), lerpf(c, d, fx), fy)


func cnoise(x: float, z: float, k: int) -> float:
	return _vn(x, z, seed * 17 + lv * 5 + k)


static func smooth(t: float) -> float:
	t = clampf(t, 0.0, 1.0)
	return t * t * (3.0 - 2.0 * t)


# ---------------------------------------------------------------- cells

func near_start(i: int, j: int) -> bool:
	return absi(i) <= 1 and absi(j) <= 1


func near_exit(i: int, j: int) -> bool:
	return absi(i - exit_cell.x) <= 1 and absi(j - exit_cell.y) <= 1


func edge(kind: int, i: int, j: int) -> bool:
	var key := Vector3i(kind, i, j)
	if _edge_cache.has(key):
		return _edge_cache[key]
	var v := edge_raw(kind, i, j) and (lv == 4 or not forced_open(kind, i, j))
	_edge_cache[key] = v
	return v


func forced_open(kind: int, i: int, j: int) -> bool:
	var bi := floori(float(i) / BLK)
	var bj := floori(float(j) / BLK)
	return block_opens(bi, bj).has(((i - bi * BLK) * BLK + (j - bj * BLK)) * 2 + kind)


## No sealed rooms: inside each BLK x BLK block, walls are knocked out (fewest possible) until every cell reaches every other,
## and each block keeps a doorway to its east and north neighbours.
func block_opens(bi: int, bj: int) -> Dictionary:
	var key := Vector2i(bi, bj)
	if _block_cache.has(key):
		return _block_cache[key]
	var out := {}
	var i0 := bi * BLK
	var j0 := bj * BLK
	var par := PackedInt32Array()
	par.resize(BLK * BLK)
	for k in BLK * BLK:
		par[k] = k
	var walls := []
	for a in BLK:
		for b in BLK:
			if a < BLK - 1:
				if edge_raw(0, i0 + a, j0 + b):
					walls.append([chash(71, i0 + a, j0 + b), 0, a, b])
				else:
					_union(par, a * BLK + b, (a + 1) * BLK + b)
			if b < BLK - 1:
				if edge_raw(1, i0 + a, j0 + b):
					walls.append([chash(72, i0 + a, j0 + b), 1, a, b])
				else:
					_union(par, a * BLK + b, a * BLK + b + 1)
	walls.sort_custom(func(x, y): return x[0] < y[0])
	for w in walls:
		var a: int = w[2]
		var b: int = w[3]
		var p := _find(par, a * BLK + b)
		var q := _find(par, (a + 1) * BLK + b if w[1] == 0 else a * BLK + b + 1)
		if p != q:
			par[p] = q
			out[(a * BLK + b) * 2 + w[1]] = true
	for kind in [0, 1]:
		var any_open := false
		for k in BLK:
			var a := BLK - 1 if kind == 0 else k
			var b := k if kind == 0 else BLK - 1
			if not edge_raw(kind, i0 + a, j0 + b):
				any_open = true
				break
		if not any_open:
			var k := int(chash(73 + kind, bi, bj) * BLK) % BLK
			var a := BLK - 1 if kind == 0 else k
			var b := k if kind == 0 else BLK - 1
			out[(a * BLK + b) * 2 + kind] = true
	_block_cache[key] = out
	return out


static func _find(par: PackedInt32Array, k: int) -> int:
	while par[k] != k:
		par[k] = par[par[k]]
		k = par[k]
	return k


static func _union(par: PackedInt32Array, a: int, b: int) -> void:
	par[_find(par, a)] = _find(par, b)


func edge_raw(kind: int, i: int, j: int) -> bool:
	var ni := i + 1 if kind == 0 else i
	var nj := j + 1 if kind == 1 else j
	if near_start(i, j) and near_start(ni, nj):
		return false
	if near_exit(i, j) or near_exit(ni, nj):
		return false
	match lv:
		0:
			var d := 0.16 + 0.26 * smooth((cnoise(i * 0.09, j * 0.09, 1) - 0.3) * 2.5)
			var a := i if kind == 0 else floori(i / 3.0)
			var b := floori(j / 3.0) if kind == 0 else j
			return chash(kind + 1, a, b) < d * 0.7 or chash(kind + 7, i, j) < d * 0.35
		1:
			var a := i if kind == 0 else floori(i / 4.0)
			var b := floori(j / 4.0) if kind == 0 else j
			return chash(kind + 1, a, b) < 0.09 or chash(kind + 7, i, j) < 0.05
		4:
			return house(i, j) or house(ni, nj)
		2:
			var north := chash(9, i, j) < 0.5
			var chosen := north if kind == 1 else not north
			return not (chosen or chash(11 + kind, i, j) < 0.32)
	return chash(kind + 1, i, j) < 0.1 + 0.12 * cnoise(i * 0.1, j * 0.1, 3)


func open(i: int, j: int, di: int, dj: int) -> bool:
	if di == 1:
		return not edge(0, i, j)
	if di == -1:
		return not edge(0, i - 1, j)
	if dj == 1:
		return not edge(1, i, j)
	return not edge(1, i, j - 1)


func pillar(i: int, j: int) -> float:
	if near_start(i, j) or near_exit(i, j):
		return 0.0
	match lv:
		0:
			return 0.32 if chash(20, i, j) < 0.035 else 0.0
		4:
			return 0.24 if not house(i, j) and chash(155, i, j) < 0.1 else 0.0
		1:
			return 0.5 if (i & 1) == 0 and (j & 1) == 0 else 0.0
		3:
			return 0.4 if chash(20, i, j) < 0.05 else 0.0
	return 0.0


## a hole in one corner of some rooms on Levels 0 and 1; returns Rect2(x0, z0, w, h) or an empty rect
func pit_cell(i: int, j: int) -> Rect2:
	if lv > 1 or (absi(i) <= 2 and absi(j) <= 2) or near_exit(i, j) or pillar(i, j) > 0.0:
		return Rect2()
	if chash(140, i, j) >= (0.03 if lv == 0 else 0.04):
		return Rect2()
	var m := 0.3
	var ps := minf(1.4, cs / 2.0 - 0.45 - m)
	var q := int(chash(141, i, j) * 4)
	var x0 := i * cs + (cs - m - ps if q & 1 else m)
	var z0 := j * cs + (cs - m - ps if q & 2 else m)
	return Rect2(x0, z0, ps, ps)


func in_pit(x: float, z: float, shrink := 0.0) -> bool:
	var p := pit_cell(floori(x / cs), floori(z / cs))
	return p.size.x > 0.0 and x > p.position.x + shrink and x < p.end.x - shrink and z > p.position.y + shrink and z < p.end.y - shrink


## a low gap at the foot of some walls, only big enough to crawl through (the monster can't follow)
func crawl_hole(kind: int, i: int, j: int) -> bool:
	if lv == 4:
		return edge(kind, i, j) and door_edge(kind, i, j)
	if lv == 3 or not edge(kind, i, j) or near_start(i, j):
		return false
	return chash(150 + kind, i, j) < (0.05 if lv == 2 else 0.07)


func in_hole(x: float, z: float) -> bool:
	if lv == 4:
		return false
	var t: float = L.t + 0.19
	var ci := floori(x / cs)
	var cj := floori(z / cs)
	var hw := hole_w / 2.0
	for i in range(ci - 1, ci + 2):
		for j in range(cj - 1, cj + 2):
			if crawl_hole(0, i, j) and absf(x - (i + 1) * cs) < t and absf(z - (j + 0.5) * cs) < hw:
				return true
			if crawl_hole(1, i, j) and absf(z - (j + 1) * cs) < t and absf(x - (i + 0.5) * cs) < hw:
				return true
	return false


func house(i: int, j: int) -> bool:
	if lv != 4 or (absi(i) <= 1 and absi(j) <= 1) or near_exit(i, j):
		return false
	var town := smooth((cnoise(i * 0.11, j * 0.11, 5) - 0.42) * 4.0)
	return chash(150, i, j) < 0.04 + town * 0.3


func house_door(i: int, j: int) -> int:
	return int(chash(151, i, j) * 4)  # 0 east, 1 west, 2 north, 3 south


func door_edge(kind: int, i: int, j: int) -> bool:
	if kind == 0:
		return (house(i, j) and house_door(i, j) == 0) or (house(i + 1, j) and house_door(i + 1, j) == 1)
	return (house(i, j) and house_door(i, j) == 2) or (house(i, j + 1) and house_door(i, j + 1) == 3)


func pool_cell(i: int, j: int) -> bool:
	return lv == 3 and not near_start(i, j) and not (i == exit_cell.x and j == exit_cell.y) and cnoise(i * 0.16, j * 0.16, 9) > 0.6


func exit_pool(i: int, j: int) -> bool:
	return lv == 3 and i == exit_cell.x and j == exit_cell.y


func floor_at(x: float, z: float) -> float:
	var i := floori(x / cs)
	var j := floori(z / cs)
	return -0.9 if pool_cell(i, j) or exit_pool(i, j) else 0.0


func dark_zone(i: int, j: int) -> bool:
	return Vector2(i, j).length() > 3.0 and cnoise(i * 0.065 + 40.0, j * 0.065 - 17.0, 77) > L.dark_t


## the ceiling lamp of a cell: {} for none, else { off, flicker }
func light_in(i: int, j: int) -> Dictionary:
	if dark_zone(i, j) or lv == 4:
		return {}
	if lv != 3 and i == 0 and j == 0:
		return { "off": false, "flicker": false }
	match lv:
		0:
			var p := 0.81 if near_start(i, j) else 0.59 + cnoise(i * 0.27, j * 0.27, 89) * 0.3
			if chash(31, i, j) < p:
				return { "off": chash(32, i, j) < 0.04, "flicker": chash(33, i, j) < 0.07 }
		1:
			if ((i & 1) or (j & 1)) and chash(31, i, j) < 0.55:
				return { "off": chash(32, i, j) < 0.1, "flicker": chash(33, i, j) < 0.12 }
		2:
			if chash(31, i, j) < 0.3:
				return { "off": chash(32, i, j) < 0.08, "flicker": chash(33, i, j) < 0.25 }
		3:
			return { "off": false, "flicker": false }
	return {}


# ---------------------------------------------------------------- the way out

func _build_exit_field() -> void:
	var m := 34
	_ef_i0 = mini(0, exit_cell.x) - m
	_ef_j0 = mini(0, exit_cell.y) - m
	var i1 := maxi(0, exit_cell.x) + m
	var j1 := maxi(0, exit_cell.y) + m
	_ef_w = i1 - _ef_i0 + 1
	_ef_h = j1 - _ef_j0 + 1
	_exit_field = PackedInt32Array()
	_exit_field.resize(_ef_w * _ef_h)
	_exit_field.fill(-1)
	var q := PackedInt32Array()
	q.resize(_ef_w * _ef_h)
	var qh := 0
	var qt := 0
	var start := (exit_cell.y - _ef_j0) * _ef_w + (exit_cell.x - _ef_i0)
	_exit_field[start] = 0
	q[qt] = start
	qt += 1
	var dirs := [Vector2i(1, 0), Vector2i(-1, 0), Vector2i(0, 1), Vector2i(0, -1)]
	while qh < qt:
		var k := q[qh]
		qh += 1
		var i := k % _ef_w + _ef_i0
		var j := k / _ef_w + _ef_j0
		for d in dirs:
			var ni: int = i + d.x
			var nj: int = j + d.y
			if ni < _ef_i0 or ni > i1 or nj < _ef_j0 or nj > j1:
				continue
			var nk := (nj - _ef_j0) * _ef_w + (ni - _ef_i0)
			if _exit_field[nk] >= 0 or not open(i, j, d.x, d.y):
				continue
			_exit_field[nk] = _exit_field[k] + 1
			q[qt] = nk
			qt += 1


func exit_steps(i: int, j: int) -> int:
	if i < _ef_i0 or j < _ef_j0 or i >= _ef_i0 + _ef_w or j >= _ef_j0 + _ef_h:
		return -1
	return _exit_field[(j - _ef_j0) * _ef_w + (i - _ef_i0)]


# ---------------------------------------------------------------- sight and paths

## can you see from a to b without a wall in between?
func los(a: Vector2, b: Vector2) -> bool:
	var d := b - a
	var n := maxi(1, ceili(d.length() / (cs * 0.25)))
	var pi := floori(a.x / cs)
	var pj := floori(a.y / cs)
	for s in range(1, n + 1):
		var p := a + d * (float(s) / n)
		var ci := floori(p.x / cs)
		var cj := floori(p.y / cs)
		if ci != pi or cj != pj:
			if ci != pi and not open(pi, pj, ci - pi, 0):
				return false
			if cj != pj and not open(ci, pj, 0, cj - pj):
				return false
			if ci != pi and cj != pj and not open(pi, pj, 0, cj - pj):
				return false
			pi = ci
			pj = cj
		if pillar(ci, cj) > 0.0:
			var c := Vector2((ci + 0.5) * cs, (cj + 0.5) * cs)
			if absf(p.x - c.x) < pillar(ci, cj) and absf(p.y - c.y) < pillar(ci, cj):
				return false
	return true


## shortest route of cells from (si, sj) to (ti, tj), not counting the start; [] if none within R cells
func bfs(si: int, sj: int, ti: int, tj: int, R := 30) -> Array:
	if si == ti and sj == tj:
		return []
	var prev := {}
	var start := Vector2i(si, sj)
	var goal := Vector2i(ti, tj)
	prev[start] = start
	var q: Array[Vector2i] = [start]
	var head := 0
	var dirs := [Vector2i(1, 0), Vector2i(-1, 0), Vector2i(0, 1), Vector2i(0, -1)]
	while head < q.size():
		var c: Vector2i = q[head]
		head += 1
		if c == goal:
			var path := []
			while c != start:
				path.push_front(c)
				c = prev[c]
			return path
		for d in dirs:
			var n: Vector2i = c + d
			if prev.has(n) or absi(n.x - si) > R or absi(n.y - sj) > R:
				continue
			if not open(c.x, c.y, d.x, d.y) or pool_cell(n.x, n.y):
				continue
			prev[n] = c
			q.append(n)
	return []
