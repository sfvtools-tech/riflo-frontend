import { Icon } from "../../shared/ui/Icon";

// Visual guide matching 9:16 platform UI chrome (top 15%, bottom 25%, right 10%).
// Rendered strictly as a non-interactive preview overlay; never modifies the downloaded MP4.
// Fades in on mount; pair with useExitPresence(open, 'content') and pass closing so it fades out before unmounting.
export function VideoSafeZones({ closing = false }: { closing?: boolean }) {
  return (
    <div
      data-closing={closing || undefined}
      className="pointer-events-none absolute inset-0 overflow-hidden font-mono text-[10px] font-medium tracking-wide text-white/90 transition-opacity duration-[var(--motion-content-t)] ease-[var(--ease-out)] select-none starting:opacity-0 data-closing:opacity-0"
      aria-hidden="true"
    >
      <div className="absolute inset-x-0 top-0 flex h-[15%] items-center justify-center bg-black/30">
        <span>Top UI (15%)</span>
      </div>
      <div className="absolute top-[15%] right-0 bottom-[25%] flex w-[10%] flex-col items-center justify-center gap-2 bg-black/30">
        {(["heart", "message-circle", "share"] as const).map(icon => (
          <span key={icon} className="grid size-5 place-items-center rounded-full border border-solid border-white/75"><Icon name={icon} size={10} /></span>
        ))}
      </div>
      <div className="absolute inset-x-0 bottom-0 flex h-[25%] items-center justify-center bg-black/30">
        <span>Captions &amp; nav UI (25%)</span>
      </div>
      <div className="absolute top-[15%] right-[10%] bottom-[25%] left-0 border border-dashed border-white/80" />
    </div>
  );
}
