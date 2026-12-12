extends Node3D
## Backrooms, rebuilt in Godot. Five levels: walk the endless maze, follow the red arrows to each level's way out,
## keep your mind and your flashlight going, and stay away from what lives there.

const SAVE_PATH := "user://backrooms.cfg"

var maze := Maze.new()
var rng := RandomNumberGenerator.new()
var mats := {}
var tex := {}
var builder: Builder

# world
var chunks := {}  # Vector2i -> { node, lamps, items }
var lamps_near := []
var items := []  # { type, pos, key, note, node, taken }
var picked := {}
var exit_node: Node3D
var level_time := 0.0
var state := "menu"  # menu, play, pause, note, notes, dying, dead, transition, end
var trans_t := 0.0
var title_t := 0.0
var toast_t := 0.0

# player
var cam: Camera3D
var flashlight: SpotLight3D
var pool_lights: Array[OmniLight3D] = []
var P := {
	"pos": Vector3.ZERO, "vel": Vector2.ZERO, "yaw": 0.0, "pitch": 0.0, "h": 1.57, "jy": 0.0, "jv": 0.0, "jumping": false,
	"crouch": false, "stamina": 100.0, "mind": 100.0, "battery": 100.0, "light": false, "bob": 0.0, "step": 0.0,
	"noise": 0.0, "fall": -1.0, "fall_y": 0.0, "fall_v": 0.0, "shake": 0.0,
}
var save := { "level": 0, "notes": [], "water": 1, "batteries": 0, "sens": 1.0, "quality": 1, "fov": 75.0, "best": 0 }
var mouse_d := Vector2.ZERO
var interact_target = null
var god := false  # test option: nothing can kill you
var hold := false  # test option: the monster stays put (walking on the spot) and you face it

# monster
var mon_scenes := {}
var mon: Node3D
var mon_anim: AnimationPlayer
var mon_kind := ""
var C := { "active": false, "state": "idle", "x": 0.0, "z": 0.0, "path": [], "repath": 0.0, "lost": 0.0, "last": null,
	"spawn_t": 0.0, "walk": 0.0, "amp": 0.0, "chase": 0.0, "real_v": 0.0, "seen": false, "foot": 0.0, "sit": 0.0, "rise": 0.0, "height": 2.5 }

# outdoors (Level 94)
var out_root: Node3D
var sun: DirectionalLight3D
var grass: MultiMeshInstance3D
var grass_mat: ShaderMaterial
var grass_center := Vector2(1e9, 1e9)
var night := 0.0

# environment and audio
var env: Environment
var world_env: WorldEnvironment
var sfx := {}
var loop_hum: AudioStreamPlayer
var loop_drone: AudioStreamPlayer
var loop_wind: AudioStreamPlayer
var cstep_player: AudioStreamPlayer3D

# ui
var ui: CanvasLayer
var U := {}
var font_title: FontFile


func _ready() -> void:
	rng.randomize()
	_load_save()
	_load_assets()
	_make_env()
	_make_player()
	_make_audio()
	_make_ui()
	builder = Builder.new(maze, mats)
	_apply_quality()
	_show_menu()
	# a quiet scene behind the menu
	_setup_level(0, false)
	state = "menu"
	# test hooks on the web: ?level=N starts that level; &monster=1 brings the monster close; &t=S skips ahead in time
	if OS.has_feature("web"):
		var loc = JavaScriptBridge.get_interface("location")  # (no eval: the Chrome extension forbids it)
		var q := str(loc.search) if loc else ""
		var lvm := RegEx.create_from_string("level=(\\d+)").search(q)
		if lvm:
			_begin(int(lvm.get_string(1)), false)
			var tm := RegEx.create_from_string("[?&]t=(\\d+)").search(q)
			if tm:
				level_time = float(tm.get_string(1))
			if q.contains("monster=1") and mon:
				C.spawn_t = 0.0
				C.state = "wander"
				C.active = true
				mon.visible = true
				# somewhere you can see it from where you stand
				var me := Vector2(P.pos.x, P.pos.z)
				var placed := false
				for d in [6.0, 5.0, 8.0, 4.0, 10.0]:
					for k in 16:
						var a := TAU * k / 16.0
						var p: Vector2 = me + Vector2(cos(a), sin(a)) * d
						var c := _cell_of(p.x, p.y)
						p = Vector2((c.x + 0.5) * maze.cs, (c.y + 0.5) * maze.cs)
						if not maze.house(c.x, c.y) and maze.los(me, p) and not placed:
							C.x = p.x
							C.z = p.y
							placed = true
			god = q.contains("god=1")
			hold = q.contains("hold=1")
			if q.contains("light=1"):
				P.light = true


# ================================================================ assets

func _load_assets() -> void:
	for k in ["wallpaper", "wallpaperN", "carpet", "carpetN", "ceiling", "ceilingN", "concrete", "concreteN", "floorConcrete", "floorConcreteN",
			"metal", "metalN", "grate", "grateN", "tile", "tileN", "clay", "clayN", "grass", "grassN", "roof", "roofN", "window", "arrow", "note", "exitTag", "static", "waterN"]:
		var p := "res://assets/tex/%s.png" % k
		if ResourceLoader.exists(p):
			tex[k] = load(p)
	for k in ["tall", "hood", "skin"]:
		mon_scenes[k] = load("res://assets/mon_%s.glb" % k)
	mon_scenes["spider"] = load("res://assets/spider.glb")
	mon_scenes["water"] = load("res://assets/almond_water.glb")
	font_title = load("res://assets/BebasNeue.ttf")


func _baked(albedo: String, normal: String, tint := Color.WHITE, rough := 0.85, nd := 0.7) -> ShaderMaterial:
	var m := ShaderMaterial.new()
	m.shader = preload("res://shaders/baked.gdshader")
	if tex.has(albedo):
		m.set_shader_parameter("albedo_tex", tex[albedo])
	else:
		m.set_shader_parameter("albedo_tex", _flat_tex())
	if tex.has(normal):
		m.set_shader_parameter("normal_tex", tex[normal])
		m.set_shader_parameter("use_normal", true)
	else:
		m.set_shader_parameter("use_normal", false)
	m.set_shader_parameter("tint", tint)
	m.set_shader_parameter("rough", rough)
	m.set_shader_parameter("normal_depth", nd)
	return m


var _flat: ImageTexture
func _flat_tex() -> ImageTexture:
	if not _flat:
		var im := Image.create(4, 4, false, Image.FORMAT_RGB8)
		im.fill(Color.WHITE)
		_flat = ImageTexture.create_from_image(im)
	return _flat


func _make_materials() -> void:
	var L := maze.L
	mats.clear()
	mats.wall = _baked(L.wall, L.wall + "N")
	mats.floor = _baked(L.floor, L.floor + "N", Color.WHITE, 0.9)
	mats.ceil = _baked(L.ceil, L.ceil + "N")
	mats.pool = _baked("tile", "tileN", Color(0.85, 0.95, 1.0), 0.3)
	mats.pipe = _baked("metal", "metalN", Color(0.55, 0.5, 0.45), 0.5)
	mats.roof = _baked("roof", "roofN", Color.WHITE, 0.85)
	mats.bark = _baked("", "", Color("8a5a36"), 0.9)
	mats.leaf = _baked("", "", Color("5fb34a"), 0.85)
	var arrow := _baked("arrow", "", Color.WHITE, 0.8)
	arrow.render_priority = 1
	mats.arrow = arrow
	var win := StandardMaterial3D.new()
	win.albedo_texture = tex.get("window")
	win.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	win.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA_SCISSOR
	win.cull_mode = BaseMaterial3D.CULL_DISABLED
	mats.win = win
	var water := StandardMaterial3D.new()
	water.albedo_color = Color(0.55, 0.85, 0.95, 0.55)
	water.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	water.roughness = 0.05
	water.metallic_specular = 1.0
	water.normal_enabled = tex.has("waterN")
	if tex.has("waterN"):
		water.normal_texture = tex.waterN
	water.cull_mode = BaseMaterial3D.CULL_DISABLED
	mats.water = water
	var lamp := StandardMaterial3D.new()
	lamp.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	lamp.albedo_color = L.light * (2.2 if maze.lv != 2 else 1.6)
	mats.lamp = lamp
	var lamp_off := StandardMaterial3D.new()
	lamp_off.albedo_color = Color(0.25, 0.25, 0.22)
	mats.lamp_off = lamp_off
	builder.mats = mats


# ================================================================ environment, player, audio

func _make_env() -> void:
	world_env = WorldEnvironment.new()
	env = Environment.new()
	env.background_mode = Environment.BG_COLOR
	env.tonemap_mode = Environment.TONE_MAPPER_ACES
	env.fog_enabled = true
	env.glow_enabled = true
	env.glow_intensity = 0.6
	env.glow_bloom = 0.08
	env.glow_hdr_threshold = 1.1
	env.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	world_env.environment = env
	add_child(world_env)


func _make_player() -> void:
	cam = Camera3D.new()
	cam.fov = save.fov
	cam.near = 0.04
	cam.far = 320.0
	add_child(cam)
	flashlight = SpotLight3D.new()
	flashlight.spot_angle = 26.0
	flashlight.spot_angle_attenuation = 1.6
	flashlight.spot_range = 22.0
	flashlight.light_color = Color(1.0, 0.95, 0.85)
	flashlight.position = Vector3(0.18, -0.15, 0.0)
	cam.add_child(flashlight)
	for k in 4:
		var o := OmniLight3D.new()
		o.omni_range = 7.0
		o.light_energy = 0.0
		o.shadow_enabled = false
		add_child(o)
		pool_lights.append(o)


