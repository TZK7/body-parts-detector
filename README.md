# Segmentify: Body Segmentation Studio

A state-of-the-art client-side body segmentation web application powered by **TensorFlow.js** and **MediaPipe**. 

Since all image processing runs entirely in your browser using local GPU hardware acceleration (WebGL), your media remains 100% private and never leaves your computer.

---

## Features

- **Double Model Support**:
  - *MediaPipe Selfie Segmentation*: Fast, lightweight, and incredibly precise for portrait photos/videos.
  - *BodyPix*: Complete body-part detail and multi-person tracking support.
- **Visual Effects**:
  - *Background Blur (Bokeh)*: Smooth background lens blur.
  - *Mask Overlay*: Color tinting with adjustable alpha blending.
  - *Custom Backgrounds*: Swap your background with solid colors, preset gradients, or custom uploaded photos.
  - *Alpha Cutout*: Create transparent PNGs instantly.
- **Split Screen Mode**: Compare original vs. segmented frame side-by-side.
- **Dual Inputs**:
  - Load images locally from your PC via Drag & Drop.
  - Live webcam stream segmentation.

---

## How to Run

Because this is a static client-side web application, you do not need to install complex Python environments or Node packages to run it.

### Option 1: Simple Double-Click (Recommended for quick testing)
Double-click the `index.html` file to open it in your browser of choice (Chrome, Edge, Firefox, or Safari).

### Option 2: Live Server (Recommended for Webcam Mode)
For security reasons, some modern browsers block webcam access (`getUserMedia`) when files are loaded directly via `file://` protocols. To use the camera mode, serve the app locally using a lightweight server:

- **Using Python**:
  ```bash
  python -m http.server 8000
  ```
  Then navigate to `http://localhost:8000` in your web browser.

- **Using Node (npx)**:
  ```bash
  npx serve .
  ```
  Then navigate to the URL provided in your console.
