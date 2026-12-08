// Live camera (camera-only rule), with a photo-picker fallback used only for testing.

let stream = null;

export async function startCamera(video) {
  if (!window.isSecureContext) throw new Error('Camera needs a secure (https) page.');
  if (!navigator.mediaDevices?.getUserMedia) throw new Error('This browser has no camera access (getUserMedia missing).');
  stream = await navigator.mediaDevices.getUserMedia({
    video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 1280 } },
    audio: false,
  });
  video.setAttribute('playsinline', '');
  video.muted = true;
  video.srcObject = stream;
  await video.play();
  return stream;
}

export function stopCamera(video) {
  stream?.getTracks().forEach((t) => t.stop());
  stream = null;
  video.srcObject = null;
}

function squareCrop(source, w, h, max = 1024) {
  const s = Math.min(w, h);
  const c = document.createElement('canvas');
  c.width = c.height = Math.min(s, max);
  c.getContext('2d').drawImage(source, (w - s) / 2, (h - s) / 2, s, s, 0, 0, c.width, c.height);
  return c;
}

export function grabFrame(video) {
  return squareCrop(video, video.videoWidth, video.videoHeight);
}

export function fileToCanvas(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); resolve(squareCrop(img, img.naturalWidth, img.naturalHeight)); };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Could not read that image.')); };
    img.src = url;
  });
}
