// Global App State
const state = {
  activeMode: 'image', // 'image' or 'camera'
  activeEffect: 'blur', // 'blur', 'mask', 'replace', 'cutout'
  modelName: 'SelfieSegmentation', // 'SelfieSegmentation' or 'BodyPix'
  segmenter: null,
  currentImage: null,
  isModelLoading: false,
  webcamStream: null,
  animationId: null,
  compareMode: false,
  customBgImage: null,
  activeBgType: 'gradient-purple'
};

// UI Elements
const els = {
  loader: document.getElementById('loader'),
  loaderMessage: document.getElementById('loader-message'),
  statusText: document.getElementById('status-text'),
  statusDot: document.querySelector('.status-dot'),
  dropZone: document.getElementById('drop-zone'),
  fileInput: document.getElementById('file-input'),
  canvasContainer: document.getElementById('canvas-container'),
  canvas: document.getElementById('output-canvas'),
  video: document.getElementById('webcam-video'),
  modelSelect: document.getElementById('model-select'),
  btnDownload: document.getElementById('btn-download'),
  btnToggleCompare: document.getElementById('btn-toggle-compare'),
  
  // Modes
  modeImage: document.getElementById('mode-image'),
  modeCamera: document.getElementById('mode-camera'),
  
  // Effect Buttons
  effectTabs: document.querySelectorAll('.effect-tab'),
  controlsBlur: document.getElementById('controls-blur'),
  controlsMask: document.getElementById('controls-mask'),
  controlsReplace: document.getElementById('controls-replace'),
  controlsCutout: document.getElementById('controls-cutout'),
  controlsParts: document.getElementById('controls-parts'),
  
  // Sliders/Inputs
  blurAmount: document.getElementById('blur-amount'),
  maskColor: document.getElementById('mask-color'),
  maskOpacity: document.getElementById('mask-opacity'),
  maskPixelate: document.getElementById('mask-pixelate'),
  partsOpacity: document.getElementById('parts-opacity'),
  threshold: document.getElementById('threshold'),
  edgeBlur: document.getElementById('edge-blur'),
  
  // Custom Background
  customBgInput: document.getElementById('custom-bg-input'),
  bgOptions: document.querySelectorAll('.bg-option:not(.add-bg)'),
  btnCustomBg: document.getElementById('btn-custom-bg'),
  
  // Value Displays
  valBlurAmount: document.getElementById('val-blur-amount'),
  valMaskOpacity: document.getElementById('val-mask-opacity'),
  valPartsOpacity: document.getElementById('val-parts-opacity'),
  valThreshold: document.getElementById('val-threshold'),
  valEdgeBlur: document.getElementById('val-edge-blur')
};

// Initialize Lucide Icons
lucide.createIcons();

// --- Model Loading & Setup ---
async function loadModel() {
  if (state.isModelLoading) return;
  state.isModelLoading = true;
  
  showLoader(`Loading ${state.modelName} model... This may take a moment.`);
  updateStatus('Loading model...', 'amber');
  
  try {
    // Clean up existing segmenter if any
    if (state.segmenter) {
      state.segmenter.dispose();
      state.segmenter = null;
    }

    let model;
    let segmenterConfig = {};

    if (state.modelName === 'SelfieSegmentation') {
      model = bodySegmentation.SupportedModels.MediaPipeSelfieSegmentation;
      segmenterConfig = {
        runtime: 'mediapipe',
        solutionPath: 'https://cdn.jsdelivr.net/npm/@mediapipe/selfie_segmentation'
      };
    } else {
      model = bodySegmentation.SupportedModels.BodyPix;
      segmenterConfig = {
        runtime: 'tfjs'
      };
    }

    state.segmenter = await bodySegmentation.createSegmenter(model, segmenterConfig);
    
    updateStatus(`${state.modelName} loaded`, 'green');
    hideLoader();
  } catch (error) {
    console.error('Failed to load segmenter:', error);
    updateStatus('Model failed to load', 'red');
    showLoader('Error initializing model. Please refresh and try again.');
  } finally {
    state.isModelLoading = false;
  }
}

// --- Status & Loader Helpers ---
function showLoader(message) {
  els.loaderMessage.textContent = message;
  els.loader.classList.add('active');
}

function hideLoader() {
  els.loader.classList.remove('active');
}

function updateStatus(text, statusClass) {
  els.statusText.textContent = text;
  els.statusDot.className = 'status-dot ' + statusClass;
}

