const CONTENT_SETS = {
  "asl-ae": ["A", "B", "C", "D", "E"],
  "asl-az": "ABCDEFGHIJKLMNOPQRSTUVWXYZ".split(""),
  numbers: ["0", "1", "2", "3", "4", "5", "6", "7", "8", "9"],
  words: ["HELLO", "YES", "NO", "PLEASE", "THANK YOU"]
};
const CORE_RECOGNIZED_SIGNS = ["A", "B", "C", "D", "E"];
const SIGN_IMAGE_MAP = {
  A: "https://upload.wikimedia.org/wikipedia/commons/2/27/Sign_language_A.svg",
  B: "https://upload.wikimedia.org/wikipedia/commons/1/18/Sign_language_B.svg",
  C: "https://upload.wikimedia.org/wikipedia/commons/e/e3/Sign_language_C.svg",
  D: "https://upload.wikimedia.org/wikipedia/commons/0/06/Sign_language_D.svg",
  E: "https://upload.wikimedia.org/wikipedia/commons/c/cd/Sign_language_E.svg"
};
const SIGN_GUIDE_TEXT = {
  A: "Fist + thumb outside",
  B: "Fingers up together",
  C: "Curved hand shape",
  D: "Index up, others folded",
  E: "All fingers folded"
};
const DIFFICULTY_PRESETS = {
  beginner: { confidence: 55, holdFrames: 14, hintEvery: 1.0 },
  intermediate: { confidence: 60, holdFrames: 20, hintEvery: 0.7 },
  advanced: { confidence: 70, holdFrames: 28, hintEvery: 0.45 }
};
const PERFORMANCE_PRESETS = {
  high: { modelComplexity: 1, width: 1280, height: 720 },
  balanced: { modelComplexity: 1, width: 960, height: 540 },
  fast: { modelComplexity: 0, width: 640, height: 360 }
};
const CONFUSION_HELP = {
  "A:D": "Close to D. For D keep only index finger straight.",
  "D:A": "Close to A. For A fold the index finger down.",
  "B:E": "Close to E. For B keep all fingers extended and close.",
  "E:B": "Close to B. For E curl fingers tightly inward.",
  "C:O": "Close to O. Open curve wider to make clear C."
};
const MODES = {
  LEARN: "learn",
  QUIZ: "quiz",
  CHALLENGE: "challenge",
  DRILL_AE: "drill-ae",
  DRILL_BD: "drill-bd"
};

const refs = {
  video: document.getElementById("input-video"),
  canvas: document.getElementById("output-canvas"),
  videoReferenceStrip: document.getElementById("video-reference-strip"),
  targetPreview: document.getElementById("target-preview"),
  targetColumn: document.getElementById("target-column"),
  startCamera: document.getElementById("start-camera"),
  stopCamera: document.getElementById("stop-camera"),
  startCalibration: document.getElementById("start-calibration"),
  nextSign: document.getElementById("next-sign"),
  learnMode: document.getElementById("learn-mode"),
  quizMode: document.getElementById("quiz-mode"),
  challengeMode: document.getElementById("challenge-mode"),
  drillAe: document.getElementById("drill-ae"),
  drillBd: document.getElementById("drill-bd"),
  difficulty: document.getElementById("difficulty"),
  themeSelect: document.getElementById("theme-select"),
  themeToggle: document.getElementById("theme-toggle"),
  performanceSelect: document.getElementById("performance-select"),
  contentSet: document.getElementById("content-set"),
  challengeDuration: document.getElementById("challenge-duration"),
  dualViewToggle: document.getElementById("dual-view-toggle"),
  instructorModeToggle: document.getElementById("instructor-mode-toggle"),
  modeLabel: document.getElementById("mode-label"),
  quizTimer: document.getElementById("quiz-timer"),
  calibrationStatus: document.getElementById("calibration-status"),
  targetSign: document.getElementById("target-sign"),
  detectedSign: document.getElementById("detected-sign"),
  accuracy: document.getElementById("accuracy"),
  status: document.getElementById("status"),
  confusionTip: document.getElementById("confusion-tip"),
  coachTip: document.getElementById("coach-tip"),
  statAttempts: document.getElementById("stat-attempts"),
  statCorrect: document.getElementById("stat-correct"),
  statStreak: document.getElementById("stat-streak"),
  statBestStreak: document.getElementById("stat-best-streak"),
  statLevelCompletions: document.getElementById("stat-level-completions"),
  statChallenge: document.getElementById("stat-challenge"),
  hint: document.getElementById("hint"),
  progressFill: document.getElementById("progress-fill")
};