func _wav(name: String, loop := false) -> AudioStreamWAV:
	var s: AudioStreamWAV = load("res://assets/sfx/%s.wav" % name)
	if loop:
		s = s.duplicate()
		s.loop_mode = AudioStreamWAV.LOOP_FORWARD
		s.loop_begin = 0
		s.loop_end = int(s.get_length() * s.mix_rate)
	return s


func _make_audio() -> void:
	for n in ["step_carpet", "step_concrete", "step_metal", "step_tile", "step_grass", "step_water", "chase", "scare", "pickup", "paper", "click", "drink", "thud", "cstep", "whisper", "knock", "whoosh"]:
		sfx[n] = _wav(n)
	loop_hum = AudioStreamPlayer.new()
	loop_hum.stream = _wav("hum", true)
	loop_drone = AudioStreamPlayer.new()
	loop_drone.stream = _wav("drone", true)
	loop_wind = AudioStreamPlayer.new()
	loop_wind.stream = _wav("wind", true)
	for p in [loop_hum, loop_drone, loop_wind]:
		p.volume_db = -80
		add_child(p)
	cstep_player = AudioStreamPlayer3D.new()
	cstep_player.stream = sfx.cstep
	cstep_player.unit_size = 6.0
	cstep_player.max_db = 4
	add_child(cstep_player)


func play(name: String, vol_db := 0.0, pitch := 1.0) -> void:
	var p := AudioStreamPlayer.new()
	p.stream = sfx[name]
	p.volume_db = vol_db
	p.pitch_scale = pitch
	add_child(p)
	p.play()
	p.finished.connect(p.queue_free)


# ================================================================ levels

func _setup_level(n: int, keep := true) -> void:
	for c in chunks.values():
		c.node.queue_free()
	chunks.clear()
	for it in items:
		if is_instance_valid(it.get("node")):
			it.node.queue_free()
	items.clear()
	picked.clear()
	if exit_node:
		exit_node.queue_free()
		exit_node = null
	maze.setup(n, rng.randi_range(1, 999999), rng)
	_make_materials()
	var L := maze.L
	var outdoor: bool = L.get("outdoor", false)
	level_time = 0.0
	night = 0.0
	# fog, sky and light
	var fogc: Color = L.fog
	var dark: Color = fogc * (0.16 if n == 3 else 0.07)
	env.fog_light_color = fogc if outdoor else dark
	env.fog_density = L.fog_d
	env.background_mode = Environment.BG_SKY if outdoor else Environment.BG_COLOR
	env.background_color = dark
	env.ambient_light_color = L.light
	env.ambient_light_energy = 0.03 if not outdoor else 0.3
	env.fog_sky_affect = 0.12 if outdoor else 1.0
	env.tonemap_exposure = 0.72 if n == 3 else 0.82 if outdoor else 1.0 if n == 0 else 1.15
	mats.ceil.set_shader_parameter("bake_k", 0.6 if n == 0 else 0.85)
	env.glow_intensity = 0.35 if n == 3 else 0.6
	for o in pool_lights:
		o.light_color = L.light
		o.omni_range = L.R * 0.75
	_outdoors(outdoor)
	# you
	P.pos = Vector3(maze.cs / 2.0, 0, maze.cs / 2.0)
	P.vel = Vector2.ZERO
	P.pitch = 0.0
	P.stamina = 100.0
	P.mind = maxf(P.mind, 70.0) if keep else 100.0
	if n == 3:
		P.mind = maxf(P.mind, 80.0)
	P.light = false
	P.h = 0.95 if n == 2 else 1.57
	P.jy = 0.0
	P.jumping = false
	P.fall = -1.0
	# wake up facing a way forward rather than a wall
	var best := -1
	var choice := Vector2i(0, -1)
	for d in [Vector2i(0, -1), Vector2i(1, 0), Vector2i(0, 1), Vector2i(-1, 0)]:
		if not maze.open(0, 0, d.x, d.y):
			continue
		var depth := 1
		while depth < 5 and maze.pillar(d.x * depth, d.y * depth) == 0.0 and maze.open(d.x * depth, d.y * depth, d.x, d.y):
			depth += 1
		var ds := maze.exit_steps(d.x, d.y)
		var score := depth + (6 if ds >= 0 and ds < maze.exit_steps(0, 0) else 0)
		if score > best:
			best = score
			choice = d
	P.yaw = atan2(-choice.x, -choice.y) + 0.136
	# the monster
	_setup_monster()
	_build_exit()
	_update_chunks(true)
	title_t = 4.5
	_hud_level()
	# room tone
	loop_hum.volume_db = linear_to_db(maxf(0.0001, L.hum * 0.35))
	loop_drone.volume_db = linear_to_db(0.25 if n in [1, 2] else 0.0001)
	loop_wind.volume_db = linear_to_db(0.5 if outdoor else 0.0001)
	for p in [loop_hum, loop_drone, loop_wind]:
		if not p.playing:
			p.play()
	save.level = n
	_write_save()


func _setup_monster() -> void:
	if mon:
		mon.queue_free()
		mon = null
	mon_anim = null
	var L := maze.L
	mon_kind = L.monster
	C.active = false
	C.state = "idle"
	C.path = []
	C.last = null
	C.spawn_t = L.spawn * rng.randf_range(0.8, 1.2)
	C.walk = 0.0
	C.amp = 0.0
	C.chase = 0.0
	C.sit = 0.0
	if mon_kind == "":
		return
	var scene: PackedScene = mon_scenes[mon_kind]
	var inner := scene.instantiate()
	mon = Node3D.new()
	mon.add_child(inner)
	add_child(mon)
	mon.visible = false
	mon_anim = _find_anim(inner)
	var heights := { "tall": 2.59, "hood": 2.51, "skin": 4.45, "spider": 2.05 }
	C.height = heights[mon_kind]
	var pads := { "tall": 0.1, "hood": 0.25, "skin": 0.1, "spider": 0.1 }
	var k := 1.12 if L.get("outdoor", false) else minf(1.0, (maze.wh - (0.165 if maze.lv == 2 else 0.0) - pads[mon_kind]) / C.height)
	mon.scale = Vector3.ONE * k
	C.k = k
	if mon_anim:
		for a in mon_anim.get_animation_list():
			mon_anim.get_animation(a).loop_mode = Animation.LOOP_LINEAR
	# colours: the tall one and the Skin Stealer are solid black shapes; the spider uses its walking shader
	_paint(inner)
	if mon_kind == "skin" and maze.lv == 1:
		# the first time you meet it, it sits on the floor eight rooms along the way out
		var i := 0
		var j := 0
		for s in 8:
			var d := maze.exit_steps(i, j)
			var moved := false
			for dd in [Vector2i(1, 0), Vector2i(-1, 0), Vector2i(0, 1), Vector2i(0, -1)]:
				if maze.open(i, j, dd.x, dd.y) and maze.exit_steps(i + dd.x, j + dd.y) == d - 1:
					i += dd.x
					j += dd.y
					moved = true
					break
			if not moved:
				break
		C.x = (i + 0.5) * maze.cs
		C.z = (j + 0.5) * maze.cs
		C.active = true
		C.state = "seated"
		C.sit = 1.0
		mon.visible = true
		mon.position = Vector3(C.x, 0, C.z)
		mon.rotation.y = atan2(P.pos.x - C.x, P.pos.z - C.z)
		_anim("cidle")


func _paint(n: Node) -> void:
	for c in n.get_children():
		_paint(c)
	if n is MeshInstance3D:
		var mi: MeshInstance3D = n
		if mon_kind == "spider":
			var sm := ShaderMaterial.new()
			sm.shader = preload("res://shaders/spider.gdshader")
			mi.material_override = sm
			C.spider_mat = sm
		elif mon_kind == "hood":
			pass  # keeps its own dark cloth
		else:
			var m := StandardMaterial3D.new()
			m.albedo_color = Color(0.0, 0.0, 0.0) if mon_kind == "skin" else Color(0.07, 0.06, 0.07)
			m.roughness = 0.65
			if mon_kind == "skin":
				m.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
			mi.material_override = m
		mi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_ON


func _find_anim(n: Node) -> AnimationPlayer:
	if n is AnimationPlayer:
		return n
	for c in n.get_children():
		var a := _find_anim(c)
		if a:
			return a
	return null


func _anim(name: String, blend := 0.25, speed := 1.0) -> void:
	if not mon_anim or not mon_anim.has_animation(name):
		return
	if mon_anim.current_animation != name:
		mon_anim.play(name, blend)
	mon_anim.speed_scale = speed