// --- Image processing & Drawing Engine ---
async function processFrame(sourceElement) {
  if (!state.segmenter) return;

  const width = sourceElement.videoWidth || sourceElement.naturalWidth || sourceElement.width;
  const height = sourceElement.videoHeight || sourceElement.naturalHeight || sourceElement.height;

  if (els.canvas.width !== width || els.canvas.height !== height) {
    els.canvas.width = width;
    els.canvas.height = height;
  }

  const thresholdVal = parseFloat(els.threshold.value);
  const edgeBlurVal = parseInt(els.edgeBlur.value);

  try {
    const segmentations = await state.segmenter.segmentPeople(sourceElement, {
      multiSegmentation: false,
      segmentBodyParts: (state.activeEffect === 'parts')
    });

    if (!segmentations || segmentations.length === 0) {
      // Draw plain frame if no segmentation
      const ctx = els.canvas.getContext('2d');
      ctx.drawImage(sourceElement, 0, 0, width, height);
      return;
    }

    const ctx = els.canvas.getContext('2d');

    if (state.compareMode && state.activeMode === 'image') {
      // Split view (original on left, segmented on right)
      ctx.clearRect(0, 0, width, height);
      
      // Draw original on left half
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, width / 2, height);
      ctx.clip();
      ctx.drawImage(sourceElement, 0, 0, width, height);
      ctx.restore();
      
      // Render segmented on right half
      const tempCanvas = document.createElement('canvas');
      tempCanvas.width = width;
      tempCanvas.height = height;
      await renderEffect(tempCanvas, sourceElement, segmentations, thresholdVal, edgeBlurVal);
      
      ctx.save();
      ctx.beginPath();
      ctx.rect(width / 2, 0, width / 2, height);
      ctx.clip();
      ctx.drawImage(tempCanvas, 0, 0, width, height);
      
      // Draw divider line
      ctx.restore();
      ctx.strokeStyle = '#6366f1';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(width / 2, 0);
      ctx.lineTo(width / 2, height);
      ctx.stroke();
      
    } else {
      await renderEffect(els.canvas, sourceElement, segmentations, thresholdVal, edgeBlurVal);
    }

  } catch (err) {
    console.error('Frame processing failed:', err);
  }
}

