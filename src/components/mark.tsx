/** Tanda El Robusta: matahari terbenam di garis cakrawala, juga bentuk cangkir dilihat dari samping. */
export function Mark({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 28 28" aria-hidden="true">
      <rect width="28" height="28" rx="7" fill="#0a0a0a" />
      <path d="M7 17a7 7 0 0 1 14 0Z" fill="#ffffff" />
      <rect x="5" y="19" width="18" height="2" rx="1" fill="#ffffff" />
    </svg>
  );
}
