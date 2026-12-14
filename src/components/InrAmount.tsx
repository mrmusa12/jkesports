export function InrAmount({
  amount,
  className = '',
  showSign = false,
}: {
  amount: number;
  className?: string;
  showSign?: boolean;
}) {
  const safe = Number.isFinite(amount) ? Math.round(amount) : 0;
  const abs = Math.abs(safe).toLocaleString('en-IN');
  const sign = showSign ? (safe >= 0 ? '+' : '-') : safe < 0 ? '-' : '';

  return (
    <span className={`font-mono-num inline-flex items-baseline gap-0.5 ${className}`}>
      {sign && <span>{sign}</span>}
      <span aria-label="INR">₹</span>
      <span>{abs}</span>
    </span>
  );
}