async function renderEffect(canvasTarget, sourceElement, segmentations, thresholdVal, edgeBlurVal) {
  const ctx = canvasTarget.getContext('2d');
  const width = canvasTarget.width;
  const height = canvasTarget.height;

  if (state.activeEffect === 'blur') {
    const blurAmountVal = parseInt(els.blurAmount.value);
    await bodySegmentation.drawBokehEffect(
      canvasTarget,
      sourceElement,
      segmentations,
      thresholdVal,
      blurAmountVal,
      edgeBlurVal
    );
  } 
  else if (state.activeEffect === 'mask') {
    const opacityVal = parseFloat(els.maskOpacity.value) / 100.0;
    const hexColor = els.maskColor.value;
    const rgb = hexToRgb(hexColor);
    
    const foregroundColor = { r: rgb.r, g: rgb.g, b: rgb.b, a: Math.round(opacityVal * 255) };
    const backgroundColor = { r: 0, g: 0, b: 0, a: 0 };

    const binaryMask = await bodySegmentation.toBinaryMask(
      segmentations,
      foregroundColor,
      backgroundColor,
      false,
      thresholdVal
    );

    if (els.maskPixelate.checked) {
      await bodySegmentation.drawPixelatedMask(
        canvasTarget,
        sourceElement,
        binaryMask,
        1.0,
        edgeBlurVal,
        false
      );
    } else {
      await bodySegmentation.drawMask(
        canvasTarget,
        sourceElement,
        binaryMask,
        1.0,
        edgeBlurVal,
        false
      );
    }
  } 
  else if (state.activeEffect === 'replace') {
    // Generate foreground mask (opaque black on foreground, transparent background)
    const binaryMask = await bodySegmentation.toBinaryMask(
      segmentations,
      { r: 0, g: 0, b: 0, a: 255 }, // foreground color
      { r: 0, g: 0, b: 0, a: 0 },   // background color
      false,
      thresholdVal
    );

    // Create a temporary canvas for the cutout
    const tempCanvas = document.createElement('canvas');
    tempCanvas.width = width;
    tempCanvas.height = height;
    const tempCtx = tempCanvas.getContext('2d');

    // 1. Draw the binary mask
    const maskImage = await maskToImage(binaryMask);
    tempCtx.drawImage(maskImage, 0, 0, width, height);

    // Apply edge blur to the mask to make the cutout edge softer
    if (edgeBlurVal > 0) {
      tempCtx.filter = `blur(${edgeBlurVal}px)`;
      tempCtx.drawImage(tempCanvas, 0, 0);
      tempCtx.filter = 'none';
    }

    // 2. Extract person by using globalCompositeOperation
    tempCtx.globalCompositeOperation = 'source-in';
    tempCtx.drawImage(sourceElement, 0, 0, width, height);

    // 3. Render the background onto target canvas
    ctx.clearRect(0, 0, width, height);
    drawBackground(ctx, width, height);

    // 4. Draw the cutout on top
    ctx.drawImage(tempCanvas, 0, 0);
  } 
  else if (state.activeEffect === 'cutout') {
    // Alpha transparency cutout
    const binaryMask = await bodySegmentation.toBinaryMask(
      segmentations,
      { r: 0, g: 0, b: 0, a: 255 },
      { r: 0, g: 0, b: 0, a: 0 },
      false,
      thresholdVal
    );

    ctx.clearRect(0, 0, width, height);
    
    const tempCanvas = document.createElement('canvas');
    tempCanvas.width = width;
    tempCanvas.height = height;
    const tempCtx = tempCanvas.getContext('2d');

    const maskImage = await maskToImage(binaryMask);
    tempCtx.drawImage(maskImage, 0, 0, width, height);

    if (edgeBlurVal > 0) {
      tempCtx.filter = `blur(${edgeBlurVal}px)`;
      tempCtx.drawImage(tempCanvas, 0, 0);
      tempCtx.filter = 'none';
    }

    tempCtx.globalCompositeOperation = 'source-in';
    tempCtx.drawImage(sourceElement, 0, 0, width, height);

    ctx.drawImage(tempCanvas, 0, 0);
  }
  else if (state.activeEffect === 'parts') {
    const opacityVal = parseFloat(els.partsOpacity.value) / 100.0;
    
    // Create colored part image mask using BodyPix rainbow palette
    const coloredMask = await bodySegmentation.toColoredMask(
      segmentations,
      bodySegmentation.bodyPixMaskValueToRainbowColor,
      { r: 255, g: 255, b: 255, a: 0 } // Background transparent (draw over image)
    );

    // Render it over the image
    await bodySegmentation.drawMask(
      canvasTarget,
      sourceElement,
      coloredMask,
      opacityVal,
      edgeBlurVal,
      false
    );

    // Calculate centroids for whatever parts are detected and render HUD labels
    try {
      const maskData = await segmentations[0].mask.toImageData();
      const data = maskData.data;
      const w = maskData.width;
      const h = maskData.height;

      // Define body part groups matching BodyPix IDs (anatomically labeled)
      const groups = [
        { name: "Face", ids: [0, 1], pixels: [], alignLeft: false },
        { name: "Right Shoulder", ids: [4, 5], pixels: [], alignLeft: true }, // Viewer's Left
        { name: "Left Shoulder", ids: [2, 3], pixels: [], alignLeft: false }, // Viewer's Right
        { name: "Right Forearm", ids: [8, 9], pixels: [], alignLeft: true },
        { name: "Left Forearm", ids: [6, 7], pixels: [], alignLeft: false },
        { name: "Right Hand", ids: [11], pixels: [], alignLeft: true },
        { name: "Left Hand", ids: [10], pixels: [], alignLeft: false },
        { name: "Torso", ids: [12, 13], pixels: [], alignLeft: false },
        { name: "Right Thigh", ids: [16, 17], pixels: [], alignLeft: true },
        { name: "Left Thigh", ids: [14, 15], pixels: [], alignLeft: false },
        { name: "Right Calf", ids: [20, 21], pixels: [], alignLeft: true },
        { name: "Left Calf", ids: [18, 19], pixels: [], alignLeft: false },
        { name: "Right Foot", ids: [23], pixels: [], alignLeft: true },
        { name: "Left Foot", ids: [22], pixels: [], alignLeft: false }
      ];

      // Populate pixels
      for (let y = 0; y < h; y += 4) { // Step by 4 for processing speed
        for (let x = 0; x < w; x += 4) {
          const idx = (y * w + x) * 4;
          const r = data[idx];     // Part ID
          const a = data[idx + 3]; // Alpha / confidence
          if (a > 120) {
            const grp = groups.find(g => g.ids.includes(r));
            if (grp) {
              grp.pixels.push({ x, y });
            }
          }
        }
      }

      const ctxHUD = canvasTarget.getContext('2d');

      // Draw active annotations
      groups.forEach(g => {
        if (g.pixels.length > 25) { // Require a minimum number of detected pixels to filter noise
          let sumX = 0, sumY = 0;
          
          if (g.name.includes("Shoulder")) {
            // For shoulders, use the top 25% of pixels to place the indicator exactly on the joint
            g.pixels.sort((a, b) => a.y - b.y);
            const topCount = Math.max(1, Math.round(g.pixels.length * 0.25));
            for (let i = 0; i < topCount; i++) {
              sumX += g.pixels[i].x;
              sumY += g.pixels[i].y;
            }
            const shX = sumX / topCount;
            const shY = sumY / topCount;
            drawHUDLabel(ctxHUD, g.name, shX, shY, g.alignLeft);
          } else {
            // Otherwise draw at the centroid of the part
            g.pixels.forEach(p => { sumX += p.x; sumY += p.y; });
            const cX = sumX / g.pixels.length;
            const cY = sumY / g.pixels.length;
            drawHUDLabel(ctxHUD, g.name, cX, cY, g.alignLeft);
          }
        }
      });
    } catch (e) {
      console.error("Failed to compute HUD annotations:", e);
    }
  }
}

