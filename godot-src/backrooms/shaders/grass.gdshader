// Level 94's grass: each blade bends in the wind, gusts roll across the field, and blades lean away from your legs.
shader_type spatial;
render_mode cull_disabled;
uniform float g_time = 0.0;
uniform vec3 g_player = vec3(0.0, -99.0, 0.0);
uniform float fade_far = 26.0;
uniform vec3 root_col : source_color = vec3(0.16, 0.36, 0.08);
uniform vec3 tip_col : source_color = vec3(0.55, 0.78, 0.25);
varying float h;
void vertex() {
	h = UV.y;
	vec3 wp = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz;
	float k = h * h;
	float gust = sin(wp.x * 0.15 + g_time * 1.3) * 0.5 + sin(wp.z * 0.21 - g_time * 0.9) * 0.5;
	vec2 wind = vec2(0.22 + 0.18 * gust, 0.08 * sin(g_time * 2.1 + wp.x)) + 0.05 * vec2(sin(g_time * 6.0 + wp.z * 3.0), cos(g_time * 5.0 + wp.x * 3.0));
	vec2 away = wp.xz - g_player.xz; float d = length(away);
	vec2 push = d < 0.9 ? normalize(away + 1e-4) * (0.9 - d) * 0.9 : vec2(0.0);
	vec2 bend = (wind + push) * k;
	VERTEX.xz += (inverse(mat3(MODEL_MATRIX)) * vec3(bend.x, 0.0, bend.y)).xz;
	VERTEX.y -= length(bend) * 0.35 * h;
	float fade = 1.0 - smoothstep(fade_far * 0.75, fade_far, length(wp.xz - g_player.xz));
	VERTEX *= vec3(1.0, fade, 1.0);
	NORMAL = vec3(0.0, 1.0, 0.0);
}
void fragment() {
	ALBEDO = mix(root_col, tip_col, h);
	ROUGHNESS = 0.8;
	BACKLIGHT = vec3(0.25, 0.35, 0.1);
}
