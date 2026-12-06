import { useEffect, useRef } from "react";
import "./WeatherAtmosphere.css";

const TAU = Math.PI * 2;
const RAIN_PLANES = [
  { speed: 270, length: 13, width: .7, shadow: "#203d6858", shine: "#caebff88" },
  { speed: 480, length: 24, width: .95, shadow: "#203d6870", shine: "#ceefffa8" },
  { speed: 770, length: 38, width: 1.2, shadow: "#262e546b", shine: "#e5f8ffc9" },
];
const RIPPLE_COUNT = 15;

function wrap(number, range) {
  return ((number % range) + range) % range;
}

function sample(index, seed = 0) {
  const value = Math.sin((index + 1) * 127.1 + seed * 311.7) * 43758.5453123;
  return value - Math.floor(value);
}

function drawGlow(ctx, x, y, radius, innerColor, outerColor) {
  const glow = ctx.createRadialGradient(x, y, 0, x, y, radius);
  glow.addColorStop(0, innerColor);
  glow.addColorStop(1, outerColor);
  ctx.fillStyle = glow;
  ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
}

function createCloudTexture(shape, color) {
  const canvas = document.createElement("canvas");
  canvas.width = 448;
  canvas.height = 196;
  const ctx = canvas.getContext("2d");
  if (!ctx) return canvas;

  for (let index = 0; index < 32; index += 1) {
    const distance = 2 * sample(index, shape + 4) - 1;
    const body = 1 - Math.abs(distance);
    const x = 224 + distance * 178;
    const y = 111 - body * (18 + 47 * sample(index, shape + 3));
    const radius = 18 + 51 * sample(index, shape + 7) * (.57 + .43 * body);
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(1.22, shape === 0 ? .51 : 1);
    const glow = ctx.createRadialGradient(0, -radius * .2, 0, 0, 0, radius);
    glow.addColorStop(0, `rgba(${color},.72)`);
    glow.addColorStop(.49, `rgba(${color},.39)`);
    glow.addColorStop(1, `rgba(${color},0)`);
    ctx.fillStyle = glow;
    ctx.fillRect(-radius, -radius, radius * 2, radius * 2);
    ctx.restore();
  }
  return canvas;
}

function createSunBeam() {
  const beam = document.createElement("canvas");
  beam.width = 320;
  beam.height = 110;
  const ctx = beam.getContext("2d");
  if (!ctx) return beam;
  const length = ctx.createLinearGradient(0, 0, beam.width, 0);
  length.addColorStop(0, "#fff2c942");
  length.addColorStop(.19, "#fff0bcaa");
  length.addColorStop(.6, "#ffe0a13d");
  length.addColorStop(1, "#ffe0a100");
  ctx.fillStyle = length;
  ctx.fillRect(0, 0, beam.width, beam.height);
  ctx.globalCompositeOperation = "destination-in";
  const width = ctx.createLinearGradient(0, 0, 0, beam.height);
  width.addColorStop(0, "#00000000");
  width.addColorStop(.5, "#000");
  width.addColorStop(1, "#00000000");
  ctx.fillStyle = width;
  ctx.fillRect(0, 0, beam.width, beam.height);
  return beam;
}

function paintClouds(ctx, w, h, time, clouds, scene, wind) {
  const fog = scene === "fog";
  const overcast = ["cloud", "rain", "storm", "wind", "snow"].includes(scene);
  const count = fog ? 9 : overcast ? 7 : 4;
  for (let index = 0; index < count; index += 1) {
    const width = w * (.45 + .55 * sample(index, 2));
    const height = Math.min(h * (fog ? .32 : .46), width * .43);
    const range = w + width * 2;
    const x = wrap(sample(index, 5) * range + time * (6 + wind * .3 + 7 * sample(index, 3)), range) - width;
    const y = h * (fog ? .42 + sample(index, 4) * .56 : -.11 + sample(index, 4) * .63);
    ctx.globalAlpha = (fog ? .82 : overcast ? .57 : .41) * (.4 + .6 * sample(index, 6));
    ctx.drawImage(clouds[index % clouds.length], x, y, width, height);
  }
  ctx.globalAlpha = 1;
}