// Draw the selected background replacement
function drawBackground(ctx, w, h) {
  if (state.activeBgType === 'gradient-purple') {
    const grad = ctx.createLinearGradient(0, 0, w, h);
    grad.addColorStop(0, '#667eea');
    grad.addColorStop(1, '#764ba2');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
  } else if (state.activeBgType === 'gradient-sunset') {
    const grad = ctx.createLinearGradient(0, 0, w, h);
    grad.addColorStop(0, '#f6d365');
    grad.addColorStop(1, '#fda085');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
  } else if (state.activeBgType === 'gradient-cyber') {
    const grad = ctx.createLinearGradient(0, 0, w, h);
    grad.addColorStop(0, '#00f2fe');
    grad.addColorStop(1, '#4facfe');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
  } else if (state.activeBgType === 'solid-black') {
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, w, h);
  } else if (state.activeBgType === 'custom' && state.customBgImage) {
    // Draw and cover
    const imgRatio = state.customBgImage.width / state.customBgImage.height;
    const canvasRatio = w / h;
    let dx = 0, dy = 0, dWidth = w, dHeight = h;

    if (imgRatio > canvasRatio) {
      dWidth = h * imgRatio;
      dx = (w - dWidth) / 2;
    } else {
      dHeight = w / imgRatio;
      dy = (h - dHeight) / 2;
    }
    ctx.drawImage(state.customBgImage, dx, dy, dWidth, dHeight);
  }
}

// Convert mask ImageData to HTMLImageElement for canvas filters
function maskToImage(maskImageData) {
  return new Promise((resolve) => {
    const canvas = document.createElement('canvas');
    canvas.width = maskImageData.width;
    canvas.height = maskImageData.height;
    const ctx = canvas.getContext('2d');
    ctx.putImageData(maskImageData, 0, 0);
    
    const img = new Image();
    img.onload = () => resolve(img);
    img.src = canvas.toDataURL();
  });
}

function hexToRgb(hex) {
  const result = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex);
  return result ? {
    r: parseInt(result[1], 16),
    g: parseInt(result[2], 16),
    b: parseInt(result[3], 16)
  } : { r: 99, g: 102, b: 241 };
}

// Trigger re-rendering of active static image
function triggerRender() {
  if (state.activeMode === 'image' && state.currentImage) {
    processFrame(state.currentImage);
  }
}

