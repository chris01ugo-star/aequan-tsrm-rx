import { Check } from "lucide-react";

export function Stepper({ steps, current }: { steps: string[]; current: number }) {
  return (
    <nav aria-label="Avanzamento" className="min-w-0 flex-1 overflow-hidden rounded-full border border-[#e9edeb] bg-white p-1.5">
      <ol className="flex items-center gap-1">
        {steps.map((label, index) => {
          const done = index < current;
          const on = index === current;
          return (
            <li
              key={label}
              aria-current={on ? "step" : undefined}
              className={`flex h-10 min-w-0 flex-1 items-center justify-center gap-2 rounded-full px-2 text-[13px] transition sm:px-3 sm:text-[14px] ${
                on ? "bg-[#e6f1ec] font-medium text-[#1d5c4b]" : done ? "text-[#141a18]" : "text-slate-400"
              }`}
            >
              <span
                className={`grid h-5 w-5 place-items-center rounded-full text-[11px] font-semibold ${
                  on || done ? "bg-[#1d5c4b] text-white" : "bg-[#eef1ef] text-slate-400"
                }`}
              >
                {done ? <Check size={12} strokeWidth={3} /> : index + 1}
              </span>
              <span className="truncate">{label}</span>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
