import Link from "next/link";
import { PageShell } from "@/components/PageShell";
import { appButtonClasses } from "@/components/ui/AppButton";

export default function NotFound() {
  return (
    <PageShell>
      <section className="mx-auto flex min-h-[60vh] max-w-lg flex-col items-start justify-center py-10">
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-zinc-500">404</p>
        <h1 className="mt-3 text-3xl font-black tracking-tight text-white sm:text-4xl">
          这个页面不存在
        </h1>
        <p className="mt-3 text-sm leading-6 text-zinc-400">
          链接可能已经失效，或者作品、番组被删除或设为私有。回首页重新开始一局对决即可。
        </p>
        <div className="mt-7 flex flex-wrap gap-3">
          <Link href="/" className={appButtonClasses({ variant: "primary", size: "md" })}>
            返回首页
          </Link>
          <Link href="/pools?view=public" className={appButtonClasses({ variant: "secondary", size: "md" })}>
            去番组大厅
          </Link>
        </div>
      </section>
    </PageShell>
  );
}