// --- Webcam Streaming loop ---
async function startWebcam() {
  try {
    state.webcamStream = await navigator.mediaDevices.getUserMedia({
      video: { width: 640, height: 480, facingMode: 'user' },
      audio: false
    });
    els.video.srcObject = state.webcamStream;
    await els.video.play();
    
    // Hide dropzone/image components, show canvas
    els.dropZone.classList.add('hidden');
    els.canvasContainer.classList.remove('hidden');
    
    state.compareMode = false;
    els.btnToggleCompare.classList.add('hidden'); // disable split-view on camera to maintain performance

    const renderLoop = async () => {
      if (state.activeMode !== 'camera') return;
      await processFrame(els.video);
      state.animationId = requestAnimationFrame(renderLoop);
    };
    
    state.animationId = requestAnimationFrame(renderLoop);
  } catch (err) {
    console.error('Camera access denied:', err);
    alert('Webcam access was denied. Reverting to Image Mode.');
    switchMode('image');
  }
}

function stopWebcam() {
  if (state.animationId) {
    cancelAnimationFrame(state.animationId);
    state.animationId = null;
  }
  if (state.webcamStream) {
    state.webcamStream.getTracks().forEach(track => track.stop());
    state.webcamStream = null;
  }
  els.video.pause();
  els.video.srcObject = null;
  els.btnToggleCompare.classList.remove('hidden');
}

// --- UI Logic & Events ---

function switchMode(mode) {
  if (state.activeMode === mode) return;
  state.activeMode = mode;

  if (mode === 'camera') {
    els.modeCamera.classList.add('active');
    els.modeImage.classList.remove('active');
    startWebcam();
  } else {
    els.modeImage.classList.add('active');
    els.modeCamera.classList.remove('active');
    stopWebcam();
    
    if (state.currentImage) {
      els.dropZone.classList.add('hidden');
      els.canvasContainer.classList.remove('hidden');
      triggerRender();
    } else {
      els.dropZone.classList.remove('hidden');
      els.canvasContainer.classList.add('hidden');
    }
  }
}

// Event Listeners setup
function initEvents() {
  // Mode tabs
  els.modeImage.addEventListener('click', () => switchMode('image'));
  els.modeCamera.addEventListener('click', () => switchMode('camera'));

  // Drag and Drop
  els.dropZone.addEventListener('click', () => els.fileInput.click());
  els.fileInput.addEventListener('change', handleFileSelect);
  
  els.dropZone.addEventListener('dragover', (e) => {
    e.preventDefault();
    els.dropZone.classList.add('dragover');
  });
  
  els.dropZone.addEventListener('dragleave', () => {
    els.dropZone.classList.remove('dragover');
  });
  
  els.dropZone.addEventListener('drop', (e) => {
    e.preventDefault();
    els.dropZone.classList.remove('dragover');
    if (e.dataTransfer.files.length > 0) {
      loadImageFile(e.dataTransfer.files[0]);
    }
  });

  // Model switch
  els.modelSelect.addEventListener('change', (e) => {
    state.modelName = e.target.value;
    loadModel().then(triggerRender);
  });

  // Effect switching
  els.effectTabs.forEach(tab => {
    tab.addEventListener('click', (e) => {
      const btn = e.target.closest('.effect-tab');
      els.effectTabs.forEach(t => t.classList.remove('active'));
      btn.classList.add('active');
      
      state.activeEffect = btn.dataset.effect;
      
      // Hide all panels
      els.controlsBlur.classList.remove('active');
      els.controlsMask.classList.remove('active');
      els.controlsReplace.classList.remove('active');
      els.controlsCutout.classList.remove('active');
      els.controlsParts.classList.remove('active');
      
      // Show matching panel
      if (state.activeEffect === 'blur') els.controlsBlur.classList.add('active');
      if (state.activeEffect === 'mask') els.controlsMask.classList.add('active');
      if (state.activeEffect === 'replace') els.controlsReplace.classList.add('active');
      if (state.activeEffect === 'cutout') els.controlsCutout.classList.add('active');
      if (state.activeEffect === 'parts') {
        els.controlsParts.classList.add('active');
        if (state.modelName !== 'BodyPix') {
          state.modelName = 'BodyPix';
          els.modelSelect.value = 'BodyPix';
          loadModel().then(triggerRender);
          return;
        }
      }
      
      triggerRender();
    });
  });

  // Parameter controls real-time update
  els.blurAmount.addEventListener('input', (e) => {
    els.valBlurAmount.textContent = `${e.target.value}px`;
    triggerRender();
  });
  
  els.maskColor.addEventListener('input', triggerRender);
  
  els.maskOpacity.addEventListener('input', (e) => {
    els.valMaskOpacity.textContent = `${e.target.value}%`;
    triggerRender();
  });
  
  els.maskPixelate.addEventListener('change', triggerRender);
  
  els.partsOpacity.addEventListener('input', (e) => {
    els.valPartsOpacity.textContent = `${e.target.value}%`;
    triggerRender();
  });
  
  els.threshold.addEventListener('input', (e) => {
    els.valThreshold.textContent = parseFloat(e.target.value).toFixed(2);
    triggerRender();
  });
  
  els.edgeBlur.addEventListener('input', (e) => {
    els.valEdgeBlur.textContent = `${e.target.value}px`;
    triggerRender();
  });

  // Split-screen toggle
  els.btnToggleCompare.addEventListener('click', () => {
    state.compareMode = !state.compareMode;
    els.btnToggleCompare.classList.toggle('active', state.compareMode);
    triggerRender();
  });

  // Background Replace selection
  els.bgOptions.forEach(opt => {
    opt.addEventListener('click', () => {
      els.bgOptions.forEach(o => o.classList.remove('active'));
      opt.classList.add('active');
      state.activeBgType = opt.dataset.bg;
      triggerRender();
    });
  });

  els.btnCustomBg.addEventListener('click', (e) => {
    if (e.target !== els.customBgInput) {
      els.customBgInput.click();
    }
  });

  els.customBgInput.addEventListener('change', (e) => {
    if (e.target.files.length > 0) {
      const reader = new FileReader();
      reader.onload = (event) => {
        const img = new Image();
        img.onload = () => {
          state.customBgImage = img;
          state.activeBgType = 'custom';
          
          els.bgOptions.forEach(o => o.classList.remove('active'));
          els.btnCustomBg.classList.add('active');
          triggerRender();
        };
        img.src = event.target.result;
      };
      reader.readAsDataURL(e.target.files[0]);
    }
  });

  // Download Output
  els.btnDownload.addEventListener('click', () => {
    const link = document.createElement('a');
    link.download = `segmented-output-${Date.now()}.png`;
    link.href = els.canvas.toDataURL('image/png');
    link.click();
  });
}

