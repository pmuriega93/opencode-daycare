import { Suspense } from "react";
import { connection } from "next/server";
import { StaffLayout } from "@/components/layout/StaffLayout";
import { PageHeader } from "@/components/ui/PageHeader";
import { FeedComposer } from "@/components/feed/FeedComposer";
import { FeedContent } from "@/components/feed/FeedContent";
import { getCurrentProfile } from "@/lib/auth-server";
import { groupPostsByDay } from "@/lib/posts";
import { getComposerData, getFeedPosts } from "@/lib/posts-server";

function headerDate(now: Date, timeZone: string): string {
  const parts = new Intl.DateTimeFormat("es-AR", {
    timeZone,
    weekday: "long",
    day: "numeric",
    month: "short",
  }).formatToParts(now);

  const value = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((part) => part.type === type)?.value ?? "";

  return `${value("weekday")} ${value("day")} ${value("month")}`;
}

export default function Home() {
  return (
    <StaffLayout active="feed">
      <Suspense fallback={<HomeFallback />}>
        <HomeContent />
      </Suspense>
    </StaffLayout>
  );
}

function HomeFallback() {
  return (
    <div
      className="mx-auto w-full max-w-[760px] px-5 py-6 sm:px-8 lg:px-[40px] lg:py-[34px] lg:pb-[80px]"
      aria-busy="true"
    >
      <div className="mb-6 h-[84px] animate-pulse rounded-[18px] bg-[#EFE4D5]" />
      <div className="mb-6 h-[68px] animate-pulse rounded-[18px] bg-[#EFE4D5]" />
      <div className="h-[190px] animate-pulse rounded-[20px] bg-[#EFE4D5]" />
    </div>
  );
}

async function HomeContent() {
  await connection();

  const [profile, composer, posts] = await Promise.all([
    getCurrentProfile(),
    getComposerData(),
    getFeedPosts(),
  ]);

  const now = new Date();
  const groups = groupPostsByDay(posts, profile.timezone, now);
  const childCount = composer.kids.length;
  const firstName = profile.fullName.trim().split(/\s+/)[0] || "equipo";

  return (
    <div className="mx-auto w-full max-w-[760px] px-5 py-6 sm:px-8 lg:px-[40px] lg:py-[34px] lg:pb-[80px]">
      <PageHeader
        eyebrow={(profile.daycareName ?? "Guardería").toUpperCase()}
        title={`Buenas, ${firstName}`}
        subtitle={`${childCount} ${childCount === 1 ? "niño" : "niños"} · ${headerDate(now, profile.timezone)}`}
      />
      <FeedComposer initial={firstName.charAt(0).toUpperCase()} />
      <FeedContent
        groups={groups}
        currentUserId={profile.id}
        timeZone={profile.timezone}
      />
    </div>
  );
}
