import Reveal from "./Reveal";

const BUSINESSES = ["Clinics", "Dental practices", "Salons", "Spas", "Coaching classes", "Studios", "Consultants"];

export default function Audience() {
  return (
    <section aria-label="Who ZeroLeak is for" className="border-b border-[#E6DFD5] bg-[#FBF9F6]">
      <div className="mx-auto flex max-w-6xl flex-col gap-4 px-5 py-7 sm:px-8 md:flex-row md:items-center md:gap-10">
        <p className="shrink-0 text-xs font-semibold uppercase tracking-[0.14em] text-[#7D756B]">
          Built for appointment businesses
        </p>
        <Reveal y={12}>
          <ul className="flex flex-wrap gap-2">
          {BUSINESSES.map((b) => (
            <li key={b} className="rounded-full border border-[#E6DFD5] bg-white px-3.5 py-1.5 text-sm font-medium text-[#3D3832]">
              {b}
            </li>
          ))}
          </ul>
        </Reveal>
      </div>
    </section>
  );
}
