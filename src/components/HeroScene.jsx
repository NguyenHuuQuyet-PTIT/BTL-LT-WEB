import { useEffect, useRef } from "react";
import vertexShader from "../shaders/court-wave.vert?raw";
import fragmentShader from "../shaders/court-wave.frag?raw";

const poster = "/images/waterfall-poster.jpg";
const footage = "/videos/waterfall.mp4";
const maxRenderPixels = 4_000_000;

export default function HeroScene() {
  const container = useRef(null);
  const videoRef = useRef(null);

  useEffect(() => {
    const element = container.current;
    const video = videoRef.current;
    if (!element || !video) return;
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    let visible = true;
    let disposed = false;
    let frame = 0;
    let renderer, camera, scene, geometry, material, texture;

    function render(now) {
      frame = 0;
      if (disposed || !visible || document.hidden || motion.matches || video.paused || !renderer) return;
      if (video.readyState >= 2) {
        material.uniforms.uTime.value = now / 1000;
        renderer.render(scene, camera);
        renderer.domElement.style.opacity = "1";
      }
      frame = requestAnimationFrame(render);
    }
    function schedule() {
      if (!frame && renderer && !video.paused && visible && !document.hidden && !motion.matches)
        frame = requestAnimationFrame(render);
    }
    function syncPlayback() {
      if (motion.matches || !visible || document.hidden) {
        video.pause();
        cancelAnimationFrame(frame);
        frame = 0;
        if (motion.matches && renderer) renderer.domElement.style.opacity = "0";
        video.style.opacity = motion.matches ? "0" : "1";
        return;
      }
      video.style.opacity = "1";
      if (!video.getAttribute("src")) {
        video.src = footage;
        video.load();
      }
      video.play().then(schedule).catch(() => {
        // If autoplay is unavailable the poster remains visible.
      });
    }
    function resize() {
      if (!renderer) return;
      const width = element.clientWidth;
      const height = element.clientHeight;
      if (!width || !height) return;
      const pixelRatio = Math.min(window.devicePixelRatio || 1, 1.5, Math.sqrt(maxRenderPixels / (width * height)));
      renderer.setDrawingBufferSize(width, height, pixelRatio);
      material.uniforms.uViewAspect.value = width / height;
      const focusPercent = getComputedStyle(element).getPropertyValue("--hero-focus-x");
      material.uniforms.uFocusX.value = Number.parseFloat(focusPercent) / 100 || 0.5;
      if (video.videoWidth && video.videoHeight)
        material.uniforms.uImageAspect.value = video.videoWidth / video.videoHeight;
      schedule();
    }

    const intersection = "IntersectionObserver" in window ? new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      syncPlayback();
    }, { threshold: 0.01 }) : null;
    intersection?.observe(element);
    const resizeObserver = "ResizeObserver" in window ? new ResizeObserver(resize) : null;
    resizeObserver?.observe(element);
    window.addEventListener("resize", resize);
    document.addEventListener("visibilitychange", syncPlayback);
    motion.addEventListener("change", syncPlayback);
    video.addEventListener("loadedmetadata", resize);
    video.addEventListener("playing", schedule);
    syncPlayback();

    async function setup() {
      const THREE = await import("three");
      if (disposed) return;
      try {
        renderer = new THREE.WebGLRenderer({ alpha: false, antialias: false, powerPreference: "low-power" });
      } catch {
        return; // The native video and poster are the fallback.
      }
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.domElement.setAttribute("aria-hidden", "true");
      renderer.domElement.style.opacity = "0";
      element.appendChild(renderer.domElement);
      scene = new THREE.Scene();
      camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 10);
      camera.position.z = 1;
      geometry = new THREE.PlaneGeometry(2, 2);
      texture = new THREE.VideoTexture(video);
      texture.colorSpace = THREE.SRGBColorSpace;
      material = new THREE.ShaderMaterial({
        vertexShader,
        fragmentShader,
        uniforms: {
          uImage: { value: texture },
          uTime: { value: 0 },
          uViewAspect: { value: 1 },
          uImageAspect: { value: 16 / 9 },
          uFocusX: { value: 0.5 },
        },
        toneMapped: false,
      });
      scene.add(new THREE.Mesh(geometry, material));
      resize();
      syncPlayback();
    }
    setup().catch(() => {});

    return () => {
      disposed = true;
      cancelAnimationFrame(frame);
      intersection?.disconnect();
      resizeObserver?.disconnect();
      window.removeEventListener("resize", resize);
      document.removeEventListener("visibilitychange", syncPlayback);
      motion.removeEventListener("change", syncPlayback);
      video.removeEventListener("loadedmetadata", resize);
      video.removeEventListener("playing", schedule);
      video.pause();
      video.removeAttribute("src");
      video.load();
      geometry?.dispose();
      material?.dispose();
      texture?.dispose();
      renderer?.dispose();
      renderer?.domElement.remove();
    };
  }, []);

  return <div className="hero-scene" ref={container} aria-hidden="true" style={{ backgroundImage: `url(${poster})` }}>
    <video ref={videoRef} className="waterfall-video" muted loop playsInline preload="none" poster={poster} tabIndex={-1} />
  </div>;
}