func _build_exit() -> void:
	var cs := maze.cs
	var g := Node3D.new()
	g.position = Vector3((maze.exit_cell.x + 0.5) * cs, 0, (maze.exit_cell.y + 0.5) * cs)
	var lv := maze.lv
	var light := OmniLight3D.new()
	light.omni_range = 9.0
	match lv:
		0:
			var slab := MeshInstance3D.new()
			var bm := BoxMesh.new()
			bm.size = Vector3(2.2, maze.wh, 0.22)
			slab.mesh = bm
			var sm := ShaderMaterial.new()
			sm.shader = preload("res://shaders/static.gdshader")
			slab.material_override = sm
			slab.position.y = maze.wh / 2.0
			g.add_child(slab)
			g.set_meta("static", sm)
			for sz in [-1, 1]:
				var tag := Label3D.new()
				tag.text = "OUT ↓"
				tag.font = font_title
				tag.font_size = 96
				tag.pixel_size = 0.006
				tag.modulate = Color(0.6, 0.05, 0.03)
				tag.outline_size = 0
				tag.position = Vector3(0, maze.wh - 0.45, sz * 0.13)
				tag.rotation.y = 0.0 if sz > 0 else PI
				g.add_child(tag)
			light.light_color = Color(1, 0.9, 0.5)
			light.light_energy = 0.6
		1:
			var wall := MeshInstance3D.new()
			var bm := BoxMesh.new()
			bm.size = Vector3(3, maze.wh, 0.3)
			wall.mesh = bm
			wall.material_override = mats.wall
			wall.position.y = maze.wh / 2.0
			g.add_child(wall)
			var door := MeshInstance3D.new()
			var dm := BoxMesh.new()
			dm.size = Vector3(1.0, 2.1, 0.34)
			door.mesh = dm
			var black := StandardMaterial3D.new()
			black.albedo_color = Color(0.01, 0.01, 0.01)
			door.material_override = black
			door.position.y = 1.05
			g.add_child(door)
			var sign := MeshInstance3D.new()
			var sb := BoxMesh.new()
			sb.size = Vector3(0.7, 0.24, 0.06)
			sign.mesh = sb
			var green := StandardMaterial3D.new()
			green.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
			green.albedo_color = Color(0.3, 2.2, 0.8)
			sign.material_override = green
			sign.position = Vector3(0, 2.45, 0.2)
			g.add_child(sign)
			light.light_color = Color(0.16, 1, 0.42)
			light.light_energy = 2.0
			light.position = Vector3(0, 2.3, 0.8)
		2:
			var rung := StandardMaterial3D.new()
			rung.albedo_color = Color(0.54, 0.54, 0.5)
			rung.metallic = 0.8
			rung.roughness = 0.5
			for sx in [-0.25, 0.25]:
				var r := MeshInstance3D.new()
				var cm := CylinderMesh.new()
				cm.top_radius = 0.025
				cm.bottom_radius = 0.025
				cm.height = maze.wh
				r.mesh = cm
				r.material_override = rung
				r.position = Vector3(sx, maze.wh / 2.0, 0)
				g.add_child(r)
			var y := 0.3
			while y < maze.wh:
				var r := MeshInstance3D.new()
				var cm := CylinderMesh.new()
				cm.top_radius = 0.02
				cm.bottom_radius = 0.02
				cm.height = 0.5
				r.mesh = cm
				r.material_override = rung
				r.rotation.z = PI / 2
				r.position = Vector3(0, y, 0)
				g.add_child(r)
				y += 0.32
			var hatch := MeshInstance3D.new()
			var hm := CylinderMesh.new()
			hm.top_radius = 0.5
			hm.bottom_radius = 0.5
			hm.height = 0.02
			hatch.mesh = hm
			var hmat := StandardMaterial3D.new()
			hmat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
			hmat.albedo_color = Color(2.0, 1.9, 1.6)
			hatch.material_override = hmat
			hatch.position.y = maze.wh - 0.01
			g.add_child(hatch)
			light.light_color = Color(1, 0.94, 0.78)
			light.light_energy = 2.0
			light.position.y = maze.wh - 0.5
		4:
			var wood := StandardMaterial3D.new()
			wood.albedo_color = Color("9a6434")
			wood.roughness = 0.8
			var glow := MeshInstance3D.new()
			var gm := BoxMesh.new()
			gm.size = Vector3(1.15, 2.2, 0.06)
			glow.mesh = gm
			var gmat := StandardMaterial3D.new()
			gmat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
			gmat.albedo_color = Color(2.0, 1.85, 1.3)
			glow.material_override = gmat
			glow.position.y = 1.1
			g.add_child(glow)
			for sx in [-0.66, 0.66]:
				var f := MeshInstance3D.new()
				var fm := BoxMesh.new()
				fm.size = Vector3(0.16, 2.45, 0.24)
				f.mesh = fm
				f.material_override = wood
				f.position = Vector3(sx, 1.22, 0)
				g.add_child(f)
			var top := MeshInstance3D.new()
			var tm := BoxMesh.new()
			tm.size = Vector3(1.5, 0.18, 0.26)
			top.mesh = tm
			top.material_override = wood
			top.position.y = 2.42
			g.add_child(top)
			light.light_color = Color(1, 0.88, 0.63)
			light.light_energy = 2.5
			light.position = Vector3(0, 1.4, 0.8)
		3:
			var glow := MeshInstance3D.new()
			var gm := BoxMesh.new()
			gm.size = Vector3(1.1, 2.2, 0.08)
			glow.mesh = gm
			var gmat := StandardMaterial3D.new()
			gmat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
			gmat.albedo_color = Color(2.2, 2.2, 2.2)
			glow.material_override = gmat
			glow.position.y = 1.1
			g.add_child(glow)
			g.position.y = -0.78
			light.light_energy = 3.0
			light.position = Vector3(0, 1.4, 0.6)
	g.add_child(light)
	add_child(g)
	exit_node = g


# ================================================================ chunks

func _update_chunks(all := false) -> void:
	var span := Builder.N * maze.cs
	var cx := floori(P.pos.x / span)
	var cz := floori(P.pos.z / span)
	var r := 2 if maze.L.get("outdoor", false) else 1
	var want := {}
	for a in range(cx - r, cx + r + 1):
		for b in range(cz - r, cz + r + 1):
			want[Vector2i(a, b)] = true
	for k in chunks.keys():
		if not want.has(k):
			chunks[k].node.queue_free()
			for it in chunks[k].items:
				if is_instance_valid(it.get("node")):
					it.node.queue_free()
				items.erase(it)
			chunks.erase(k)
	# build the missing chunks, nearest first (one per frame while walking)
	var missing := []
	for k in want:
		if not chunks.has(k):
			missing.append(k)
	missing.sort_custom(func(a, b): return (a - Vector2i(cx, cz)).length_squared() < (b - Vector2i(cx, cz)).length_squared())
	var budget := 99 if all else 1
	for k in missing:
		if budget <= 0:
			break
		budget -= 1
		var res := builder.build(k.x, k.y, picked, save.notes)
		add_child(res.node)
		var its := []
		for it in res.items:
			it.node = _item_node(it)
			it.taken = false
			add_child(it.node)
			items.append(it)
			its.append(it)
		chunks[k] = { "node": res.node, "lamps": res.lamps, "items": its }


func _item_node(it: Dictionary) -> Node3D:
	var n := Node3D.new()
	n.position = it.pos
	match it.type:
		"water":
			var b: Node3D = mon_scenes.water.instantiate()
			b.scale = Vector3.ONE * 1.0
			n.add_child(b)
		"battery":
			var m := MeshInstance3D.new()
			var cm := CylinderMesh.new()
			cm.top_radius = 0.035
			cm.bottom_radius = 0.035
			cm.height = 0.13
			m.mesh = cm
			var mat := StandardMaterial3D.new()
			mat.albedo_color = Color(0.85, 0.6, 0.1)
			mat.metallic = 0.6
			mat.roughness = 0.35
			mat.emission_enabled = true
			mat.emission = Color(0.25, 0.15, 0.0)
			m.material_override = mat
			m.position.y = 0.065
			n.add_child(m)
		"note":
			var m := MeshInstance3D.new()
			var pm := PlaneMesh.new()
			pm.size = Vector2(0.24, 0.3)
			m.mesh = pm
			var mat := StandardMaterial3D.new()
			mat.albedo_texture = tex.get("note")
			mat.emission_enabled = true
			mat.emission = Color(0.25, 0.24, 0.2)
			m.material_override = mat
			m.position.y = 0.01
			m.rotation.y = randf() * TAU
			n.add_child(m)
	return n


# ================================================================ Level 94 outdoors

