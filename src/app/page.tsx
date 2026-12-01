import Link from "next/link";
import { HomeActions } from "@/components/HomeActions";
import { HomeMiniMatchDemo } from "@/components/home/HomeMiniMatchDemo";
import { HomeFeaturedShowcase } from "@/components/home/HomeFeaturedShowcase";
import { PageShell } from "@/components/PageShell";

export default function Home() {
  return (
    <PageShell contentClassName="pb-16">
      <section className="grid items-center gap-8 border-b border-white/[0.06] pb-10 pt-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,0.9fr)] lg:gap-12 lg:py-8">
        <div className="min-w-0">
          <h1 className="text-4xl font-semibold leading-[1.08] tracking-tight text-white sm:text-5xl">
            AniMatch
          </h1>
          <p className="mt-3 max-w-md text-base text-zinc-400 sm:text-lg">
            两两对决，排出你的番剧与动画音乐榜单。
          </p>

          <div className="mt-7">
            <HomeActions />
          </div>

          <div className="mt-5 flex flex-wrap items-center gap-x-1 gap-y-0 text-xs text-zinc-400">
            <Link href="/pools/new" className="inline-flex min-h-11 items-center px-2 transition-colors hover:text-white">
              创建番组
            </Link>
            <Link href="/tierlists" className="inline-flex min-h-11 items-center px-2 transition-colors hover:text-white">
              Tier List
            </Link>
            <Link href="/collections" className="inline-flex min-h-11 items-center px-2 transition-colors hover:text-white">
              年度组合
            </Link>
            <Link href="/awards" className="inline-flex min-h-11 items-center px-2 transition-colors hover:text-amber-200">
              年度大赏
            </Link>
          </div>
        </div>

        <HomeMiniMatchDemo />
      </section>

      <HomeFeaturedShowcase />
    </PageShell>
  );
}
