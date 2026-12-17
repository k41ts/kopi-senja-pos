import { signedPct } from "@/lib/format";

export function Panel({ className = "", children }: { className?: string; children: React.ReactNode }) {
  return <section className={`rounded-lg border border-border bg-surface ${className}`}>{children}</section>;
}

export function PanelHeader({ title, id, right }: { title: string; id?: string; right?: React.ReactNode }) {
  return (
    <div className="flex min-h-12 items-center justify-between gap-3 px-5 pt-4 pb-2">
      <h2 id={id} className="text-base font-medium">
        {title}
      </h2>
      {right && <div className="flex items-center gap-3 text-xs text-muted">{right}</div>}
    </div>
  );
}

/** Abu-abu datar seukuran nilainya, tanpa shimmer. */
export function Bar({ w, h = 14, className = "" }: { w: number | string; h?: number; className?: string }) {
  return <span aria-hidden className={`inline-block rounded bg-raised align-middle ${className}`} style={{ width: w, height: h }} />;
}

export function SkeletonRows({ rows = 5 }: { rows?: number }) {
  return (
    <ul aria-busy="true" aria-label="Memuat" className="px-5 pb-3">
      {Array.from({ length: rows }, (_, i) => (
        <li key={i} className="flex h-14 items-center justify-between border-t border-rule first:border-t-0">
          <span className="flex flex-col gap-2">
            <Bar w={140} />
            <Bar w={90} h={10} />
          </span>
          <Bar w={70} />
        </li>
      ))}
    </ul>
  );
}

export function ErrorBlock({ what, retry }: { what: string; retry: () => void }) {
  return (
    <div role="alert" className="mx-5 mb-4 flex items-center justify-between gap-3 rounded-md bg-[var(--pill-negative-bg)] px-3 py-2.5 text-[var(--pill-negative-ink)]">
      <span>Gagal memuat {what}.</span>
      <button type="button" onClick={retry} className="font-medium underline-offset-2 hover:underline">
        Coba lagi
      </button>
    </div>
  );
}

/**
 * Perubahan dengan warna yang berarti baik/buruk, bukan naik/turun.
 * `null` = tidak ada pembanding → tanda pisah abu-abu.
 */
export function Delta({ ratio, goodWhenUp = true, suffix }: { ratio: number | null; goodWhenUp?: boolean; suffix?: string }) {
  if (ratio === null) return <span className="text-muted">—{suffix ? ` ${suffix}` : ""}</span>;
  const flat = Math.abs(ratio) < 0.0005;
  const good = goodWhenUp ? ratio > 0 : ratio < 0;
  const color = flat ? "text-muted" : good ? "text-positive" : "text-negative";
  return (
    <span className="num">
      <span className={color}>{signedPct(ratio)}</span>
      {suffix && <span className="text-muted"> {suffix}</span>}
    </span>
  );
}
