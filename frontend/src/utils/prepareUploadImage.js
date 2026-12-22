import { imageDimensions } from "../menu/imageDimensions.js";

const DEFAULT_MAX_BYTES = 5 * 1024 * 1024;
const DEFAULT_MAX_PIXELS = 20_000_000;
const DEFAULT_MAX_DIMENSION = 1920;

function readAsDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ""));
    reader.onerror = () => reject(new Error("Không thể đọc tệp ảnh."));
    reader.readAsDataURL(blob);
  });
}

function loadImageElement(file) {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error("Trình duyệt không giải mã được tệp ảnh này."));
    };
    img.src = objectUrl;
  });
}

function canvasToBlob(canvas, type, quality) {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob && blob.size > 0) resolve(blob);
        else reject(new Error("Không thể chuyển đổi định dạng ảnh."));
      },
      type,
      quality,
    );
  });
}

function stripExtension(name) {
  const base = String(name || "image").replace(/\.[^.]+$/, "").replace(/[^A-Za-z0-9_-]/g, "_");
  return base.slice(0, 60) || "image";
}

/**
 * Accepts any browser-decodable image (JPG, PNG, WebP, AVIF, GIF, BMP, EXIF-rotated phone photos, >5MB photos)
 * and guarantees a clean JPEG/PNG File within backend byte & pixel limits.
 */
export async function prepareUploadImage(
  file,
  {
    maxBytes = DEFAULT_MAX_BYTES,
    maxPixels = DEFAULT_MAX_PIXELS,
    maxDimension = DEFAULT_MAX_DIMENSION,
  } = {},
) {
  if (!file || file.size === 0) {
    throw new Error("Tệp ảnh rỗng hoặc không hợp lệ.");
  }

  // Fast path: already a clean JPG/PNG within byte & header limits
  if (["image/jpeg", "image/png"].includes(file.type) && file.size <= maxBytes) {
    try {
      const buffer = await file.arrayBuffer();
      const header = imageDimensions(buffer, file.type);
      const bitmap = await createImageBitmap(file);
      const pixels = bitmap.width * bitmap.height;
      bitmap.close();
      if (pixels > 0 && pixels === header.width * header.height && pixels <= maxPixels) {
        const dataUrl = await readAsDataUrl(file);
        return { file, dataUrl };
      }
    } catch {
      // Fall through to canvas normalization (handles EXIF-rotated JPEGs, non-standard headers, etc.)
    }
  }

  // Universal fallback: decode via browser (supports WebP, AVIF, GIF, BMP, EXIF-rotated JPEG, huge photos)
  let source = null;
  let width = 0;
  let height = 0;
  let closeBitmap = false;
  try {
    source = await createImageBitmap(file);
    width = source.width;
    height = source.height;
    closeBitmap = true;
  } catch {
    source = await loadImageElement(file);
    width = source.naturalWidth || source.width;
    height = source.naturalHeight || source.height;
  }

  if (!width || !height) {
    if (closeBitmap && source?.close) source.close();
    throw new Error("Tệp không phải là ảnh hợp lệ. Vui lòng chọn ảnh JPG, PNG hoặc WebP.");
  }

  const maxSide = Math.max(width, height);
  let targetW = width;
  let targetH = height;
  if (maxSide > maxDimension) {
    const scale = maxDimension / maxSide;
    targetW = Math.max(1, Math.round(width * scale));
    targetH = Math.max(1, Math.round(height * scale));
  }
  if (targetW * targetH > maxPixels) {
    const scale = Math.sqrt(maxPixels / (targetW * targetH)) * 0.96;
    targetW = Math.max(1, Math.floor(targetW * scale));
    targetH = Math.max(1, Math.floor(targetH * scale));
  }

  const canvas = document.createElement("canvas");
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    if (closeBitmap && source?.close) source.close();
    throw new Error("Trình duyệt không hỗ trợ xử lý ảnh.");
  }

  // White background when converting transparent WebP/PNG to JPEG
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, targetW, targetH);
  ctx.drawImage(source, 0, 0, targetW, targetH);
  if (closeBitmap && source?.close) source.close();

  const qualities = [0.92, 0.84, 0.72, 0.6];
  let blob = null;
  for (const quality of qualities) {
    const candidate = await canvasToBlob(canvas, "image/jpeg", quality);
    blob = candidate;
    if (candidate.size <= maxBytes) break;
  }

  if (!blob || blob.size > maxBytes) {
    throw new Error("Ảnh quá lớn (vượt quá 5 MB ngay cả sau khi nén). Vui lòng chọn ảnh nhỏ hơn.");
  }

  const normalizedFile = new File([blob], `${stripExtension(file.name)}.jpg`, {
    type: "image/jpeg",
    lastModified: Date.now(),
  });
  const dataUrl = await readAsDataUrl(normalizedFile);
  return { file: normalizedFile, dataUrl };
}
