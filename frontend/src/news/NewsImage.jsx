import { useEffect, useState } from "react";
import { safeNewsImage } from "./newsApi.js";

const CURATED_NEWS_COVERS = [
  "/images/home-coffee-hero.jpg",
  "/images/cafe-interior.jpg",
  "/images/iced-coffee.jpg",
  "/images/latte.jpg",
  "/images/story-barista.jpg",
  "/images/story-drinks.jpg",
  "/images/story-space.jpg",
  "/images/news-journal.jpg",
];

export function fallbackNewsCover(seed = "") {
  const text = String(seed).toLowerCase();
  if (text.includes("combo") || text.includes("bánh") || text.includes("sáng")) return "/images/home-coffee-hero.jpg";
  if (text.includes("qr") || text.includes("quy trình") || text.includes("phục vụ") || text.includes("ca")) return "/images/cafe-interior.jpg";
  if (text.includes("cold brew") || text.includes("mùa đông") || text.includes("ủ lạnh") || text.includes("cam")) return "/images/iced-coffee.jpg";
  if (text.includes("latte") || text.includes("barista") || text.includes("pha")) return "/images/story-barista.jpg";
  if (text.includes("không gian") || text.includes("bàn")) return "/images/story-space.jpg";
  if (text.includes("trà") || text.includes("matcha") || text.includes("ưu đãi")) return "/images/story-drinks.jpg";
  let hash = 0;
  for (let i = 0; i < text.length; i += 1) {
    hash = ((hash << 5) - hash + text.charCodeAt(i)) | 0;
  }
  return CURATED_NEWS_COVERS[Math.abs(hash) % CURATED_NEWS_COVERS.length];
}

export default function NewsImage(props) {
  // Discard prior private blobs immediately on any source/account change.
  return <ScopedImage key={`${props.authorization}:${props.url}:${props.fallbackSeed ?? ""}`} {...props} />;
}

function ScopedImage({ url, request, alt = "", className = "", fallbackSeed = "" }) {
  const safe = safeNewsImage(url);
  const privateImage = safe?.startsWith("/api/");
  const [image, setImage] = useState(privateImage ? null : safe);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!privateImage) return;
    const controller = new AbortController();
    let blobUrl;
    async function load() {
      try {
        const response = await request(safe.slice("/api/v1/news".length), { signal: controller.signal, asResponse: true });
        if (!["image/png", "image/jpeg"].includes(response.headers.get("Content-Type")?.split(";")[0])) throw new Error("Image unavailable");
        const blob = await response.blob();
        if (controller.signal.aborted) return;
        blobUrl = URL.createObjectURL(blob);
        setImage(blobUrl);
      } catch {
        if (!controller.signal.aborted) setFailed(true);
      }
    }
    void load();
    return () => {
      controller.abort();
      if (blobUrl) URL.revokeObjectURL(blobUrl);
    };
  }, [request, privateImage, safe]);

  if (!image || failed) {
    const cover = fallbackNewsCover(fallbackSeed || alt);
    return (
      <img
        src={cover}
        alt={alt}
        className={`news-curated-cover ${className}`.trim()}
        loading="lazy"
      />
    );
  }
  return <img src={image} alt={alt} className={className} loading="lazy" referrerPolicy="no-referrer" onError={() => setFailed(true)} />;
}
