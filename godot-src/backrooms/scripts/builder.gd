class_name Builder
extends RefCounted
## Builds one chunk (N x N cells) of the maze as a few merged meshes. The lamps' light is worked out once, per vertex,
## and stored in the vertex colours (the baked shader turns it into light), so rooms glow without hundreds of real lights.

const N := 8

var maze: Maze
var mats: Dictionary  # name -> Material
var _st := {}  # material name -> SurfaceTool
var _lamps := []  # [{ pos: Vector3, cell: Vector2i }]
var _vis := {}  # Vector4i(lamp cell, vertex cell) -> bool
var _amb := Color()
var _col := Color()


func _init(m: Maze, materials: Dictionary) -> void:
	maze = m
	mats = materials


func _tool(name: String) -> SurfaceTool:
	if not _st.has(name):
		var st := SurfaceTool.new()
		st.begin(Mesh.PRIMITIVE_TRIANGLES)
		_st[name] = st
	return _st[name]


# ---------------------------------------------------------------- baked light

func _light(p: Vector3, n: Vector3) -> Color:
	var L := maze.L
	var c := _amb
	if L.I <= 0.0:
		return c
	var probe := p + n * 0.06
	var cell := Vector2i(floori(probe.x / maze.cs), floori(probe.z / maze.cs))
	for lamp in _lamps:
		var lp: Vector3 = lamp.pos
		var d := lp.distance_to(p)
		if d > L.R:
			continue
		var key := Vector4i(lamp.cell.x, lamp.cell.y, cell.x, cell.y)
		var vis: bool
		if _vis.has(key):
			vis = _vis[key]
		else:
			vis = lamp.cell == cell or maze.los(Vector2((lamp.cell.x + 0.5) * maze.cs, (lamp.cell.y + 0.5) * maze.cs), Vector2(probe.x, probe.z))
			_vis[key] = vis
		if not vis:
			continue
		var to := (lp - p) / maxf(d, 0.001)
		var facing := clampf(n.dot(to), 0.0, 1.0) * 0.8 + 0.2
		var att: float = L.I / (1.0 + pow(d / L.r0, 2.0)) * (1.0 - Maze.smooth((d - L.R * 0.45) / (L.R * 0.55)))
		c += _col * (att * facing)
	return c


func _quad(mat: String, a: Vector3, b: Vector3, c: Vector3, d: Vector3, n: Vector3, ua: Vector2, ub: Vector2, uc: Vector2, ud: Vector2, shade := 1.0) -> void:
	var st := _tool(mat)
	var pts := [a, b, c, d]
	var uvs := [ua, ub, uc, ud]
	var cols := []
	for p in pts:
		cols.append(_light(p, n) * shade)
	for k in [0, 1, 2, 0, 2, 3]:
		st.set_normal(n)
		st.set_uv(uvs[k])
		st.set_color(cols[k])
		st.add_vertex(pts[k])


## a vertical face from (x0, z0) to (x1, z1), y0..y1, split into a grid so the light can vary across it
func _wall_face(mat: String, x0: float, z0: float, x1: float, z1: float, y0: float, y1: float, n: Vector3, ts: float, shade := 1.0) -> void:
	var len := Vector2(x1 - x0, z1 - z0).length()
	var su := maxi(1, ceili(len / 1.6))
	var sv := maxi(1, ceili((y1 - y0) / 1.5))
	var along_x := absf(x1 - x0) > absf(z1 - z0)
	for a in su:
		for b in sv:
			var t0 := float(a) / su
			var t1 := float(a + 1) / su
			var ya := lerpf(y0, y1, float(b) / sv)
			var yb := lerpf(y0, y1, float(b + 1) / sv)
			var p0 := Vector3(lerpf(x0, x1, t0), ya, lerpf(z0, z1, t0))
			var p1 := Vector3(lerpf(x0, x1, t1), ya, lerpf(z0, z1, t1))
			var u0: float = (p0.x if along_x else p0.z) / ts
			var u1: float = (p1.x if along_x else p1.z) / ts
			_quad(mat, p0, p1, Vector3(p1.x, yb, p1.z), Vector3(p0.x, yb, p0.z), n,
				Vector2(u0, -ya / ts), Vector2(u1, -ya / ts), Vector2(u1, -yb / ts), Vector2(u0, -yb / ts), shade)


