export type CategoryTheme = {
  accent: string;
  badgeBg: string;
  badgeText: string;
  en: string;
};

export const CATEGORY_THEMES: Record<string, CategoryTheme> = {
  "作品综合": { accent: "#b93a32", badgeBg: "#f9e7e5", badgeText: "#8f2822", en: "GRAND PRIX" },
  "角色": { accent: "#284b7a", badgeBg: "#e6edf6", badgeText: "#1f3c63", en: "CHARACTER" },
  "制作": { accent: "#2b6352", badgeBg: "#e4f0ec", badgeText: "#1f4d3f", en: "STAFF & CAST" },
  "音乐": { accent: "#a86e18", badgeBg: "#f6eedc", badgeText: "#7d5110", en: "MUSIC" },
  "来源与类型": { accent: "#5a4576", badgeBg: "#eeeaf4", badgeText: "#46345d", en: "GENRE" },
  "观众感受": { accent: "#8c4a2f", badgeBg: "#f4eae5", badgeText: "#6e3822", en: "IMPRESSION" },
  "演出作画": { accent: "#2f5d6b", badgeBg: "#e5eff2", badgeText: "#234853", en: "DIRECTION" }
};

export function getCategoryTheme(category: string): CategoryTheme {
  return CATEGORY_THEMES[category] ?? {
    accent: "#171614",
    badgeBg: "#eae6dc",
    badgeText: "#3f3c37",
    en: "AWARD"
  };
}

export const AWARD_PLAIN_NOTES: Record<string, string> = {
  "年度最佳动画": "本年度综合表现最出色的动画作品。",
  "年度最佳单集": "单集叙事、节奏或演出表现最突出的某一话。",
  "年度最佳动画电影": "本年度院线或流媒体发行的动画电影。",
  "年度最佳短篇 / 特别篇": "泡面番、短片、OVA 或特别篇作品。",
  "年度最佳男主角": "本年度印象最深刻的男性主角。",
  "年度最佳女主角": "本年度印象最深刻的女性主角。",
  "年度最佳男配角": "存在感强或塑造出色的男性配角。",
  "年度最佳女配角": "存在感强或塑造出色的女性配角。",
  "年度最佳 CP": "互动与关系刻画最打动人的角色组合。",
  "年度最佳反派": "立体、有压迫感或令人难忘的反派角色。",
  "年度最佳监督": "整体把控与风格表达突出的动画监督。",
  "年度最佳编剧": "剧本结构、对白或改编功力突出的编剧。",
  "年度最佳男声优": "本年度配音表现最突出的男性声优。",
  "年度最佳女声优": "本年度配音表现最突出的女性声优。",
  "年度最佳配乐": "原声配乐与画面氛围契合度最高的作品。",
  "年度最佳 OP": "片头曲音乐与片头动画的整体呈现。",
  "年度最佳 ED": "片尾曲音乐与片尾动画的整体呈现。",
  "年度最佳动画音乐": "插入曲、角色歌或专辑等动画相关音乐。",
  "年度最佳原创动画": "不依赖既有原作的原创企划作品。",
  "年度最佳改编动画": "漫改、轻改或游改中改编质量突出的作品。",
  "年度最佳续作动画": "保持水准或实现突破的续篇作品。",
  "年度最佳恋爱动画": "情感推进与氛围塑造出色的恋爱题材作品。",
  "年度最佳喜剧动画": "笑点密集、节奏轻快的喜剧题材作品。",
  "年度最佳治愈动画": "观感舒适、节奏温和的日常或治愈作品。",
  "年度最佳战斗动画": "动作设计与战斗编排最过瘾的作品。",
  "年度最佳异世界动画": "世界观设定或叙事体验突出的异世界作品。",
  "年度最惊喜动画": "开播前预期不高，看完却超出预期的作品。",
  "年度最失望动画": "开播前期待较高，但成品未能达到预期的作品。",
  "年度最想安利动画": "最想推荐给还没看过的朋友的作品。",
  "年度最怪但我喜欢": "风格独特、电波偏门但个人非常喜欢的作品。",
  "年度最佳作画片段": "动作、特效或表情演技令人印象深刻的作画段落。",
  "年度最佳演出回": "分镜、摄影与镜头语言最出彩的一集。",
  "年度最有记忆点场面": "本年度最难忘的经典画面或桥段。"
};

export function getAwardNote(title: string): string {
  return AWARD_PLAIN_NOTES[title] ?? "每项最多可提名 3 位候选，不了解可直接跳过。";
}
