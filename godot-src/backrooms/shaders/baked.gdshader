// Room surfaces: lit by the lamps' light stored in the vertex colours (worked out once per chunk),
// plus any real light on top (your flashlight and the nearest lamps).
shader_type spatial;
render_mode cull_disabled;
uniform sampler2D albedo_tex : source_color, filter_linear_mipmap_anisotropic, repeat_enable;
uniform sampler2D normal_tex : hint_normal, filter_linear_mipmap_anisotropic, repeat_enable;
uniform vec4 tint : source_color = vec4(1.0);
uniform float bake_k = 1.0;
uniform float normal_depth = 0.7;
uniform float rough = 0.85;
uniform bool use_normal = true;
void fragment() {
	vec3 a = texture(albedo_tex, UV).rgb * tint.rgb;
	ALBEDO = a;
	if (use_normal) { NORMAL_MAP = texture(normal_tex, UV).rgb; NORMAL_MAP_DEPTH = normal_depth; }
	ROUGHNESS = rough;
	EMISSION = a * COLOR.rgb * bake_k;
}