func _box(mat: String, x0: float, z0: float, x1: float, z1: float, y0: float, y1: float, ts: float, top := false) -> void:
	_wall_face(mat, x0, z0, x1, z0, y0, y1, Vector3(0, 0, -1), ts)
	_wall_face(mat, x0, z1, x1, z1, y0, y1, Vector3(0, 0, 1), ts)
	_wall_face(mat, x0, z0, x0, z1, y0, y1, Vector3(-1, 0, 0), ts)
	_wall_face(mat, x1, z0, x1, z1, y0, y1, Vector3(1, 0, 0), ts)
	if top:
		_quad(mat, Vector3(x0, y1, z0), Vector3(x1, y1, z0), Vector3(x1, y1, z1), Vector3(x0, y1, z1), Vector3.UP,
			Vector2(x0, z0) / ts, Vector2(x1, z0) / ts, Vector2(x1, z1) / ts, Vector2(x0, z1) / ts)


func _cylinder(mat: String, a: Vector3, b: Vector3, r: float, seg := 8) -> void:
	var ax := (b - a).normalized()
	var u := ax.cross(Vector3.UP if absf(ax.y) < 0.9 else Vector3.RIGHT).normalized()
	var v := ax.cross(u)
	for k in seg:
		var a0 := TAU * k / seg
		var a1 := TAU * (k + 1) / seg
		var n0 := u * cos(a0) + v * sin(a0)
		var n1 := u * cos(a1) + v * sin(a1)
		var nm := (n0 + n1).normalized()
		_quad(mat, a + n0 * r, a + n1 * r, b + n1 * r, b + n0 * r, nm, Vector2(0, 0), Vector2(0.1, 0), Vector2(0.1, 1), Vector2(0, 1))


func _blob(mat: String, c: Vector3, r: Vector3) -> void:
	var rings := 5
	var segs := 7
	for a in rings:
		for b in segs:
			var t0 := PI * a / rings
			var t1 := PI * (a + 1) / rings
			var p0 := TAU * b / segs
			var p1 := TAU * (b + 1) / segs
			var q := []
			for tp in [[t0, p0], [t0, p1], [t1, p1], [t1, p0]]:
				q.append(Vector3(sin(tp[0]) * cos(tp[1]), cos(tp[0]), sin(tp[0]) * sin(tp[1])))
			var nm: Vector3 = (q[0] + q[1] + q[2] + q[3]).normalized()
			_quad(mat, c + q[0] * r, c + q[1] * r, c + q[2] * r, c + q[3] * r, nm, Vector2.ZERO, Vector2(0.1, 0), Vector2(0.1, 0.1), Vector2(0, 0.1))


# ---------------------------------------------------------------- one chunk

