import { Check } from "lucide-react";

export function Stepper({ steps, current }: { steps: string[]; current: number }) {
  return (
    <nav aria-label="Avanzamento" className="max-w-full overflow-x-auto rounded-full border border-[#e9edeb] bg-white p-1.5">
      <ol className="flex min-w-max items-center gap-1">
        {steps.map((label, index) => {
          const done = index < current;
          const on = index === current;
          return (
            <li
              key={label}
              aria-current={on ? "step" : undefined}
              className={`flex h-10 items-center gap-2 rounded-full px-4 text-[13px] transition sm:text-[14px] ${
                on ? "bg-[#141a18] font-medium text-white" : done ? "text-[#141a18]" : "text-slate-500"
              }`}
            >
              <span
                className={`grid h-5 w-5 place-items-center rounded-full text-[11px] font-semibold ${
                  on ? "bg-white/15 text-white" : done ? "bg-[#1d5c4b] text-white" : "bg-[#eef1ef] text-slate-500"
                }`}
              >
                {done ? <Check size={12} strokeWidth={3} /> : index + 1}
              </span>
              {label}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
