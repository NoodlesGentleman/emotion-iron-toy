import * as THREE from "./assets/vendor/three.runtime.min.js";

const ART_SIZE = 2.86;
const PAPER_SIZE = 2.98;
const PAPER_DEPTH = 0.11;
const ART_RADIUS = 0.045;
const PAPER_RADIUS = 0.1;
const CAMERA_DISTANCE = 5.65;
const CAMERA_FOV = 32;
const CAMERA_PUSH = 0.18;
const LIFT_PEAK = 0.42;
const REST_LIFT = 0.28;
const LIFT_RATIO = 1.06;
const SHADOW_DEPTH = 0.5;
const SHADOW_FILL = 0.68;
const CONFETTI_COUNT = 112;
const SPARKLE_COUNT = 20;
const AMBIENT_SPARKLE_COUNT = 7;
const CONFETTI_PALETTE = [0xf3c85a, 0xee6f47, 0xfff3d6, 0xa9cbbd, 0xf5b5a7];

function createSeededRandom(seedValue) {
  let currentSeed = seedValue >>> 0;
  return () => {
    currentSeed += 0x6d2b79f5;
    let result = Math.imul(currentSeed ^ (currentSeed >>> 15), 1 | currentSeed);
    result ^= result + Math.imul(result ^ (result >>> 7), 61 | result);
    return ((result ^ (result >>> 14)) >>> 0) / 4294967296;
  };
}

function clamp01(value) {
  return Math.min(1, Math.max(0, value));
}

function lerp(start, end, amount) {
  return start + (end - start) * amount;
}

function segment(time, start, duration) {
  return clamp01((time - start) / duration);
}

function easeOutCubic(value) {
  return 1 - Math.pow(1 - clamp01(value), 3);
}

function easeInOutCubic(value) {
  const amount = clamp01(value);
  return amount < 0.5
    ? 4 * amount * amount * amount
    : 1 - Math.pow(-2 * amount + 2, 3) / 2;
}

function easeOutBack(value) {
  const amount = clamp01(value);
  const overshoot = 1.70158;
  return (
    1 +
    (overshoot + 1) * Math.pow(amount - 1, 3) +
    overshoot * Math.pow(amount - 1, 2)
  );
}

function roundedRectShape(width, height, radius) {
  const shape = new THREE.Shape();
  const left = -width / 2;
  const bottom = -height / 2;
  const right = width / 2;
  const top = height / 2;
  shape.moveTo(left + radius, bottom);
  shape.lineTo(right - radius, bottom);
  shape.quadraticCurveTo(right, bottom, right, bottom + radius);
  shape.lineTo(right, top - radius);
  shape.quadraticCurveTo(right, top, right - radius, top);
  shape.lineTo(left + radius, top);
  shape.quadraticCurveTo(left, top, left, top - radius);
  shape.lineTo(left, bottom + radius);
  shape.quadraticCurveTo(left, bottom, left + radius, bottom);
  return shape;
}

function roundedRectGeometry(width, height, radius) {
  const geometry = new THREE.ShapeGeometry(
    roundedRectShape(width, height, radius),
    10,
  );
  const positions = geometry.attributes.position;
  const uvs = geometry.attributes.uv;
  for (let vertexIndex = 0; vertexIndex < positions.count; vertexIndex += 1) {
    uvs.setXY(
      vertexIndex,
      positions.getX(vertexIndex) / width + 0.5,
      positions.getY(vertexIndex) / height + 0.5,
    );
  }
  uvs.needsUpdate = true;
  return geometry;
}

function traceRoundRect(context, x, y, width, height, radius) {
  const safeRadius = Math.min(radius, width / 2, height / 2);
  context.beginPath();
  context.moveTo(x + safeRadius, y);
  context.lineTo(x + width - safeRadius, y);
  context.quadraticCurveTo(x + width, y, x + width, y + safeRadius);
  context.lineTo(x + width, y + height - safeRadius);
  context.quadraticCurveTo(
    x + width,
    y + height,
    x + width - safeRadius,
    y + height,
  );
  context.lineTo(x + safeRadius, y + height);
  context.quadraticCurveTo(x, y + height, x, y + height - safeRadius);
  context.lineTo(x, y + safeRadius);
  context.quadraticCurveTo(x, y, x + safeRadius, y);
  context.closePath();
}

