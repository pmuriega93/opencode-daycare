import Link from "next/link";
import { Avatar } from "@/components/ui/Avatar";
import { Card } from "@/components/ui/Card";
import { Chip } from "@/components/ui/Chip";
import { PhotoPlaceholder } from "@/components/ui/PhotoPlaceholder";
import {
  IconComment,
  IconHeart,
  IconMegaphone,
  IconPhoto,
} from "@/components/ui/Icons";
import {
  formatPostTime,
  postTitle,
  recipientLabel,
} from "@/lib/posts";
import type { FeedPost } from "@/lib/types/feed";

type PostCardProps = {
  post: FeedPost;
  currentUserId: string;
  timeZone: string;
};

export function PostCard({ post, currentUserId, timeZone }: PostCardProps) {
  const kid = post.kids[0] ?? null;
  const author =
    post.authorId === currentUserId
      ? "publicado por vos"
      : `por ${post.authorName}`;
  const photo = post.photos[0];

  return (
    <Card padding="20px 22px">
      <div className="mb-[14px] flex items-center gap-3">
        {kid ? (
          <Avatar
            initial={kid.initial}
            bg={kid.avatarBg}
            textColor={kid.avatarText}
            size={44}
          />
        ) : (
          <Avatar bg="#CCD8F4" textColor="#4E72C8" size={44}>
            <IconMegaphone size={20} />
          </Avatar>
        )}
        <div className="flex-1">
          <div className="font-fredoka text-[16.5px] font-semibold text-text">
            {postTitle(post)}
          </div>
          <div className="text-[12.5px] text-muted-2">
            {formatPostTime(post.publishedAt, timeZone)} · {author}
          </div>
        </div>
        <Chip type={post.type} />
      </div>

      <div className="mb-[10px] text-[12.5px] text-muted-2">
        Para: {recipientLabel(post)}
      </div>

      <p className="m-0 text-[15.5px] leading-[1.55] text-text-2">{post.body}</p>

      {photo ? (
        <Link href={`/fotos/${post.id}`} className="mt-[14px] block">
          {photo.url ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={photo.url}
              alt={photo.alt}
              width={photo.width ?? undefined}
              height={photo.height ?? undefined}
              className="h-[200px] w-full rounded-[16px] object-cover"
            />
          ) : (
            <PhotoPlaceholder height={200}>
              <IconPhoto size={30} />
              <span className="text-[13.5px]">{photo.alt}</span>
            </PhotoPlaceholder>
          )}
        </Link>
      ) : null}

      <div className="mt-[16px] flex items-center gap-[18px] border-t border-[#F0E6D8] pt-[14px]">
        <span className="flex items-center gap-[7px] text-[14px] font-bold text-accent-3">
          <IconHeart size={19} fill="#E0654A" />0
        </span>
        <Link
          href={`/publicaciones/${post.id}`}
          className="flex items-center gap-[7px] text-[14px] font-bold text-muted"
        >
          <IconComment size={18} />0
        </Link>
        <span className="flex-1" />
        <Link
          href="/crear-publicacion"
          className="text-[14px] font-extrabold text-accent-2"
        >
          Editar
        </Link>
      </div>
    </Card>
  );
}