func _outdoors(on: bool) -> void:
	if not on:
		if out_root:
			out_root.visible = false
			sun.visible = false
		if grass:
			grass.visible = false
		return
	if not out_root:
		out_root = Node3D.new()
		add_child(out_root)
		var sky := Sky.new()
		var sm := ProceduralSkyMaterial.new()
		sm.sky_top_color = Color(0.25, 0.48, 0.85)
		sm.sky_horizon_color = Color(0.78, 0.88, 0.98)
		sm.ground_horizon_color = Color(0.6, 0.75, 0.55)
		sm.ground_bottom_color = Color(0.3, 0.45, 0.25)
		sky.sky_material = sm
		env.sky = sky
		sun = DirectionalLight3D.new()
		sun.rotation_degrees = Vector3(-48, 35, 0)
		sun.light_color = Color(1, 0.96, 0.88)
		sun.light_energy = 1.1
		sun.directional_shadow_max_distance = 40.0
		add_child(sun)
		# grass ground far out, past the chunks
		var ground := MeshInstance3D.new()
		var pm := PlaneMesh.new()
		pm.size = Vector2(1400, 1400)
		ground.mesh = pm
		var gmat := StandardMaterial3D.new()
		gmat.albedo_texture = tex.get("grass")
		gmat.uv1_scale = Vector3(500, 500, 1)
		gmat.albedo_color = Color(0.75, 0.9, 0.6)
		ground.material_override = gmat
		ground.position.y = -0.02
		out_root.add_child(ground)
		# hills on the horizon
		var hmat := StandardMaterial3D.new()
		hmat.albedo_color = Color("6aae4e")
		for k in 14:
			var h := MeshInstance3D.new()
			var sp := SphereMesh.new()
			sp.radius = 30 + randf() * 25
			sp.height = sp.radius * 0.9
			h.mesh = sp
			h.material_override = hmat
			var a := TAU * k / 14.0 + randf() * 0.3
			h.position = Vector3(cos(a) * 170, -10, sin(a) * 170)
			h.set_meta("hill", true)
			out_root.add_child(h)
		# the floating castle over the way out
		var castle := Node3D.new()
		castle.name = "castle"
		var lam := func(c: Color) -> StandardMaterial3D:
			var m := StandardMaterial3D.new()
			m.albedo_color = c
			m.roughness = 0.9
			return m
		var rock := MeshInstance3D.new()
		var cm := CylinderMesh.new()
		cm.top_radius = 11
		cm.bottom_radius = 0.5
		cm.height = 14
		rock.mesh = cm
		rock.material_override = lam.call(Color("8a6a4a"))
		rock.position.y = 27
		castle.add_child(rock)
		var wallm: StandardMaterial3D = lam.call(Color("e8dcc8"))
		for xz in [Vector2(-4, -4), Vector2(4, -4), Vector2(-4, 4), Vector2(4, 4)]:
			var tw := MeshInstance3D.new()
			var tc := CylinderMesh.new()
			tc.top_radius = 1.6
			tc.bottom_radius = 1.8
			tc.height = 10
			tw.mesh = tc
			tw.material_override = wallm
			tw.position = Vector3(xz.x, 39, xz.y)
			castle.add_child(tw)
			var rf := MeshInstance3D.new()
			var rc := CylinderMesh.new()
			rc.top_radius = 0.01
			rc.bottom_radius = 2.1
			rc.height = 4.2
			rf.mesh = rc
			rf.material_override = lam.call(Color("e0525e"))
			rf.position = Vector3(xz.x, 46.1, xz.y)
			castle.add_child(rf)
		var keep := MeshInstance3D.new()
		var km := BoxMesh.new()
		km.size = Vector3(7, 12, 7)
		keep.mesh = km
		keep.material_override = wallm
		keep.position.y = 40
		castle.add_child(keep)
		var mr := MeshInstance3D.new()
		var mc := CylinderMesh.new()
		mc.top_radius = 0.01
		mc.bottom_radius = 3.1
		mc.height = 6.5
		mr.mesh = mc
		mr.material_override = lam.call(Color("5a7bd8"))
		mr.position.y = 49.3
		castle.add_child(mr)
		var beam := MeshInstance3D.new()
		var bc := CylinderMesh.new()
		bc.top_radius = 1.2
		bc.bottom_radius = 1.8
		bc.height = 20
		beam.mesh = bc
		var bmat := StandardMaterial3D.new()
		bmat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
		bmat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
		bmat.albedo_color = Color(1, 0.95, 0.7, 0.18)
		bmat.blend_mode = BaseMaterial3D.BLEND_MODE_ADD
		beam.material_override = bmat
		beam.position.y = 10
		castle.add_child(beam)
		out_root.add_child(castle)
		# grass: blades scattered around you, swaying in the wind
		var blade := ArrayMesh.new()
		var arr := []
		arr.resize(Mesh.ARRAY_MAX)
		var w := 0.035
		arr[Mesh.ARRAY_VERTEX] = PackedVector3Array([Vector3(-w, 0, 0), Vector3(w, 0, 0), Vector3(-w * 0.6, 0.25, 0), Vector3(w * 0.6, 0.25, 0), Vector3(0, 0.5, 0)])
		arr[Mesh.ARRAY_TEX_UV] = PackedVector2Array([Vector2(0, 0), Vector2(1, 0), Vector2(0, 0.5), Vector2(1, 0.5), Vector2(0.5, 1)])
		arr[Mesh.ARRAY_NORMAL] = PackedVector3Array([Vector3.UP, Vector3.UP, Vector3.UP, Vector3.UP, Vector3.UP])
		arr[Mesh.ARRAY_INDEX] = PackedInt32Array([0, 1, 2, 2, 1, 3, 2, 3, 4])
		blade.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, arr)
		grass_mat = ShaderMaterial.new()
		grass_mat.shader = preload("res://shaders/grass.gdshader")
		blade.surface_set_material(0, grass_mat)
		var mm := MultiMesh.new()
		mm.transform_format = MultiMesh.TRANSFORM_3D
		mm.mesh = blade
		mm.instance_count = [6000, 14000, 24000][clampi(save.quality, 0, 2)]
		grass = MultiMeshInstance3D.new()
		grass.multimesh = mm
		grass.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		grass.custom_aabb = AABB(Vector3(-40, -1, -40), Vector3(80, 3, 80))
		add_child(grass)
	out_root.visible = true
	sun.visible = true
	grass.visible = true
	grass_center = Vector2(1e9, 1e9)
	out_root.get_node("castle").position = Vector3((maze.exit_cell.x + 0.5) * maze.cs, 0, (maze.exit_cell.y + 0.5) * maze.cs)


func _place_grass() -> void:
	var c := Vector2(P.pos.x, P.pos.z)
	if c.distance_to(grass_center) < 8.0:
		return
	grass_center = c
	grass.position = Vector3(c.x, 0, c.y)
	var mm := grass.multimesh
	var r := 26.0
	var lr := RandomNumberGenerator.new()
	for k in mm.instance_count:
		lr.seed = k * 7919
		var a := lr.randf() * TAU
		var d := sqrt(lr.randf()) * r
		# stick to a world grid so blades don't slide as the patch follows you
		var wx := snappedf(c.x + cos(a) * d, 0.05)
		var wz := snappedf(c.y + sin(a) * d, 0.05)
		var blocked := _grass_blocked(wx, wz)
		var s := 0.0 if blocked else 0.6 + Maze.ihash(int(wx * 20), int(wz * 20), 5) * 0.9
		var t := Transform3D(Basis(Vector3.UP, Maze.ihash(int(wx * 20), int(wz * 20), 9) * TAU).scaled(Vector3(1, s, 1)), Vector3(wx - c.x, 0, wz - c.y))
		mm.set_instance_transform(k, t)


func _grass_blocked(x: float, z: float) -> bool:
	var i := floori(x / maze.cs)
	var j := floori(z / maze.cs)
	if maze.house(i, j):
		return true
	var e := Vector2((maze.exit_cell.x + 0.5) * maze.cs, (maze.exit_cell.y + 0.5) * maze.cs)
	return Vector2(x, z).distance_to(e) < 1.6


func _update_outdoors(dt: float) -> void:
	# day turns to night between 80 s and 108 s; the spider comes out after dark
	var n := Maze.smooth((level_time - 80.0) / 28.0)
	if n > 0.02 and night <= 0.02:
		_toast("The sun is going down...")
	night = n
	var day := Color(0.25, 0.48, 0.85)
	var dusk := Color(0.02, 0.03, 0.09)
	var sm: ProceduralSkyMaterial = env.sky.sky_material
	sm.sky_top_color = day.lerp(dusk, n)
	sm.sky_horizon_color = Color(0.78, 0.88, 0.98).lerp(Color(0.12, 0.08, 0.16), n)
	sm.ground_horizon_color = Color(0.6, 0.75, 0.55).lerp(Color(0.05, 0.06, 0.06), n)
	sun.light_energy = lerpf(1.1, 0.35, n)
	sun.light_color = Color(1, 0.96, 0.88).lerp(Color(0.45, 0.55, 1.0), n)  # moonlight
	env.ambient_light_energy = lerpf(0.3, 0.12, n)
	env.fog_light_color = Color("cfe6ff").lerp(Color(0.05, 0.07, 0.14), n)
	env.fog_density = lerpf(0.0062, 0.03, n)
	mats.win.albedo_color = Color.WHITE.lerp(Color(2.4, 2.0, 1.2), n)
	for k in ["wall", "floor", "roof", "bark", "leaf"]:
		mats[k].set_shader_parameter("bake_k", lerpf(1.0, 0.18, n))
	grass_mat.set_shader_parameter("g_time", level_time)
	grass_mat.set_shader_parameter("g_player", P.pos)
	grass_mat.set_shader_parameter("root_col", Color(0.16, 0.36, 0.08).lerp(Color(0.02, 0.04, 0.03), n))
	grass_mat.set_shader_parameter("tip_col", Color(0.55, 0.78, 0.25).lerp(Color(0.06, 0.1, 0.08), n))
	_place_grass()


# ================================================================ the game loop

func _process(dt: float) -> void:
	dt = minf(dt, 0.1)
	if state in ["play", "menu"]:
		level_time += dt
	if state == "play":
		_update_player(dt)
		_update_monster(dt)
		_update_chunks()
	elif state == "menu":
		P.yaw += dt * 0.05
		_place_camera(dt, false)
		_update_chunks()
	elif state == "dying":
		trans_t += dt
		if trans_t > 1.6:
			state = "dead"
			_show_death()
	elif state == "transition":
		trans_t += dt
		U.fade.color = Color(0, 0, 0, clampf(trans_t / 1.2, 0, 1))
		if trans_t > 1.4:
			if maze.lv == Maze.LEVELS.size() - 1:
				_show_end()
			else:
				_setup_level(maze.lv + 1, true)
				state = "play"
				U.fade.color = Color(0, 0, 0, 0)
	if maze.L.get("outdoor", false):
		_update_outdoors(dt)
	_update_lamps(dt)
	if exit_node and exit_node.has_meta("static"):
		exit_node.get_meta("static").set_shader_parameter("t", level_time)
	_update_hud(dt)


