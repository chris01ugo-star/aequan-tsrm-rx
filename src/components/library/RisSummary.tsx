import { TickMeter } from "@/components/ui/TickMeter";
import type { ClinicalCase } from "@/types/rx";

export function RisSummary({ clinical }: { clinical: ClinicalCase }) {
  const facts = [`${clinical.ageYears} anni`, clinical.sex, `${clinical.weightKg} kg`, `${clinical.heightCm} cm`];
  return (
    <div className="space-y-4 text-sm text-[#141a18]">
      <div className="flex flex-wrap items-center gap-2">
        <span className="rounded-full bg-[#141a18] px-3 py-1 text-[12px] font-medium text-white">{clinical.pseudoId}</span>
        {facts.map((fact) => (
          <span key={fact} className="rounded-full bg-[#f2f4f3] px-3 py-1 text-[12px] text-slate-600">
            {fact}
          </span>
        ))}
      </div>
      <div className="grid grid-cols-2 gap-4">
        <div>
          <p className="mb-1.5 flex justify-between text-[12px] text-slate-500">
            Collaborazione <span className="font-medium text-[#141a18]">4/5</span>
          </p>
          <TickMeter value={4} />
        </div>
        <div>
          <p className="mb-1.5 flex justify-between text-[12px] text-slate-500">
            Dolore <span className="font-medium text-[#141a18]">2/5</span>
          </p>
          <TickMeter value={2} mixed />
        </div>
      </div>
    </div>
  );
}