## returns { node: Node3D, lamps: Array, items: Array }
func build(cx: int, cz: int, picked: Dictionary, notes_found: Array) -> Dictionary:
	_st.clear()
	_vis.clear()
	var L := maze.L
	var cs := maze.cs
	var wh := maze.wh
	var t: float = L.t
	var ts: float = L.ts
	var fts: float = L.fts
	var cts: float = L.cts
	var outdoor: bool = L.get("outdoor", false)
	_amb = L.bake_col * L.amb
	_col = L.bake_col
	var i0 := cx * N
	var j0 := cz * N
	var root := Node3D.new()
	root.name = "chunk_%d_%d" % [cx, cz]
	# the lamps that can light this chunk (a margin of cells around it)
	_lamps.clear()
	var lamp_list := []
	var m := ceili(L.R / cs) + 1
	for i in range(i0 - m, i0 + N + m):
		for j in range(j0 - m, j0 + N + m):
			var li := maze.light_in(i, j)
			if li.is_empty():
				continue
			var lp := Vector3((i + 0.5) * cs, wh - 0.05, (j + 0.5) * cs)
			if not li.off:
				_lamps.append({ "pos": lp, "cell": Vector2i(i, j) })
			if i >= i0 and i < i0 + N and j >= j0 and j < j0 + N:
				lamp_list.append({ "pos": lp, "off": li.off, "flicker": li.flicker, "cell": Vector2i(i, j) })
	var items := []
	var labels := []
	for i in range(i0, i0 + N):
		for j in range(j0, j0 + N):
			var x0 := i * cs
			var z0 := j * cs
			var x1 := x0 + cs
			var z1 := z0 + cs
			var pool := maze.pool_cell(i, j) or maze.exit_pool(i, j)
			var fy := -0.9 if pool else 0.0
			# floor (cut around a pit), split so the light can vary
			var pit := maze.pit_cell(i, j)
			var xs := [x0, x0 + cs / 3.0, x0 + cs * 2.0 / 3.0, x1]
			var zs := [z0, z0 + cs / 3.0, z0 + cs * 2.0 / 3.0, z1]
			if pit.size.x > 0.0:
				for v in [pit.position.x, pit.end.x]:
					if not xs.has(v): xs.append(v)
				for v in [pit.position.y, pit.end.y]:
					if not zs.has(v): zs.append(v)
				xs.sort()
				zs.sort()
			var fmat := "pool" if pool else "floor"
			for a in xs.size() - 1:
				for c in zs.size() - 1:
					var xa: float = xs[a]
					var xb: float = xs[a + 1]
					var za: float = zs[c]
					var zb: float = zs[c + 1]
					if pit.size.x > 0.0 and xa >= pit.position.x - 0.001 and xb <= pit.end.x + 0.001 and za >= pit.position.y - 0.001 and zb <= pit.end.y + 0.001:
						continue
					_quad(fmat, Vector3(xa, fy, za), Vector3(xb, fy, za), Vector3(xb, fy, zb), Vector3(xa, fy, zb), Vector3.UP,
						Vector2(xa, za) / fts, Vector2(xb, za) / fts, Vector2(xb, zb) / fts, Vector2(xa, zb) / fts)
			if pit.size.x > 0.0:  # a shaft going down into the dark
				var px0 := pit.position.x
				var pz0 := pit.position.y
				var px1 := pit.end.x
				var pz1 := pit.end.y
				_wall_face("wall", px0, pz0, px1, pz0, -6.0, 0.0, Vector3(0, 0, 1), ts, 0.25)
				_wall_face("wall", px0, pz1, px1, pz1, -6.0, 0.0, Vector3(0, 0, -1), ts, 0.25)
				_wall_face("wall", px0, pz0, px0, pz1, -6.0, 0.0, Vector3(1, 0, 0), ts, 0.25)
				_wall_face("wall", px1, pz0, px1, pz1, -6.0, 0.0, Vector3(-1, 0, 0), ts, 0.25)
			if pool:  # tiled sides down into the water, and the water itself
				for e in [[0, -1, 0], [0, 1, 0], [-1, 0, 0], [1, 0, 0]]:
					var ni: int = i + e[0]
					var nj: int = j + e[1]
					if maze.pool_cell(ni, nj) or maze.exit_pool(ni, nj):
						continue
					if e[0] == -1: _wall_face("wall", x0, z0, x0, z1, -0.9, 0.0, Vector3(1, 0, 0), ts)
					if e[0] == 1: _wall_face("wall", x1, z0, x1, z1, -0.9, 0.0, Vector3(-1, 0, 0), ts)
					if e[1] == -1: _wall_face("wall", x0, z0, x1, z0, -0.9, 0.0, Vector3(0, 0, 1), ts)
					if e[1] == 1: _wall_face("wall", x0, z1, x1, z1, -0.9, 0.0, Vector3(0, 0, -1), ts)
				var st := _tool("water")
				for k in [Vector3(x0, -0.18, z0), Vector3(x1, -0.18, z0), Vector3(x1, -0.18, z1), Vector3(x0, -0.18, z0), Vector3(x1, -0.18, z1), Vector3(x0, -0.18, z1)]:
					st.set_normal(Vector3.UP)
					st.set_uv(Vector2(k.x, k.z) / 4.0)
					st.set_color(Color.WHITE)
					st.add_vertex(k)
			# ceiling
			if not outdoor:
				for a in 2:
					for c in 2:
						var xa := x0 + cs * a / 2.0
						var xb := x0 + cs * (a + 1) / 2.0
						var za := z0 + cs * c / 2.0
						var zb := z0 + cs * (c + 1) / 2.0
						_quad("ceil", Vector3(xa, wh, za), Vector3(xa, wh, zb), Vector3(xb, wh, zb), Vector3(xb, wh, za), Vector3.DOWN,
							Vector2(xa, za) / cts, Vector2(xa, zb) / cts, Vector2(xb, zb) / cts, Vector2(xb, za) / cts)
			# walls on the east and north edges
			for kind in [0, 1]:
				if not maze.edge(kind, i, j):
					continue
				var hole := maze.crawl_hole(kind, i, j)
				var wtop := 2.6 if outdoor else wh
				if kind == 0:
					var x := x1
					if hole:
						var hw := maze.hole_w / 2.0
						var zc := z0 + cs / 2.0
						_box("wall", x - t, z0, x + t, zc - hw, 0.0, wtop, ts, outdoor)
						_box("wall", x - t, zc + hw, x + t, z1, 0.0, wtop, ts, outdoor)
						_box("wall", x - t, zc - hw, x + t, zc + hw, maze.hole_h, wtop, ts, outdoor)
					else:
						_box("wall", x - t, z0, x + t, z1, 0.0, wtop, ts, outdoor)
				else:
					var z := z1
					if hole:
						var hw := maze.hole_w / 2.0
						var xc := x0 + cs / 2.0
						_box("wall", x0, z - t, xc - hw, z + t, 0.0, wtop, ts, outdoor)
						_box("wall", xc + hw, z - t, x1, z + t, 0.0, wtop, ts, outdoor)
						_box("wall", xc - hw, z - t, xc + hw, z + t, maze.hole_h, wtop, ts, outdoor)
					else:
						_box("wall", x0, z - t, x1, z + t, 0.0, wtop, ts, outdoor)
			# pillars (trees on Level 94)
			var pr := maze.pillar(i, j)
			if pr > 0.0:
				var mx := x0 + cs / 2.0
				var mz := z0 + cs / 2.0
				if outdoor:
					_cylinder("bark", Vector3(mx, 0, mz), Vector3(mx, 2.4, mz), 0.16)
					_blob("leaf", Vector3(mx, 3.0, mz), Vector3(1.2, 1.0, 1.2))
				else:
					_box("wall", mx - pr, mz - pr, mx + pr, mz + pr, 0.0, wh, ts)
			# Level 94: a clay house with a pitched roof, windows and a door
			if outdoor and maze.house(i, j):
				_house(i, j, x0, z0, x1, z1, labels)
			# Level 2: pipes under the low ceiling
			if maze.lv == 2 and maze.chash(90, i, j) < 0.35:
				var y := wh - 0.12
				if maze.chash(91, i, j) < 0.5:
					_cylinder("pipe", Vector3(x0, y, z0 + cs * 0.3), Vector3(x1, y, z0 + cs * 0.3), 0.06)
				else:
					_cylinder("pipe", Vector3(x0 + cs * 0.3, y, z0), Vector3(x0 + cs * 0.3, y, z1), 0.06)
			# red arrows painted along the way out, and some writing on the walls
			_arrow(i, j, x0, z0, x1, z1, t, labels)
			# supplies on the floor
			var key := "%d:%d:%d" % [maze.lv, i, j]
			if not pool and pit.size.x == 0.0 and not maze.near_start(i, j) and not picked.has(key) and maze.pillar(i, j) == 0.0:
				var r := maze.chash(62, i, j)
				var hx := x0 + cs * (0.25 + maze.chash(60, i, j) * 0.5)
				var hz := z0 + cs * (0.25 + maze.chash(61, i, j) * 0.5)
				if r < L.water:
					items.append({ "type": "water", "pos": Vector3(hx, 0, hz), "key": key })
				elif r < L.water + L.battery:
					items.append({ "type": "battery", "pos": Vector3(hx, 0, hz), "key": key })
	# notes are placed along the way to the exit
	var notes: Array = L.notes
	for k in notes.size():
		var n: int = notes[k]
		var f := 0.18 if maze.lv == 3 else float(k + 1) / (notes.size() + 1)
		var ni := roundi(maze.exit_cell.x * f)
		var nj := roundi(maze.exit_cell.y * f) + (1 if k % 2 else -1)
		if ni >= i0 and ni < i0 + N and nj >= j0 and nj < j0 + N and not notes_found.has(n) and not picked.has("note%d" % n):
			if not maze.pool_cell(ni, nj):
				items.append({ "type": "note", "pos": Vector3((ni + 0.5) * cs, 0, (nj + 0.5) * cs), "key": "note%d" % n, "note": n })
	# put the meshes together
	for name in _st:
		var st: SurfaceTool = _st[name]
		if name != "water" and name != "win":
			st.generate_tangents()
		var mi := MeshInstance3D.new()
		mi.mesh = st.commit()
		mi.material_override = mats.get(name, mats.wall)
		if name == "water":
			mi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		root.add_child(mi)
	for lb in labels:
		root.add_child(lb)
	# lamp panels on the ceiling
	for l in lamp_list:
		var panel := MeshInstance3D.new()
		var pm := BoxMesh.new()
		match maze.lv:
			1: pm.size = Vector3(2.2, 0.06, 0.24)
			2: pm.size = Vector3(0.24, 0.06, 0.24)
			_: pm.size = Vector3(1.2, 0.03, 0.6)
		panel.mesh = pm
		panel.position = l.pos + Vector3(0, -0.45 if maze.lv == 1 else 0.035, 0)
		panel.material_override = mats.lamp_off if l.off else mats.lamp
		panel.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		root.add_child(panel)
		l["panel"] = panel
	return { "node": root, "lamps": lamp_list, "items": items }