const ctx = refs.canvas.getContext("2d");
let hands;
let camera;
let active = false;
let currentContentKey = "asl-ae";
let currentSigns = [...CONTENT_SETS[currentContentKey]];
let currentTargetIndex = 0;
let currentMode = MODES.LEARN;
let holdFrames = 0;
let targetSuccessCount = 0;
let previousDetectedSign = "-";
let timersPausedNoHand = false;
let frameCounter = 0;
let calibrationData = { running: false, startedAt: 0, samples: [], distanceScale: 1, centerBias: 0 };
let wristTrail = [];
const completedSigns = new Set();
const sessionStats = {
  attempts: 0,
  correct: 0,
  streak: 0,
  bestStreak: 0,
  levelCompletions: 0,
  challengeScore: 0
};
const timedSession = { id: null, remaining: 0, type: null };

function getCurrentDifficulty() {
  return DIFFICULTY_PRESETS[refs.difficulty.value] || DIFFICULTY_PRESETS.intermediate;
}

function getTargetSign() {
  return currentSigns[currentTargetIndex] || "A";
}

function getSignImage(sign) {
  if (SIGN_IMAGE_MAP[sign]) return SIGN_IMAGE_MAP[sign];
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="260"><rect width="100%" height="100%" rx="20" fill="#ffffff"/><text x="50%" y="50%" dominant-baseline="middle" text-anchor="middle" fill="#0f172a" font-size="96" font-family="Arial">${sign}</text></svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

function getGuideText(sign) {
  return SIGN_GUIDE_TEXT[sign] || "Reference sign";
}

function getWindowedSigns(centerIndex) {
  const size = currentSigns.length;
  if (size <= 3) return [...currentSigns];
  const prev = (centerIndex - 1 + size) % size;
  const next = (centerIndex + 1) % size;
  return [currentSigns[prev], currentSigns[centerIndex], currentSigns[next]];
}

function updateStatsView() {
  refs.statAttempts.textContent = String(sessionStats.attempts);
  refs.statCorrect.textContent = String(sessionStats.correct);
  refs.statStreak.textContent = String(sessionStats.streak);
  refs.statBestStreak.textContent = String(sessionStats.bestStreak);
  refs.statLevelCompletions.textContent = String(sessionStats.levelCompletions);
  refs.statChallenge.textContent = String(sessionStats.challengeScore);
}

function recordAttempt(isCorrect) {
  sessionStats.attempts += 1;
  if (isCorrect) {
    sessionStats.correct += 1;
    sessionStats.streak += 1;
    sessionStats.bestStreak = Math.max(sessionStats.bestStreak, sessionStats.streak);
  } else {
    sessionStats.streak = 0;
  }
  updateStatsView();
}

function renderTargetPreview(sign = getTargetSign()) {
  refs.targetPreview.src = getSignImage(sign);
  refs.targetPreview.alt = `Target sign ${sign}`;
}

function buildReferenceCards() {
  refs.videoReferenceStrip.innerHTML = "";
  const signs = getWindowedSigns(currentTargetIndex);
  signs.forEach((sign) => {
    const card = document.createElement("article");
    card.className = "mini-sign";
    card.dataset.letter = sign;
    card.innerHTML = `
      <img class="mini-hand" src="${getSignImage(sign)}" alt="ASL hand sign ${sign}" loading="lazy">
      <span class="mini-label">${sign}</span>
      <span class="mini-guide">${getGuideText(sign)}</span>
    `;
    refs.videoReferenceStrip.appendChild(card);
  });
}

function updateReferenceHighlight() {
  const target = getTargetSign();
  buildReferenceCards();
  refs.videoReferenceStrip.querySelectorAll(".mini-sign").forEach((el) => {
    const letter = el.dataset.letter;
    el.classList.toggle("active", letter === target);
    el.classList.toggle("done", completedSigns.has(letter));
  });
  renderTargetPreview(target);
}

function setTarget(index) {
  if (!currentSigns.length) return;
  currentTargetIndex = (index + currentSigns.length) % currentSigns.length;
  holdFrames = 0;
  targetSuccessCount = 0;
  refs.progressFill.style.width = "0%";
  refs.targetSign.textContent = getTargetSign();
  refs.nextSign.disabled = currentMode !== MODES.LEARN || !!refs.instructorModeToggle.checked;
  updateReferenceHighlight();
}

function setRandomTarget(onlyFrom = null) {
  const pool = onlyFrom && onlyFrom.length ? onlyFrom : currentSigns;
  if (!pool.length) return;
  const target = pool[Math.floor(Math.random() * pool.length)];
  const idx = currentSigns.indexOf(target);
  setTarget(idx >= 0 ? idx : 0);
}

function clearTimedSession() {
  if (timedSession.id) {
    clearInterval(timedSession.id);
    timedSession.id = null;
  }
  timedSession.remaining = 0;
  timedSession.type = null;
  refs.quizTimer.textContent = "--";
}

function setMode(mode) {
  currentMode = mode;
  refs.modeLabel.textContent = mode.toUpperCase().replace("-", " ");
  refs.nextSign.disabled = mode !== MODES.LEARN || !!refs.instructorModeToggle.checked;
}

function startTimedMode(type, seconds, randomPool = null) {
  if (!active) {
    refs.status.textContent = "Start camera first.";
    return;
  }
  clearTimedSession();
  setMode(type);
  timedSession.type = type;
  timedSession.remaining = seconds;
  refs.quizTimer.textContent = `${seconds}s`;
  refs.status.textContent = `${type.toUpperCase()} started.`;
  setRandomTarget(randomPool);
  timedSession.id = setInterval(() => {
    if (timersPausedNoHand) return;
    timedSession.remaining -= 1;
    refs.quizTimer.textContent = `${Math.max(timedSession.remaining, 0)}s`;
    if (timedSession.remaining <= 0) {
      const finalType = timedSession.type;
      clearTimedSession();
      setMode(MODES.LEARN);
      refs.status.textContent = `${finalType.toUpperCase()} complete.`;
      refs.nextSign.disabled = !!refs.instructorModeToggle.checked;
    }
  }, 1000);
}

function distance(a, b) {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  const dz = (a.z || 0) - (b.z || 0);
  return Math.sqrt(dx * dx + dy * dy + dz * dz);
}

function isFingerExtended(landmarks, tip, pip, mcp) {
  const tipToWrist = distance(landmarks[tip], landmarks[0]);
  const pipToWrist = distance(landmarks[pip], landmarks[0]);
  const mcpToWrist = distance(landmarks[mcp], landmarks[0]);
  return tipToWrist > pipToWrist && pipToWrist > mcpToWrist;
}

function isThumbOut(landmarks) {
  const thumbTip = landmarks[4];
  const thumbMcp = landmarks[2];
  const wrist = landmarks[0];
  return distance(thumbTip, wrist) > distance(thumbMcp, wrist) * 1.2;
}

function detectCoreSign(landmarks) {
  const indexUp = isFingerExtended(landmarks, 8, 6, 5);
  const middleUp = isFingerExtended(landmarks, 12, 10, 9);
  const ringUp = isFingerExtended(landmarks, 16, 14, 13);
  const pinkyUp = isFingerExtended(landmarks, 20, 18, 17);
  const thumbOut = isThumbOut(landmarks);
  const openCount = [indexUp, middleUp, ringUp, pinkyUp].filter(Boolean).length;
  const meta = { indexUp, middleUp, ringUp, pinkyUp, thumbOut, openCount };

  if (!indexUp && !middleUp && !ringUp && !pinkyUp && thumbOut) {
    return { sign: "A", confidence: 0.7, hint: "Make a fist and keep thumb to the side.", meta };
  }
  if (indexUp && middleUp && ringUp && pinkyUp && thumbOut) {
    return { sign: "B", confidence: 0.7, hint: "Keep fingers straight together, thumb folded.", meta };
  }
  const indexCurl = distance(landmarks[8], landmarks[5]);
  const middleCurl = distance(landmarks[12], landmarks[9]);
  const ringCurl = distance(landmarks[16], landmarks[13]);
  const pinkyCurl = distance(landmarks[20], landmarks[17]);
  const avgCurl = (indexCurl + middleCurl + ringCurl + pinkyCurl) / 4;
  if (avgCurl > 0.12 && avgCurl < 0.22 && thumbOut) {
    return { sign: "C", confidence: 0.6, hint: "Curve fingers and thumb to shape a C.", meta };
  }
  if (indexUp && !middleUp && !ringUp && !pinkyUp && thumbOut) {
    return { sign: "D", confidence: 0.65, hint: "Point index up, others folded.", meta };
  }
  if (!thumbOut && openCount === 0) {
    return { sign: "E", confidence: 0.6, hint: "Fold all fingers down with thumb crossing front.", meta };
  }
  return { sign: "-", confidence: 0.2, hint: "Adjust hand to match the target sign.", meta };
}

function getCoachingTip(landmarks, target, result) {
  const wrist = landmarks[0];
  const m = result.meta || {};
  if (wrist.x < 0.33) return "Move your hand right into the center zone.";
  if (wrist.x > 0.67) return "Move your hand left into the center zone.";
  if (wrist.y < 0.3) return "Lower your hand slightly.";
  if (wrist.y > 0.72) return "Raise your hand slightly.";
  if (target === "B" && m.openCount < 4) return "Open all fingers fully for B.";
  if (target === "D" && !m.indexUp) return "Lift index finger for D.";
  if (target === "A" && !m.thumbOut) return "Push thumb out for A.";
  if (target === "E" && m.thumbOut) return "Tuck thumb inward for E.";
  return "Great position. Keep your hand steady.";
}

function updateConfusionTip(target, detected) {
  if (detected === "-" || detected === target) {
    refs.confusionTip.textContent = "-";
    return;
  }
  const key = `${detected}:${target}`;
  refs.confusionTip.textContent = CONFUSION_HELP[key] || `System saw ${detected}; target is ${target}.`;
}

function drawAlignmentOverlay() {
  const w = refs.canvas.width;
  const h = refs.canvas.height;
  const boxW = w * 0.34;
  const boxH = h * 0.48;
  const x = (w - boxW) / 2;
  const y = (h - boxH) / 2 - h * 0.06;
  ctx.strokeStyle = "rgba(255,255,255,0.6)";
  ctx.lineWidth = 3;
  ctx.setLineDash([10, 8]);
  ctx.strokeRect(x, y, boxW, boxH);
  ctx.setLineDash([]);
}

function updateWristTrail(landmarks) {
  const wrist = landmarks[0];
  wristTrail.push({ x: wrist.x, y: wrist.y });
  if (wristTrail.length > 18) wristTrail.shift();
}

function drawMovementTrail() {
  if (wristTrail.length < 2) return;
  ctx.strokeStyle = "rgba(56, 189, 248, 0.8)";
  ctx.lineWidth = 3;
  ctx.beginPath();
  wristTrail.forEach((p, idx) => {
    const x = p.x * refs.canvas.width;
    const y = p.y * refs.canvas.height;
    if (idx === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.stroke();
}

function drawStabilityRing(landmarks) {
  const wrist = landmarks[0];
  const history = wristTrail.length > 1 ? wristTrail : [{ x: wrist.x, y: wrist.y }];
  const avgMove =
    history.slice(1).reduce((sum, p, i) => {
      const prev = history[i];
      return sum + Math.hypot(p.x - prev.x, p.y - prev.y);
    }, 0) / Math.max(history.length - 1, 1);
  const centered = 1 - Math.min(Math.hypot(wrist.x - 0.5, wrist.y - 0.45) * 2.2, 1);
  const stability = Math.max(0, Math.min(1, centered * (1 - avgMove * 25)));
  const cx = wrist.x * refs.canvas.width;
  const cy = wrist.y * refs.canvas.height;
  const r = 26;
  ctx.lineWidth = 5;
  ctx.strokeStyle = "rgba(148,163,184,0.7)";
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = "rgba(34,197,94,0.95)";
  ctx.beginPath();
  ctx.arc(cx, cy, r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * stability);
  ctx.stroke();
}

function startCalibration() {
  if (!active) {
    refs.status.textContent = "Start camera first.";
    return;
  }
  calibrationData.running = true;
  calibrationData.samples = [];
  calibrationData.startedAt = Date.now();
  refs.calibrationStatus.textContent = "Calibrating... 10s";
  refs.status.textContent = "Hold hand centered for calibration.";
}

function processCalibration(landmarks) {
  if (!calibrationData.running) return;
  const wrist = landmarks[0];
  const palm = distance(landmarks[5], landmarks[17]);
  calibrationData.samples.push({ palm, x: wrist.x, y: wrist.y });
  const elapsed = (Date.now() - calibrationData.startedAt) / 1000;
  refs.calibrationStatus.textContent = `Calibrating... ${Math.max(0, 10 - Math.floor(elapsed))}s`;
  if (elapsed >= 10) {
    const avgPalm = calibrationData.samples.reduce((s, n) => s + n.palm, 0) / calibrationData.samples.length;
    const avgX = calibrationData.samples.reduce((s, n) => s + n.x, 0) / calibrationData.samples.length;
    calibrationData.distanceScale = Math.max(0.8, Math.min(1.25, avgPalm / 0.12));
    calibrationData.centerBias = avgX - 0.5;
    calibrationData.running = false;
    refs.calibrationStatus.textContent = "Calibrated";
    refs.status.textContent = "Calibration complete.";
  }
}

function resolveTargetPoolForMode() {
  if (currentMode === MODES.DRILL_AE) return ["A", "E"];
  if (currentMode === MODES.DRILL_BD) return ["B", "D"];
  return null;
}

function updateLesson(result, landmarks) {
  const target = getTargetSign();
  const difficulty = getCurrentDifficulty();
  const confidenceThreshold = Math.round(difficulty.confidence * calibrationData.distanceScale);
  const requiredHoldFrames = Math.round(difficulty.holdFrames / calibrationData.distanceScale);
  const isSupported = CORE_RECOGNIZED_SIGNS.includes(target);
  const confidencePercent = Math.round(result.confidence * 100);

  refs.detectedSign.textContent = result.sign;
  refs.accuracy.textContent = `${confidencePercent}%`;
  refs.hint.textContent = isSupported ? result.hint : "Recognition currently supports A-E. This set is visual practice only.";
  refs.coachTip.textContent = getCoachingTip(landmarks, target, result);
  updateConfusionTip(target, result.sign);

  if (result.sign !== "-" && result.sign !== previousDetectedSign && isSupported) {
    recordAttempt(result.sign === target);
  }
  previousDetectedSign = result.sign;

  const isCorrect = isSupported && result.sign === target && confidencePercent >= confidenceThreshold;
  if (isCorrect) {
    holdFrames += 1;
    const holdProgress = Math.min((holdFrames / requiredHoldFrames) * 100, 100);
    refs.progressFill.style.width = `${holdProgress}%`;
    refs.status.textContent = `Hold steady... ${Math.round(holdProgress)}%`;

    if (holdProgress >= 100) {
      holdFrames = 0;
      targetSuccessCount += 1;
      refs.status.textContent = `Success ${targetSuccessCount}/3 for ${target}.`;
      if (targetSuccessCount >= 3) {
        completedSigns.add(target);
        sessionStats.levelCompletions += 1;
        updateStatsView();
        updateReferenceHighlight();
        targetSuccessCount = 0;
        refs.progressFill.style.width = "0%";

        if (currentMode === MODES.LEARN) {
          if (!refs.instructorModeToggle.checked) refs.nextSign.disabled = false;
          refs.status.textContent = `Letter ${target} mastered.`;
        } else {
          if (currentMode === MODES.CHALLENGE) {
            sessionStats.challengeScore += 1;
            updateStatsView();
          }
          setTimeout(() => setRandomTarget(resolveTargetPoolForMode()), 200);
        }
      }
    }
  } else {
    holdFrames = 0;
    refs.progressFill.style.width = "0%";
    refs.status.textContent = `Practice ${target} (${targetSuccessCount}/3 completed)`;
  }
}

function resizeCanvasToVideo() {
  const width = refs.video.videoWidth || 1280;
  const height = refs.video.videoHeight || 720;
  refs.canvas.width = width;
  refs.canvas.height = height;
}

function onNoHandDetected() {
  refs.detectedSign.textContent = "-";
  refs.accuracy.textContent = "0%";
  refs.hint.textContent = "Keep your hand centered and well-lit.";
  refs.coachTip.textContent = "No hand detected. Bring one hand into the guide box.";
  refs.confusionTip.textContent = "-";
  holdFrames = 0;
  refs.progressFill.style.width = "0%";
  previousDetectedSign = "-";
  wristTrail = [];
  timersPausedNoHand = !!timedSession.type;
  if (timersPausedNoHand) refs.status.textContent = "Timer auto-paused (no hand).";
}

async function onResults(results) {
  if (!active) return;
  frameCounter += 1;
  resizeCanvasToVideo();
  ctx.save();
  ctx.clearRect(0, 0, refs.canvas.width, refs.canvas.height);
  ctx.drawImage(results.image, 0, 0, refs.canvas.width, refs.canvas.height);
  drawAlignmentOverlay();

  if (results.multiHandLandmarks && results.multiHandLandmarks.length) {
    const landmarks = results.multiHandLandmarks[0];
    timersPausedNoHand = false;
    processCalibration(landmarks);
    updateWristTrail(landmarks);
    drawMovementTrail();
    drawStabilityRing(landmarks);
    drawConnectors(ctx, landmarks, HAND_CONNECTIONS, { color: "#22c55e", lineWidth: 4 });
    drawLandmarks(ctx, landmarks, { color: "#2563eb", lineWidth: 2, radius: 4 });
    const result = detectCoreSign(landmarks);
    if (frameCounter % Math.max(1, Math.round(1 / getCurrentDifficulty().hintEvery)) === 0) {
      updateLesson(result, landmarks);
    } else {
      updateLesson(result, landmarks);
    }
  } else {
    onNoHandDetected();
  }

  ctx.restore();
}

function getCurrentPerformance() {
  return PERFORMANCE_PRESETS[refs.performanceSelect.value] || PERFORMANCE_PRESETS.high;
}

async function initHands() {
  const perf = getCurrentPerformance();
  hands = new Hands({
    locateFile: (file) => `https://cdn.jsdelivr.net/npm/@mediapipe/hands/${file}`
  });
  hands.setOptions({
    maxNumHands: 1,
    modelComplexity: perf.modelComplexity,
    minDetectionConfidence: 0.65,
    minTrackingConfidence: 0.6
  });
  hands.onResults(onResults);

  camera = new Camera(refs.video, {
    onFrame: async () => {
      await hands.send({ image: refs.video });
    },
    width: perf.width,
    height: perf.height
  });
}

async function startApp() {
  if (active) return;
  refs.status.textContent = "Initializing camera...";
  try {
    await initHands();
    await camera.start();
    active = true;
    refs.status.textContent = "Camera running. Match the target sign.";
    refs.startCamera.textContent = "Camera Running";
    refs.startCamera.disabled = true;
    refs.stopCamera.disabled = false;
  } catch (error) {
    refs.status.textContent = "Camera permission blocked or unavailable.";
    console.error(error);
  }
}

function stopApp() {
  if (!active) return;
  active = false;
  clearTimedSession();
  if (camera && typeof camera.stop === "function") camera.stop();
  if (refs.video.srcObject) {
    refs.video.srcObject.getTracks().forEach((track) => track.stop());
    refs.video.srcObject = null;
  }
  ctx.clearRect(0, 0, refs.canvas.width, refs.canvas.height);
  refs.startCamera.textContent = "Start Camera";
  refs.startCamera.disabled = false;
  refs.stopCamera.disabled = true;
  refs.status.textContent = "Camera stopped. Click Start Camera.";
  refs.detectedSign.textContent = "-";
  refs.accuracy.textContent = "0%";
  refs.quizTimer.textContent = "--";
}

async function restartCameraWithPerformance() {
  if (!active) return;
  stopApp();
  await startApp();
}

function applyTheme(theme) {
  document.body.classList.remove("theme-light", "theme-high-contrast");
  if (theme === "light") document.body.classList.add("theme-light");
  if (theme === "high-contrast") document.body.classList.add("theme-high-contrast");
  if (refs.themeToggle) {
    refs.themeToggle.textContent = theme === "light" ? "Switch to Dark" : "Switch to Light";
  }
  if (refs.themeSelect.value !== theme) refs.themeSelect.value = theme;
}

function applyDualView(enabled) {
  refs.targetColumn.style.display = enabled ? "block" : "none";
}

function applyInstructorMode(enabled) {
  document.body.classList.toggle("instructor-mode", enabled);
  refs.nextSign.disabled = enabled || currentMode !== MODES.LEARN;
}

function switchContentSet(key) {
  currentContentKey = key;
  currentSigns = [...(CONTENT_SETS[key] || CONTENT_SETS["asl-ae"])];
  completedSigns.clear();
  setTarget(0);
  refs.status.textContent = `Loaded content: ${key}`;
}

refs.startCamera.addEventListener("click", startApp);
refs.stopCamera.addEventListener("click", stopApp);
refs.startCalibration.addEventListener("click", startCalibration);
refs.nextSign.addEventListener("click", () => {
  setTarget(currentTargetIndex + 1);
  refs.status.textContent = `Now practice ${getTargetSign()}.`;
});
refs.learnMode.addEventListener("click", () => {
  clearTimedSession();
  setMode(MODES.LEARN);
  refs.status.textContent = `Learn mode active: ${getTargetSign()}`;
});
refs.quizMode.addEventListener("click", () => startTimedMode(MODES.QUIZ, 45));
refs.challengeMode.addEventListener("click", () => {
  sessionStats.challengeScore = 0;
  updateStatsView();
  startTimedMode(MODES.CHALLENGE, Number(refs.challengeDuration.value) || 30);
});
refs.drillAe.addEventListener("click", () => startTimedMode(MODES.DRILL_AE, 60, ["A", "E"]));
refs.drillBd.addEventListener("click", () => startTimedMode(MODES.DRILL_BD, 60, ["B", "D"]));
refs.difficulty.addEventListener("change", () => {
  refs.status.textContent = `Difficulty: ${refs.difficulty.value}`;
});
refs.themeSelect.addEventListener("change", (e) => applyTheme(e.target.value));
refs.themeToggle?.addEventListener("click", () => {
  const nextTheme = document.body.classList.contains("theme-light") ? "dark" : "light";
  applyTheme(nextTheme);
});
refs.performanceSelect.addEventListener("change", restartCameraWithPerformance);
refs.contentSet.addEventListener("change", (e) => switchContentSet(e.target.value));
refs.dualViewToggle.addEventListener("change", (e) => applyDualView(e.target.checked));
refs.instructorModeToggle.addEventListener("change", (e) => applyInstructorMode(e.target.checked));

setMode(MODES.LEARN);
switchContentSet("asl-ae");
applyTheme("dark");
applyDualView(true);
applyInstructorMode(false);
updateStatsView();
refs.stopCamera.disabled = true;
refs.hint.textContent = "Tip: Use one hand, keep your palm visible, and stand in good lighting.";
refs.coachTip.textContent = "Use calibration first for better accuracy.";