function rainParticles(w, h, intensity, storm) {
  const density = Math.max(25, Math.min(350, Math.round(w * h * (.56 + .64 * intensity) / (storm ? 1370 : 1890))));
  const speedScale = (.79 + .34 * intensity) * (storm ? 1.15 : 1);
  return RAIN_PLANES.map(({ speed, length }, plane) =>
    Array.from({ length: Math.round(density * [.55, .32, .13][plane]) }, (_, index) => ({
      x: sample(index, 5 * plane + 2),
      y: sample(index, 4 * plane + 3),
      speed: speed * speedScale * (.76 + .5 * sample(index, 7)),
      length: length * (.54 + .2 * intensity + .64 * sample(index, 8)),
    })),
  );
}

function paintRain(ctx, w, h, time, planes, wind, storm) {
  const slant = .14 + Math.min(wind, 80) * .005 + (storm ? .08 : 0);
  const padding = Math.max(86, 1.5 * h * slant);
  planes.forEach((drops, index) => {
    const { width, shadow, shine } = RAIN_PLANES[index];
    ctx.lineWidth = width + .55;
    ctx.strokeStyle = shadow;
    ctx.beginPath();
    drops.forEach((drop) => {
      const travel = drop.speed * time;
      const x = wrap(drop.x * (w + padding * 2) + travel * slant, w + padding * 2) - padding;
      const y = wrap(drop.y * (h + 82) + travel, h + 82) - 38;
      ctx.moveTo(x, y);
      ctx.lineTo(x + drop.length * slant, y + drop.length);
    });
    ctx.stroke();
    ctx.lineWidth = width;
    ctx.strokeStyle = shine;
    ctx.stroke();
  });

  for (let index = 0; index < RIPPLE_COUNT; index += 1) {
    const period = .6 + 2 * sample(index, 9);
    const phase = time + sample(index, 10) * period;
    const age = phase % period / .49;
    if (age >= 1) continue;
    const event = index + Math.floor(phase / period) * RIPPLE_COUNT;
    const x = sample(event, 11) * w;
    const y = h * (.7 + .29 * sample(event, 12));
    const radius = 2 + (5 + 6 * sample(event, 13)) * age;
    ctx.strokeStyle = `rgba(216,244,255,${.48 * (1 - age)})`;
    ctx.lineWidth = .85;
    ctx.beginPath();
    ctx.ellipse(x, y, radius, radius * .28, 0, 0, TAU);
    ctx.stroke();
  }
}

function paintLightning(ctx, w, h, time) {
  const phase = time % 18 - 9;
  if (phase < 0 || phase > .52) return;
  const x = w * (.59 + sample(Math.floor(time / 18), 9) * .26);
  const strength = 1 - phase / .52;
  ctx.globalAlpha = strength * .72;
  drawGlow(ctx, x, h * .1, Math.min(w * .35, h * .58), "#cfecff89", "#a0c7ff00");
  ctx.lineWidth = .95;
  ctx.strokeStyle = "#e4f6ffa6";
  ctx.beginPath();
  ctx.moveTo(x, -1);
  ctx.lineTo(x - h * .06, h * .103);
  ctx.lineTo(x - h * .03, h * .092);
  ctx.lineTo(x - h * .1, h * .254);
  ctx.moveTo(x - h * .048, h * .136);
  ctx.lineTo(x - h * .035, h * .179);
  ctx.lineTo(x - h * .069, h * .206);
  ctx.stroke();
  ctx.globalAlpha = 1;
}

