import { AnimeCover } from "@/components/AnimeCover";
import { cardArtwork } from "@/lib/smart-cover-url";

type Props = {
  images: string[];
  fallbacks: (string | null | undefined)[];
  title: string;
};

export function CoverStrip({ images, fallbacks, title }: Props) {
  const visible = images.slice(0, 5);
  if (!visible.length) {
    return (
      <div className="flex h-36 items-center justify-center border-b border-white/[0.06] bg-[#101216] px-4 text-sm font-semibold text-zinc-500">
        暂无封面
      </div>
    );
  }
  const collage = visible.length >= 4;
  const grid = collage ? "grid-cols-[1.35fr_1fr_1fr] grid-rows-2"
    : visible.length === 3 ? "grid-cols-3" : visible.length === 2 ? "grid-cols-2" : "grid-cols-1";
  return (
    <div className={`grid h-36 ${grid} gap-0.5 overflow-hidden border-b border-white/[0.06] bg-[#101216]`}>
      {visible.map((image, index) => {
        const original = fallbacks[index] ?? null;
        const thumbnail = cardArtwork(image, original);
        return (
          <AnimeCover
            key={`${image}-${index}`}
            src={thumbnail}
            secondarySrc={thumbnail === image ? original : image}
            fallbackSrcs={original ? [original] : []}
            title={title}
            size="sm"
            className={`!h-full !w-full rounded-none border-0 ${collage && index === 0 ? "row-span-2" : ""}`}
          />
        );
      })}
      {visible.length === 4 && <div className="bg-[#181b21]" />}
    </div>
  );
}
