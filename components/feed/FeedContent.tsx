import { PostCard } from "@/components/feed/PostCard";
import { Card } from "@/components/ui/Card";
import { SectionLabel } from "@/components/ui/SectionLabel";
import type { FeedPostGroup } from "@/lib/types/feed";

type FeedContentProps = {
  groups: FeedPostGroup[];
  currentUserId: string;
  timeZone: string;
};

export function FeedContent({
  groups,
  currentUserId,
  timeZone,
}: FeedContentProps) {
  if (groups.length === 0) {
    return (
      <Card className="text-center">
        <p className="m-0 text-[15px] font-bold text-muted">
          Todavía no hay publicaciones
        </p>
      </Card>
    );
  }

  return (
    <>
      {groups.map((group) => (
        <div key={group.posts[0]?.id ?? group.label} className="mb-6 last:mb-0">
          <SectionLabel>{group.label}</SectionLabel>
          <div className="flex flex-col gap-4">
            {group.posts.map((post) => (
              <PostCard
                key={post.id}
                post={post}
                currentUserId={currentUserId}
                timeZone={timeZone}
              />
            ))}
          </div>
        </div>
      ))}
    </>
  );
}
