// Level 94's spider (Theo's sculpture): six legs, three a side, stepping in alternating tripods; the body bobs and sways.
shader_type spatial;
uniform float s_phase = 0.0;
uniform float s_amp = 0.0;
uniform float s_t = 0.0;
uniform vec4 col : source_color = vec4(0.1, 0.082, 0.07, 1.0);
void vertex() {
	vec3 p = VERTEX;
	float side = sign(p.x);
	float leg_w = clamp((1.17 - p.y) / 1.08, 0.0, 1.0) * smoothstep(0.25, 0.47, abs(p.x));
	float th = degrees(atan(p.z, abs(p.x)));
	vec3 c = side > 0.0 ? vec3(16.9, -9.0, -35.4) : vec3(14.4, -23.1, -49.7);
	float k = abs(th - c.x) < abs(th - c.y) ? 0.0 : (abs(th - c.y) < abs(th - c.z) ? 1.0 : 2.0);
	float ph = s_phase * 3.2 + mod(k + (side > 0.0 ? 0.0 : 1.0), 2.0) * 3.14159;
	float swing = sin(ph), lift = max(0.0, cos(ph));
	VERTEX.z += swing * 0.3 * s_amp * leg_w * leg_w;
	VERTEX.y += lift * 0.16 * s_amp * leg_w * leg_w;
	VERTEX.x += side * lift * 0.04 * s_amp * leg_w;
	float body = 1.0 - leg_w;
	VERTEX.y += body * (sin(s_phase * 6.4) * 0.035 * s_amp + sin(s_t * 1.7) * 0.012 * (1.0 - s_amp));
	VERTEX.x += body * sin(s_phase * 3.2) * 0.03 * s_amp;
}
void fragment() { ALBEDO = col.rgb; ROUGHNESS = 0.55; }
