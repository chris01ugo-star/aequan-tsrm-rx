export function TickMeter({
  value,
  max = 5,
  mixed = false,
}: {
  value: number;
  max?: number;
  mixed?: boolean;
}) {
  return (
    <div className="flex gap-1" aria-hidden="true">
      {Array.from({ length: max }, (_, index) => {
        const on = index < value;
        const amber = mixed && on && index === value - 1 && value > 1;
        return (
          <span
            key={index}
            className={`h-2 flex-1 rounded-full ${on ? (amber ? "bg-[#e8a33d]" : "bg-[#1d5c4b]") : "bg-[#e9edeb]"}`}
          />
        );
      })}
    </div>
  );
}
