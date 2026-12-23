(() => {
  "use strict";

  const cards = [
    {
      id: "spoiler",
      tag: "追番破防",
      worry: "昨晚又被剧透了",
      lines: ["今天先不内耗，", "明天再继续追番。"],
      sideNote: "没被剧透的人生不存在，先把耳机戴好。",
      art: "assets/illustrations/spoiler.svg",
      alt: "一只戴着耳机、裹着毯子的橘猫，在星空窗边安心休息。",
    },
    {
      id: "deadline",
      tag: "程序员日常",
      worry: "周五上线前又改需求",
      lines: ["需求可以再改，", "今天的呼吸不改。"],
      sideNote: "这张纸已经平整，剩下的周一再说。",
      art: "assets/illustrations/desk.svg",
      alt: "一只戴眼镜的橘猫坐在电脑前，桌上的线团已经整理成平整的丝带。",
    },
    {
      id: "waiting",
      tag: "追番续命",
      worry: "喜欢的番下周停更",
      lines: ["等待不是空白，", "是新一集正在赶来。"],
      sideNote: "在下一集到来之前，先把今晚过得舒服一点。",
      art: "assets/illustrations/waiting.svg",
      alt: "一只橘猫坐在屋顶看星星，身边放着一封发光的信。",
    },
    {
      id: "monday",
      tag: "日常续航",
      worry: "周一闹钟响了三次",
      lines: ["慢一点没关系，", "今天也会到站。"],
      sideNote: "没赶上第一班闹钟，也仍然赶得上今天。",
      art: "assets/illustrations/morning.svg",
      alt: "晨光中的橘猫伸着懒腰，窗边有吐司和热饮。",
    },
  ];

  const dom = {
    board: document.querySelector("#paperBoard"),
    playArea: document.querySelector("#playArea"),
    canvas: document.querySelector("#wrinkleCanvas"),
    finishCanvas: document.querySelector("#finishCanvas"),
    resultArt: document.querySelector("#resultArt"),
    revealPlaqueText: document.querySelector("#revealPlaqueText"),
    worrySlip: document.querySelector("#worrySlip"),
    worryText: document.querySelector("#worryText"),
    taskTag: document.querySelector("#taskTag"),
    ironCursor: document.querySelector("#ironCursor"),
    progressText: document.querySelector("#progressText"),
    progressBar: document.querySelector("#progressBar"),
    progressFill: document.querySelector("#progressFill"),
    collectButton: document.querySelector("#collectButton"),
    collectButtonText: document.querySelector("#collectButtonText"),
    resetButton: document.querySelector("#resetButton"),
    soundToggle: document.querySelector("#soundToggle"),
    soundState: document.querySelector("#soundState"),
    howButton: document.querySelector("#howButton"),
    howDialog: document.querySelector("#howDialog"),
    resultDialog: document.querySelector("#resultDialog"),
    resultSheet: document.querySelector(".result-sheet"),
    shareArtFrame: document.querySelector(".share-art-frame"),
    shareArt: document.querySelector("#shareArt"),
    shareTag: document.querySelector("#shareTag"),
    shareWorry: document.querySelector("#shareWorry"),
    resultTitle: document.querySelector("#resultTitle"),
    shareSideNote: document.querySelector("#shareSideNote"),
    nextButton: document.querySelector("#nextButton"),
    saveButton: document.querySelector("#saveButton"),
    saveButtonText: document.querySelector("#saveButtonText"),
    closeDialogButtons: document.querySelectorAll("[data-close-dialog]"),
    dateLabel: document.querySelector("#dateLabel"),
    todayCount: document.querySelector("#todayCount"),
    todayCountLabel: document.querySelector("#todayCountLabel"),
    liveRegion: document.querySelector("#liveRegion"),
  };

  const TEXTURE_SIZE = 840;
  const MASK_SIZE = 64;
  const FINISH_THRESHOLD = 0.82;
  const ERASER_RADIUS = 0.12;
  const AUTO_ROWS = 7;
  const AUTO_SPEED = 0.95;

  const textureCanvas = document.createElement("canvas");
  const maskCanvas = document.createElement("canvas");
  textureCanvas.width = TEXTURE_SIZE;
  textureCanvas.height = TEXTURE_SIZE;
  maskCanvas.width = MASK_SIZE;
  maskCanvas.height = MASK_SIZE;

  const workContext = dom.canvas.getContext("2d");
  const textureContext = textureCanvas.getContext("2d");
  const maskContext = maskCanvas.getContext("2d", { willReadFrequently: true });

  const state = {
    cardIndex: 0,
    currentCard: cards[0],
    completed: false,
    started: false,
    dragging: false,
    activePointerId: null,
    lastPoint: null,
    lastPointerTime: 0,
    progress: 0,
    progressFrame: 0,
    soundOn: readSoundPreference(),
    todayCount: readDailyCount(),
    autoIroning: false,
    autoFrame: 0,
    autoStartedAt: 0,
    autoLastPoint: null,
    autoLastCycle: 0,
    toastTimer: 0,
    saveTimer: 0,
    revealRequest: 0,
    resultRevealTimer: 0,
  };

  const autoPath = buildAutoPath();
  const autoSegments = buildPathSegments(autoPath);
  let revealRuntimePromise = null;
  let revealRuntime = null;

  const audio = {
    context: null,
    noiseBuffer: null,
    source: null,
    gain: null,
    filter: null,
  };

  function loadRevealRuntime() {
    if (!revealRuntimePromise) {
      revealRuntimePromise = import("./reveal-three.js?v=20261223-5")
        .then(({ createFinishReveal }) => {
          revealRuntime = createFinishReveal({
            canvas: dom.finishCanvas,
            board: dom.board,
            playArea: dom.playArea,
          });
          return revealRuntime;
        })
        .catch(() => null);
    }
    return revealRuntimePromise;
  }

  function preloadRevealRuntime() {
    const startPreload = () => {
      loadRevealRuntime();
    };
    if ("requestIdleCallback" in window) {
      window.requestIdleCallback(startPreload, { timeout: 1200 });
    } else {
      window.setTimeout(startPreload, 350);
    }
  }

  function stopFinishReveal() {
    if (revealRuntime) {
      revealRuntime.stop();
      revealRuntime.resetPointer();
    }
    dom.playArea.classList.remove("has-reveal");
  }

  function setRevealPaused(shouldPause) {
    if (!revealRuntime || !state.completed) {
      return;
    }
    if (shouldPause) {
      revealRuntime.freeze();
    } else {
      revealRuntime.resume();
    }
  }

  async function startFinishReveal(card, requestId) {
    const runtime = await loadRevealRuntime();
    if (
      !runtime ||
      requestId !== state.revealRequest ||
      !state.completed ||
      state.currentCard.id !== card.id
    ) {
      if (requestId === state.revealRequest && state.completed) {
        spawnPaperBits();
      }
      return;
    }
    try {
      await runtime.prepareTexture(card.art);
      if (
        requestId !== state.revealRequest ||
        !state.completed ||
        state.currentCard.id !== card.id
      ) {
        return;
      }
      dom.playArea.classList.add("has-reveal");
      runtime.play();
    } catch {
      if (requestId === state.revealRequest && state.completed) {
        dom.playArea.classList.remove("has-reveal");
        spawnPaperBits();
      }
    }
  }

  function readSoundPreference() {
    try {
      return window.localStorage.getItem("emotion-iron-sound") !== "off";
    } catch {
      return true;
    }
  }

  function readDailyCount() {
    try {
      const storedValue = JSON.parse(
        window.localStorage.getItem("emotion-iron-daily-count") || "null",
      );
      if (storedValue && storedValue.date === getDateKey()) {
        return Number(storedValue.count) || 0;
      }
    } catch {
      return 0;
    }
    return 0;
  }

  function saveDailyCount() {
    try {
      window.localStorage.setItem(
        "emotion-iron-daily-count",
        JSON.stringify({ date: getDateKey(), count: state.todayCount }),
      );
    } catch {
      return;
    }
  }

  function getDateKey() {
    const now = new Date();
    const month = String(now.getMonth() + 1).padStart(2, "0");
    const day = String(now.getDate()).padStart(2, "0");
    return `${now.getFullYear()}-${month}-${day}`;
  }

  function updateDateCopy() {
    const now = new Date();
    const hour = now.getHours();
    const session =
      hour < 6 ? "深夜营业中" : hour < 12 ? "上午营业中" : hour < 18 ? "下午营业中" : "晚间营业中";
    dom.dateLabel.textContent = `${now.getMonth() + 1}月${now.getDate()}日 · ${session}`;
  }

  function updateDailyCountCopy() {
    dom.todayCount.textContent = String(state.todayCount);
    if (state.todayCount === 0) {
      dom.todayCountLabel.textContent = "第一张，等你来";
    } else if (state.todayCount < 5) {
      dom.todayCountLabel.textContent = "皱巴巴正在退散";
    } else {
      dom.todayCountLabel.textContent = "今天的你，很平整";
    }
  }

  function createSeededRandom(seedValue) {
    let currentSeed = seedValue >>> 0;
    return () => {
      currentSeed += 0x6d2b79f5;
      let result = Math.imul(currentSeed ^ (currentSeed >>> 15), 1 | currentSeed);
      result ^= result + Math.imul(result ^ (result >>> 7), 61 | result);
      return ((result ^ (result >>> 14)) >>> 0) / 4294967296;
    };
  }

  function clamp(value, minimum, maximum) {
    return Math.min(maximum, Math.max(minimum, value));
  }

  function drawCurvedCrease(context, start, end, control, options) {
    context.save();
    context.lineCap = "round";
    context.lineJoin = "round";
    context.beginPath();
    context.moveTo(start.x, start.y);
    context.quadraticCurveTo(control.x, control.y, end.x, end.y);
    context.strokeStyle = options.shadow;
    context.lineWidth = options.shadowWidth;
    context.stroke();
    context.beginPath();
    context.moveTo(start.x, start.y);
    context.quadraticCurveTo(control.x, control.y, end.x, end.y);
    context.strokeStyle = options.line;
    context.lineWidth = options.lineWidth;
    context.stroke();
    if (options.highlight) {
      context.beginPath();
      context.moveTo(start.x + 3, start.y + 2);
      context.quadraticCurveTo(control.x + 4, control.y + 3, end.x + 3, end.y + 2);
      context.strokeStyle = options.highlight;
      context.lineWidth = options.highlightWidth;
      context.stroke();
    }
    context.restore();
  }

  function buildPaperTexture() {
    const context = textureContext;
    const width = TEXTURE_SIZE;
    const height = TEXTURE_SIZE;
    const randomValue = createSeededRandom(47291);

    context.clearRect(0, 0, width, height);
    const paperGradient = context.createLinearGradient(0, 0, width, height);
    paperGradient.addColorStop(0, "#fffaf0");
    paperGradient.addColorStop(0.46, "#f8f0e1");
    paperGradient.addColorStop(1, "#efe3ce");
    context.fillStyle = paperGradient;
    context.fillRect(0, 0, width, height);

    for (let dotIndex = 0; dotIndex < 11000; dotIndex += 1) {
      const dotX = randomValue() * width;
      const dotY = randomValue() * height;
      const dotSize = 0.4 + randomValue() * 2.2;
      const darkTone = randomValue() > 0.48;
      const dotAlpha = 0.025 + randomValue() * 0.075;
      context.fillStyle = darkTone
        ? `rgba(97, 74, 47, ${dotAlpha})`
        : `rgba(255, 255, 255, ${dotAlpha + 0.08})`;
      context.fillRect(dotX, dotY, dotSize, dotSize);
    }

    context.save();
    context.lineCap = "round";
    for (let fiberIndex = 0; fiberIndex < 95; fiberIndex += 1) {
      const fiberX = randomValue() * width;
      const fiberY = randomValue() * height;
      const fiberLength = 10 + randomValue() * 42;
      const fiberAngle = randomValue() * Math.PI * 2;
      context.beginPath();
      context.moveTo(fiberX, fiberY);
      context.lineTo(
        fiberX + Math.cos(fiberAngle) * fiberLength,
        fiberY + Math.sin(fiberAngle) * fiberLength,
      );
      context.strokeStyle =
        randomValue() > 0.5 ? "rgba(111, 83, 52, 0.055)" : "rgba(255, 255, 255, 0.2)";
      context.lineWidth = 0.7 + randomValue() * 0.8;
      context.stroke();
    }
    context.restore();

    for (let foldIndex = 0; foldIndex < 24; foldIndex += 1) {
      const centerX = width * (0.12 + randomValue() * 0.76);
      const centerY = height * (0.12 + randomValue() * 0.76);
      const angle = randomValue() * Math.PI;
      const radius = width * (0.18 + randomValue() * 0.55);
      const normalX = -Math.sin(angle);
      const normalY = Math.cos(angle);
      const start = {
        x: centerX - Math.cos(angle) * radius,
        y: centerY - Math.sin(angle) * radius,
      };
      const end = {
        x: centerX + Math.cos(angle) * radius,
        y: centerY + Math.sin(angle) * radius,
      };
      const bend = (randomValue() - 0.5) * 150;
      const control = {
        x: centerX + normalX * bend,
        y: centerY + normalY * bend,
      };
      drawCurvedCrease(context, start, end, control, {
        shadow: `rgba(88, 67, 43, ${0.04 + randomValue() * 0.05})`,
        shadowWidth: 16 + randomValue() * 25,
        line: `rgba(88, 67, 43, ${0.06 + randomValue() * 0.08})`,
        lineWidth: 1.2 + randomValue() * 1.7,
        highlight: "rgba(255, 255, 255, 0.28)",
        highlightWidth: 3 + randomValue() * 5,
      });
    }

    for (let wrinkleIndex = 0; wrinkleIndex < 48; wrinkleIndex += 1) {
      const wrinkleX = randomValue() * width;
      const wrinkleY = randomValue() * height;
      const wrinkleAngle = randomValue() * Math.PI * 2;
      const wrinkleLength = 24 + randomValue() * 94;
      const wrinkleEnd = {
        x: wrinkleX + Math.cos(wrinkleAngle) * wrinkleLength,
        y: wrinkleY + Math.sin(wrinkleAngle) * wrinkleLength,
      };
      const wrinkleControl = {
        x: (wrinkleX + wrinkleEnd.x) / 2 + (randomValue() - 0.5) * 28,
        y: (wrinkleY + wrinkleEnd.y) / 2 + (randomValue() - 0.5) * 28,
      };
      drawCurvedCrease(
        context,
        { x: wrinkleX, y: wrinkleY },
        wrinkleEnd,
        wrinkleControl,
        {
          shadow: "rgba(80, 61, 39, 0.055)",
          shadowWidth: 4 + randomValue() * 6,
          line: "rgba(80, 61, 39, 0.085)",
          lineWidth: 0.8 + randomValue(),
          highlight: "rgba(255, 255, 255, 0.22)",
          highlightWidth: 1.4 + randomValue() * 2,
        },
      );
    }

    const edgeShade = context.createLinearGradient(0, 0, width, height);
    edgeShade.addColorStop(0, "rgba(75, 55, 33, 0.1)");
    edgeShade.addColorStop(0.08, "rgba(75, 55, 33, 0)");
    edgeShade.addColorStop(0.9, "rgba(75, 55, 33, 0)");
    edgeShade.addColorStop(1, "rgba(75, 55, 33, 0.1)");
    context.fillStyle = edgeShade;
    context.fillRect(0, 0, width, height);

    const cornerShade = context.createRadialGradient(
      width / 2,
      height / 2,
      width * 0.24,
      width / 2,
      height / 2,
      width * 0.72,
    );
    cornerShade.addColorStop(0, "rgba(80, 58, 34, 0)");
    cornerShade.addColorStop(1, "rgba(80, 58, 34, 0.08)");
    context.fillStyle = cornerShade;
    context.fillRect(0, 0, width, height);
  }

  function drawEraser(context, size, point) {
    const centerX = point.x * size;
    const centerY = point.y * size;
    const radius = size * ERASER_RADIUS;
    const gradient = context.createRadialGradient(
      centerX,
      centerY,
      radius * 0.08,
      centerX,
      centerY,
      radius,
    );
    gradient.addColorStop(0, "rgba(0, 0, 0, 0.94)");
    gradient.addColorStop(0.48, "rgba(0, 0, 0, 0.74)");
    gradient.addColorStop(0.82, "rgba(0, 0, 0, 0.22)");
    gradient.addColorStop(1, "rgba(0, 0, 0, 0)");
    context.save();
    context.globalCompositeOperation = "destination-out";
    context.fillStyle = gradient;
    context.beginPath();
    context.arc(centerX, centerY, radius, 0, Math.PI * 2);
    context.fill();
    context.restore();
  }

  function eraseAt(point) {
    drawEraser(workContext, TEXTURE_SIZE, point);
    drawEraser(maskContext, MASK_SIZE, point);
  }

  function strokeBetween(startPoint, endPoint) {
    const distance = Math.hypot(endPoint.x - startPoint.x, endPoint.y - startPoint.y);
    const stepCount = Math.max(1, Math.ceil(distance / 0.016));
    for (let stepIndex = 1; stepIndex <= stepCount; stepIndex += 1) {
      const amount = stepIndex / stepCount;
      eraseAt({
        x: startPoint.x + (endPoint.x - startPoint.x) * amount,
        y: startPoint.y + (endPoint.y - startPoint.y) * amount,
      });
    }
  }

  function resetPaperSurface() {
    workContext.save();
    workContext.globalCompositeOperation = "source-over";
    workContext.globalAlpha = 1;
    workContext.clearRect(0, 0, TEXTURE_SIZE, TEXTURE_SIZE);
    workContext.drawImage(textureCanvas, 0, 0);
    workContext.restore();

    maskContext.save();
    maskContext.globalCompositeOperation = "source-over";
    maskContext.globalAlpha = 1;
    maskContext.clearRect(0, 0, MASK_SIZE, MASK_SIZE);
    maskContext.fillStyle = "#ffffff";
    maskContext.fillRect(0, 0, MASK_SIZE, MASK_SIZE);
    maskContext.restore();

    dom.canvas.style.removeProperty("opacity");
    state.progress = 0;
    updateProgressUi(0);
  }

  function readSurfaceProgress() {
    const pixelData = maskContext.getImageData(0, 0, MASK_SIZE, MASK_SIZE).data;
    let remainingAlpha = 0;
    for (let pixelIndex = 3; pixelIndex < pixelData.length; pixelIndex += 4) {
      remainingAlpha += pixelData[pixelIndex];
    }
    const totalAlpha = MASK_SIZE * MASK_SIZE * 255;
    return clamp(1 - remainingAlpha / totalAlpha, 0, 1);
  }

  function updateProgressUi(progress) {
    const percent = state.completed ? 100 : Math.min(99, Math.round(progress * 100));
    const filledProgress = state.completed ? 1 : clamp(progress, 0, 1);
    dom.progressText.textContent = `${percent}%`;
    dom.progressBar.setAttribute("aria-valuenow", String(percent));
    dom.progressFill.style.width = `${filledProgress * 100}%`;
    dom.progressFill.classList.toggle("is-complete", state.completed);
  }

  function refreshProgress() {
    state.progress = readSurfaceProgress();
    updateProgressUi(state.progress);
    if (state.progress >= FINISH_THRESHOLD && !state.completed) {
      finishCurrentCard();
    }
  }

  function scheduleProgressUpdate() {
    if (state.progressFrame) {
      return;
    }
    state.progressFrame = window.requestAnimationFrame(() => {
      state.progressFrame = 0;
      refreshProgress();
    });
  }

  function eventToNormalizedPoint(event) {
    const boardBounds = dom.board.getBoundingClientRect();
    return {
      x: clamp((event.clientX - boardBounds.left) / boardBounds.width, 0.004, 0.996),
      y: clamp((event.clientY - boardBounds.top) / boardBounds.height, 0.004, 0.996),
    };
  }

  function positionIronAtNormalized(point) {
    const stageBounds = dom.playArea.getBoundingClientRect();
    const boardBounds = dom.board.getBoundingClientRect();
    dom.ironCursor.style.left = `${boardBounds.left - stageBounds.left + point.x * boardBounds.width}px`;
    dom.ironCursor.style.top = `${boardBounds.top - stageBounds.top + point.y * boardBounds.height}px`;
  }

  function positionIronAtIdle() {
    dom.ironCursor.classList.remove("is-tracking", "is-ironing", "is-put-away");
    positionIronAtNormalized({ x: 0.67, y: 0.23 });
  }

  function markInteractionStarted() {
    if (state.started) {
      return;
    }
    state.started = true;
    dom.board.classList.add("has-started");
  }

  function handlePointerDown(event) {
    if (state.completed || (event.pointerType === "mouse" && event.button !== 0)) {
      return;
    }
    event.preventDefault();
    stopAutoIroning();
    dom.board.focus({ preventScroll: true });
    state.dragging = true;
    state.activePointerId = event.pointerId;
    state.lastPointerTime = performance.now();
    dom.ironCursor.classList.add("is-tracking", "is-ironing");
    dom.ironCursor.classList.remove("is-put-away");
    dom.board.classList.add("is-ironing");
    try {
      dom.board.setPointerCapture(event.pointerId);
    } catch {
      state.activePointerId = event.pointerId;
    }
    const point = eventToNormalizedPoint(event);
    state.lastPoint = point;
    markInteractionStarted();
    positionIronAtNormalized(point);
    eraseAt(point);
    startIronSound();
    scheduleProgressUpdate();
  }

  function handlePointerMove(event) {
    if (state.completed) {
      if (event.pointerType === "mouse" && revealRuntime) {
        const point = eventToNormalizedPoint(event);
        revealRuntime.setPointer((point.x - 0.5) * 2, (point.y - 0.5) * 2);
      }
      return;
    }

    if (!state.completed && state.dragging && event.pointerId === state.activePointerId) {
      event.preventDefault();
      const nextPoint = eventToNormalizedPoint(event);
      const now = performance.now();
      const elapsedSeconds = Math.max(0.012, (now - state.lastPointerTime) / 1000);
      const moveDistance = Math.hypot(
        nextPoint.x - state.lastPoint.x,
        nextPoint.y - state.lastPoint.y,
      );
      const speedStrength = clamp(moveDistance / elapsedSeconds / 1.7, 0, 1);
      strokeBetween(state.lastPoint, nextPoint);
      state.lastPoint = nextPoint;
      state.lastPointerTime = now;
      positionIronAtNormalized(nextPoint);
      updateIronSound(speedStrength);
      scheduleProgressUpdate();
      return;
    }

    if (!state.completed && event.pointerType === "mouse") {
      const point = eventToNormalizedPoint(event);
      dom.ironCursor.classList.add("is-tracking");
      positionIronAtNormalized(point);
    }
  }

  function finishPointerInteraction(event) {
    if (!state.dragging || event.pointerId !== state.activePointerId) {
      return;
    }
    state.dragging = false;
    state.activePointerId = null;
    state.lastPoint = null;
    dom.board.classList.remove("is-ironing");
    dom.ironCursor.classList.remove("is-ironing");
    stopIronSound();
    try {
      if (dom.board.hasPointerCapture(event.pointerId)) {
        dom.board.releasePointerCapture(event.pointerId);
      }
    } catch {
      state.lastPoint = null;
    }
    scheduleProgressUpdate();
  }

  function handlePointerLeave(event) {
    if (state.completed) {
      if (revealRuntime) {
        revealRuntime.resetPointer();
      }
      return;
    }
    if (!state.dragging && event.pointerType === "mouse" && !state.autoIroning) {
      positionIronAtIdle();
    }
  }

  function buildAutoPath() {
    const path = [];
    for (let rowIndex = 0; rowIndex <= AUTO_ROWS - 1; rowIndex += 1) {
      const y = 0.08 + (rowIndex / (AUTO_ROWS - 1)) * 0.84;
      const fromLeft = rowIndex % 2 === 0;
      path.push({ x: fromLeft ? 0.08 : 0.92, y });
      path.push({ x: fromLeft ? 0.92 : 0.08, y });
    }
    return path;
  }

  function buildPathSegments(path) {
    const segments = [];
    let totalLength = 0;
    for (let pointIndex = 1; pointIndex < path.length; pointIndex += 1) {
      const startPoint = path[pointIndex - 1];
      const endPoint = path[pointIndex];
      const length = Math.hypot(
        endPoint.x - startPoint.x,
        endPoint.y - startPoint.y,
      );
      segments.push({ startPoint, endPoint, length, startLength: totalLength });
      totalLength += length;
    }
    return { segments, totalLength };
  }

  function sampleAutoPath(distance) {
    const clampedDistance = clamp(distance, 0, autoSegments.totalLength);
    for (const segment of autoSegments.segments) {
      if (clampedDistance <= segment.startLength + segment.length) {
        const localDistance = clampedDistance - segment.startLength;
        const amount = segment.length === 0 ? 0 : localDistance / segment.length;
        return {
          x: segment.startPoint.x + (segment.endPoint.x - segment.startPoint.x) * amount,
          y: segment.startPoint.y + (segment.endPoint.y - segment.startPoint.y) * amount,
        };
      }
    }
    return autoPath[autoPath.length - 1];
  }

  function startAutoIroning() {
    if (state.completed || state.dragging || state.autoIroning) {
      return;
    }
    markInteractionStarted();
    state.autoIroning = true;
    state.autoStartedAt = performance.now();
    state.autoLastPoint = autoPath[0];
    state.autoLastCycle = 0;
    dom.board.classList.add("is-ironing");
    dom.ironCursor.classList.add("is-tracking", "is-ironing");
    dom.ironCursor.classList.remove("is-put-away");
    positionIronAtNormalized(autoPath[0]);
    startIronSound();
    state.autoFrame = window.requestAnimationFrame(autoIronStep);
  }

  function autoIronStep(now) {
    if (!state.autoIroning || state.completed) {
      return;
    }
    const elapsedSeconds = (now - state.autoStartedAt) / 1000;
    const traveledDistance = elapsedSeconds * AUTO_SPEED;
    const cycle = Math.floor(traveledDistance / autoSegments.totalLength);
    const cycleDistance = traveledDistance % autoSegments.totalLength;
    const point = sampleAutoPath(cycleDistance);
    if (cycle !== state.autoLastCycle) {
      state.autoLastPoint = autoPath[0];
      state.autoLastCycle = cycle;
    }
    strokeBetween(state.autoLastPoint, point);
    state.autoLastPoint = point;
    positionIronAtNormalized(point);
    updateIronSound(0.58);
    scheduleProgressUpdate();
    if (!state.completed) {
      state.autoFrame = window.requestAnimationFrame(autoIronStep);
    }
  }

  function stopAutoIroning() {
    if (!state.autoIroning) {
      return;
    }
    state.autoIroning = false;
    window.cancelAnimationFrame(state.autoFrame);
    state.autoFrame = 0;
    state.autoLastPoint = null;
    dom.board.classList.remove("is-ironing");
    dom.ironCursor.classList.remove("is-ironing", "is-tracking");
    stopIronSound();
    scheduleProgressUpdate();
  }

  function handleBoardKeyDown(event) {
    if ((event.code === "Space" || event.key === " ") && !event.repeat) {
      event.preventDefault();
      startAutoIroning();
    }
  }

  function handleBoardKeyUp(event) {
    if (event.code === "Space" || event.key === " ") {
      event.preventDefault();
      stopAutoIroning();
    }
  }

  function applyCard(card) {
    stopAutoIroning();
    stopIronSound();
    state.revealRequest += 1;
    stopFinishReveal();
    state.currentCard = card;
    state.completed = false;
    state.started = false;
    state.dragging = false;
    state.activePointerId = null;
    state.lastPoint = null;

    dom.worryText.textContent = card.worry;
    dom.taskTag.textContent = card.tag;
    dom.resultArt.src = card.art;
    dom.resultArt.alt = "";
    dom.revealPlaqueText.textContent = "";
    dom.board.classList.remove("is-finished", "has-started", "is-ironing");
    dom.board.setAttribute(
      "aria-label",
      `熨烫烦恼纸：${card.worry}。按住鼠标或手指来回拖动，也可以按住空格键自动熨平。`,
    );
    dom.collectButton.disabled = true;
    dom.collectButtonText.textContent = "再熨一会儿";
    dom.ironCursor.classList.remove("is-tracking", "is-ironing", "is-put-away");
    resetPaperSurface();

    dom.worrySlip.classList.remove("is-changing");
    void dom.worrySlip.offsetWidth;
    dom.worrySlip.classList.add("is-changing");

    window.requestAnimationFrame(positionIronAtIdle);
    dom.liveRegion.textContent = `新烦恼：${card.worry}。按住熨斗来回拖动即可熨平。`;
  }

  function selectNextCard() {
    state.cardIndex = (state.cardIndex + 1) % cards.length;
    applyCard(cards[state.cardIndex]);
    dom.board.focus({ preventScroll: true });
  }

  function populateResult(card) {
    dom.shareArt.src = card.art;
    dom.shareArt.alt = card.alt;
    dom.shareTag.textContent = card.tag;
    dom.shareWorry.textContent = card.worry;
    dom.shareSideNote.textContent = card.sideNote;
    dom.resultTitle.replaceChildren(
      document.createTextNode(card.lines[0]),
      document.createElement("br"),
      document.createTextNode(card.lines[1]),
    );
    dom.resultDialog.dataset.cardId = card.id;
  }

  function finishCurrentCard() {
    if (state.completed) {
      return;
    }
    state.completed = true;
    state.progress = 1;
    state.autoIroning = false;
    window.cancelAnimationFrame(state.autoFrame);
    state.autoFrame = 0;
    state.autoLastPoint = null;
    stopIronSound();
    dom.board.classList.remove("is-ironing");
    dom.board.classList.add("is-finished");
    dom.revealPlaqueText.textContent = state.currentCard.lines[0].replace(
      /[，。]/g,
      "",
    );
    dom.ironCursor.classList.remove("is-tracking", "is-ironing");
    dom.ironCursor.classList.add("is-put-away");
    dom.resultArt.alt = state.currentCard.alt;
    dom.collectButton.disabled = false;
    dom.collectButtonText.textContent = "收下这张";
    updateProgressUi(1);
    populateResult(state.currentCard);
    state.todayCount += 1;
    saveDailyCount();
    updateDailyCountCopy();
    const requestId = state.revealRequest + 1;
    state.revealRequest = requestId;
    void startFinishReveal(state.currentCard, requestId);
    playCompletionChime();
    dom.liveRegion.textContent = `已经熨平：${state.currentCard.worry}。点击“收下这张”查看并保存结果。`;
  }

  function spawnPaperBits() {
    const colors = ["#f3c85a", "#e96a43", "#fffaf0", "#8eb1a1"];
    const randomValue = createSeededRandom(Date.now() % 100000);
    for (let bitIndex = 0; bitIndex < 12; bitIndex += 1) {
      const bit = document.createElement("span");
      const fromLeft = bitIndex % 2 === 0;
      bit.className = "paper-bit";
      bit.style.setProperty("--bit-x", `${fromLeft ? 12 + randomValue() * 24 : 64 + randomValue() * 24}%`);
      bit.style.setProperty("--bit-y", `${24 + randomValue() * 30}%`);
      bit.style.setProperty("--bit-size", `${7 + randomValue() * 8}px`);
      bit.style.setProperty("--bit-color", colors[bitIndex % colors.length]);
      bit.style.setProperty("--bit-delay", `${randomValue() * 120}ms`);
      bit.style.setProperty("--bit-drift", `${(randomValue() - 0.5) * 180}px`);
      bit.style.setProperty("--bit-spin", `${(randomValue() - 0.5) * 540}deg`);
      dom.board.append(bit);
      window.setTimeout(() => bit.remove(), 1000);
    }
  }

  function ensureAudioContext() {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) {
      return null;
    }
    if (!audio.context) {
      audio.context = new AudioContextClass();
    }
    if (audio.context.state === "suspended") {
      audio.context.resume();
    }
    return audio.context;
  }

  function ensureNoiseBuffer(context) {
    if (audio.noiseBuffer) {
      return audio.noiseBuffer;
    }
    const bufferLength = context.sampleRate * 2;
    const buffer = context.createBuffer(1, bufferLength, context.sampleRate);
    const channelData = buffer.getChannelData(0);
    let softenedSample = 0;
    for (let sampleIndex = 0; sampleIndex < bufferLength; sampleIndex += 1) {
      const whiteSample = Math.random() * 2 - 1;
      softenedSample = softenedSample * 0.56 + whiteSample * 0.44;
      channelData[sampleIndex] = softenedSample;
    }
    audio.noiseBuffer = buffer;
    return buffer;
  }

  function startIronSound() {
    if (!state.soundOn) {
      return;
    }
    const context = ensureAudioContext();
    if (!context) {
      return;
    }
    stopIronSound();
    const source = context.createBufferSource();
    const filter = context.createBiquadFilter();
    const gain = context.createGain();
    source.buffer = ensureNoiseBuffer(context);
    source.loop = true;
    filter.type = "bandpass";
    filter.frequency.value = 1100;
    filter.Q.value = 0.62;
    gain.gain.setValueAtTime(0.0001, context.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.034, context.currentTime + 0.09);
    source.connect(filter);
    filter.connect(gain);
    gain.connect(context.destination);
    source.start();
    audio.source = source;
    audio.filter = filter;
    audio.gain = gain;
  }

  function updateIronSound(speedStrength) {
    if (!audio.context || !audio.filter || !audio.gain || !audio.source) {
      return;
    }
    const now = audio.context.currentTime;
    audio.filter.frequency.setTargetAtTime(950 + speedStrength * 1500, now, 0.055);
    audio.gain.gain.setTargetAtTime(0.028 + speedStrength * 0.025, now, 0.05);
  }

  function stopIronSound() {
    if (!audio.source || !audio.gain || !audio.context) {
      return;
    }
    const source = audio.source;
    const gain = audio.gain;
    const now = audio.context.currentTime;
    audio.source = null;
    audio.gain = null;
    audio.filter = null;
    try {
      gain.gain.cancelScheduledValues(now);
      gain.gain.setValueAtTime(Math.max(gain.gain.value, 0.0001), now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.14);
      source.stop(now + 0.16);
    } catch {
      return;
    }
  }

  function playTone(frequency, delay, duration, volume, type = "sine") {
    if (!state.soundOn) {
      return;
    }
    const context = ensureAudioContext();
    if (!context) {
      return;
    }
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    const startTime = context.currentTime + delay;
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(frequency, startTime);
    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.exponentialRampToValueAtTime(volume, startTime + 0.025);
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);
    oscillator.connect(gain);
    gain.connect(context.destination);
    oscillator.start(startTime);
    oscillator.stop(startTime + duration + 0.05);
  }

  function playCompletionChime() {
    playTone(523.25, 0, 0.5, 0.045);
    playTone(659.25, 0.11, 0.55, 0.04);
    playTone(783.99, 0.22, 0.6, 0.035);
    playTone(1046.5, 0.36, 0.85, 0.028);
  }

  function playUiTone() {
    playTone(660, 0, 0.14, 0.025, "triangle");
  }

  function updateSoundUi() {
    dom.soundToggle.setAttribute("aria-pressed", String(state.soundOn));
    dom.soundState.textContent = state.soundOn ? "开" : "关";
    dom.soundToggle.setAttribute(
      "aria-label",
      state.soundOn ? "关闭熨烫音效" : "开启熨烫音效",
    );
  }

  function toggleSound() {
    state.soundOn = !state.soundOn;
    if (!state.soundOn) {
      stopIronSound();
    } else {
      playUiTone();
    }
    updateSoundUi();
    try {
      window.localStorage.setItem("emotion-iron-sound", state.soundOn ? "on" : "off");
    } catch {
      return;
    }
  }

  function openHowDialog() {
    if (typeof dom.howDialog.showModal === "function") {
      dom.howDialog.showModal();
    } else {
      dom.howDialog.setAttribute("open", "");
    }
  }

  function resetResultTilt() {
    dom.shareArtFrame.classList.remove("is-tilting");
    dom.shareArtFrame.style.removeProperty("--tilt-x");
    dom.shareArtFrame.style.removeProperty("--tilt-y");
    dom.shareArtFrame.style.removeProperty("--shine-left");
    dom.shareArtFrame.style.removeProperty("--shine-opacity");
  }

  function updateResultTilt(event) {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      return;
    }
    const bounds = dom.shareArtFrame.getBoundingClientRect();
    const horizontal = clamp((event.clientX - bounds.left) / bounds.width, 0, 1);
    const vertical = clamp((event.clientY - bounds.top) / bounds.height, 0, 1);
    dom.shareArtFrame.style.setProperty(
      "--tilt-x",
      `${((0.5 - vertical) * 6.5).toFixed(2)}deg`,
    );
    dom.shareArtFrame.style.setProperty(
      "--tilt-y",
      `${((horizontal - 0.5) * 8.5).toFixed(2)}deg`,
    );
    dom.shareArtFrame.style.setProperty("--shine-left", `${18 + horizontal * 64}%`);
    dom.shareArtFrame.style.setProperty("--shine-opacity", "0.74");
    dom.shareArtFrame.classList.add("is-tilting");
  }

  function openResultDialog() {
    if (!state.completed) {
      return;
    }
    populateResult(state.currentCard);
    resetResultTilt();
    setRevealPaused(true);
    dom.resultSheet.classList.remove("is-revealing");
    window.clearTimeout(state.resultRevealTimer);
    if (typeof dom.resultDialog.showModal === "function") {
      dom.resultDialog.showModal();
    } else {
      dom.resultDialog.setAttribute("open", "");
    }
    window.requestAnimationFrame(() => {
      dom.resultSheet.classList.add("is-revealing");
      state.resultRevealTimer = window.setTimeout(() => {
        dom.resultSheet.classList.remove("is-revealing");
      }, 1250);
    });
  }

  function closeDialog(dialog) {
    if (typeof dialog.close === "function") {
      dialog.close();
    } else {
      dialog.removeAttribute("open");
    }
  }

  function drawRoundedRectangle(context, x, y, width, height, radius) {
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

  function drawImageCover(context, image, x, y, width, height) {
    const imageWidth = image.naturalWidth || 1000;
    const imageHeight = image.naturalHeight || 1000;
    const imageRatio = imageWidth / imageHeight;
    const targetRatio = width / height;
    let sourceX = 0;
    let sourceY = 0;
    let sourceWidth = imageWidth;
    let sourceHeight = imageHeight;
    if (imageRatio > targetRatio) {
      sourceWidth = imageHeight * targetRatio;
      sourceX = (imageWidth - sourceWidth) / 2;
    } else {
      sourceHeight = imageWidth / targetRatio;
      sourceY = (imageHeight - sourceHeight) / 2;
    }
    context.drawImage(
      image,
      sourceX,
      sourceY,
      sourceWidth,
      sourceHeight,
      x,
      y,
      width,
      height,
    );
  }

  function waitForImage(source) {
    return new Promise((resolve, reject) => {
      const image = new Image();
      image.decoding = "async";
      image.onload = async () => {
        try {
          await image.decode();
          resolve(image);
        } catch {
          resolve(image);
        }
      };
      image.onerror = () => reject(new Error("插画加载失败"));
      image.src = source;
    });
  }

  function buildShareCanvas(image) {
    const shareCanvas = document.createElement("canvas");
    const width = 1080;
    const height = 1350;
    const context = shareCanvas.getContext("2d");
    const card = state.currentCard;
    const now = new Date();
    shareCanvas.width = width;
    shareCanvas.height = height;

    context.fillStyle = "#f0e8d9";
    context.fillRect(0, 0, width, height);
    const randomValue = createSeededRandom(9137);
    for (let dotIndex = 0; dotIndex < 1800; dotIndex += 1) {
      context.fillStyle =
        randomValue() > 0.5 ? "rgba(25, 51, 49, 0.035)" : "rgba(255, 250, 240, 0.24)";
      const dotSize = 1 + randomValue() * 3;
      context.fillRect(randomValue() * width, randomValue() * height, dotSize, dotSize);
    }

    context.fillStyle = "#193331";
    context.font = '900 52px "STSong", "Songti SC", "SimSun", serif';
    context.textAlign = "left";
    context.textBaseline = "alphabetic";
    context.fillText("情绪熨斗铺", 68, 112);
    context.fillStyle = "#4d5e58";
    context.font = '700 22px "Microsoft YaHei", "PingFang SC", sans-serif';
    context.fillText(
      `${now.getFullYear()}.${String(now.getMonth() + 1).padStart(2, "0")}.${String(now.getDate()).padStart(2, "0")}`,
      806,
      108,
    );

    context.save();
    context.shadowColor = "rgba(25, 51, 49, 0.24)";
    context.shadowBlur = 32;
    context.shadowOffsetY = 20;
    context.fillStyle = "#fffaf0";
    drawRoundedRectangle(context, 64, 166, 952, 880, 38);
    context.fill();
    context.restore();

    context.save();
    drawRoundedRectangle(context, 76, 178, 928, 856, 31);
    context.clip();
    drawImageCover(context, image, 76, 178, 928, 856);
    const imageShade = context.createLinearGradient(0, 760, 0, 1034);
    imageShade.addColorStop(0, "rgba(12, 42, 40, 0)");
    imageShade.addColorStop(1, "rgba(12, 42, 40, 0.26)");
    context.fillStyle = imageShade;
    context.fillRect(76, 760, 928, 274);
    context.restore();

    context.fillStyle = "rgba(14, 47, 45, 0.9)";
    drawRoundedRectangle(context, 808, 930, 166, 58, 29);
    context.fill();
    context.fillStyle = "#fffaf0";
    context.font = '800 24px "Microsoft YaHei", "PingFang SC", sans-serif';
    context.textAlign = "center";
    context.fillText("平整度 100%", 891, 968);

    context.textAlign = "left";
    context.fillStyle = "#c84e2f";
    context.font = '900 24px "Microsoft YaHei", "PingFang SC", sans-serif';
    context.fillText(`#${card.tag}  ·  ${card.worry}`, 70, 1106);

    context.fillStyle = "#193331";
    context.font = '900 52px "STSong", "Songti SC", "SimSun", serif';
    context.fillText(card.lines[0], 68, 1184);
    context.fillText(card.lines[1], 68, 1248);

    context.fillStyle = "#4d5e58";
    context.font = '600 22px "Microsoft YaHei", "PingFang SC", sans-serif';
    context.fillText("把皱巴巴的今天，熨平。  ·  情绪熨斗铺", 70, 1310);
    return shareCanvas;
  }

  function canvasToBlob(canvas) {
    return new Promise((resolve, reject) => {
      canvas.toBlob((blob) => {
        if (blob) {
          resolve(blob);
        } else {
          reject(new Error("结果卡生成失败"));
        }
      }, "image/png");
    });
  }

  async function saveResultCard() {
    if (!state.completed || dom.saveButton.disabled) {
      return;
    }
    window.clearTimeout(state.saveTimer);
    dom.saveButton.disabled = true;
    dom.saveButtonText.textContent = "正在生成…";
    try {
      const image = await waitForImage(state.currentCard.art);
      const shareCanvas = buildShareCanvas(image);
      const blob = await canvasToBlob(shareCanvas);
      const downloadUrl = URL.createObjectURL(blob);
      const downloadLink = document.createElement("a");
      const dateStamp = getDateKey().replaceAll("-", "");
      downloadLink.href = downloadUrl;
      downloadLink.download = `情绪熨斗铺-${state.currentCard.id}-${dateStamp}.png`;
      document.body.append(downloadLink);
      downloadLink.click();
      downloadLink.remove();
      window.setTimeout(() => URL.revokeObjectURL(downloadUrl), 2000);
      dom.saveButtonText.textContent = "已保存";
      showToast("结果卡已保存到下载目录");
      dom.liveRegion.textContent = "结果卡已保存。";
    } catch {
      dom.saveButtonText.textContent = "保存失败，请重试";
      showToast("图片生成失败，请再试一次");
    } finally {
      dom.saveButton.disabled = false;
      state.saveTimer = window.setTimeout(() => {
        dom.saveButtonText.textContent = "保存结果卡";
      }, 1800);
    }
  }

  function showToast(message) {
    let toast = document.querySelector(".toast");
    if (!toast) {
      toast = document.createElement("div");
      toast.className = "toast";
      toast.setAttribute("role", "status");
      document.body.append(toast);
    }
    toast.textContent = message;
    toast.classList.add("is-visible");
    window.clearTimeout(state.toastTimer);
    state.toastTimer = window.setTimeout(() => {
      toast.classList.remove("is-visible");
    }, 2200);
  }

  function bindEvents() {
    dom.board.addEventListener("pointerdown", handlePointerDown);
    dom.board.addEventListener("pointermove", handlePointerMove);
    dom.board.addEventListener("pointerup", finishPointerInteraction);
    dom.board.addEventListener("pointercancel", finishPointerInteraction);
    dom.board.addEventListener("lostpointercapture", finishPointerInteraction);
    dom.board.addEventListener("pointerleave", handlePointerLeave);
    dom.board.addEventListener("keydown", handleBoardKeyDown);
    dom.board.addEventListener("keyup", handleBoardKeyUp);
    dom.board.addEventListener("blur", stopAutoIroning);
    window.addEventListener("blur", stopAutoIroning);

    dom.collectButton.addEventListener("click", openResultDialog);
    dom.resetButton.addEventListener("click", selectNextCard);
    dom.soundToggle.addEventListener("click", toggleSound);
    dom.howButton.addEventListener("click", openHowDialog);
    dom.nextButton.addEventListener("click", () => {
      closeDialog(dom.resultDialog);
      selectNextCard();
    });
    dom.saveButton.addEventListener("click", saveResultCard);
    dom.shareArtFrame.addEventListener("pointermove", updateResultTilt);
    dom.shareArtFrame.addEventListener("pointerleave", resetResultTilt);
    dom.shareArtFrame.addEventListener("pointercancel", resetResultTilt);
    dom.resultDialog.addEventListener("close", () => {
      window.clearTimeout(state.resultRevealTimer);
      dom.resultSheet.classList.remove("is-revealing");
      resetResultTilt();
      setRevealPaused(false);
    });

    dom.closeDialogButtons.forEach((button) => {
      button.addEventListener("click", () => {
        const dialog = button.closest("dialog");
        if (dialog) {
          closeDialog(dialog);
        }
      });
    });

    [dom.howDialog, dom.resultDialog].forEach((dialog) => {
      dialog.addEventListener("click", (event) => {
        if (event.target === dialog) {
          closeDialog(dialog);
        }
      });
    });

    window.addEventListener("resize", () => {
      if (!state.dragging && !state.autoIroning && !state.completed) {
        positionIronAtIdle();
      }
    });
  }

  function initialize() {
    buildPaperTexture();
    updateDateCopy();
    updateDailyCountCopy();
    updateSoundUi();
    bindEvents();
    applyCard(cards[state.cardIndex]);
    preloadRevealRuntime();
    if ("ResizeObserver" in window) {
      const resizeObserver = new ResizeObserver(() => {
        if (!state.dragging && !state.autoIroning && !state.completed) {
          positionIronAtIdle();
        }
      });
      resizeObserver.observe(dom.playArea);
    }
    document.body.dataset.ready = "true";
  }

  initialize();
})();