function paintWind(ctx, w, h, time, wind) {
  const strength = Math.min(1, wind / 36);
  const laneCount = Math.round(w < 540 ? 5 + 7 * strength : 8 + 14 * strength);
  for (let index = 0; index < laneCount; index += 1) {
    const length = 42 + (.33 + .67 * sample(index, 16)) * Math.min(w * (.19 + .13 * strength), 234);
    const speed = 18 + wind * (1.35 + sample(index, 14));
    const x = wrap(sample(index, 13) * (w + length) + time * speed, w + length) - length;
    const y = h * ((index + .35 + .4 * sample(index, 17)) / laneCount) + (6 + 8 * strength) * Math.sin(time * .85 + index);
    const gust = .68 + .32 * Math.sin(time * .58 + index) ** 2;
    const curl = 5 + strength * (6 + 7 * sample(index, 31));
    const gradient = ctx.createLinearGradient(x, y, x + length, y);
    gradient.addColorStop(0, "#c8ebff00");
    gradient.addColorStop(.4, "#bbf1ff66");
    gradient.addColorStop(.78, "#e5fbffdc");
    gradient.addColorStop(1, "#c8ebff00");
    ctx.strokeStyle = gradient;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.bezierCurveTo(x + length * .44, y + curl * .65, x + length * .76, y - curl * 1.1, x + length, y - curl * .62);
    ctx.globalAlpha = (.14 + .17 * strength) * gust;
    ctx.lineWidth = 3.1 + 3 * strength;
    ctx.stroke();
    ctx.globalAlpha = (.47 + .32 * strength) * gust;
    ctx.lineWidth = 1.05 + .4 * strength;
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
}

function paintSun(ctx, w, h, time, beam) {
  const x = w * .84;
  const y = h * .098;
  const radius = Math.min(w, h) * .081;
  drawGlow(ctx, x, y, radius * 4.7, "#fff2c9aa", "#ffc07700");
  drawGlow(ctx, x, y, radius * 1.35, "#fff7dcba", "#ffe4a000");
  const shimmer = .66 + .34 * Math.sin(time * .34);
  const angle = .84 + .045 * Math.sin(time * .24);
  const distance = Math.hypot(w, h);
  for (let index = 0; index < 7; index += 1) {
    const ray = angle + index * .16;
    const spread = radius * (.38 + .63 * sample(index, 18));
    ctx.save();
    ctx.globalAlpha = shimmer * (.31 + .39 * sample(index, 19));
    ctx.translate(x, y);
    ctx.rotate(ray);
    ctx.drawImage(beam, 0, -spread / 2, distance, spread);
    ctx.restore();
  }
  for (let index = 0; index < 30; index += 1) {
    const x = wrap(sample(index, 20) * w + time * (4 + 6 * sample(index, 21)), w);
    const y = wrap(sample(index, 21) * h - time * (3 + 3 * sample(index, 22)), h);
    const size = .65 + 1.1 * sample(index, 23);
    ctx.globalAlpha = .21 + .36 * Math.pow(Math.sin(index + time * .82), 2);
    ctx.fillStyle = "#fff1bb";
    ctx.beginPath();
    ctx.arc(x, y, size, 0, TAU);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function paintNight(ctx, w, h, time, scene) {
  const dim = scene === "partly" ? .66 : 1;
  for (let index = 0; index < 45; index += 1) {
    const x = w * sample(index, 24);
    const y = h * .74 * sample(index, 25);
    const radius = .52 + .87 * sample(index, 26);
    ctx.globalAlpha = dim * (.23 + .54 * Math.pow(Math.sin(time * .55 + index * .9), 2));
    ctx.fillStyle = "#e6f3ff";
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, TAU);
    ctx.fill();
  }
  const x = w * .85;
  const y = h * .14;
  const radius = Math.min(w, h) * .06;
  ctx.globalAlpha = dim;
  drawGlow(ctx, x, y, radius * 2.8, "#b8d7ff78", "#a4b8ff00");
  ctx.fillStyle = "#dbefff";
  ctx.beginPath();
  ctx.arc(x, y, radius, -.86, .73, true);
  ctx.quadraticCurveTo(x - radius * .3, y + radius * .04, x + Math.cos(-.86) * radius, y + Math.sin(-.86) * radius);
  ctx.fill();
  ctx.globalAlpha = 1;
}

function paintSnow(ctx, w, h, time, wind) {
  for (let index = 0; index < 82; index += 1) {
    const size = .8 + 2.4 * sample(index, 27);
    const x = wrap(sample(index, 28) * w + time * (3 + wind / 2) + 15 * Math.sin(time * .85 + index), w);
    const y = wrap(sample(index, 29) * h + time * (8 + size * 10), h);
    ctx.globalAlpha = .24 + .68 * sample(index, 30);
    ctx.fillStyle = "#e6f8ff";
    ctx.beginPath();
    ctx.arc(x, y, size, 0, TAU);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function paintScene(ctx, width, height, time, { scene, sky, wind, isNight, clouds, rain, beam }) {
  ctx.clearRect(0, 0, width, height);
  if (sky === "clear" || sky === "partly") {
    if (isNight) paintNight(ctx, width, height, time, sky);
    else paintSun(ctx, width, height, time, beam);
  }
  if (clouds.length) paintClouds(ctx, width, height, time, clouds, scene, wind);
  if (wind > 0) paintWind(ctx, width, height, time, wind);
  if (scene === "snow") paintSnow(ctx, width, height, time, wind);
  if (rain.length) paintRain(ctx, width, height, time, rain, wind, scene === "storm");
  if (scene === "storm") paintLightning(ctx, width, height, time);
}

export default function WeatherAtmosphere({ scene = "neutral", sky = scene, wind = 0, isNight = false, intensity = .65 }) {
  const canvasRef = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || scene === "neutral") return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const cloudy = sky !== "clear";
    const wet = scene === "rain" || scene === "storm";
    const color = scene === "storm" ? "125,146,172" : isNight ? "158,184,216" : "234,244,252";
    const clouds = cloudy ? [0, 1, 2].map((shape) => createCloudTexture(shape, color)) : [];
    const beam = !isNight && (sky === "clear" || sky === "partly") ? createSunBeam() : null;
    const preferences = window.matchMedia("(prefers-reduced-motion: reduce)");
    const air = { scene, sky, isNight, wind: Math.max(0, Math.min(Number(wind) || 0, 100)), clouds, rain: [], beam };
    let width = 0;
    let height = 0;
    let time = 0;
    let lastFrame = 0;
    let request = 0;

    function paint(now) {
      request = 0;
      if (document.hidden || !width || !height) return;
      const animated = !preferences.matches;
      if (animated && lastFrame) time += Math.min((now - lastFrame) / 1000, .05);
      lastFrame = animated ? now : 0;
      paintScene(ctx, width, height, time, air);
      if (animated) request = requestAnimationFrame(paint);
    }

    function restart() {
      cancelAnimationFrame(request);
      lastFrame = 0;
      request = document.hidden || !width || !height ? 0 : requestAnimationFrame(paint);
    }

    function resize() {
      const nextWidth = canvas.clientWidth;
      const nextHeight = canvas.clientHeight;
      if (nextWidth === width && nextHeight === height) return;
      width = nextWidth;
      height = nextHeight;
      if (width && height) {
        const dpr = Math.min(window.devicePixelRatio || 1, 1.5, Math.sqrt(1_500_000 / (width * height)));
        canvas.width = Math.max(1, Math.round(width * dpr));
        canvas.height = Math.max(1, Math.round(height * dpr));
        ctx.setTransform(canvas.width / width, 0, 0, canvas.height / height, 0, 0);
        air.rain = wet ? rainParticles(width, height, Math.max(0, Math.min(intensity, 1)), scene === "storm") : [];
      }
      restart();
    }

    const observer = new ResizeObserver(resize);
    observer.observe(canvas);
    document.addEventListener("visibilitychange", restart);
    preferences.addEventListener("change", restart);
    resize();

    return () => {
      observer.disconnect();
      document.removeEventListener("visibilitychange", restart);
      preferences.removeEventListener("change", restart);
      cancelAnimationFrame(request);
      ctx.clearRect(0, 0, width, height);
    };
  }, [scene, sky, wind, isNight, intensity]);

  if (scene === "neutral") return null;
  return (
    <div className="weather-atmosphere" aria-hidden="true">
      <canvas ref={canvasRef} />
    </div>
  );
}