func _update_lamps(dt: float) -> void:
	# put the few real lights on the nearest lit lamps, so the flashlight and monsters get proper light and shadow too
	var near := []
	for c in chunks.values():
		for l in c.lamps:
			if l.off:
				continue
			var d: float = Vector2(l.pos.x - P.pos.x, l.pos.z - P.pos.z).length()
			if d < 16:
				near.append([d, l])
	near.sort_custom(func(a, b): return a[0] < b[0])
	for k in pool_lights.size():
		var o := pool_lights[k]
		if k < near.size():
			var l: Dictionary = near[k][1]
			o.position = l.pos + Vector3(0, -0.25, 0)
			var e := 0.45 if maze.lv != 3 else 0.2
			if l.flicker:
				var f := sin(level_time * 23.0 + l.pos.x) * sin(level_time * 7.3 + l.pos.z)
				e *= 0.15 if f > 0.6 else 1.0
				l.panel.material_override = mats.lamp_off if f > 0.6 else mats.lamp
			o.light_energy = e
		else:
			o.light_energy = 0.0


func _cell_of(x: float, z: float) -> Vector2i:
	return Vector2i(floori(x / maze.cs), floori(z / maze.cs))


func _collide(p: Vector2, r: float, crawl: bool) -> Vector2:
	# push out of the walls and pillars around you
	var cs := maze.cs
	var t: float = maze.L.t
	for pass_ in 2:
		var c := _cell_of(p.x, p.y)
		for i in range(c.x - 1, c.x + 2):
			for j in range(c.y - 1, c.y + 2):
				for kind in [0, 1]:
					if not maze.edge(kind, i, j):
						continue
					if crawl and maze.crawl_hole(kind, i, j):
						var hw := maze.hole_w / 2.0
						var mid := (j + 0.5) * cs if kind == 0 else (i + 0.5) * cs
						var along := p.y if kind == 0 else p.x
						if absf(along - mid) < hw - r * 0.5:
							continue
					if maze.lv == 4 and maze.crawl_hole(kind, i, j):
						var mid2 := (j + 0.5) * cs if kind == 0 else (i + 0.5) * cs
						var along2 := p.y if kind == 0 else p.x
						if absf(along2 - mid2) < maze.hole_w / 2.0 - r * 0.5:
							continue
					var box: Rect2
					if kind == 0:
						box = Rect2((i + 1) * cs - t, j * cs, 2 * t, cs)
					else:
						box = Rect2(i * cs, (j + 1) * cs - t, cs, 2 * t)
					p = _push_out(p, r, box)
				var pr := maze.pillar(i, j)
				if pr > 0.0:
					var m := Vector2((i + 0.5) * cs, (j + 0.5) * cs)
					var ppr := 0.2 if maze.lv == 4 else pr
					p = _push_out(p, r, Rect2(m.x - ppr, m.y - ppr, 2 * ppr, 2 * ppr))
	return p


static func _push_out(p: Vector2, r: float, b: Rect2) -> Vector2:
	var q := Vector2(clampf(p.x, b.position.x, b.end.x), clampf(p.y, b.position.y, b.end.y))
	var d := p - q
	var l := d.length()
	if l >= r:
		return p
	if l > 1e-5:
		return q + d / l * r
	# inside: leave by the nearest side
	var dl := p.x - b.position.x
	var dr := b.end.x - p.x
	var db := p.y - b.position.y
	var dt := b.end.y - p.y
	var m := minf(minf(dl, dr), minf(db, dt))
	if m == dl: return Vector2(b.position.x - r, p.y)
	if m == dr: return Vector2(b.end.x + r, p.y)
	if m == db: return Vector2(p.x, b.position.y - r)
	return Vector2(p.x, b.end.y + r)


func _key(k: Key) -> bool:
	return Input.is_physical_key_pressed(k)


func _update_player(dt: float) -> void:
	var sens: float = save.sens
	P.yaw -= mouse_d.x * 0.0022 * sens
	P.pitch = clampf(P.pitch - mouse_d.y * 0.0022 * sens, -1.45, 1.45)
	mouse_d = Vector2.ZERO
	P.yaw -= (float(_key(KEY_RIGHT)) - float(_key(KEY_LEFT))) * 1.8 * dt
	P.pitch = clampf(P.pitch - (float(_key(KEY_DOWN)) - float(_key(KEY_UP))) * 1.3 * dt, -1.45, 1.45)
	if P.fall >= 0.0:
		_fall_step(dt)
		return
	var f := float(_key(KEY_W)) - float(_key(KEY_S))
	var s := float(_key(KEY_D)) - float(_key(KEY_A))
	P.crouch = _key(KEY_CTRL) or _key(KEY_C) or maze.in_hole(P.pos.x, P.pos.z)
	var in_water := maze.floor_at(P.pos.x, P.pos.z) < -0.5
	var sprint: bool = _key(KEY_SHIFT) and f > 0 and not P.crouch and P.stamina > 0
	var speed := 1.2 if P.crouch else 4.8 if sprint else 2.5
	if in_water:
		speed *= 0.6
	var fwd := Vector2(-sin(P.yaw), -cos(P.yaw))
	var right := Vector2(cos(P.yaw), -sin(P.yaw))
	var mv := fwd * f + right * s
	if mv.length() > 0:
		mv = mv.normalized()
	var k := 1.0 - exp(-10 * dt)
	P.vel += (mv * speed - P.vel) * k
	var np := _collide(Vector2(P.pos.x, P.pos.z) + P.vel * dt, 0.2, P.crouch and P.h < 1.05)
	P.pos.x = np.x
	P.pos.z = np.y
	if not P.jumping and maze.in_pit(P.pos.x, P.pos.z, 0.12):
		P.fall = 0.0
		P.fall_y = 0.0
		P.fall_v = 0.0
		play("whoosh", -4)
		P.shake = 0.4
	var moving: float = P.vel.length()
	P.noise = (2.5 if moving > 0.3 else 1.0) if P.crouch else (28.0 if moving > 3.6 else 10.0 if moving > 0.6 else 2.0)
	if sprint and moving > 3:
		P.stamina = maxf(0, P.stamina - 20 * dt)
	else:
		P.stamina = minf(100, P.stamina + (18 if moving < 0.5 else 11) * dt)
	P.pos.y = lerpf(P.pos.y, maze.floor_at(P.pos.x, P.pos.z), 1.0 - exp(-8 * dt))
	# jumping
	if _key(KEY_SPACE) and not P.jumping and not P.crouch and not in_water:
		P.jumping = true
		P.jv = 3.1
		P.stamina = maxf(0, P.stamina - 8)
	if P.jumping:
		P.jv -= 11 * dt
		P.jy += P.jv * dt
		if P.jy <= 0:
			P.jy = 0.0
			P.jumping = false
			_step_sound(true)
			P.noise = maxf(P.noise, 12)
	var standing := 0.95 if maze.lv == 2 else 1.57
	P.h = lerpf(P.h, standing * 0.613 if P.crouch else standing, 1.0 - exp(-10 * dt))
	# footsteps
	P.bob += moving * dt * (2.7 if sprint else 3.45)
	P.step += moving * dt
	if P.step > (1.16 if sprint else 0.91):
		P.step = 0.0
		_step_sound(sprint, in_water)
	_place_camera(dt, true)
	# flashlight battery
	if P.light:
		P.battery = maxf(0, P.battery - 1.1 * dt)
		if P.battery == 0:
			P.light = false
			play("click")
	flashlight.light_energy = (4.0 * (0.2 if P.battery < 15 and randf() < 0.08 else 1.0)) if P.light else 0.0
	# the mind wears down; darkness and the monster make it worse; the Poolrooms calm you
	var dark: bool = not P.light and _nearest_lamp(P.pos) > (12.0 if maze.lv == 1 else 8.0 if maze.lv == 2 else 7.5)
	if maze.L.get("outdoor", false):
		dark = night > 0.6 and not P.light
	var drain := -0.5 if maze.lv == 3 else 0.12 + (0.55 if dark else 0.0) + (3.5 if C.seen else 0.0) + (1.2 if C.active and Vector2(C.x - P.pos.x, C.z - P.pos.z).length() < 12 else 0.0)
	P.mind = clampf(P.mind - drain * dt, 0, 100)
	if P.mind <= 0 and not god:
		_die("mind")
		return
	# what you're looking at
	interact_target = null
	var best := 1.9
	var look := -cam.global_transform.basis.z
	for it in items:
		if it.taken:
			continue
		var d := Vector2(it.pos.x - P.pos.x, it.pos.z - P.pos.z).length()
		if d > best:
			continue
		var to: Vector3 = (it.pos + Vector3(0, 0.1, 0) - cam.global_position).normalized()
		if to.dot(look) > (0.82 if maze.lv == 2 else 0.71):
			best = d
			interact_target = it
	# reached the way out?
	if exit_node and Vector2(exit_node.position.x - P.pos.x, exit_node.position.z - P.pos.z).length() < (1.1 if maze.lv == 1 else 0.9):
		state = "transition"
		trans_t = 0.0
		play("whoosh")


