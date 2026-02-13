import { useState } from "react";

export function SmartSquareThumbnail({ src, alt }) {
  const [fit, setFit] = useState("cover");

  const handleLoad = (e) => {
    const imgEl = e.currentTarget;
    const w = Number(imgEl?.naturalWidth || 0);
    const h = Number(imgEl?.naturalHeight || 0);
    setFit(w > h ? "contain" : "cover");
  };

  const handleError = () => setFit("contain");

  const fitClass = fit === "cover" ? "object-cover" : "object-contain";

  return (
    <div className="relative w-full aspect-square overflow-hidden p-0 m-0 bg-[#111827] leading-[0]">
      <img
        src={src}
        alt={alt}
        loading="lazy"
        onLoad={handleLoad}
        onError={handleError}
        className={`absolute inset-0 w-full h-full block ${fitClass} object-center`}
      />
    </div>
  );
}
