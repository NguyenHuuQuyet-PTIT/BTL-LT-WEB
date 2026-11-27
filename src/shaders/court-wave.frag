uniform sampler2D uImage;
uniform float uTime;
uniform float uViewAspect;
uniform float uImageAspect;
varying vec2 vUv;

void main() {
  vec2 uv = vUv;
  // Cover the screen without stretching the moving image.
  if (uViewAspect < uImageAspect) {
    float scale = uViewAspect / uImageAspect;
    float focus = uViewAspect < 0.9 ? 0.62 : 0.5;
    uv.x = uv.x * scale + (1.0 - scale) * focus;
  } else {
    uv.y = (uv.y - 0.5) * (uImageAspect / uViewAspect) + 0.5;
  }
  vec3 color = texture2D(uImage, uv).rgb;
  // Barely visible drifting light over the water, with the real footage intact.
  float haze = smoothstep(0.18, 0.45, uv.x) * (1.0 - smoothstep(0.76, 1.0, uv.x));
  haze *= smoothstep(0.05, 0.25, uv.y) * (1.0 - smoothstep(0.48, 0.72, uv.y));
  float shimmer = 0.5 + 0.5 * sin(uv.x * 7.0 + uv.y * 4.0 + uTime * 0.35);
  color += vec3(0.004, 0.008, 0.007) * haze * shimmer;
  gl_FragColor = vec4(color, 1.0);
  #include <colorspace_fragment>
}
