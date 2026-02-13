import { PostCard } from "./PostCard";

export function PostGrid({ items, onPostClick }) {
  return (
    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-4 lg:gap-5">
      {items.map(
        ({
          it,
          img,
          platform,
          avatarUrl,
          displayName,
          captionDisplay,
          likesCount,
          commentsCount,
          dt,
          alt,
        }) => (
          <PostCard
            key={it.id}
            img={img}
            platform={platform}
            avatarUrl={avatarUrl}
            displayName={displayName}
            captionDisplay={captionDisplay}
            likesCount={likesCount}
            commentsCount={commentsCount}
            dt={dt}
            alt={alt}
            mediaStatus={it.mediaStatus}
            onClick={() => onPostClick(it)}
          />
        ),
      )}
    </div>
  );
}
