import * as THREE from "./assets/vendor/three.runtime.min.js";

export function createFinishReveal({ canvas, board }) {
  const renderer = new THREE.WebGLRenderer({
    canvas,
    alpha: true,
    antialias: true,
    powerPreference: "high-performance",
  });
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 30);
  const cardGroup = new THREE.Group();
  const particleGroup = new THREE.Group();
  const textureLoader = new THREE.TextureLoader();
  const pointerTarget = new THREE.Vector2();
  const pointerCurrent = new THREE.Vector2();
  let animationFrame = 0;
  let active = false;
  let startedAt = 0;
  let lastFrameAt = 0;
  let currentTexture = null;
  let burstOpacity = 0;

  renderer.setClearColor(0x000000, 0);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  camera.position.set(0, 0, 5.65);
  camera.lookAt(0, 0, 0);
  scene.add(cardGroup);
  scene.add(particleGroup);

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

  const shadowTexture = makeCanvasTexture(256, 256, (context, width, height) => {
    context.clearRect(0, 0, width, height);
    context.save();
    context.filter = "blur(22px)";
    context.fillStyle = "rgba(5, 28, 26, 0.46)";
    context.beginPath();
    context.roundRect(52, 58, 152, 148, 24);
    context.fill();
    context.restore();
  });

  const glowTexture = makeCanvasTexture(256, 256, (context, width, height) => {
    const glow = context.createRadialGradient(
      width / 2,
      height / 2,
      0,
      width / 2,
      height / 2,
      width / 2,
    );
    glow.addColorStop(0, "rgba(255, 238, 166, 0.9)");
    glow.addColorStop(0.32, "rgba(255, 210, 105, 0.46)");
    glow.addColorStop(0.68, "rgba(233, 106, 67, 0.12)");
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
    glow.addColorStop(0.24, "rgba(255,245,205,0.95)");
    glow.addColorStop(0.56, "rgba(255,214,120,0.42)");
    glow.addColorStop(1, "rgba(255,214,120,0)");
    context.fillStyle = glow;
    context.fillRect(0, 0, width, height);
    context.save();
    context.translate(centerX, centerY);
    context.fillStyle = "#fffdf2";
    context.beginPath();
    for (let pointIndex = 0; pointIndex < 8; pointIndex += 1) {
      const angle = (pointIndex / 8) * Math.PI * 2;
      const radius = pointIndex % 2 === 0 ? 22 : 6;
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

  const sweepTexture = makeCanvasTexture(96, 256, (context, width, height) => {
    const sweep = context.createLinearGradient(0, 0, width, 0);
    sweep.addColorStop(0, "rgba(255,255,255,0)");
    sweep.addColorStop(0.42, "rgba(255,251,224,0.34)");
    sweep.addColorStop(0.5, "rgba(255,255,255,0.95)");
    sweep.addColorStop(0.58, "rgba(255,251,224,0.34)");
    sweep.addColorStop(1, "rgba(255,255,255,0)");
    context.fillStyle = sweep;
    context.fillRect(0, 0, width, height);
  });

  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(3.42, 3.42),
    new THREE.MeshBasicMaterial({
      map: shadowTexture,
      transparent: true,
      opacity: 0.76,
      depthWrite: false,
    }),
  );
  shadow.position.set(0.08, -0.13, -0.38);
  cardGroup.add(shadow);

  const haloMaterial = new THREE.MeshBasicMaterial({
    map: glowTexture,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  });
  const halo = new THREE.Mesh(new THREE.PlaneGeometry(4.35, 4.35), haloMaterial);
  halo.position.z = -0.32;
  cardGroup.add(halo);

  const backing = new THREE.Mesh(
    new THREE.BoxGeometry(2.94, 2.94, 0.06),
    new THREE.MeshBasicMaterial({ color: 0xe8d5b1, toneMapped: false }),
  );
  backing.position.z = -0.12;
  cardGroup.add(backing);

  const artGeometry = new THREE.PlaneGeometry(2.88, 2.88, 36, 36);
  const artMaterial = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    toneMapped: false,
  });
  const artMesh = new THREE.Mesh(artGeometry, artMaterial);
  artMesh.position.z = 0.004;
  cardGroup.add(artMesh);

  const basePositions = Float32Array.from(artGeometry.attributes.position.array);
  const sweepMaterial = new THREE.MeshBasicMaterial({
    map: sweepTexture,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
    side: THREE.DoubleSide,
  });
  const sweep = new THREE.Mesh(new THREE.PlaneGeometry(0.66, 3.16), sweepMaterial);
  sweep.position.z = 0.028;
  sweep.rotation.z = -0.18;
  cardGroup.add(sweep);

  const particleCount = 84;
  const particlePositions = new Float32Array(particleCount * 3);
  const particleColors = new Float32Array(particleCount * 3);
  const particleSeeds = [];
  const palette = [
    new THREE.Color(0xf6cf6a),
    new THREE.Color(0xf18a5e),
    new THREE.Color(0xfff8df),
    new THREE.Color(0x9fc2b3),
    new THREE.Color(0xffdca0),
  ];

  for (let particleIndex = 0; particleIndex < particleCount; particleIndex += 1) {
    const angle = Math.random() * Math.PI * 2;
    const radius = 0.72 + Math.random() * 0.85;
    const startX = Math.cos(angle) * radius;
    const startY = Math.sin(angle) * radius * 0.86 + 0.04;
    const speed = 0.28 + Math.random() * 0.82;
    const color = palette[particleIndex % palette.length];
    particleSeeds.push({
      startX,
      startY,
      startZ: -0.05 + Math.random() * 0.42,
      velocityX: Math.cos(angle) * speed + (Math.random() - 0.5) * 0.32,
      velocityY: Math.sin(angle) * speed + 0.24 + Math.random() * 0.5,
      velocityZ: (Math.random() - 0.5) * 0.44,
      delay: Math.random() * 0.34,
      duration: 1.5 + Math.random() * 1.25,
      spin: Math.random() * Math.PI * 2,
    });
    particleColors[particleIndex * 3] = color.r;
    particleColors[particleIndex * 3 + 1] = color.g;
    particleColors[particleIndex * 3 + 2] = color.b;
    particlePositions[particleIndex * 3 + 1] = 20;
  }

  const particleGeometry = new THREE.BufferGeometry();
  particleGeometry.setAttribute(
    "position",
    new THREE.BufferAttribute(particlePositions, 3),
  );
  particleGeometry.setAttribute(
    "color",
    new THREE.BufferAttribute(particleColors, 3),
  );
  const particleMaterial = new THREE.PointsMaterial({
    size: 0.105,
    map: starTexture,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    vertexColors: true,
    blending: THREE.AdditiveBlending,
    sizeAttenuation: true,
    toneMapped: false,
  });
  const particles = new THREE.Points(particleGeometry, particleMaterial);
  particles.frustumCulled = false;
  particleGroup.add(particles);

  function resizeRenderer() {
    const width = Math.max(1, board.clientWidth);
    const height = Math.max(1, board.clientHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    if (!active) {
      renderPreview();
    }
  }

  function setCardPose(scaleValue, rotationY, rotationX, positionY) {
    cardGroup.scale.setScalar(scaleValue);
    cardGroup.rotation.set(rotationX, rotationY, 0);
    cardGroup.position.set(0, positionY, 0);
  }

  function renderPreview() {
    haloMaterial.opacity = 0;
    particleMaterial.opacity = 0;
    sweepMaterial.opacity = 0;
    setCardPose(0.96, -0.12, 0.03, -0.02);
    renderer.render(scene, camera);
  }

  function updateParticles(elapsedSeconds) {
    const positions = particleGeometry.attributes.position.array;
    for (let particleIndex = 0; particleIndex < particleCount; particleIndex += 1) {
      const seed = particleSeeds[particleIndex];
      const age = elapsedSeconds - seed.delay;
      if (age <= 0 || age >= seed.duration) {
        positions[particleIndex * 3] = 0;
        positions[particleIndex * 3 + 1] = 20;
        positions[particleIndex * 3 + 2] = -5;
        continue;
      }
      const normalizedAge = age / seed.duration;
      const drift = 1 - Math.pow(1 - normalizedAge, 2.6);
      positions[particleIndex * 3] =
        seed.startX + seed.velocityX * seed.duration * drift;
      positions[particleIndex * 3 + 1] =
        seed.startY +
        seed.velocityY * seed.duration * drift -
        normalizedAge * normalizedAge * 0.28;
      positions[particleIndex * 3 + 2] =
        seed.startZ + seed.velocityZ * seed.duration * drift;
    }
    particleGeometry.attributes.position.needsUpdate = true;
  }

  function deformPaper(elapsedSeconds) {
    const positions = artGeometry.attributes.position.array;
    for (let vertexIndex = 0; vertexIndex < positions.length; vertexIndex += 3) {
      const vertexX = basePositions[vertexIndex];
      const vertexY = basePositions[vertexIndex + 1];
      const wave =
        Math.sin(elapsedSeconds * 1.35 + vertexX * 1.55 + vertexY * 0.72) *
          0.012 +
        Math.sin(elapsedSeconds * 0.8 - vertexY * 1.8) * 0.006;
      positions[vertexIndex + 2] = wave;
    }
    artGeometry.attributes.position.needsUpdate = true;
  }

  function renderFrame(now) {
    if (!active) {
      return;
    }
    if (now - lastFrameAt < 15) {
      animationFrame = window.requestAnimationFrame(renderFrame);
      return;
    }
    lastFrameAt = now;
    const elapsedSeconds = (now - startedAt) / 1000;
    const entrance = Math.min(elapsedSeconds / 1.05, 1);
    const easedEntrance = 1 - Math.pow(1 - entrance, 4);
    const settleScale = 0.87 + easedEntrance * 0.13;
    const settleY = -0.16 * (1 - easedEntrance);
    const settleRotationY = -0.48 * (1 - easedEntrance);
    pointerCurrent.lerp(pointerTarget, 0.085);

    haloMaterial.opacity =
      Math.max(0, 0.34 + Math.sin(elapsedSeconds * 1.5) * 0.08) *
      (0.55 + easedEntrance * 0.45);
    halo.scale.setScalar(0.9 + Math.sin(elapsedSeconds * 1.2) * 0.035);
    setCardPose(
      settleScale + Math.sin(elapsedSeconds * 0.7) * 0.003,
      settleRotationY +
        pointerCurrent.x * 0.2 +
        Math.sin(elapsedSeconds * 0.58) * 0.024,
      -pointerCurrent.y * 0.15 + Math.sin(elapsedSeconds * 0.47) * 0.012,
      settleY + Math.sin(elapsedSeconds * 0.8) * 0.018,
    );
    cardGroup.rotation.z = Math.sin(elapsedSeconds * 0.43) * 0.007;

    const sweepPhase = (elapsedSeconds - 0.42) / 1.15;
    if (sweepPhase > 0 && sweepPhase < 1) {
      sweep.position.x = -2.1 + sweepPhase * 4.2;
      sweepMaterial.opacity = Math.sin(sweepPhase * Math.PI) * 0.6;
    } else {
      sweepMaterial.opacity = 0;
    }

    updateParticles(elapsedSeconds);
    burstOpacity = Math.max(0, 1 - Math.max(0, elapsedSeconds - 2.15) / 1.55);
    particleMaterial.opacity = burstOpacity * 0.94;
    deformPaper(elapsedSeconds);
    renderer.render(scene, camera);
    animationFrame = window.requestAnimationFrame(renderFrame);
  }

  function stop() {
    active = false;
    window.cancelAnimationFrame(animationFrame);
    animationFrame = 0;
    renderer.clear();
  }

  function play() {
    stop();
    if (reducedMotion.matches) {
      haloMaterial.opacity = 0.22;
      particleMaterial.opacity = 0;
      sweepMaterial.opacity = 0;
      setCardPose(1, 0, 0, 0);
      renderer.render(scene, camera);
      return;
    }
    active = true;
    startedAt = performance.now();
    lastFrameAt = startedAt - 16;
    pointerTarget.set(0, 0);
    pointerCurrent.set(0, 0);
    haloMaterial.opacity = 0.2;
    particleMaterial.opacity = 0;
    sweepMaterial.opacity = 0;
    animationFrame = window.requestAnimationFrame(renderFrame);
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
    renderPreview();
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

  const resizeObserver = new ResizeObserver(resizeRenderer);
  resizeObserver.observe(board);
  resizeRenderer();

  return {
    prepareTexture,
    play,
    stop,
    setPointer,
    resetPointer,
  };
}
