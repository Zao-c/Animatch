"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { FormEvent, Suspense, useState } from "react";
import { PageShell } from "@/components/PageShell";
import { AppButton } from "@/components/ui/AppButton";
import { AppCard } from "@/components/ui/AppCard";
import { ErrorAlert } from "@/components/ui/ErrorAlert";
import { friendLogin } from "@/lib/client-api";
import { sanitizeNextPath } from "@/lib/safe-redirect";

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <PageShell>
          <AppCard variant="focus" className="mx-auto max-w-md p-6">
            <p className="text-sm text-zinc-400">正在准备登录…</p>
          </AppCard>
        </PageShell>
      }
    >
      <LoginContent />
    </Suspense>
  );
}

function LoginContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [inviteCode, setInviteCode] = useState("");
  const [recoveryCode, setRecoveryCode] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const next = sanitizeNextPath(searchParams.get("next"));

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isSubmitting) return;
    setError(null);
    setIsSubmitting(true);

    try {
      await friendLogin({
        username,
        inviteCode,
        password,
        recoveryCode
      });
      router.replace(next);
      router.refresh();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "登录失败，请检查用户名和密码");
      setIsSubmitting(false);
    }
  }

  return (
    <PageShell>
      <section className="mx-auto max-w-md py-8">
        <AppCard variant="focus" className="p-5 sm:p-6">
          <h1 className="text-xl font-semibold text-white">登录 / 注册</h1>
          <p className="mt-1.5 text-sm text-zinc-400">
            登录后参与赛季、计入社区榜与口味对照。新用户名自动创建账号。
          </p>

          <form onSubmit={handleSubmit} aria-busy={isSubmitting} className="mt-6 space-y-4">
            <label className="block">
              <span className="text-sm font-medium text-zinc-200">用户名</span>
              <input
                name="username"
                autoComplete="username"
                autoCapitalize="none"
                spellCheck={false}
                disabled={isSubmitting}
                value={username}
                onChange={(event) => setUsername(event.target.value)}
                className="anime-field mt-2"
                required
                minLength={2}
                maxLength={24}
                placeholder="2–24 位中文、字母或数字"
              />
            </label>

            <div>
              <label htmlFor="login-password" className="text-sm font-medium text-zinc-200">
                密码
              </label>
              <div className="relative mt-2">
                <input
                  id="login-password"
                  name="password"
                  type={showPassword ? "text" : "password"}
                  required
                  minLength={6}
                  maxLength={128}
                  autoComplete="current-password"
                  disabled={isSubmitting}
                  className="anime-field pr-16"
                  placeholder="至少 6 位"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
                <button
                  type="button"
                  aria-label={showPassword ? "隐藏密码" : "显示密码"}
                  aria-controls="login-password"
                  aria-pressed={showPassword}
                  onClick={() => setShowPassword((current) => !current)}
                  className="absolute inset-y-0 right-1 min-h-11 rounded-xl px-3 text-xs text-zinc-400 hover:text-white"
                >
                  {showPassword ? "隐藏" : "显示"}
                </button>
              </div>
            </div>

            <label className="block">
              <span className="text-sm font-medium text-zinc-200">邀请码</span>
              <input
                name="inviteCode"
                autoComplete="off"
                spellCheck={false}
                disabled={isSubmitting}
                value={inviteCode}
                onChange={(event) => setInviteCode(event.target.value)}
                className="anime-field mt-2"
                placeholder="新账号需要填写"
              />
              <span className="mt-1.5 block text-xs text-zinc-500">
                没有好友暗号？请向邀请你的人索取。已有账号只需密码。
              </span>
            </label>

            <details className="text-xs text-zinc-400">
              <summary className="cursor-pointer py-2 hover:text-zinc-200">使用管理员恢复码重置密码</summary>
              <label className="mt-2 block">
                一次性恢复码
                <input
                  autoComplete="off"
                  className="anime-field mt-1.5"
                  value={recoveryCode}
                  onChange={(e) => setRecoveryCode(e.target.value)}
                  placeholder="填写后上方密码将设为新密码"
                />
              </label>
            </details>

            {error ? <ErrorAlert message={error} /> : null}

            <AppButton type="submit" variant="primary" size="lg" className="w-full" disabled={isSubmitting}>
              {isSubmitting ? "正在进入…" : "继续"}
            </AppButton>
          </form>

          <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.08] pt-4 text-xs text-zinc-400">
            <Link href="/awards" className="text-[#D4FF00] hover:underline">
              免登录排年度大赏 →
            </Link>
            <Link href="/pools?view=public" className="hover:text-white">
              免登录试玩对决 →
            </Link>
            <Link href="/" className="hover:text-white">
              返回首页
            </Link>
          </div>
        </AppCard>
      </section>
    </PageShell>
  );
}