func _place_camera(dt: float, live: bool) -> void:
	var moving: float = P.vel.length()
	var gait := clampf(moving / 3.1, 0, 1)
	var ph: float = P.bob
	var bob := (0.022 * sin(ph * 2 - 0.42) + 0.005 * cos(ph * 4)) * gait + sin(level_time * 1.8) * 0.0033
	var sway := sin(ph) * gait * 0.022
	var right := Vector3(cos(P.yaw), 0, -sin(P.yaw))
	var outdoor: bool = maze.L.get("outdoor", false)
	var top := 99.0 if outdoor else maze.wh - (0.165 if maze.lv == 2 else 0.0) - 0.08
	var y := minf(top, P.pos.y + P.jy + P.h + bob)
	cam.position = Vector3(P.pos.x, y, P.pos.z) + right * sway
	P.shake = maxf(0.0, P.shake - dt * 1.5)
	var sh: float = P.shake
	cam.rotation = Vector3(P.pitch + cos(ph * 2) * gait * 0.0028 + randf_range(-1, 1) * sh * 0.02, P.yaw + randf_range(-1, 1) * sh * 0.02, sway * 0.3)
	var sprint: bool = _key(KEY_SHIFT) and moving > 4
	cam.fov = lerpf(cam.fov, save.fov + (3.5 if sprint and live else 0.0), 1.0 - exp(-6 * dt))


func _fall_step(dt: float) -> void:
	P.fall += dt
	P.fall_v += 9.8 * dt
	P.fall_y -= P.fall_v * dt
	P.vel = Vector2.ZERO
	P.pitch = lerpf(P.pitch, -0.9, 1.0 - exp(-2 * dt))
	U.fade.color = Color(0, 0, 0, clampf((P.fall - 0.3) / 0.5, 0, 1))
	cam.position = Vector3(P.pos.x, P.pos.y + P.h + P.fall_y, P.pos.z)
	cam.rotation = Vector3(P.pitch, P.yaw, sin(P.fall * 9) * 0.05)
	if P.fall < 1.3:
		return
	# wake up 7 to 14 rooms away, somewhere solid
	var c := _cell_of(P.pos.x, P.pos.z)
	var dest := Vector2i(0, 0)
	for k in 60:
		var a := maze.chash(180 + k, c.x, c.y) * TAU
		var d := 7.0 + maze.chash(190 + k, c.x, c.y) * 7.0
		var i := c.x + roundi(cos(a) * d)
		var j := c.y + roundi(sin(a) * d)
		if maze.pit_cell(i, j).size.x == 0.0 and not maze.near_exit(i, j) and maze.pillar(i, j) == 0.0:
			dest = Vector2i(i, j)
			break
	P.pos = Vector3((dest.x + 0.5) * maze.cs, 0, (dest.y + 0.5) * maze.cs)
	P.fall = -1.0
	P.pitch = 0.2
	U.fade.color = Color(0, 0, 0, 0)
	_update_chunks(true)
	play("thud")
	P.shake = 0.8
	P.mind = maxf(0, P.mind - 25)
	if P.mind <= 0:
		_die("mind")
		return
	_toast("You fell through the floor... and woke up somewhere else.", 3.5)


func _step_sound(run: bool, water := false) -> void:
	var name := "step_water" if water else "step_" + str(maze.L.surface)
	if sfx.has(name):
		play(name, (-6.0 if run else -10.0) + (-8.0 if P.crouch else 0.0), randf_range(0.9, 1.1))


func _nearest_lamp(p: Vector3) -> float:
	var best := 99.0
	for c in chunks.values():
		for l in c.lamps:
			if not l.off:
				best = minf(best, Vector2(l.pos.x - p.x, l.pos.z - p.z).length())
	return best


# ================================================================ the monster

func _spawn_monster() -> void:
	for tries in 40:
		var a := randf() * TAU
		var d := randf_range(28, 44)
		var c := _cell_of(P.pos.x + cos(a) * d, P.pos.z + sin(a) * d)
		if maze.pool_cell(c.x, c.y) or maze.los(Vector2(P.pos.x, P.pos.z), Vector2((c.x + 0.5) * maze.cs, (c.y + 0.5) * maze.cs)):
			continue
		C.x = (c.x + 0.5) * maze.cs
		C.z = (c.y + 0.5) * maze.cs
		C.active = true
		C.state = "wander"
		C.path = []
		mon.visible = true
		return


func _update_monster(dt: float) -> void:
	if not mon:
		C.seen = false
		return
	var L := maze.L
	if not C.active:
		if level_time > C.spawn_t:
			_spawn_monster()
		return
	if hold:
		var tp := Vector2(P.pos.x - C.x, P.pos.z - C.z)
		P.yaw = atan2(tp.x, tp.y)
		P.pitch = -0.08
		mon.position = Vector3(C.x, maze.floor_at(C.x, C.z), C.z)
		mon.rotation.y = atan2(tp.x, tp.y)
		C.real_v = 1.6
		C.amp = 1.0
		C.walk += dt * 2.5
		C.chase = 1.0 if level_time > 6.0 else 0.0
		_pose_monster(false)
		return
	var to_p := Vector2(P.pos.x - C.x, P.pos.z - C.z)
	var dist := to_p.length()
	var hooded := mon_kind == "hood"
	var listens := mon_kind == "skin"
	var here := Vector2(C.x, C.z)
	var me := Vector2(P.pos.x, P.pos.z)
	if C.state == "seated" or C.state == "rising":
		mon.position = Vector3(C.x, 0, C.z)
		if C.state == "seated":
			if dist < 4.5 or dist < P.noise * (1.0 if maze.los(here, me) else 0.65):
				C.state = "rising"
				C.rise = 0.0
				play("chase", -4)
		else:
			C.rise += dt
			mon.rotation.y = lerp_angle(mon.rotation.y, atan2(to_p.x, to_p.y), 1.0 - exp(-1.5 * dt))
			_anim("idle", 1.5)
			if C.rise >= 2.4:
				C.state = "chase"
				C.last = me
				C.lost = 0.0
				C.repath = 0.0
		_check_seen(dist)
		return
	# the hooded one only moves while you aren't looking at it
	var watched: bool = hooded and C.seen and (_nearest_lamp(Vector3(C.x, 0, C.z)) < 7 or (P.light and dist < 18) or dist < 4)
	var lit: bool = P.light or _nearest_lamp(P.pos) < 6
	var range := (26.0 if lit else 12.0) * (0.55 if P.crouch else 1.0)
	var sees: bool
	if listens:
		sees = dist < P.noise * (1.0 if maze.los(here, me) else 0.65)
	else:
		sees = dist < range and maze.los(here, me)
	if sees:
		if C.state != "chase":
			C.state = "chase"
			play("chase", -4)
		C.last = me
		C.lost = 0.0
	elif C.state == "chase":
		C.lost += dt
		if C.lost > 6:
			C.state = "search"
	if C.state == "search" and C.last and here.distance_to(C.last) < 1.0:
		C.state = "wander"
		C.last = null
	if dist > 48 and C.state == "wander":
		_spawn_monster()
		return
	C.repath -= dt
	if C.repath <= 0:
		C.repath = 0.35 if C.state == "chase" else 1.2
		var cc := _cell_of(C.x, C.z)
		var target = null
		if C.state == "chase":
			target = _cell_of(P.pos.x, P.pos.z)
		elif C.state == "search":
			target = _cell_of(C.last.x, C.last.y)
		elif C.path.is_empty():
			var spread := 0.9 if dist > 22 else 2.2
			var a := atan2(to_p.y, to_p.x) + (randf() - 0.5) * spread
			var r := 4 + randi() % 6
			target = Vector2i(cc.x + roundi(cos(a) * r), cc.y + roundi(sin(a) * r))
		if target != null:
			var p := maze.bfs(cc.x, cc.y, target.x, target.y)
			if not p.is_empty():
				C.path = p
			elif C.state != "chase":
				C.path = []
	var speed: float = L.speed if C.state == "chase" else L.speed * 0.8 if C.state == "search" else 1.3
	var old := here
	var tgt = null
	if C.state == "chase" and sees and dist < maze.cs * 1.2:
		tgt = me
	elif not C.path.is_empty():
		var c0: Vector2i = C.path[0]
		tgt = Vector2((c0.x + 0.5) * maze.cs, (c0.y + 0.5) * maze.cs)
		if here.distance_to(tgt) < 0.3:
			C.path.pop_front()
	if watched:
		mon.rotation.y = lerp_angle(mon.rotation.y, atan2(to_p.x, to_p.y), 1.0 - exp(-2 * dt))
	elif tgt != null:
		var m: Vector2 = tgt - here
		var l := m.length()
		if l > 0.01:
			var stepv := m / l * minf(l, speed * dt)
			C.x += stepv.x
			C.z += stepv.y
			C.walk += speed * dt * 1.6
			mon.rotation.y = lerp_angle(mon.rotation.y, atan2(m.x, m.y), 1.0 - exp(-8 * dt))
		C.foot -= dt
		if C.foot <= 0 and not hooded:
			C.foot = 0.9 / maxf(1, speed) * 1.6
			cstep_player.global_position = Vector3(C.x, 0.2, C.z)
			cstep_player.pitch_scale = randf_range(0.85, 1.1)
			cstep_player.play()
	C.real_v = lerpf(C.real_v, Vector2(C.x, C.z).distance_to(old) / maxf(dt, 1e-4), 1.0 - exp(-8 * dt))
	C.amp = lerpf(C.amp, minf(1, speed / 2.4 + 0.35) if tgt != null and not watched else 0.0, 1.0 - exp(-5 * dt))
	C.chase = lerpf(C.chase, 1.0 if C.state == "chase" else 0.0, 1.0 - exp(-3 * dt))
	mon.position = Vector3(C.x, maze.floor_at(C.x, C.z), C.z)
	_pose_monster(watched)
	_check_seen(dist)
	if dist < 0.85 and not god:
		_die("caught")


