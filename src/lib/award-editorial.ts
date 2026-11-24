export type CategoryTheme = {
  accent: string;
  softBg: string;
  border: string;
  gradient: string;
  en: string;
};

export const CATEGORY_THEMES: Record<string, CategoryTheme> = {
  "作品综合": {
    accent: "#fb7185",
    softBg: "rgba(244, 63, 94, 0.14)",
    border: "rgba(251, 113, 133, 0.34)",
    gradient: "linear-gradient(135deg, rgba(136, 19, 55, 0.38) 0%, rgba(20, 22, 27, 0.96) 62%)",
    en: "GRAND PRIX"
  },
  "角色": {
    accent: "#60a5fa",
    softBg: "rgba(59, 130, 246, 0.14)",
    border: "rgba(96, 165, 250, 0.34)",
    gradient: "linear-gradient(135deg, rgba(30, 58, 138, 0.36) 0%, rgba(20, 22, 27, 0.96) 62%)",
    en: "CHARACTER"
  },
  "制作": {
    accent: "#34d399",
    softBg: "rgba(16, 185, 129, 0.14)",
    border: "rgba(52, 211, 153, 0.34)",
    gradient: "linear-gradient(135deg, rgba(6, 78, 59, 0.36) 0%, rgba(20, 22, 27, 0.96) 62%)",
    en: "STAFF & CAST"
  },
  "音乐": {
    accent: "#fbbf24",
    softBg: "rgba(245, 158, 11, 0.14)",
    border: "rgba(251, 191, 36, 0.34)",
    gradient: "linear-gradient(135deg, rgba(120, 53, 15, 0.38) 0%, rgba(20, 22, 27, 0.96) 62%)",
    en: "MUSIC"
  },
  "来源与类型": {
    accent: "#c084fc",
    softBg: "rgba(168, 85, 247, 0.14)",
    border: "rgba(192, 132, 252, 0.34)",
    gradient: "linear-gradient(135deg, rgba(88, 28, 135, 0.36) 0%, rgba(20, 22, 27, 0.96) 62%)",
    en: "GENRE"
  },
  "观众感受": {
    accent: "#fb923c",
    softBg: "rgba(249, 115, 22, 0.14)",
    border: "rgba(251, 146, 60, 0.34)",
    gradient: "linear-gradient(135deg, rgba(124, 45, 18, 0.36) 0%, rgba(20, 22, 27, 0.96) 62%)",
    en: "IMPRESSION"
  },
  "演出作画": {
    accent: "#38bdf8",
    softBg: "rgba(14, 165, 233, 0.14)",
    border: "rgba(56, 189, 248, 0.34)",
    gradient: "linear-gradient(135deg, rgba(12, 74, 110, 0.38) 0%, rgba(20, 22, 27, 0.96) 62%)",
    en: "DIRECTION"
  }
};

export function getCategoryTheme(category: string): CategoryTheme {
  return CATEGORY_THEMES[category] ?? CATEGORY_THEMES["作品综合"];
}

export const AWARD_PLAIN_NOTES: Record<string, string> = {
  "年度最佳动画": "本年度综合表现最出色的动画作品",
  "年度最佳单集": "单集叙事、节奏或演出最突出的某一话",
  "年度最佳动画电影": "本年度院线或流媒体发行的动画电影",
  "年度最佳短篇 / 特别篇": "泡面番、短片、OVA 或特别篇作品",
  "年度最佳男主角": "本年度印象最深刻的男性主角",
  "年度最佳女主角": "本年度印象最深刻的女性主角",
  "年度最佳男配角": "存在感强或塑造出色的男性配角",
  "年度最佳女配角": "存在感强或塑造出色的女性配角",
  "年度最佳 CP": "互动与关系刻画最打动人的角色组合",
  "年度最佳反派": "立体、有压迫感或令人难忘的反派角色",
  "年度最佳监督": "整体把控与风格表达突出的动画监督",
  "年度最佳编剧": "剧本结构、对白或改编功力突出的编剧",
  "年度最佳男声优": "本年度配音表现最突出的男性声优",
  "年度最佳女声优": "本年度配音表现最突出的女性声优",
  "年度最佳配乐": "原声配乐与画面氛围契合度最高的作品",
  "年度最佳 OP": "片头曲音乐与片头画面的整体呈现",
  "年度最佳 ED": "片尾曲音乐与片尾画面的整体呈现",
  "年度最佳动画音乐": "插入曲、角色歌或专辑等动画相关音乐",
  "年度最佳原创动画": "不依赖既有原作的原创企划作品",
  "年度最佳改编动画": "漫改、轻改或游改中改编质量突出的作品",
  "年度最佳续作动画": "保持水准或实现突破的续篇作品",
  "年度最佳恋爱动画": "情感推进与氛围塑造出色的恋爱题材作品",
  "年度最佳喜剧动画": "笑点密集、节奏轻快的喜剧题材作品",
  "年度最佳治愈动画": "观感舒适、节奏温和的日常或治愈作品",
  "年度最佳战斗动画": "动作设计与战斗编排最过瘾的作品",
  "年度最佳异世界动画": "世界观设定或叙事体验突出的异世界作品",
  "年度最惊喜动画": "开播前预期不高，看完却超出预期的作品",
  "年度最失望动画": "开播前期待较高，但成品未能达到预期的作品",
  "年度最想安利动画": "最想推荐给还没看过的朋友的作品",
  "年度最怪但我喜欢": "风格独特、电波偏门但个人非常喜欢的作品",
  "年度最佳作画片段": "动作、特效或表情演技令人印象深刻的作画段落",
  "年度最佳演出回": "分镜、摄影与镜头语言最出彩的一集",
  "年度最有记忆点场面": "本年度最难忘的经典画面或桥段"
};

export function getAwardNote(title: string): string {
  return AWARD_PLAIN_NOTES[title] ?? "每项最多提名 3 位候选，不了解可直接跳过";
}