function handleFileSelect(e) {
  if (e.target.files.length > 0) {
    loadImageFile(e.target.files[0]);
  }
}

function loadImageFile(file) {
  showLoader('Importing image...');
  const reader = new FileReader();
  
  reader.onload = (event) => {
    const img = new Image();
    img.onload = () => {
      state.currentImage = img;
      
      els.dropZone.classList.add('hidden');
      els.canvasContainer.classList.remove('hidden');
      
      hideLoader();
      triggerRender();
    };
    img.src = event.target.result;
  };
  
  reader.readAsDataURL(file);
}

// Draw sci-fi style HUD text labels for identified points
function drawHUDLabel(ctx, text, x, y, alignLeft = true) {
  ctx.save();
  
  // 1. Draw Target Dot
  ctx.fillStyle = '#6366f1';
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(x, y, 4, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Glow ring around target
  ctx.strokeStyle = 'rgba(99, 102, 241, 0.4)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(x, y, 8, 0, Math.PI * 2);
  ctx.stroke();

  // 2. Draw Leader lines
  const lineLength = 40;
  const targetX = alignLeft ? x - lineLength : x + lineLength;
  const targetY = y - 30;

  ctx.strokeStyle = 'rgba(255, 255, 255, 0.6)';
  ctx.lineWidth = 1.5;
  ctx.setLineDash([3, 3]);
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(targetX, targetY);
  ctx.lineTo(targetX + (alignLeft ? -20 : 20), targetY);
  ctx.stroke();
  ctx.setLineDash([]); // Reset dash

  // 3. Draw capsule label box
  const boxWidth = 100;
  const boxHeight = 26;
  const boxX = alignLeft ? targetX - 20 - boxWidth : targetX + 20;
  const boxY = targetY - boxHeight / 2;

  // Draw pill shape background
  ctx.fillStyle = 'rgba(10, 10, 15, 0.85)';
  ctx.strokeStyle = 'rgba(99, 102, 241, 0.6)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.roundRect(boxX, boxY, boxWidth, boxHeight, 6);
  ctx.fill();
  ctx.stroke();

  // 4. Draw Label Text
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 11px Outfit, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, boxX + boxWidth / 2, boxY + boxHeight / 2);

  ctx.restore();
}

// Start Everything
async function init() {
  initEvents();
  await loadModel();
}

init();