func _house(i: int, j: int, x0: float, z0: float, x1: float, z1: float, labels: Array) -> void:
	var t := 0.11
	var top := 2.6
	var ov := 0.35
	var xc := (x0 + x1) / 2.0
	# a pitched roof running east-west, gables at each end
	var ra := Vector3(x0 - ov, top, z0 - ov)
	var rb := Vector3(x1 + ov, top, z0 - ov)
	var rc := Vector3(x1 + ov, top + 1.5, (z0 + z1) / 2.0)
	var rd := Vector3(x0 - ov, top + 1.5, (z0 + z1) / 2.0)
	var re := Vector3(x1 + ov, top, z1 + ov)
	var rf := Vector3(x0 - ov, top, z1 + ov)
	var ts := 1.4
	_quad("roof", ra, rb, rc, rd, (rb - ra).cross(rd - ra).normalized() * -1.0, Vector2(ra.x, 0) / ts, Vector2(rb.x, 0) / ts, Vector2(rc.x, 1.6) / ts, Vector2(rd.x, 1.6) / ts)
	_quad("roof", rf, rd, rc, re, (rd - rf).cross(re - rf).normalized(), Vector2(rf.x, 0) / ts, Vector2(rd.x, 1.6) / ts, Vector2(rc.x, 1.6) / ts, Vector2(re.x, 0) / ts)
	for gx in [x0 + t, x1 - t]:
		var st := _tool("wall")
		var n := Vector3(-1 if gx < xc else 1, 0, 0)
		for p in [Vector3(gx, top, z0), Vector3(gx, top, z1), Vector3(gx, top + 1.5, (z0 + z1) / 2.0)]:
			st.set_normal(n)
			st.set_uv(Vector2(p.z, -p.y) / ts)
			st.set_color(_amb * 1.1)
			st.add_vertex(p)
	# windows on the walls without the door
	var door := maze.house_door(i, j)
	for side in 4:
		if side == door:
			continue
		var n: Vector3 = [Vector3(1, 0, 0), Vector3(-1, 0, 0), Vector3(0, 0, 1), Vector3(0, 0, -1)][side]
		var c := Vector3(xc, 1.5, (z0 + z1) / 2.0) + n * (maze.cs / 2.0 + t + 0.015)
		var u := Vector3(-n.z, 0, n.x) * 0.45
		var st := _tool("win")
		for k in [[c - u - Vector3(0, 0.45, 0), Vector2(0, 1)], [c + u - Vector3(0, 0.45, 0), Vector2(1, 1)], [c + u + Vector3(0, 0.45, 0), Vector2(1, 0)],
				[c - u - Vector3(0, 0.45, 0), Vector2(0, 1)], [c + u + Vector3(0, 0.45, 0), Vector2(1, 0)], [c - u + Vector3(0, 0.45, 0), Vector2(0, 0)]]:
			st.set_normal(n)
			st.set_uv(k[1])
			st.set_color(Color.WHITE)
			st.add_vertex(k[0])