func _pose_monster(watched: bool) -> void:
	var size: float = C.height * C.k / 1.8
	var v: float = C.real_v
	match mon_kind:
		"tall":
			if v < 0.15:
				_anim("idle", 0.4)
			else:
				_anim("hunt" if C.chase > 0.5 else "walk", 0.35, v * 1.6 / TAU)
		"skin":
			if v < 0.3:
				_anim("idle", 0.4)
			elif v < 2.4 * size:
				_anim("walk", 0.35, clampf(v / (1.35 * size), 0.35, 2.2))
			else:
				_anim("run", 0.35, clampf(v / (3.6 * size), 0.45, 2.0))
		"hood":
			_anim("idle", 0.4, 0.0 if watched else 1.0)
		"spider":
			var sm: ShaderMaterial = C.get("spider_mat")
			if sm:
				sm.set_shader_parameter("s_phase", C.walk)
				sm.set_shader_parameter("s_amp", minf(1.0, C.amp))
				sm.set_shader_parameter("s_t", level_time)


func _check_seen(dist: float) -> void:
	var to_c := (Vector3(C.x, 1.6, C.z) - cam.global_position).normalized()
	C.seen = dist < 40 and to_c.dot(-cam.global_transform.basis.z) > 0.75 and maze.los(Vector2(P.pos.x, P.pos.z), Vector2(C.x, C.z))


func _die(reason: String) -> void:
	if state != "play":
		return
	state = "dying"
	trans_t = 0.0
	U.death_reason = reason
	if reason == "caught":
		play("scare", 2)
		# it's right in your face
		var f := -cam.global_transform.basis.z
		f.y = 0
		f = f.normalized()
		mon.position = Vector3(cam.global_position.x + f.x * 0.75, cam.global_position.y - C.height * C.k * 0.9, cam.global_position.z + f.z * 0.75)
		mon.rotation.y = atan2(-f.x, -f.z)
		_anim("hunt" if mon_kind == "tall" else "run", 0.05, 0.6)
		mon.visible = true
		P.shake = 1.0
	else:
		play("whisper", 0)


# ================================================================ input

func _unhandled_input(e: InputEvent) -> void:
	if e is InputEventMouseMotion and Input.mouse_mode == Input.MOUSE_MODE_CAPTURED:
		mouse_d += e.relative
	if e is InputEventMouseButton and e.pressed and state == "play" and Input.mouse_mode != Input.MOUSE_MODE_CAPTURED:
		Input.mouse_mode = Input.MOUSE_MODE_CAPTURED
	if not (e is InputEventKey and e.pressed and not e.echo):
		return
	var k: Key = e.physical_keycode
	if state == "note":
		if k in [KEY_E, KEY_ESCAPE, KEY_SPACE, KEY_ENTER]:
			U.note.visible = false
			state = "play"
			Input.mouse_mode = Input.MOUSE_MODE_CAPTURED
		return
	if state == "notes":
		if k in [KEY_TAB, KEY_ESCAPE]:
			U.notes.visible = false
			state = "play"
			Input.mouse_mode = Input.MOUSE_MODE_CAPTURED
		return
	if state == "pause":
		if k == KEY_ESCAPE:
			_resume()
		return
	if state != "play":
		return
	match k:
		KEY_ESCAPE:
			state = "pause"
			Input.mouse_mode = Input.MOUSE_MODE_VISIBLE
			U.pause.visible = true
		KEY_F:
			if P.battery > 0:
				P.light = not P.light
				play("click")
		KEY_E:
			_interact()
		KEY_Q:
			if save.water > 0 and P.mind < 100:
				save.water -= 1
				P.mind = minf(100, P.mind + 35)
				play("drink")
				_toast("You feel steadier.")
		KEY_R:
			if save.batteries > 0 and P.battery < 100:
				save.batteries -= 1
				P.battery = 100.0
				play("click")
				_toast("Fresh batteries.")
		KEY_TAB:
			_show_notes()


func _interact() -> void:
	var it = interact_target
	if it == null or it.taken:
		return
	it.taken = true
	it.node.visible = false
	picked[it.key] = true
	match it.type:
		"water":
			save.water += 1
			_toast("Picked up almond water  [Q to drink]")
			play("pickup", -6)
		"battery":
			if P.battery < 70:
				P.battery = minf(100, P.battery + 55)
				_toast("Flashlight recharged")
			else:
				save.batteries += 1
				_toast("Picked up batteries  [R to swap]")
			play("pickup", -6)
		"note":
			if not save.notes.has(it.note):
				save.notes.append(it.note)
			play("paper")
			U.note_text.text = Maze.NOTES[it.note]
			U.note_num.text = "Note %d of %d" % [it.note + 1, Maze.NOTES.size()]
			U.note.visible = true
			state = "note"
			Input.mouse_mode = Input.MOUSE_MODE_VISIBLE
	_write_save()


# ================================================================ saves

func _load_save() -> void:
	var cf := ConfigFile.new()
	if cf.load(SAVE_PATH) != OK:
		return
	for k in save.keys():
		save[k] = cf.get_value("save", k, save[k])


func _write_save() -> void:
	var cf := ConfigFile.new()
	for k in save.keys():
		cf.set_value("save", k, save[k])
	cf.save(SAVE_PATH)


# ================================================================ graphics

func _apply_quality() -> void:
	var q: int = save.quality
	var vp := get_viewport()
	vp.scaling_3d_scale = [0.6, 0.85, 1.0][q]
	vp.msaa_3d = Viewport.MSAA_2X if q == 2 else Viewport.MSAA_DISABLED
	flashlight.shadow_enabled = q >= 1
	env.glow_enabled = q >= 1
	if sun:
		sun.shadow_enabled = q >= 1
	RenderingServer.directional_shadow_atlas_set_size([1024, 2048, 4096][q], true)


# ================================================================ UI

func _label(text: String, size: int, col := Color(0.92, 0.9, 0.82), title := false) -> Label:
	var l := Label.new()
	l.text = text
	l.add_theme_font_size_override("font_size", size)
	l.add_theme_color_override("font_color", col)
	if title:
		l.add_theme_font_override("font", font_title)
	l.add_theme_color_override("font_shadow_color", Color(0, 0, 0, 0.6))
	l.add_theme_constant_override("shadow_offset_x", 1)
	l.add_theme_constant_override("shadow_offset_y", 2)
	return l


func _bar(col: Color) -> ProgressBar:
	var b := ProgressBar.new()
	b.show_percentage = false
	b.custom_minimum_size = Vector2(190, 6)
	var bg := StyleBoxFlat.new()
	bg.bg_color = Color(1, 1, 1, 0.12)
	var fg := StyleBoxFlat.new()
	fg.bg_color = col
	b.add_theme_stylebox_override("background", bg)
	b.add_theme_stylebox_override("fill", fg)
	return b


func _button(text: String, cb: Callable) -> Button:
	var b := Button.new()
	b.text = text
	b.custom_minimum_size = Vector2(260, 46)
	b.add_theme_font_override("font", font_title)
	b.add_theme_font_size_override("font_size", 26)
	var n := StyleBoxFlat.new()
	n.bg_color = Color(0.1, 0.09, 0.06, 0.75)
	n.border_color = Color(0.85, 0.75, 0.4, 0.5)
	n.set_border_width_all(1)
	n.set_corner_radius_all(3)
	var h := n.duplicate()
	h.bg_color = Color(0.35, 0.3, 0.12, 0.9)
	b.add_theme_stylebox_override("normal", n)
	b.add_theme_stylebox_override("hover", h)
	b.add_theme_stylebox_override("pressed", h)
	b.add_theme_stylebox_override("focus", h)
	b.add_theme_color_override("font_color", Color(0.95, 0.9, 0.7))
	b.pressed.connect(cb)
	return b


func _panel(title: String, body: Control = null) -> Control:
	var root := ColorRect.new()
	root.color = Color(0, 0, 0, 0.55)
	root.set_anchors_preset(Control.PRESET_FULL_RECT)
	var v := VBoxContainer.new()
	v.set_anchors_preset(Control.PRESET_CENTER)
	v.alignment = BoxContainer.ALIGNMENT_CENTER
	v.add_theme_constant_override("separation", 12)
	v.grow_horizontal = Control.GROW_DIRECTION_BOTH
	v.grow_vertical = Control.GROW_DIRECTION_BOTH
	var t := _label(title, 72, Color(0.95, 0.88, 0.55), true)
	t.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	v.add_child(t)
	if body:
		v.add_child(body)
	root.add_child(v)
	root.set_meta("box", v)
	return root