export function createFinishReveal({ canvas, board, playArea }) {
  const renderer = new THREE.WebGLRenderer({
    canvas,
    alpha: true,
    antialias: true,
    powerPreference: "high-performance",
  });
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(CAMERA_FOV, 1, 0.1, 40);
  const root = new THREE.Group();
  const shadowGroup = new THREE.Group();
  const cardGroup = new THREE.Group();
  const fxGroup = new THREE.Group();
  const textureLoader = new THREE.TextureLoader();
  const pointerTarget = new THREE.Vector2();
  const pointerCurrent = new THREE.Vector2();
  const dummy = new THREE.Object3D();
  const workingColor = new THREE.Color();
  const metrics = {
    worldPerPixel: 1,
    unitScale: 1,
    restRatio: 0.86,
    restScale: 1,
    centerLiftPx: 0,
  };
  let animationFrame = 0;
  let active = false;
  let paused = false;
  let staticMode = false;
  let pausedAt = 0;
  let startedAt = 0;
  let lastFrameAt = 0;
  let currentTexture = null;
  let confettiSeeds = [];
  let sparkleSeeds = [];
  let ambientSeeds = [];

  renderer.setClearColor(0x000000, 0);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  camera.position.set(0, 0, CAMERA_DISTANCE);
  root.add(shadowGroup);
  root.add(cardGroup);
  root.add(fxGroup);
  scene.add(root);

  function makeCanvasTexture(width, height, drawTexture) {
    const textureCanvas = document.createElement("canvas");
    textureCanvas.width = width;
    textureCanvas.height = height;
    const context = textureCanvas.getContext("2d");
    drawTexture(context, width, height);
    const texture = new THREE.CanvasTexture(textureCanvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.needsUpdate = true;
    return texture;
  }

  function drawPaperBase(context, width, height, seedValue) {
    const randomValue = createSeededRandom(seedValue);
    const paperGradient = context.createLinearGradient(0, 0, width, height);
    paperGradient.addColorStop(0, "#f7eed9");
    paperGradient.addColorStop(1, "#ecdcbd");
    context.fillStyle = paperGradient;
    context.fillRect(0, 0, width, height);
    for (let dotIndex = 0; dotIndex < 2600; dotIndex += 1) {
      const dotSize = 1 + randomValue() * 2.2;
      context.fillStyle =
        randomValue() > 0.5
          ? "rgba(120, 90, 50, 0.05)"
          : "rgba(255, 255, 255, 0.1)";
      context.fillRect(
        randomValue() * width,
        randomValue() * height,
        dotSize,
        dotSize,
      );
    }
  }

  const shadowTexture = makeCanvasTexture(256, 256, (context, width, height) => {
    context.clearRect(0, 0, width, height);
    context.save();
    context.filter = "blur(20px)";
    context.fillStyle = "rgba(3, 22, 20, 0.9)";
    const margin = (width * (1 - SHADOW_FILL)) / 2;
    traceRoundRect(
      context,
      margin,
      margin,
      width - margin * 2,
      height - margin * 2,
      22,
    );
    context.fill();
    context.restore();
  });

  const haloTexture = makeCanvasTexture(256, 256, (context, width, height) => {
    const center = width / 2;
    const glow = context.createRadialGradient(
      center,
      center,
      0,
      center,
      center,
      width / 2,
    );
    glow.addColorStop(0, "rgba(255, 240, 178, 0.95)");
    glow.addColorStop(0.36, "rgba(255, 214, 120, 0.52)");
    glow.addColorStop(0.62, "rgba(240, 150, 92, 0.2)");
    glow.addColorStop(0.84, "rgba(233, 106, 67, 0)");
    glow.addColorStop(1, "rgba(233, 106, 67, 0)");
    context.fillStyle = glow;
    context.fillRect(0, 0, width, height);
  });

  const starTexture = makeCanvasTexture(64, 64, (context, width, height) => {
    context.clearRect(0, 0, width, height);
    const centerX = width / 2;
    const centerY = height / 2;
    const glow = context.createRadialGradient(
      centerX,
      centerY,
      0,
      centerX,
      centerY,
      width / 2,
    );
    glow.addColorStop(0, "rgba(255,255,255,1)");
    glow.addColorStop(0.22, "rgba(255,246,208,0.95)");
    glow.addColorStop(0.54, "rgba(255,214,120,0.4)");
    glow.addColorStop(1, "rgba(255,214,120,0)");
    context.fillStyle = glow;
    context.fillRect(0, 0, width, height);
    context.save();
    context.translate(centerX, centerY);
    context.fillStyle = "#fffdf2";
    context.beginPath();
    for (let pointIndex = 0; pointIndex < 8; pointIndex += 1) {
      const angle = (pointIndex / 8) * Math.PI * 2;
      const radius = pointIndex % 2 === 0 ? 23 : 5.5;
      const pointX = Math.cos(angle) * radius;
      const pointY = Math.sin(angle) * radius;
      if (pointIndex === 0) {
        context.moveTo(pointX, pointY);
      } else {
        context.lineTo(pointX, pointY);
      }
    }
    context.closePath();
    context.fill();
    context.restore();
  });

  const sheenTexture = makeCanvasTexture(256, 256, (context, width, height) => {
    context.clearRect(0, 0, width, height);
    const center = width / 2;
    const sheen = context.createRadialGradient(
      center,
      center,
      0,
      center,
      center,
      width * 0.22,
    );
    sheen.addColorStop(0, "rgba(255,255,255,1)");
    sheen.addColorStop(0.45, "rgba(255,250,232,0.4)");
    sheen.addColorStop(1, "rgba(255,250,232,0)");
    context.fillStyle = sheen;
    context.fillRect(0, 0, width, height);
  });

  const paperTexture = makeCanvasTexture(512, 512, (context, width, height) => {
    drawPaperBase(context, width, height, 8123);
  });

  const backTexture = makeCanvasTexture(512, 512, (context, width, height) => {
    drawPaperBase(context, width, height, 4471);
    context.strokeStyle = "rgba(200, 78, 47, 0.6)";
    context.lineWidth = 3;
    traceRoundRect(context, 30, 30, width - 60, height - 60, 26);
    context.stroke();
    context.strokeStyle = "rgba(200, 78, 47, 0.3)";
    context.lineWidth = 1.5;
    traceRoundRect(context, 43, 43, width - 86, height - 86, 18);
    context.stroke();
    context.textAlign = "center";
    context.textBaseline = "middle";
    context.fillStyle = "#193331";
    context.font = '900 60px "STSong", "Songti SC", "SimSun", serif';
    context.fillText("情绪熨斗铺", width / 2, height / 2 - 8);
    context.fillStyle = "#c84e2f";
    context.font = '800 17px "Microsoft YaHei", "PingFang SC", sans-serif';
    context.fillText("E M O T I O N   I R O N", width / 2, height / 2 + 44);
  });

  const stampTexture = makeCanvasTexture(384, 384, (context, width, height) => {
    const center = width / 2;
    context.clearRect(0, 0, width, height);
    context.beginPath();
    context.arc(center, center, 170, 0, Math.PI * 2);
    context.fillStyle = "rgba(255, 250, 240, 0.95)";
    context.fill();
    context.lineWidth = 9;
    context.strokeStyle = "#c84e2f";
    context.stroke();
    context.beginPath();
    context.arc(center, center, 146, 0, Math.PI * 2);
    context.setLineDash([10, 9]);
    context.lineWidth = 3;
    context.strokeStyle = "rgba(200, 78, 47, 0.62)";
    context.stroke();
    context.setLineDash([]);
    context.fillStyle = "#c84e2f";
    context.textAlign = "center";
    context.textBaseline = "middle";
    context.font = '900 72px "STSong", "Songti SC", "SimSun", serif';
    context.fillText("已熨平", center, center - 22);
    context.font = 'italic 800 42px Georgia, "Times New Roman", serif';
    context.fillText("100%", center, center + 60);
  });

  const unitPlane = new THREE.PlaneGeometry(1, 1);

  const contactShadowMaterial = new THREE.MeshBasicMaterial({
    map: shadowTexture,
    transparent: true,
    opacity: 0.5,
    depthWrite: false,
    toneMapped: false,
  });
  const contactShadow = new THREE.Mesh(unitPlane, contactShadowMaterial);
  contactShadow.position.z = -SHADOW_DEPTH;
  shadowGroup.add(contactShadow);

  const ambientShadowMaterial = new THREE.MeshBasicMaterial({
    map: shadowTexture,
    transparent: true,
    opacity: 0.3,
    depthWrite: false,
    toneMapped: false,
  });
  const ambientShadow = new THREE.Mesh(unitPlane, ambientShadowMaterial);
  ambientShadow.position.z = -SHADOW_DEPTH - 0.04;
  shadowGroup.add(ambientShadow);

  const haloMaterial = new THREE.MeshBasicMaterial({
    map: haloTexture,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  });
  const halo = new THREE.Mesh(unitPlane, haloMaterial);
  halo.position.z = -SHADOW_DEPTH + 0.08;
  shadowGroup.add(halo);

  const paperGeometry = new THREE.ExtrudeGeometry(
    roundedRectShape(PAPER_SIZE, PAPER_SIZE, PAPER_RADIUS),
    { depth: PAPER_DEPTH, bevelEnabled: false, curveSegments: 10 },
  );
  paperGeometry.translate(0, 0, -PAPER_DEPTH);
  const paperPositions = paperGeometry.attributes.position;
  const paperUvs = paperGeometry.attributes.uv;
  for (let vertexIndex = 0; vertexIndex < paperPositions.count; vertexIndex += 1) {
    paperUvs.setXY(
      vertexIndex,
      paperPositions.getX(vertexIndex) / PAPER_SIZE + 0.5,
      paperPositions.getY(vertexIndex) / PAPER_SIZE + 0.5,
    );
  }
  paperUvs.needsUpdate = true;
  const paperBody = new THREE.Mesh(paperGeometry, [
    new THREE.MeshBasicMaterial({ map: paperTexture, toneMapped: false }),
    new THREE.MeshBasicMaterial({ color: 0xc7ae84, toneMapped: false }),
  ]);
  cardGroup.add(paperBody);

  const backMesh = new THREE.Mesh(
    roundedRectGeometry(
      PAPER_SIZE - 0.012,
      PAPER_SIZE - 0.012,
      PAPER_RADIUS - 0.006,
    ),
    new THREE.MeshBasicMaterial({ map: backTexture, toneMapped: false }),
  );
  backMesh.position.z = -PAPER_DEPTH - 0.002;
  backMesh.rotation.y = Math.PI;
  cardGroup.add(backMesh);

  const artGeometry = roundedRectGeometry(ART_SIZE, ART_SIZE, ART_RADIUS);
  const artMaterial = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    toneMapped: false,
  });
  const artMesh = new THREE.Mesh(artGeometry, artMaterial);
  artMesh.position.z = 0.003;
  cardGroup.add(artMesh);

  const sheenMaterial = new THREE.MeshBasicMaterial({
    map: sheenTexture,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  });
  const sheen = new THREE.Mesh(artGeometry, sheenMaterial);
  sheen.position.z = 0.006;
  cardGroup.add(sheen);

  const flashMaterial = new THREE.MeshBasicMaterial({
    color: 0xfffaf0,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    toneMapped: false,
  });
  const flash = new THREE.Mesh(artGeometry, flashMaterial);
  flash.position.z = 0.009;
  cardGroup.add(flash);

  const stampMaterial = new THREE.MeshBasicMaterial({
    map: stampTexture,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    toneMapped: false,
  });
  const stamp = new THREE.Mesh(new THREE.PlaneGeometry(0.54, 0.54), stampMaterial);
  stamp.position.set(PAPER_SIZE / 2 - 0.3, PAPER_SIZE / 2 - 0.3, 0.012);
  stamp.rotation.z = -0.19;
  cardGroup.add(stamp);

  const confetti = new THREE.InstancedMesh(
    new THREE.PlaneGeometry(1, 1),
    new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, toneMapped: false }),
    CONFETTI_COUNT,
  );
  confetti.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  confetti.frustumCulled = false;
  fxGroup.add(confetti);

  const sparkleMaterial = new THREE.MeshBasicMaterial({
    map: starTexture,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
    side: THREE.DoubleSide,
  });
  const sparkles = new THREE.InstancedMesh(
    new THREE.PlaneGeometry(1, 1),
    sparkleMaterial,
    SPARKLE_COUNT + AMBIENT_SPARKLE_COUNT,
  );
  sparkles.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  sparkles.frustumCulled = false;
  fxGroup.add(sparkles);

  function buildSeeds() {
    confettiSeeds = [];
    sparkleSeeds = [];
    ambientSeeds = [];
    const edge = (ART_SIZE / 2) * 0.98 * metrics.restScale;

    for (let index = 0; index < CONFETTI_COUNT; index += 1) {
      const angle =
        (index / CONFETTI_COUNT) * Math.PI * 2 + (Math.random() - 0.5) * 0.34;
      const cosine = Math.cos(angle);
      const sine = Math.sin(angle);
      const reach = Math.max(Math.abs(cosine), Math.abs(sine));
      const speed = 1.05 + Math.random() * 1.5;
      confettiSeeds.push({
        startX: (cosine / reach) * edge,
        startY: (sine / reach) * edge,
        startZ: 0.34 + Math.random() * 0.3,
        velocityX: (cosine / reach) * speed + (Math.random() - 0.5) * 0.4,
        velocityY: (sine / reach) * speed + 0.3 + Math.random() * 0.45,
        velocityZ: (Math.random() - 0.5) * 0.5,
        delay: 0.8 + Math.random() * 0.22,
        duration: 1.9 + Math.random() * 1.4,
        width: 0.045 + Math.random() * 0.06,
        aspect: 0.5 + Math.random() * 0.5,
        rotationX: Math.random() * Math.PI,
        rotationY: Math.random() * Math.PI,
        rotationZ: Math.random() * Math.PI,
        spinX: (Math.random() - 0.5) * 9,
        spinY: (Math.random() - 0.5) * 9,
        spinZ: (Math.random() - 0.5) * 6,
        color: new THREE.Color(
          CONFETTI_PALETTE[index % CONFETTI_PALETTE.length],
        ),
      });
      confetti.setColorAt(index, confettiSeeds[index].color);
    }
    confetti.instanceColor.needsUpdate = true;

    for (let index = 0; index < SPARKLE_COUNT; index += 1) {
      const angle =
        (index / SPARKLE_COUNT) * Math.PI * 2 + (Math.random() - 0.5) * 0.5;
      const cosine = Math.cos(angle);
      const sine = Math.sin(angle);
      const reach = Math.max(Math.abs(cosine), Math.abs(sine));
      sparkleSeeds.push({
        startX: (cosine / reach) * edge,
        startY: (sine / reach) * edge,
        startZ: 0.36 + Math.random() * 0.2,
        directionX: cosine / reach,
        directionY: sine / reach,
        travel: 0.42 + Math.random() * 0.62,
        size: 0.1 + Math.random() * 0.12,
        delay: 0.78 + Math.random() * 0.34,
        duration: 1.5 + Math.random() * 1.2,
        twinkle: 5 + Math.random() * 5,
        phase: Math.random() * Math.PI * 2,
        rotation: Math.random() * Math.PI,
      });
    }

    for (let index = 0; index < AMBIENT_SPARKLE_COUNT; index += 1) {
      ambientSeeds.push({
        angle:
          (index / AMBIENT_SPARKLE_COUNT) * Math.PI * 2 + Math.random() * 0.6,
        radius: 1.1 + Math.random() * 0.12,
        size: 0.07 + Math.random() * 0.06,
        twinkle: 1.3 + Math.random() * 1.4,
        phase: Math.random() * Math.PI * 2,
        drift: (Math.random() - 0.5) * 0.05,
        rotation: Math.random() * Math.PI,
      });
    }
  }

  function syncMetrics() {
    const width = Math.max(1, canvas.clientWidth);
    const height = Math.max(1, canvas.clientHeight);
    const canvasRect = canvas.getBoundingClientRect();
    const boardRect = board.getBoundingClientRect();
    const playRect = playArea.getBoundingClientRect();
    const boardCenterX = boardRect.left + boardRect.width / 2;
    const boardCenterY = boardRect.top + boardRect.height / 2;

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();

    const visibleHeight =
      2 * CAMERA_DISTANCE * Math.tan(THREE.MathUtils.degToRad(CAMERA_FOV / 2));
    metrics.worldPerPixel = visibleHeight / height;
    metrics.unitScale = (board.clientWidth * metrics.worldPerPixel) / ART_SIZE;
    metrics.restRatio = canvasRect.width / boardRect.width >= 1.6 ? 0.84 : 0.74;
    metrics.restScale =
      (metrics.restRatio *
        (CAMERA_DISTANCE - CAMERA_PUSH - REST_LIFT) *
        metrics.unitScale) /
      CAMERA_DISTANCE;
    metrics.centerLiftPx = board.clientWidth * 0.03;
    const centerY = boardCenterY - metrics.centerLiftPx;
    root.position.set(
      (boardCenterX - canvasRect.left - canvasRect.width / 2) *
        metrics.worldPerPixel,
      -(centerY - canvasRect.top - canvasRect.height / 2) * metrics.worldPerPixel,
      0,
    );

    playArea.style.setProperty("--board-size", `${board.clientWidth}px`);
    playArea.style.setProperty(
      "--card-center-x",
      `${boardCenterX - playRect.left}px`,
    );
    playArea.style.setProperty(
      "--card-center-y",
      `${centerY - playRect.top}px`,
    );
    playArea.style.setProperty("--card-rest-ratio", String(metrics.restRatio));
  }

  function hideInstances() {
    dummy.position.set(0, 0, -20);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(0, 0, 0);
    dummy.updateMatrix();
    for (let index = 0; index < CONFETTI_COUNT; index += 1) {
      confetti.setMatrixAt(index, dummy.matrix);
    }
    for (
      let index = 0;
      index < SPARKLE_COUNT + AMBIENT_SPARKLE_COUNT;
      index += 1
    ) {
      sparkles.setMatrixAt(index, dummy.matrix);
    }
    confetti.instanceMatrix.needsUpdate = true;
    sparkles.instanceMatrix.needsUpdate = true;
  }

  function updateConfetti(time) {
    const drag = 1.9;
    const gravity = -0.5;
    for (let index = 0; index < CONFETTI_COUNT; index += 1) {
      const seed = confettiSeeds[index];
      const age = time - seed.delay;
      if (age <= 0 || age >= seed.duration) {
        dummy.position.set(0, 0, -20);
        dummy.scale.set(0, 0, 0);
        dummy.updateMatrix();
        confetti.setMatrixAt(index, dummy.matrix);
        continue;
      }
      const travel = (1 - Math.exp(-drag * age)) / drag;
      const fall = (gravity / drag) * (age - travel);
      const rotationX = seed.rotationX + seed.spinX * age;
      const rotationY = seed.rotationY + seed.spinY * age;
      const popIn = easeOutCubic(segment(age, 0, 0.14));
      const fadeOut =
        1 -
        easeInOutCubic(
          segment(age, seed.duration * 0.62, seed.duration * 0.38),
        );
      const width = seed.width * popIn * fadeOut;
      dummy.position.set(
        seed.startX + seed.velocityX * travel,
        seed.startY + seed.velocityY * travel + fall,
        seed.startZ + seed.velocityZ * travel,
      );
      dummy.rotation.set(
        rotationX,
        rotationY,
        seed.rotationZ + seed.spinZ * age,
      );
      dummy.scale.set(width, width * seed.aspect, 1);
      dummy.updateMatrix();
      confetti.setMatrixAt(index, dummy.matrix);
      const facing = Math.abs(Math.cos(rotationX) * Math.cos(rotationY));
      workingColor.copy(seed.color).multiplyScalar(0.6 + 0.4 * facing);
      confetti.setColorAt(index, workingColor);
    }
    confetti.instanceMatrix.needsUpdate = true;
    confetti.instanceColor.needsUpdate = true;
  }

  function updateSparkles(time) {
    for (let index = 0; index < SPARKLE_COUNT; index += 1) {
      const seed = sparkleSeeds[index];
      const age = time - seed.delay;
      if (age <= 0 || age >= seed.duration) {
        dummy.position.set(0, 0, -20);
        dummy.scale.set(0, 0, 0);
        dummy.updateMatrix();
        sparkles.setMatrixAt(index, dummy.matrix);
        continue;
      }
      const drift = easeOutCubic(age / seed.duration) * seed.travel;
      const envelope =
        easeOutCubic(segment(age, 0, 0.2)) *
        (1 -
          easeInOutCubic(
            segment(age, seed.duration * 0.6, seed.duration * 0.4),
          ));
      const twinkle = 0.6 + 0.4 * Math.sin(age * seed.twinkle + seed.phase);
      const size = seed.size * envelope * twinkle;
      dummy.position.set(
        seed.startX + seed.directionX * drift,
        seed.startY + seed.directionY * drift,
        seed.startZ,
      );
      dummy.rotation.set(0, 0, seed.rotation + age * 0.6);
      dummy.scale.set(size, size, 1);
      dummy.updateMatrix();
      sparkles.setMatrixAt(index, dummy.matrix);
    }

    const half = (PAPER_SIZE / 2) * 0.86 * metrics.restScale;
    const ambientFade = easeOutCubic(segment(time, 1.5, 0.9));
    for (let index = 0; index < AMBIENT_SPARKLE_COUNT; index += 1) {
      const seed = ambientSeeds[index];
      const instanceIndex = SPARKLE_COUNT + index;
      if (ambientFade <= 0) {
        dummy.position.set(0, 0, -20);
        dummy.scale.set(0, 0, 0);
        dummy.updateMatrix();
        sparkles.setMatrixAt(instanceIndex, dummy.matrix);
        continue;
      }
      const angle = seed.angle + seed.drift * time;
      const twinkle =
        0.45 + 0.55 * Math.abs(Math.sin(time * seed.twinkle + seed.phase));
      const size = seed.size * ambientFade * twinkle;
      dummy.position.set(
        Math.cos(angle) * half * seed.radius,
        Math.sin(angle) * half * seed.radius,
        0.4,
      );
      dummy.rotation.set(0, 0, seed.rotation + time * 0.25);
      dummy.scale.set(size, size, 1);
      dummy.updateMatrix();
      sparkles.setMatrixAt(instanceIndex, dummy.matrix);
    }
    sparkles.instanceMatrix.needsUpdate = true;
  }

  function applyCardPose(ratio, lift, cameraZ, rotationX, rotationY, rotationZ) {
    const scale =
      (ratio * (cameraZ - lift) * metrics.unitScale) / CAMERA_DISTANCE;
    cardGroup.scale.setScalar(scale);
    cardGroup.position.set(0, 0, lift);
    cardGroup.rotation.set(rotationX, rotationY, rotationZ);
    return scale;
  }

  function applyShadows(scale, lift, liftProgress, rotationY, cameraZ) {
    const cardWorld = PAPER_SIZE * scale;
    const perspective = (cameraZ + SHADOW_DEPTH) / (cameraZ - lift);
    const turn = Math.max(0.1, Math.abs(Math.cos(rotationY)));
    const contactSize =
      (cardWorld * perspective * (1 + 0.02 * liftProgress)) / SHADOW_FILL;
    contactShadow.scale.set(contactSize * turn, contactSize, 1);
    contactShadow.position.set(
      cardWorld * 0.02 * (1 + liftProgress),
      -cardWorld * 0.035 * (1 + liftProgress),
      -SHADOW_DEPTH,
    );
    contactShadowMaterial.opacity = 0.5 - 0.12 * liftProgress;

    const ambientSize =
      (cardWorld * perspective * (1.1 + 0.08 * liftProgress)) / SHADOW_FILL;
    ambientShadow.scale.set(ambientSize * turn, ambientSize, 1);
    ambientShadow.position.set(
      cardWorld * 0.045 * (1 + liftProgress),
      -cardWorld * 0.07 * (1 + liftProgress),
      -SHADOW_DEPTH - 0.04,
    );
    ambientShadowMaterial.opacity = 0.22 + 0.2 * liftProgress;

    const haloSize = cardWorld * perspective * 1.3;
    halo.scale.set(haloSize * turn, haloSize, 1);
    halo.position.set(0, 0, -SHADOW_DEPTH + 0.08);
  }

  function drawStaticFrame() {
    const cameraZ = CAMERA_DISTANCE - CAMERA_PUSH;
    camera.position.z = cameraZ;
    const scale = applyCardPose(metrics.restRatio, REST_LIFT, cameraZ, 0, 0, 0);
    applyShadows(scale, REST_LIFT, 1, 0, cameraZ);
    haloMaterial.opacity = 0.26;
    flashMaterial.opacity = 0;
    flash.visible = false;
    sheenMaterial.opacity = 0.12;
    sheenTexture.offset.set(0.14, -0.14);
    stampMaterial.opacity = 1;
    stamp.scale.setScalar(1);
    stamp.visible = true;
    sparkleMaterial.opacity = 0;
    hideInstances();
    renderer.render(scene, camera);
  }

  function drawFrame(now) {
    const time = Math.max(0, (now - startedAt) / 1000);
    const lift = easeOutCubic(segment(time, 0, 0.55));
    const settle = easeInOutCubic(segment(time, 0.55, 0.65));
    const twirl = easeInOutCubic(segment(time, 0.1, 0.9));
    const cameraPush = easeInOutCubic(segment(time, 0, 1.4));
    const cameraZ = CAMERA_DISTANCE - CAMERA_PUSH * cameraPush;
    camera.position.z = cameraZ;
    pointerCurrent.lerp(pointerTarget, 0.085);

    const swell = 0.016 * Math.sin(Math.PI * segment(time, 1.0, 0.6));
    const ratio =
      1 +
      (LIFT_RATIO - 1) * lift +
      (metrics.restRatio - LIFT_RATIO) * settle +
      swell;
    const liftAmount =
      LIFT_PEAK * lift -
      (LIFT_PEAK - REST_LIFT) * settle +
      0.018 * Math.sin(time * 0.8) * settle;
    const rotationY =
      -Math.PI * 2 * twirl +
      pointerCurrent.x * 0.2 * settle +
      Math.sin(time * 0.58) * 0.022 * settle;
    const rotationX =
      0.16 * Math.sin(Math.PI * twirl) -
      pointerCurrent.y * 0.14 * settle +
      Math.sin(time * 0.47) * 0.012 * settle;
    const rotationZ =
      -0.06 * Math.sin(Math.PI * twirl) + Math.sin(time * 0.43) * 0.006 * settle;

    const scale = applyCardPose(
      ratio,
      liftAmount,
      cameraZ,
      rotationX,
      rotationY,
      rotationZ,
    );
    cardGroup.position.y = 0.014 * Math.sin(time * 0.8) * settle;
    applyShadows(scale, liftAmount, lift, rotationY, cameraZ);

    haloMaterial.opacity =
      0.16 +
      0.2 * easeOutCubic(segment(time, 0.15, 1.1)) +
      0.04 * Math.sin(time * 1.4);

    flashMaterial.opacity = 0.92 * (1 - easeOutCubic(segment(time, 0, 0.34)));
    flash.visible = flashMaterial.opacity > 0.002;

    const stampProgress = segment(time, 1.05, 0.5);
    stampMaterial.opacity = clamp01(stampProgress * 3.2);
    stamp.scale.setScalar(lerp(1.8, 1, easeOutBack(stampProgress)));
    stamp.visible = stampProgress > 0;

    sheenMaterial.opacity = 0.2 * easeOutCubic(segment(time, 0.95, 0.9));
    sheenTexture.offset.set(
      0.14 - pointerCurrent.x * 0.16,
      -0.14 + pointerCurrent.y * 0.16,
    );

    updateConfetti(time);
    updateSparkles(time);
    sparkleMaterial.opacity = 0.95;
    renderer.render(scene, camera);
  }

  function loop(now) {
    animationFrame = 0;
    if (!active || paused) {
      return;
    }
    if (now - lastFrameAt > 140) {
      startedAt += now - lastFrameAt - 16;
    }
    lastFrameAt = now;
    drawFrame(now);
    animationFrame = window.requestAnimationFrame(loop);
  }

  function stop() {
    active = false;
    paused = false;
    staticMode = false;
    window.cancelAnimationFrame(animationFrame);
    animationFrame = 0;
    renderer.clear();
  }

  function play() {
    stop();
    buildSeeds();
    pointerTarget.set(0, 0);
    pointerCurrent.set(0, 0);
    active = true;
    if (reducedMotion.matches) {
      staticMode = true;
      paused = true;
      drawStaticFrame();
      return;
    }
    staticMode = false;
    paused = false;
    startedAt = performance.now();
    lastFrameAt = startedAt;
    drawFrame(startedAt);
    animationFrame = window.requestAnimationFrame(loop);
  }

  function freeze() {
    if (!active || paused) {
      return;
    }
    pausedAt = performance.now();
    paused = true;
    window.cancelAnimationFrame(animationFrame);
    animationFrame = 0;
    drawFrame(pausedAt);
  }

  function resume() {
    if (!active || !paused || staticMode) {
      return;
    }
    paused = false;
    startedAt += performance.now() - pausedAt;
    lastFrameAt = performance.now();
    animationFrame = window.requestAnimationFrame(loop);
  }

  async function prepareTexture(source) {
    const texture = await textureLoader.loadAsync(source);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = renderer.capabilities.getMaxAnisotropy();
    texture.minFilter = THREE.LinearFilter;
    if (currentTexture) {
      currentTexture.dispose();
    }
    currentTexture = texture;
    artMaterial.map = texture;
    artMaterial.needsUpdate = true;
  }

  function setPointer(horizontal, vertical) {
    pointerTarget.set(
      THREE.MathUtils.clamp(horizontal, -1, 1),
      THREE.MathUtils.clamp(vertical, -1, 1),
    );
  }

  function resetPointer() {
    pointerTarget.set(0, 0);
  }

  const resizeObserver = new ResizeObserver(() => {
    syncMetrics();
    if (active && paused) {
      if (staticMode) {
        drawStaticFrame();
      } else {
        drawFrame(pausedAt);
      }
    }
  });
  resizeObserver.observe(canvas.parentElement);
  resizeObserver.observe(board);
  syncMetrics();
  hideInstances();

  return {
    prepareTexture,
    play,
    stop,
    resume,
    freeze,
    setPointer,
    resetPointer,
  };
}
