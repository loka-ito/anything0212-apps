export function ThumbnailGallery({ thumbnails = [] }) {
  const thumbsWrapperWidthClass = "w-[420px] min-w-[420px] max-w-[420px]";

  return (
    <div className={`overflow-x-auto ${thumbsWrapperWidthClass}`}>
      <div className="flex flex-nowrap gap-1">
        {thumbnails.map((url, i) => (
          <img
            key={i}
            src={url}
            alt={`thumb${i}`}
            className="w-20 h-20 rounded object-cover border border-[#E5E7EB]"
          />
        ))}
      </div>
    </div>
  );
}
