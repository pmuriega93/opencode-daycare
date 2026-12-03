import type { SupabaseClient } from "@supabase/supabase-js";
import {
  MAX_PHOTO_BYTES,
  PHOTO_JPEG_QUALITY,
  PHOTO_MAX_SIDE,
  POST_PHOTOS_BUCKET,
} from "@/lib/posts";

export type PreparedPhoto = {
  file: File;
  previewUrl: string;
  width: number;
  height: number;
};

const INVALID_IMAGE_MESSAGE = "La imagen no es válida o supera los 8 MB.";
const UNSUPPORTED_FORMAT_MESSAGE =
  "Ese formato de imagen no es compatible. Probá con JPG, PNG o WebP.";
const UPLOAD_ERROR_MESSAGE = "No pudimos subir las fotos. Intentá de nuevo.";

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("image decode failed"));
    image.src = url;
  });
}

async function decode(
  file: File,
): Promise<{ source: CanvasImageSource; width: number; height: number; cleanup: () => void }> {
  if (typeof createImageBitmap === "function") {
    try {
      const bitmap = await createImageBitmap(file, {
        imageOrientation: "from-image",
      });
      return {
        source: bitmap,
        width: bitmap.width,
        height: bitmap.height,
        cleanup: () => bitmap.close(),
      };
    } catch {
      // Algunos navegadores no decodifican ciertos formatos con
      // createImageBitmap; se intenta el fallback con <img>.
    }
  }

  const objectUrl = URL.createObjectURL(file);

  try {
    const image = await loadImage(objectUrl);
    return {
      source: image,
      width: image.naturalWidth,
      height: image.naturalHeight,
      cleanup: () => URL.revokeObjectURL(objectUrl),
    };
  } catch {
    URL.revokeObjectURL(objectUrl);
    throw new Error(UNSUPPORTED_FORMAT_MESSAGE);
  }
}

function jpegFileName(name: string): string {
  const base = name.trim().replace(/\.[^.]+$/, "") || "photo";
  return `${base}.jpg`;
}

/**
 * Valida la imagen, la reencodea a JPEG (lado mayor ≤ 1600 px, fondo blanco)
 * y devuelve el `File` final con su preview. El reencode elimina EXIF/GPS.
 *
 * Browser-only: usa `createImageBitmap`, `canvas` y object URLs.
 */
export async function preparePostPhoto(file: File): Promise<PreparedPhoto> {
  if (!file.type.startsWith("image/") || file.size > MAX_PHOTO_BYTES) {
    throw new Error(INVALID_IMAGE_MESSAGE);
  }

  const decoded = await decode(file);

  try {
    const scale = Math.min(
      1,
      PHOTO_MAX_SIDE / Math.max(decoded.width, decoded.height),
    );
    const width = Math.max(1, Math.round(decoded.width * scale));
    const height = Math.max(1, Math.round(decoded.height * scale));

    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;

    const context = canvas.getContext("2d");
    if (!context) throw new Error(UNSUPPORTED_FORMAT_MESSAGE);

    context.fillStyle = "#FFFFFF";
    context.fillRect(0, 0, width, height);
    context.drawImage(decoded.source, 0, 0, width, height);

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/jpeg", PHOTO_JPEG_QUALITY),
    );

    if (!blob) throw new Error(UNSUPPORTED_FORMAT_MESSAGE);

    const prepared = new File([blob], jpegFileName(file.name), {
      type: "image/jpeg",
      lastModified: Date.now(),
    });

    return {
      file: prepared,
      previewUrl: URL.createObjectURL(prepared),
      width,
      height,
    };
  } finally {
    decoded.cleanup();
  }
}

/**
 * Sube el JPEG a `{daycare_id}/{post_id}/{uuid}.jpg` en el bucket privado.
 * La política de Storage valida el prefijo de la guardería.
 */
export async function uploadPostPhoto(
  supabase: SupabaseClient,
  daycareId: string,
  postId: string,
  photo: PreparedPhoto,
): Promise<{ path: string; width: number; height: number }> {
  const path = `${daycareId}/${postId}/${crypto.randomUUID()}.jpg`;

  const { error } = await supabase.storage
    .from(POST_PHOTOS_BUCKET)
    .upload(path, photo.file, {
      contentType: "image/jpeg",
      upsert: false,
    });

  if (error) throw new Error(UPLOAD_ERROR_MESSAGE);

  return { path, width: photo.width, height: photo.height };
}
