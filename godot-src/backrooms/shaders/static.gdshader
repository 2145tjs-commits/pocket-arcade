// Level 0's way out: a patch of wall that won't stay solid.
shader_type spatial;
render_mode unshaded, cull_disabled;
uniform float t = 0.0;
uniform vec4 col : source_color = vec4(0.85, 0.78, 0.47, 1.0);
float h(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
void fragment() {
	vec2 g = floor(UV * vec2(90.0, 120.0));
	float n = h(g + floor(t * 24.0));
	float band = step(0.94, fract(UV.y * 3.0 - t * 0.7));
	ALBEDO = col.rgb * (0.45 + 0.75 * n) + band * 0.25;
	ALPHA = 0.82 + 0.15 * n;
}
