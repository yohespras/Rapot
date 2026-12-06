export interface CompressImageOptions {
  maxWidth?: number;
  maxHeight?: number;
  quality?: number;
  fillBackgroundColor?: string;
}

/**
 * Resize and compress a user-selected image File into a compact JPEG data URL
 * so it stays safely within Firestore document size limits.
 */
export async function compressImageFile(
  file: File,
  options: CompressImageOptions = {}
): Promise<string> {
  const {
    maxWidth = 720,
    maxHeight = 540,
    quality = 0.78,
    fillBackgroundColor = '#FFFFFF',
  } = options;

  const rawDataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') resolve(reader.result);
      else reject(new Error('Gagal membaca file gambar.'));
    };
    reader.onerror = () => reject(new Error('Gagal membaca file gambar.'));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('Format gambar tidak valid atau rusak.'));
    image.src = rawDataUrl;
  });

  const ratio = Math.min(maxWidth / img.width, maxHeight / img.height, 1);
  const targetWidth = Math.max(1, Math.round(img.width * ratio));
  const targetHeight = Math.max(1, Math.round(img.height * ratio));

  const canvas = document.createElement('canvas');
  canvas.width = targetWidth;
  canvas.height = targetHeight;

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Browser tidak mendukung pemrosesan gambar.');
  }

  ctx.fillStyle = fillBackgroundColor;
  ctx.fillRect(0, 0, targetWidth, targetHeight);
  ctx.drawImage(img, 0, 0, targetWidth, targetHeight);

  let output = canvas.toDataURL('image/jpeg', quality);
  // If still large (> 240KB chars), step down quality gently
  if (output.length > 240000) {
    output = canvas.toDataURL('image/jpeg', 0.62);
  }
  return output;
}

/**
 * Resize a custom logo file into a crisp square transparent PNG data URL
 * suitable for app branding, browser favicon, and jsPDF report exports.
 */
export async function compressLogoFile(file: File): Promise<string> {
  const rawDataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') resolve(reader.result);
      else reject(new Error('Gagal membaca file logo.'));
    };
    reader.onerror = () => reject(new Error('Gagal membaca file logo.'));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () =>
      reject(new Error('Format logo tidak didukung atau file rusak.'));
    image.src = rawDataUrl;
  });

  const maxSide = 256;
  const ratio = Math.min(maxSide / img.width, maxSide / img.height, 1);
  const drawW = Math.max(1, Math.round(img.width * ratio));
  const drawH = Math.max(1, Math.round(img.height * ratio));
  const canvasSide = Math.max(drawW, drawH, 64);

  const canvas = document.createElement('canvas');
  canvas.width = canvasSide;
  canvas.height = canvasSide;

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Browser tidak mendukung pemrosesan gambar.');
  }

  ctx.clearRect(0, 0, canvasSide, canvasSide);
  const offsetX = Math.round((canvasSide - drawW) / 2);
  const offsetY = Math.round((canvasSide - drawH) / 2);
  ctx.drawImage(img, offsetX, offsetY, drawW, drawH);

  let output = canvas.toDataURL('image/png');
  if (output.length > 220000) {
    const compactCanvas = document.createElement('canvas');
    compactCanvas.width = 160;
    compactCanvas.height = 160;
    const compactCtx = compactCanvas.getContext('2d');
    if (compactCtx) {
      compactCtx.clearRect(0, 0, 160, 160);
      compactCtx.drawImage(canvas, 0, 0, 160, 160);
      output = compactCanvas.toDataURL('image/png');
    }
  }
  return output;
}

export interface RedBackgroundCheckResult {
  looksRed: boolean;
  message: string;
}

/**
 * Checks edge pixels near top corners of a 4x6 pas photo to verify whether
 * the backdrop appears red (studio red variations included).
 */
export async function checkRedBackgroundPhoto(
  dataUrl: string
): Promise<RedBackgroundCheckResult> {
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error('Gambar tidak valid'));
      image.src = dataUrl;
    });

    const w = 60;
    const h = 80;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return { looksRed: true, message: 'Pas photo tersimpan.' };
    }
    ctx.drawImage(img, 0, 0, w, h);

    // Sample top-left, top-right, and upper-side margins (avoid center hair/head)
    const sampleCoords: Array<[number, number]> = [
      [4, 4],
      [8, 6],
      [4, 16],
      [w - 5, 4],
      [w - 9, 6],
      [w - 5, 16],
      [14, 3],
      [w - 15, 3],
    ];

    let redSamples = 0;
    for (const [x, y] of sampleCoords) {
      const pixel = ctx.getImageData(x, y, 1, 1).data;
      const r = pixel[0];
      const g = pixel[1];
      const b = pixel[2];
      if (r >= 95 && r - g >= 35 && r - b >= 35) {
        redSamples++;
      }
    }

    if (redSamples >= 4) {
      return {
        looksRed: true,
        message: 'Terverifikasi: Pas Photo 4x6 berlatar belakang merah.',
      };
    }

    return {
      looksRed: false,
      message:
        'Peringatan: Warna tepi foto terdeteksi belum dominan merah. Pastikan pas photo 4x6 menggunakan background merah resmi.',
    };
  } catch {
    return {
      looksRed: true,
      message: 'Pas photo 4x6 tersimpan.',
    };
  }
}