func _make_ui() -> void:
	ui = CanvasLayer.new()
	add_child(ui)
	# HUD
	var hud := Control.new()
	hud.set_anchors_preset(Control.PRESET_FULL_RECT)
	hud.mouse_filter = Control.MOUSE_FILTER_IGNORE
	ui.add_child(hud)
	U.hud = hud
	var bl := VBoxContainer.new()
	bl.position = Vector2(24, 0)
	bl.set_anchors_preset(Control.PRESET_BOTTOM_LEFT)
	bl.offset_top = -110
	bl.offset_left = 24
	hud.add_child(bl)
	U.light_l = _label("[F] LIGHT OFF", 13)
	bl.add_child(U.light_l)
	U.light_b = _bar(Color(0.95, 0.85, 0.45))
	bl.add_child(U.light_b)
	U.mind_l = _label("MIND", 13)
	bl.add_child(U.mind_l)
	U.mind_b = _bar(Color(0.9, 0.9, 0.95))
	bl.add_child(U.mind_b)
	U.stam_b = _bar(Color(0.5, 0.8, 1.0, 0.7))
	U.stam_b.custom_minimum_size = Vector2(190, 3)
	bl.add_child(U.stam_b)
	var br := _label("", 14)
	br.set_anchors_preset(Control.PRESET_BOTTOM_RIGHT)
	br.offset_left = -300
	br.offset_top = -60
	br.offset_right = -24
	br.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
	hud.add_child(br)
	U.counts = br
	var dot := ColorRect.new()
	dot.color = Color(1, 1, 1, 0.55)
	dot.size = Vector2(4, 4)
	dot.set_anchors_preset(Control.PRESET_CENTER)
	dot.position -= Vector2(2, 2)
	hud.add_child(dot)
	var prompt := _label("", 16)
	prompt.set_anchors_preset(Control.PRESET_CENTER)
	prompt.offset_top = 30
	prompt.offset_left = -250
	prompt.offset_right = 250
	prompt.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	hud.add_child(prompt)
	U.prompt = prompt
	var toast := _label("", 16)
	toast.set_anchors_preset(Control.PRESET_CENTER_BOTTOM)
	toast.offset_top = -150
	toast.offset_left = -350
	toast.offset_right = 350
	toast.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	hud.add_child(toast)
	U.toast = toast
	var title := VBoxContainer.new()
	title.set_anchors_preset(Control.PRESET_CENTER_TOP)
	title.offset_top = 50
	title.offset_left = -300
	title.offset_right = 300
	hud.add_child(title)
	U.t_small = _label("", 15, Color(0.95, 0.88, 0.55), true)
	U.t_big = _label("", 64, Color(1, 1, 1), true)
	U.t_tip = _label("", 15)
	for l in [U.t_small, U.t_big, U.t_tip]:
		l.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
		title.add_child(l)
	U.title = title
	var fade := ColorRect.new()
	fade.color = Color(0, 0, 0, 0)
	fade.set_anchors_preset(Control.PRESET_FULL_RECT)
	fade.mouse_filter = Control.MOUSE_FILTER_IGNORE
	ui.add_child(fade)
	U.fade = fade
	# note reader
	var nb := VBoxContainer.new()
	U.note_num = _label("", 14, Color(0.5, 0.45, 0.35))
	U.note_text = _label("", 20, Color(0.15, 0.12, 0.08))
	U.note_text.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	U.note_text.custom_minimum_size = Vector2(520, 0)
	var paper := PanelContainer.new()
	var ps := StyleBoxFlat.new()
	ps.bg_color = Color(0.93, 0.89, 0.78)
	ps.set_content_margin_all(28)
	paper.add_theme_stylebox_override("panel", ps)
	var pv := VBoxContainer.new()
	pv.add_child(U.note_num)
	pv.add_child(U.note_text)
	pv.add_child(_label("[E] close", 13, Color(0.45, 0.4, 0.3)))
	paper.add_child(pv)
	nb.add_child(paper)
	U.note = _panel("", nb)
	U.note.visible = false
	ui.add_child(U.note)
	# notes list
	U.notes_text = _label("", 15)
	U.notes_text.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	U.notes_text.custom_minimum_size = Vector2(640, 0)
	U.notes = _panel("NOTES", U.notes_text)
	U.notes.visible = false
	ui.add_child(U.notes)
	# pause
	var pb := VBoxContainer.new()
	pb.add_theme_constant_override("separation", 10)
	pb.add_child(_button("Resume", _resume))
	pb.add_child(_quality_row())
	pb.add_child(_button("Quit to menu", _show_menu))
	U.pause = _panel("PAUSED", pb)
	U.pause.visible = false
	ui.add_child(U.pause)
	# menu
	var mb := VBoxContainer.new()
	mb.add_theme_constant_override("separation", 10)
	var sub := _label("Follow the red arrows. Hide when the lights flicker.", 16)
	sub.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	mb.add_child(sub)
	U.cont = _button("Continue", func(): _begin(save.level, true))
	mb.add_child(U.cont)
	mb.add_child(_button("New game", func(): _new_game()))
	mb.add_child(_quality_row())
	var help := _label("WASD move · Shift run · Ctrl/C crouch · Space jump · F light · E pick up\nQ drink almond water · R swap batteries · Tab notes · Esc pause", 13, Color(0.75, 0.72, 0.62))
	help.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	mb.add_child(help)
	var gd := _label("Godot edition (beta)", 12, Color(0.6, 0.6, 0.6))
	gd.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	mb.add_child(gd)
	U.menu = _panel("BACKROOMS", mb)
	ui.add_child(U.menu)
	# death / end
	var db := VBoxContainer.new()
	db.add_theme_constant_override("separation", 10)
	U.death_text = _label("", 18)
	U.death_text.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	db.add_child(U.death_text)
	db.add_child(_button("Try this level again", func(): _begin(maze.lv, false)))
	db.add_child(_button("Menu", _show_menu))
	U.death = _panel("YOU'RE GONE", db)
	U.death.visible = false
	ui.add_child(U.death)
	var eb := VBoxContainer.new()
	eb.add_theme_constant_override("separation", 10)
	var et := _label("You stepped through the castle door, and the grass, the hum and the yellow rooms let you go.", 18)
	et.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	et.custom_minimum_size = Vector2(560, 0)
	et.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	eb.add_child(et)
	eb.add_child(_button("Menu", _show_menu))
	U.end = _panel("YOU GOT OUT", eb)
	U.end.visible = false
	ui.add_child(U.end)


func _quality_row() -> Control:
	var h := HBoxContainer.new()
	h.alignment = BoxContainer.ALIGNMENT_CENTER
	h.add_child(_label("Graphics  ", 15))
	var names := ["Low", "Medium", "High"]
	var group := ButtonGroup.new()
	for q in 3:
		var b := Button.new()
		b.text = names[q]
		b.toggle_mode = true
		b.button_group = group
		b.button_pressed = save.quality == q
		b.pressed.connect(func():
			save.quality = q
			_apply_quality()
			_write_save())
		h.add_child(b)
	return h


func _hud_level() -> void:
	var L := maze.L
	U.t_small.text = L.name
	U.t_big.text = L.sub.to_upper()
	U.t_tip.text = L.tip


func _toast(t: String, dur := 2.4) -> void:
	U.toast.text = t
	toast_t = dur


func _update_hud(dt: float) -> void:
	var playing := state in ["play", "note", "notes", "pause", "dying", "transition"]
	U.hud.visible = playing
	if not playing:
		return
	title_t -= dt
	U.title.modulate.a = clampf(title_t, 0, 1)
	toast_t -= dt
	U.toast.modulate.a = clampf(toast_t * 2, 0, 1)
	U.light_l.text = "[F] LIGHT %s   %d%%" % ["ON" if P.light else "OFF", roundi(P.battery)]
	U.light_b.value = P.battery
	U.mind_l.text = "MIND   %d%%" % roundi(P.mind)
	U.mind_b.value = P.mind
	U.stam_b.value = P.stamina
	U.counts.text = "%d [Q] Water     %d [R] Cells     %d/%d [TAB] Notes" % [save.water, save.batteries, save.notes.size(), Maze.NOTES.size()]
	if interact_target != null:
		U.prompt.text = { "water": "[E] Pick up almond water", "battery": "[E] Pick up batteries", "note": "[E] Read the note" }[interact_target.type]
	else:
		U.prompt.text = ""
	if state == "dying":
		U.fade.color = Color(0.25, 0, 0, clampf(trans_t / 1.4, 0, 0.85))
	# your mind slipping: the picture darkens at the edges
	env.adjustment_enabled = true
	env.adjustment_saturation = lerpf(0.35, 1.0, P.mind / 100.0)
	env.adjustment_contrast = 1.05


func _show_notes() -> void:
	var t := ""
	for n in save.notes:
		t += "%d.  %s\n\n" % [n + 1, Maze.NOTES[n]]
	U.notes_text.text = t if t != "" else "You haven't found any notes yet."
	U.notes.visible = true
	state = "notes"
	Input.mouse_mode = Input.MOUSE_MODE_VISIBLE


func _show_menu() -> void:
	state = "menu"
	Input.mouse_mode = Input.MOUSE_MODE_VISIBLE
	for k in ["pause", "death", "end", "note", "notes"]:
		U[k].visible = false
	U.menu.visible = true
	U.cont.visible = save.level > 0
	U.cont.text = "Continue  (%s)" % Maze.LEVELS[save.level].name.capitalize()
	U.fade.color = Color(0, 0, 0, 0)


func _show_death() -> void:
	Input.mouse_mode = Input.MOUSE_MODE_VISIBLE
	U.death_text.text = "It caught you." if U.get("death_reason") == "caught" else "Your mind slipped away."
	U.death.visible = true


func _show_end() -> void:
	state = "end"
	Input.mouse_mode = Input.MOUSE_MODE_VISIBLE
	U.end.visible = true
	save.level = 0
	_write_save()


func _resume() -> void:
	U.pause.visible = false
	state = "play"
	Input.mouse_mode = Input.MOUSE_MODE_CAPTURED


func _new_game() -> void:
	save.notes = []
	save.water = 1
	save.batteries = 0
	P.battery = 100.0
	P.mind = 100.0
	_begin(0, false)


func _begin(n: int, keep: bool) -> void:
	for k in ["menu", "pause", "death", "end", "note", "notes"]:
		U[k].visible = false
	U.fade.color = Color(0, 0, 0, 0)
	P.mind = 100.0 if not keep else maxf(P.mind, 70.0)
	_setup_level(n, keep)
	state = "play"
	Input.mouse_mode = Input.MOUSE_MODE_CAPTURED