func _arrow(i: int, j: int, x0: float, z0: float, x1: float, z1: float, t: float, labels: Array) -> void:
	if maze.lv == 3 or maze.lv == 4:
		return
	var steps := maze.exit_steps(i, j)
	var r := maze.chash(63, i, j)
	if steps > 2 and r < 0.16:
		var dir := Vector2i.ZERO
		for d in [Vector2i(1, 0), Vector2i(-1, 0), Vector2i(0, 1), Vector2i(0, -1)]:
			if maze.open(i, j, d.x, d.y) and maze.exit_steps(i + d.x, j + d.y) == steps - 1:
				dir = d
				break
		if dir == Vector2i.ZERO:
			return
		var y := 0.95 if maze.lv == 2 else 1.35
		var cs := maze.cs
		var cand := []
		if dir.x != 0:
			if maze.edge(1, i, j): cand.append([Vector3(x0 + cs / 2.0, y, z1 - t - 0.012), Vector3(0, 0, -1)])
			if maze.edge(1, i, j - 1): cand.append([Vector3(x0 + cs / 2.0, y, z0 + t + 0.012), Vector3(0, 0, 1)])
		else:
			if maze.edge(0, i, j): cand.append([Vector3(x1 - t - 0.012, y, z0 + cs / 2.0), Vector3(-1, 0, 0)])
			if maze.edge(0, i - 1, j): cand.append([Vector3(x0 + t + 0.012, y, z0 + cs / 2.0), Vector3(1, 0, 0)])
		if cand.is_empty():
			return
		var c: Array = cand[int(maze.chash(64, i, j) * cand.size()) % cand.size()]
		var p: Vector3 = c[0]
		var fwd := Vector3(dir.x, 0, dir.y)
		var st := _tool("arrow")
		var hl := 0.55
		var hh := 0.17
		var a := p - fwd * hl + Vector3(0, -hh, 0)
		var b := p + fwd * hl + Vector3(0, -hh, 0)
		var cc := p + fwd * hl + Vector3(0, hh, 0)
		var d := p - fwd * hl + Vector3(0, hh, 0)
		var col := _light(p, c[1])
		for k in [[a, Vector2(0, 1)], [b, Vector2(1, 1)], [cc, Vector2(1, 0)], [a, Vector2(0, 1)], [cc, Vector2(1, 0)], [d, Vector2(0, 0)]]:
			st.set_normal(c[1])
			st.set_uv(k[1])
			st.set_color(col)
			st.add_vertex(k[0])
	elif r > 0.975:
		# a few words scrawled on a wall
		var cs := maze.cs
		var cand := []
		if maze.edge(1, i, j): cand.append([Vector3(x0 + cs / 2.0, 0, z1 - maze.L.t - 0.015), Vector3(0, 0, -1)])
		if maze.edge(0, i, j): cand.append([Vector3(x1 - maze.L.t - 0.015, 0, z0 + cs / 2.0), Vector3(-1, 0, 0)])
		if cand.is_empty():
			return
		var c: Array = cand[0]
		var pool: Array = Maze.WORDS[maze.lv] if maze.chash(56, i, j) < 0.7 else Maze.WORDS["f"]
		var lb := Label3D.new()
		lb.text = pool[int(maze.chash(55, i, j) * pool.size()) % pool.size()]
		lb.font_size = 64
		lb.pixel_size = 0.0045
		lb.modulate = Color(0.45, 0.06, 0.04, 0.85)
		lb.outline_size = 0
		lb.shaded = true
		lb.double_sided = false
		var p: Vector3 = c[0]
		p.y = maze.wh - 0.7 if maze.lv == 2 else 1.5
		lb.position = p
		lb.rotation.y = atan2(c[1].x, c[1].z)
		lb.rotation.z = (maze.chash(57, i, j) - 0.5) * 0.12
		labels.append(lb)
